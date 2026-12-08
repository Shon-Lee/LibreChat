import path from 'node:path';
import { readFileSync } from 'node:fs';
import type { CeoMode } from 'librechat-data-provider';
import type { CeoAdvisor } from './types';
import { createDemoAdvisor } from './demo';
import { createLlmAdvisor } from './llm';
import { createWeknoraClient, weknoraConfigFromEnv } from '../knowledge/weknora';
import { createCompanyKnowledge } from '../knowledge/retriever';
import { loadCeoSkills } from '../skills/loader';

export * from './types';
export * from './numbers';
export * from './templates';
export {
  createDemoAdvisor,
  fileNumberToVnd,
  CEO_REVENUE_REPLIES,
  CEO_ESTIMATE_REPLY,
} from './demo';
export { createLlmAdvisor, CEO_OS_INSTRUCTION } from './llm';

export const CEO_DEFAULT_MODEL = 'gpt-6-sol';

export const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';

export interface CeoProviderConfig {
  baseUrl: string;
  apiKey: string;
}

const PLACEHOLDER_KEYS = new Set(['user_provided', 'changeme']);

/** First configured OpenAI-compatible provider: Aixing, then CEO_OS_*, then a real OPENAI_API_KEY. */
export function resolveCeoProvider(env: NodeJS.ProcessEnv): CeoProviderConfig | null {
  if (env.CEO_OS_ADVISOR === 'demo') {
    return null;
  }
  if (env.AIXING_API_KEY && env.AIXING_BASE_URL) {
    return { baseUrl: env.AIXING_BASE_URL, apiKey: env.AIXING_API_KEY };
  }
  if (env.CEO_OS_API_KEY && env.CEO_OS_BASE_URL) {
    return { baseUrl: env.CEO_OS_BASE_URL, apiKey: env.CEO_OS_API_KEY };
  }
  const openai = env.OPENAI_API_KEY?.trim();
  if (openai && !PLACEHOLDER_KEYS.has(openai)) {
    return { baseUrl: env.OPENAI_REVERSE_PROXY?.trim() || OPENAI_DEFAULT_BASE_URL, apiKey: openai };
  }
  return null;
}

/** `ai` when a provider is configured and demo mode is not forced. */
export function ceoAdvisorMode(env: NodeJS.ProcessEnv): CeoMode {
  return resolveCeoProvider(env) ? 'ai' : 'demo';
}

export interface CeoAdvisorFactoryOptions {
  env: NodeJS.ProcessEnv;
  /** Path of the Quân sư system prompt (config/ceo-os/quan-su-prompt.md). */
  promptPath: string;
  fetch?: typeof fetch;
  readPrompt?: (path: string) => string;
  /** Directory of the distilled SKILL.md packages; defaults to <repo>/skill next to config/. */
  skillsDir?: string;
}

/** Picks the advisor for this process from the environment. */
export function createCeoAdvisor(options: CeoAdvisorFactoryOptions): CeoAdvisor {
  const { env } = options;
  const provider = resolveCeoProvider(env);
  if (!provider) {
    return createDemoAdvisor();
  }
  const read = options.readPrompt ?? ((path: string) => readFileSync(path, 'utf8'));
  const timeout = Number(env.CEO_OS_TIMEOUT_MS);
  const weknoraConfig = weknoraConfigFromEnv(env);
  const knowledge = createCompanyKnowledge({
    weknora: weknoraConfig ? createWeknoraClient(weknoraConfig, { fetch: options.fetch }) : null,
  });
  return createLlmAdvisor({
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: env.CEO_OS_MODEL || CEO_DEFAULT_MODEL,
    systemPrompt: read(options.promptPath),
    fetch: options.fetch,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : undefined,
    skills: loadCeoSkills(
      options.skillsDir ??
        env.DEPLOYMENT_SKILLS_DIR ??
        path.resolve(path.dirname(options.promptPath), '../../skill'),
    ),
    knowledge: (input) => knowledge.contextFor({ ...input, plan: input.pendingPlan ?? input.plan }),
  });
}
