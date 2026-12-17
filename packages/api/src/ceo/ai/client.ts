import type { AiCallOptions, AiResult, CeoAiClient } from './types';
import { accountRefusal, isQuota } from './quota';
import { CeoAiError } from './types';

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}

interface ChatResponse {
  model?: string;
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * One structured line per model call, for `wrangler tail` and the server log: which provider and model, the tokens
 * in and out, and how long it took. It never carries the prompt, the reply, the key or the address.
 */
export function logAiUsage(
  provider: string,
  model: string,
  usage: { input: number; output: number },
  startedAt: number,
): void {
  console.log(
    JSON.stringify({
      event: 'ceo_ai_usage',
      provider,
      model,
      tokensIn: usage.input,
      tokensOut: usage.output,
      ms: Date.now() - startedAt,
    }),
  );
}

/** Pulls the first JSON object out of a reply, tolerating code fences and a sentence before it. */
export function parseJsonReply(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new CeoAiError('CEO_AI_INVALID', 'no json object');
    }
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      throw new CeoAiError('CEO_AI_INVALID', 'bad json');
    }
  }
}

function withSchemaNote(system: string, schema?: Record<string, unknown>): string {
  return schema
    ? `${system}\n\nReply with ONE JSON object only, no prose, matching this JSON schema:\n${JSON.stringify(schema)}`
    : system;
}

function supportsReasoningEffort(baseUrl: string, model: string): boolean {
  if (/nano-gpt\.com/i.test(baseUrl) && !/:thinking$/i.test(model)) {
    return false;
  }
  return true;
}

/** OpenAI-compatible chat completions (AIXING and similar); json_object mode with the schema in the prompt. */
export function createOpenAiCompatibleClient(options: OpenAiCompatibleOptions): CeoAiClient {
  const url = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const isNanoGpt = /nano-gpt\.com/i.test(options.baseUrl);
  async function call(o: AiCallOptions, json: boolean): Promise<AiResult<string>> {
    const doFetch = options.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), o.timeoutMs);
    const startedAt = Date.now();
    const maxCompletionTokens = o.maxTokens ?? (isNanoGpt ? 4096 : undefined);
    try {
      const res = await doFetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${options.apiKey}` },
        body: JSON.stringify({
          model: options.model,
          messages: [
            { role: 'system', content: json ? withSchemaNote(o.system, o.schema) : o.system },
            { role: 'user', content: o.user },
          ],
          ...(json ? { response_format: { type: 'json_object' } } : {}),
          ...(supportsReasoningEffort(options.baseUrl, options.model)
            ? { reasoning_effort: o.effort ?? 'low' }
            : {}),
          ...(maxCompletionTokens ? { max_completion_tokens: maxCompletionTokens } : {}),
        }),
      });
      if (!res.ok) {
        throw (
          (await accountRefusal(res)) ?? new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`)
        );
      }
      const body = (await res.json()) as ChatResponse;
      const content = body.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
      }
      const usage = {
        input: body.usage?.prompt_tokens ?? 0,
        output: body.usage?.completion_tokens ?? 0,
      };
      const model = body.model || options.model;
      logAiUsage('aixing', model, usage, startedAt);
      return { value: content, model, usage };
    } catch (error) {
      if (error instanceof CeoAiError) throw error;
      const aborted = (error as Error)?.name === 'AbortError';
      throw new CeoAiError(
        aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE',
        aborted ? '' : 'network',
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async json(o) {
      const r = await call(o, true);
      return { ...r, value: parseJsonReply(r.value) };
    },
    text: (o) => call(o, false),
  };
}

/**
 * Tries the clients in order inside one overall budget. A timeout ends the chain at once (the caller then
 * falls back to rules); a quick failure hands the rest of the budget to the next client.
 */
export function createChainedAiClient(clients: readonly CeoAiClient[]): CeoAiClient {
  async function run<T>(
    o: AiCallOptions,
    pick: (c: CeoAiClient, o: AiCallOptions) => Promise<AiResult<T>>,
  ) {
    const deadline = Date.now() + o.timeoutMs;
    let last: unknown = new CeoAiError('CEO_AI_UNAVAILABLE', 'no provider');
    let refused: unknown;
    for (const client of clients) {
      const left = deadline - Date.now();
      if (left < 1500) break;
      try {
        const result = await pick(client, { ...o, timeoutMs: left });
        return refused ? { ...result, afterRefusal: true as const } : result;
      } catch (error) {
        last = error;
        if (isQuota(error)) refused = error;
        if (error instanceof CeoAiError && error.code === 'CEO_AI_TIMEOUT') break;
      }
    }
    // Một nhà cung cấp từ chối vì tài khoản thì nói đúng điều đó, dù nhà cung cấp sau chỉ báo "không dùng được".
    throw refused ?? last;
  }
  return {
    json: (o) => run(o, (c, opts) => c.json(opts)),
    text: (o) => run(o, (c, opts) => c.text(opts)),
  };
}

/**
 * Express wiring: the AIXING / CEO_OS_* OpenAI-compatible provider when its secrets are set, else no model
 * (every path then answers from rules). `CEO_OS_ADVISOR=demo` forces rules.
 */
export function createCeoAiClientFromEnv(
  env: Record<string, string | undefined>,
): CeoAiClient | undefined {
  if (env.CEO_OS_ADVISOR === 'demo') return undefined;
  const baseUrl = env.AIXING_BASE_URL || env.CEO_OS_BASE_URL;
  const apiKey = env.AIXING_API_KEY || env.CEO_OS_API_KEY;
  if (!baseUrl || !apiKey) return undefined;
  return createOpenAiCompatibleClient({
    baseUrl,
    apiKey,
    model: env.CEO_OS_MODEL || 'gpt-6.2-astra',
  });
}
