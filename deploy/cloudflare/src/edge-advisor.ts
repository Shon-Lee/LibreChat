import { createDemoAdvisor } from '../vendor/ceo/advisor/demo';
import { createLlmAdvisor } from '../vendor/ceo/advisor/llm';
import { CeoAdvisorError } from '../vendor/ceo/advisor/types';
import { loadCeoSkills } from '../vendor/ceo/skills/loader';
import { QUAN_SU_PROMPT } from '../vendor/prompt.generated';
import type { CeoMode } from 'librechat-data-provider';
import type { AdvisorInput, AdvisorTurn, CeoAdvisor } from '../vendor/ceo/advisor/types';
import { retrieveKnowledgeBlock } from './edge-knowledge';

const WORKERS_AI_BASE = 'https://workers-ai.internal/v1';
const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const WORKERS_AI_TIMEOUT_MS = 40_000;

interface ProviderConfig {
  kind: 'external' | 'workers-ai';
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** AIXING / CEO_OS_* secrets win; otherwise Workers AI; `CEO_OS_ADVISOR=demo` forces the offline engine. */
export function resolveProvider(env: Env): ProviderConfig | null {
  if (env.CEO_OS_ADVISOR === 'demo') return null;
  if (env.CEO_OS_API_KEY && env.CEO_OS_BASE_URL) {
    return {
      kind: 'external',
      baseUrl: env.CEO_OS_BASE_URL,
      apiKey: env.CEO_OS_API_KEY,
      model: env.CEO_OS_MODEL || 'gpt-6.2-astra',
    };
  }
  if (env.AIXING_API_KEY && env.AIXING_BASE_URL) {
    return {
      kind: 'external',
      baseUrl: env.AIXING_BASE_URL,
      apiKey: env.AIXING_API_KEY,
      model: env.CEO_OS_MODEL || 'gpt-6.2-astra',
    };
  }
  if (env.AI) {
    return {
      kind: 'workers-ai',
      baseUrl: WORKERS_AI_BASE,
      apiKey: 'workers-ai',
      model: env.CEO_OS_WORKERS_AI_MODEL || DEFAULT_WORKERS_MODEL,
    };
  }
  return null;
}

interface ChatBody {
  messages: { role: string; content: string }[];
  temperature?: number;
  response_format?: { type: string; json_schema?: { schema?: unknown } };
}

/** OpenAI-compatible `fetch` backed by the `AI` binding, so the validated LLM advisor runs unchanged. */
function workersAiFetch(env: Env, model: string): typeof fetch {
  return async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as ChatBody;
    const run = async (withSchema: boolean) => {
      const options: Record<string, unknown> = {
        messages: body.messages,
        temperature: body.temperature ?? 0.3,
        max_tokens: 4096,
      };
      if (withSchema && body.response_format?.json_schema?.schema) {
        options.response_format = {
          type: 'json_schema',
          json_schema: body.response_format.json_schema.schema,
        };
      }
      return env.AI.run(model as keyof AiModels, options as never) as Promise<{
        response?: unknown;
      }>;
    };
    let result: { response?: unknown };
    try {
      result = await Promise.race([
        run(true).catch((e: unknown) => {
          console.error(
            JSON.stringify({
              level: 'warn',
              msg: 'workers-ai schema run failed',
              detail: String((e as Error)?.message).slice(0, 300),
            }),
          );
          return run(false);
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('WORKERS_AI_TIMEOUT')), WORKERS_AI_TIMEOUT_MS),
        ),
      ]);
    } catch (e) {
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'workers-ai failed',
          detail: String((e as Error)?.message).slice(0, 300),
        }),
      );
      return new Response('{}', { status: 502 });
    }
    const content =
      typeof result.response === 'string' ? result.response : JSON.stringify(result.response ?? {});
    return Response.json({ choices: [{ message: { content } }] });
  };
}

/**
 * Per-request advisor: the LLM engine (external OpenAI-compatible or Workers AI) with the 7 distilled
 * SKILL.md packages, deterministic ceo-math and the shared company vault; any failure or schema-invalid
 * reply falls back to the rich 8-industry demo engine so the owner always gets an answer.
 */
export function createEdgeAdvisor(env: Env): CeoAdvisor {
  const provider = resolveProvider(env);
  const demo = createDemoAdvisor();
  if (!provider) return demo;
  let lastMode: CeoMode = 'ai';
  const timeout = Number(env.CEO_OS_TIMEOUT_MS);
  const llm = createLlmAdvisor({
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    systemPrompt: QUAN_SU_PROMPT,
    fetch: provider.kind === 'workers-ai' ? workersAiFetch(env, provider.model) : undefined,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 60_000,
    skills: loadCeoSkills(),
    knowledge: (input: AdvisorInput) =>
      retrieveKnowledgeBlock(env, { ...input, plan: input.pendingPlan ?? input.plan }),
  });
  return {
    get mode(): CeoMode {
      return lastMode;
    },
    async reply(input: AdvisorInput): Promise<AdvisorTurn> {
      try {
        const turn = await llm.reply(input);
        lastMode = 'ai';
        return turn;
      } catch (error) {
        if (!(error instanceof CeoAdvisorError)) throw error;
        console.error(
          JSON.stringify({ level: 'warn', msg: 'llm advisor fell back', code: error.code }),
        );
        lastMode = demo.mode;
        return demo.reply(input);
      }
    },
  };
}
