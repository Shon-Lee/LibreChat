import {
  createChainedAiClient,
  createOpenAiCompatibleClient,
  CeoAiError,
  logAiUsage,
  parseJsonReply,
} from '../vendor/ceo/ai';
import type { AiCallOptions, AiResult, CeoAiClient, CeoSiteCache } from '../vendor/ceo/ai';

export const DEFAULT_PRIMARY_MODEL = 'gpt-6.2-astra';
export const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const SITE_CACHE_TTL_MS = 7 * 24 * 3_600_000;

interface WorkersResult {
  response?: unknown;
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Workers AI behind the same interface; the fallback when the primary provider is down or not configured. */
export function createWorkersAiClient(env: Env, model: string): CeoAiClient {
  async function call(o: AiCallOptions, json: boolean): Promise<AiResult<string>> {
    const options: Record<string, unknown> = {
      messages: [
        { role: 'system', content: o.system },
        { role: 'user', content: o.user },
      ],
      temperature: 0.2,
      max_tokens: o.maxTokens ?? 1500,
    };
    if (json && o.schema) options.response_format = { type: 'json_schema', json_schema: o.schema };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    try {
      const result = (await Promise.race([
        env.AI.run(model as keyof AiModels, options as never),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new CeoAiError('CEO_AI_TIMEOUT')), o.timeoutMs);
        }),
      ])) as WorkersResult;
      const raw = result.response ?? result.choices?.[0]?.message?.content;
      // With a JSON schema Workers AI may hand back an already parsed object.
      const content = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
      if (!content || content === '""') throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
      const usage = {
        input: result.usage?.prompt_tokens ?? 0,
        output: result.usage?.completion_tokens ?? 0,
      };
      logAiUsage('workers-ai', model, usage, startedAt);
      return { value: content, model, usage };
    } catch (error) {
      if (error instanceof CeoAiError) throw error;
      throw new CeoAiError('CEO_AI_UNAVAILABLE', String((error as Error)?.message).slice(0, 120));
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

/** AIXING first (owner's choice), Workers AI second; `CEO_OS_ADVISOR=demo` means no model at all. */
export function createEdgeAiClient(env: Env): CeoAiClient | undefined {
  if (env.CEO_OS_ADVISOR === 'demo') return undefined;
  const clients: CeoAiClient[] = [];
  const hasCeoProvider = Boolean(env.CEO_OS_BASE_URL && env.CEO_OS_API_KEY);
  const baseUrl = hasCeoProvider ? env.CEO_OS_BASE_URL : env.AIXING_BASE_URL || env.CEO_OS_BASE_URL;
  const apiKey = hasCeoProvider ? env.CEO_OS_API_KEY : env.AIXING_API_KEY || env.CEO_OS_API_KEY;
  if (baseUrl && apiKey) {
    clients.push(
      createOpenAiCompatibleClient({
        baseUrl,
        apiKey,
        model: env.CEO_OS_MODEL || DEFAULT_PRIMARY_MODEL,
      }),
    );
  }
  if (env.AI)
    clients.push(createWorkersAiClient(env, env.CEO_OS_WORKERS_AI_MODEL || DEFAULT_WORKERS_MODEL));
  return clients.length ? createChainedAiClient(clients) : undefined;
}

/** Per-host website readings in D1, valid for 7 days. */
export function createD1SiteCache(db: D1Database, now = Date.now): CeoSiteCache {
  return {
    async get(host) {
      const row = await db
        .prepare('SELECT payload, fetched_at FROM site_cache WHERE host = ?')
        .bind(host)
        .first<{ payload: string; fetched_at: number }>();
      if (!row || now() - row.fetched_at > SITE_CACHE_TTL_MS) return null;
      try {
        return JSON.parse(row.payload);
      } catch {
        return null;
      }
    },
    async put(host, value) {
      const ts = now();
      await db
        .prepare(
          'INSERT INTO site_cache (host, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT(host) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at',
        )
        .bind(host, JSON.stringify(value), ts)
        .run();
      await db
        .prepare('DELETE FROM site_cache WHERE fetched_at < ?')
        .bind(ts - SITE_CACHE_TTL_MS)
        .run();
    },
  };
}
