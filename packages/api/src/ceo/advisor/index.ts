import { readFileSync } from 'node:fs';
import type { CeoMode } from 'librechat-data-provider';
import type { CeoAdvisor } from './types';
import { createDemoAdvisor } from './demo';
import { createLlmAdvisor } from './llm';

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

/** `ai` only when the provider URL and key are set and demo mode is not forced. */
export function ceoAdvisorMode(env: NodeJS.ProcessEnv): CeoMode {
  return env.AIXING_API_KEY && env.AIXING_BASE_URL && env.CEO_OS_ADVISOR !== 'demo' ? 'ai' : 'demo';
}

export interface CeoAdvisorFactoryOptions {
  env: NodeJS.ProcessEnv;
  /** Path of the Quân sư system prompt (config/ceo-os/quan-su-prompt.md). */
  promptPath: string;
  fetch?: typeof fetch;
  readPrompt?: (path: string) => string;
}

/** Picks the advisor for this process from the environment. */
export function createCeoAdvisor(options: CeoAdvisorFactoryOptions): CeoAdvisor {
  const { env } = options;
  if (ceoAdvisorMode(env) === 'demo') {
    return createDemoAdvisor();
  }
  const read = options.readPrompt ?? ((path: string) => readFileSync(path, 'utf8'));
  const timeout = Number(env.CEO_OS_TIMEOUT_MS);
  return createLlmAdvisor({
    baseUrl: env.AIXING_BASE_URL ?? '',
    apiKey: env.AIXING_API_KEY ?? '',
    model: env.CEO_OS_MODEL || CEO_DEFAULT_MODEL,
    systemPrompt: read(options.promptPath),
    fetch: options.fetch,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : undefined,
  });
}
