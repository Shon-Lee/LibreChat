import { createHash } from 'node:crypto';
import { STRATEGY_AGENT_ID, STRATEGY_TOOL_NAMES } from './tools/names';

export interface BootstrapGrant {
  principalType: string;
  principalId: string | null;
  roleId: string;
  permBits: number;
  expiredAt?: string;
}
export interface BootstrapStore {
  findAuthor(email: string): Promise<{ id: string } | null>;
  getAgent(): Promise<{ resourceId: string; fields: Record<string, unknown> } | null>;
  saveAgent(fields: Record<string, unknown>, exists: boolean): Promise<string>;
  ensureRoles(): Promise<{
    owner: { id: string; bits: number };
    viewer: { id: string; bits: number };
  }>;
  getGrants(resourceId: string): Promise<BootstrapGrant[]>;
  grant(resourceId: string, grant: BootstrapGrant, authorId: string): Promise<void>;
}
export interface BootstrapOptions {
  authorEmail: string;
  provider: string;
  model: string;
  instructions: string;
  providerConfigured: boolean;
}
export interface BootstrapResult {
  agentId: string;
  updated: boolean;
  grantsWritten: number;
  managedDigest: string;
  promptSha256: string;
}
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => {
        if (a < b) return -1;
        return a > b ? 1 : 0;
      })
      .map(([key, entry]) => [key, canonical(entry)]),
  );
};
const digest = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');

/** Pure orchestration; the host supplies tenant-scoped persistence, configuration and prompt bytes. */
export async function bootstrapStrategyAgent(
  store: BootstrapStore,
  options: BootstrapOptions,
): Promise<BootstrapResult> {
  if (
    !options.authorEmail ||
    !options.providerConfigured ||
    !options.provider ||
    !options.model ||
    !options.instructions.trim()
  ) {
    throw new Error('BOOTSTRAP_CONFIGURATION');
  }
  const author = await store.findAuthor(options.authorEmail);
  if (!author) throw new Error('BOOTSTRAP_AUTHOR_NOT_FOUND');
  const managed = {
    id: STRATEGY_AGENT_ID,
    name: 'Quân sư',
    description: 'Cố vấn chiến lược CEO OS',
    author: author.id,
    provider: options.provider,
    model: options.model,
    instructions: options.instructions,
    instructionsPrompt: null,
    tools: [...STRATEGY_TOOL_NAMES, 'web_search'],
    actions: [],
    edges: [],
    agent_ids: [],
    mcpServerNames: [],
    skills: [],
    skills_enabled: false,
    skill_authoring_enabled: false,
    artifacts: '',
    tool_resources: {},
    tool_options: Object.fromEntries(
      STRATEGY_TOOL_NAMES.filter((name) => name !== 'get_company_context').map((name) => [
        name,
        { defer_loading: true },
      ]),
    ),
    tool_kwargs: [],
    subagents: { enabled: false },
    model_parameters: {},
    stateful_code_sessions: false,
  };
  const managedDigest = digest(managed);
  const existing = await store.getAgent();
  const actual = existing
    ? Object.fromEntries(
        Object.entries(managed).map(([key, expected]) => {
          const actual = existing.fields[key];
          // Mongoose minimizes empty Mixed objects on create; omission means the same managed default.
          const emptyObject =
            expected &&
            typeof expected === 'object' &&
            !Array.isArray(expected) &&
            Object.keys(expected).length === 0;
          return [key, actual === undefined && emptyObject ? {} : actual];
        }),
      )
    : null;
  const updated = !existing || digest(actual) !== managedDigest;
  const resourceId = updated ? await store.saveAgent(managed, !!existing) : existing!.resourceId;
  const roles = await store.ensureRoles();
  const desired: BootstrapGrant[] = [
    {
      principalType: 'user',
      principalId: author.id,
      roleId: roles.owner.id,
      permBits: roles.owner.bits,
    },
    {
      principalType: 'public',
      principalId: null,
      roleId: roles.viewer.id,
      permBits: roles.viewer.bits,
    },
  ];
  const existingGrants = await store.getGrants(resourceId);
  // Unexpected grants require deliberate operator review; never leave a successful bootstrap with extra access.
  if (
    existingGrants.some(
      (grant) =>
        !desired.some(
          (entry) =>
            entry.principalType === grant.principalType && entry.principalId === grant.principalId,
        ),
    )
  ) {
    throw new Error('BOOTSTRAP_UNEXPECTED_GRANTS');
  }
  let grantsWritten = 0;
  for (const grant of desired) {
    const current = existingGrants.find(
      (entry) =>
        entry.principalType === grant.principalType && entry.principalId === grant.principalId,
    );
    if (
      current?.roleId === grant.roleId &&
      current.permBits === grant.permBits &&
      !current.expiredAt
    )
      continue;
    if (current?.expiredAt) throw new Error('BOOTSTRAP_EXPIRED_GRANT');
    await store.grant(resourceId, grant, author.id);
    grantsWritten++;
  }
  return {
    agentId: STRATEGY_AGENT_ID,
    updated,
    grantsWritten,
    managedDigest,
    promptSha256: createHash('sha256').update(options.instructions).digest('hex'),
  };
}
