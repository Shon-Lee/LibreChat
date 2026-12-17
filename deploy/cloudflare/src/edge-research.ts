import {
  createFreeWebResearchClient,
  createResearchClientFromEnv,
  researchTuningFromEnv,
} from '../vendor/ceo/research';
import type {
  ResearchClient,
  ResearchJob,
  ResearchStore,
  ResearchTuning,
} from '../vendor/ceo/research';
import { createWorkersAiClient, DEFAULT_WORKERS_MODEL } from './edge-ai';

const parseJob = (payload: string): ResearchJob | null => {
  try {
    return JSON.parse(payload) as ResearchJob;
  } catch {
    return null;
  }
};

/** Research jobs and the shared weekly/industry results in D1. */
export function createD1ResearchStore(db: D1Database, now: () => number = Date.now): ResearchStore {
  return {
    async saveJob(job) {
      await db
        .prepare(
          'INSERT INTO research_jobs (id, user_id, company_id, host, status, payload, lease_until, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
            'ON CONFLICT(id) DO UPDATE SET status = excluded.status, payload = excluded.payload, lease_until = excluded.lease_until, updated_at = excluded.updated_at',
        )
        .bind(
          job.id,
          job.userId,
          job.companyId,
          job.host,
          job.status,
          JSON.stringify(job),
          job.leaseUntil,
          job.updatedAt,
        )
        .run();
    },
    async getJob(scope, id) {
      const row = await db
        .prepare(
          'SELECT payload FROM research_jobs WHERE id = ? AND user_id = ? AND company_id = ?',
        )
        .bind(id, scope.userId, scope.companyId)
        .first<{ payload: string }>();
      return row ? parseJob(row.payload) : null;
    },
    async findActiveJob(scope, host, at) {
      const row = await db
        .prepare(
          "SELECT payload FROM research_jobs WHERE user_id = ? AND company_id = ? AND host = ? AND status = 'running' AND lease_until > ? ORDER BY updated_at DESC LIMIT 1",
        )
        .bind(scope.userId, scope.companyId, host, at)
        .first<{ payload: string }>();
      return row ? parseJob(row.payload) : null;
    },
    async findLatestJob(scope, host) {
      const row = await db
        .prepare(
          "SELECT payload FROM research_jobs WHERE user_id = ? AND company_id = ? AND host = ? AND status != 'running' ORDER BY updated_at DESC LIMIT 1",
        )
        .bind(scope.userId, scope.companyId, host)
        .first<{ payload: string }>();
      return row ? parseJob(row.payload) : null;
    },
    async listCompanyJobs(scope) {
      const rows = await db
        .prepare(
          'SELECT payload FROM research_jobs WHERE user_id = ? AND company_id = ? ORDER BY updated_at DESC LIMIT 5',
        )
        .bind(scope.userId, scope.companyId)
        .all<{ payload: string }>();
      return (rows.results ?? [])
        .map((r) => parseJob(r.payload))
        .filter((j): j is ResearchJob => j !== null);
    },
    async claimJob(scope, id, expectedLeaseUntil, leaseUntil) {
      const result = await db
        .prepare(
          "UPDATE research_jobs SET lease_until = ?, updated_at = ? WHERE id = ? AND user_id = ? AND company_id = ? AND status = 'running' AND lease_until = ?",
        )
        .bind(leaseUntil, now(), id, scope.userId, scope.companyId, expectedLeaseUntil)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },
    async getCache(key, maxAgeMs) {
      const row = await db
        .prepare('SELECT payload, fetched_at FROM research_cache WHERE key = ?')
        .bind(key)
        .first<{ payload: string; fetched_at: number }>();
      if (!row || now() - row.fetched_at > maxAgeMs) return null;
      try {
        return JSON.parse(row.payload);
      } catch {
        return null;
      }
    },
    async putCache(key, items) {
      const ts = now();
      await db
        .prepare(
          'INSERT INTO research_cache (key, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at',
        )
        .bind(key, JSON.stringify(items), ts)
        .run();
      // Keep D1 bounded by sweeping entries older than 30 days on write.
      await db
        .prepare('DELETE FROM research_cache WHERE fetched_at < ?')
        .bind(ts - 30 * 24 * 3_600_000)
        .run();
    },
  };
}

export const createEdgeResearchClient = (env: Env): ResearchClient | undefined => {
  const raw = env as unknown as Record<string, string | undefined>;
  if ((raw.CEO_OS_RESEARCH_MODE ?? '').trim().toLowerCase() === 'free') {
    const baseUrl = raw.CEO_OS_BASE_URL || raw.AIXING_BASE_URL;
    const apiKey = raw.CEO_OS_API_KEY || raw.AIXING_API_KEY;
    if (!baseUrl || !apiKey) return undefined;
    return createFreeWebResearchClient({
      baseUrl,
      apiKey,
      model: raw.CEO_OS_MODEL || 'deepseek/deepseek-v4.1-flash-1214',
      fallbackAi: env.AI
        ? createWorkersAiClient(env, env.CEO_OS_WORKERS_AI_MODEL || DEFAULT_WORKERS_MODEL)
        : undefined,
    });
  }
  return createResearchClientFromEnv(raw);
};

export const createEdgeResearchTuning = (env: Env): ResearchTuning =>
  researchTuningFromEnv(env as unknown as Record<string, string | undefined>);

/**
 * In free-search mode every cited URL already comes straight from live RSS/Wikipedia/company pages,
 * so skipping post-pass URL probing and PDF page re-fetching keeps the whole 87-item job well inside
 * Cloudflare Workers' 50-subrequest budget so synthesis never fails.
 */
export const createEdgeResearchOverrides = (
  env: Env,
): { verifyUrl?: undefined; readPages?: undefined } =>
  (env.CEO_OS_RESEARCH_MODE ?? '').trim().toLowerCase() === 'free'
    ? { verifyUrl: undefined, readPages: undefined }
    : {};
