import fs from 'node:fs';
import yaml from 'js-yaml';
import path from 'node:path';
import mongoose from 'mongoose';
import { AccessRoleIds, ResourceType, configSchema } from 'librechat-data-provider';
import { createModels, createMethods, tenantStorage } from '@librechat/data-schemas';
import type { BootstrapResult, BootstrapStore } from './bootstrap';
import { bootstrapStrategyAgent } from './bootstrap';
import { STRATEGY_AGENT_ID } from './tools/schemas';

function configured(value?: string): boolean {
  return (
    !!value?.trim() &&
    value !== 'user_provided' &&
    !value.includes('${') &&
    !value.startsWith('REPLACE')
  );
}

function resolveEnvironment(value: unknown, env: NodeJS.ProcessEnv): unknown {
  if (typeof value === 'string')
    return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_match, key: string) => env[key] || '');
  if (Array.isArray(value)) return value.map((entry) => resolveEnvironment(entry, env));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, resolveEnvironment(entry, env)]),
  );
}

/** Production entry, exported through @librechat/api so no TS loader or npm is required. */
export async function runStrategyBootstrap(
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<BootstrapResult> {
  const provider =
    env.CEO_OS_AGENT_PROVIDER === 'openai' ? 'openAI' : env.CEO_OS_AGENT_PROVIDER || 'anthropic';
  const model = env.CEO_OS_AGENT_MODEL || 'claude-sonnet-5-5';
  let raw: string;
  try {
    raw = fs.readFileSync(
      env.CONFIG_PATH || path.join(root, 'config/ceo-os/librechat.yaml'),
      'utf8',
    );
  } catch {
    throw new Error('BOOTSTRAP_CONFIG_READ');
  }
  let config: ReturnType<typeof configSchema.parse>;
  try {
    config = configSchema.parse(resolveEnvironment(yaml.load(raw), env));
  } catch {
    throw new Error('BOOTSTRAP_CONFIG_INVALID');
  }
  const builtinKeys: Record<string, string> = {
    anthropic: 'ANTHROPIC_API_KEY',
    openAI: 'OPENAI_API_KEY',
    google: 'GOOGLE_KEY',
  };
  const custom = config.endpoints?.custom?.find((endpoint) => endpoint.name === provider);
  if (!builtinKeys[provider] && !custom) throw new Error('BOOTSTRAP_PROVIDER');
  if (
    custom &&
    !custom.models?.default.some(
      (entry) => (typeof entry === 'string' ? entry : entry.name) === model,
    )
  )
    throw new Error('BOOTSTRAP_MODEL');
  const providerConfigured = builtinKeys[provider]
    ? configured(env[builtinKeys[provider]])
    : configured(custom?.apiKey) && configured(custom?.baseURL);
  if (!providerConfigured) throw new Error('BOOTSTRAP_PROVIDER_KEY');
  if (!env.CEO_OS_AGENT_AUTHOR_EMAIL) throw new Error('BOOTSTRAP_AUTHOR_REQUIRED');
  if (!env.MONGO_URI) throw new Error('BOOTSTRAP_DATABASE_REQUIRED');
  let instructions: string;
  try {
    instructions = fs.readFileSync(path.join(root, 'config/ceo-os/quan-su-prompt.md'), 'utf8');
  } catch {
    throw new Error('BOOTSTRAP_PROMPT_READ');
  }
  createModels(mongoose);
  const methods = createMethods(mongoose);
  await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });
  try {
    return await tenantStorage.run(
      { tenantId: env.CEO_OS_AGENT_TENANT_ID || undefined },
      async () => {
        const store: BootstrapStore = {
          findAuthor: async (email) => {
            const user = await methods.findUser({ email });
            return user ? { id: String(user._id) } : null;
          },
          getAgent: async () => {
            const agent = await methods.getAgent({ id: STRATEGY_AGENT_ID });
            return agent
              ? {
                  resourceId: String(agent._id),
                  fields: { ...agent, author: String(agent.author) },
                }
              : null;
          },
          saveAgent: async (fields, exists) => {
            const agent = exists
              ? await methods.updateAgent({ id: STRATEGY_AGENT_ID }, fields)
              : await methods.createAgent(fields);
            if (!agent) throw new Error('BOOTSTRAP_SAVE_FAILED');
            return String(agent._id);
          },
          ensureRoles: async () => {
            let [owner, viewer] = await Promise.all([
              methods.findRoleByIdentifier(AccessRoleIds.AGENT_OWNER),
              methods.findRoleByIdentifier(AccessRoleIds.AGENT_VIEWER),
            ]);
            if (!owner || !viewer) {
              await methods.seedDefaultRoles();
              [owner, viewer] = await Promise.all([
                methods.findRoleByIdentifier(AccessRoleIds.AGENT_OWNER),
                methods.findRoleByIdentifier(AccessRoleIds.AGENT_VIEWER),
              ]);
            }
            if (!owner || !viewer) throw new Error('BOOTSTRAP_ROLES_FAILED');
            // Reject tenant role overrides that would make the public viewer an editor/sharer.
            if (viewer.permBits !== 1 || owner.permBits !== 15)
              throw new Error('BOOTSTRAP_ROLE_BITS');
            return {
              owner: { id: String(owner._id), bits: owner.permBits },
              viewer: { id: String(viewer._id), bits: viewer.permBits },
            };
          },
          getGrants: async (resourceId) =>
            (await methods.findEntriesByResource(ResourceType.AGENT, resourceId)).map((entry) => ({
              principalType: entry.principalType,
              principalId: entry.principalId ? String(entry.principalId) : null,
              roleId: String(entry.roleId),
              permBits: entry.permBits,
              ...(entry.expiredAt ? { expiredAt: entry.expiredAt.toISOString() } : {}),
            })),
          grant: async (resourceId, grant, authorId) => {
            const saved = await methods.grantPermission(
              grant.principalType,
              grant.principalId,
              ResourceType.AGENT,
              resourceId,
              grant.permBits,
              authorId,
              undefined,
              grant.roleId,
            );
            if (!saved) throw new Error('BOOTSTRAP_GRANT_FAILED');
          },
        };
        return bootstrapStrategyAgent(store, {
          authorEmail: env.CEO_OS_AGENT_AUTHOR_EMAIL!,
          provider,
          model,
          instructions,
          providerConfigured,
        });
      },
    );
  } finally {
    await mongoose.disconnect();
  }
}
