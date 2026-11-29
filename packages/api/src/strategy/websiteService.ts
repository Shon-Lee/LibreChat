import { MemoryStore, rateLimit } from 'express-rate-limit';
import type { StrategyRecord, StrategyScope } from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import type { Store } from 'express-rate-limit';
import type { WebsiteBudgets, WebsiteResult } from './website';
import { createWebsiteReader, websiteDefaults, websiteTargetCode } from './website';

export function websiteBudgets(env: Record<string, string | undefined>): WebsiteBudgets {
  const integer = (name: string, fallback: number, min: number, max: number) => {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    if (
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(Number(raw)) ||
      Number(raw) < min ||
      Number(raw) > max
    ) {
      throw new Error(`Invalid ${name}`);
    }
    return Number(raw);
  };
  const poolSize = Number(env.UV_THREADPOOL_SIZE ?? 4);
  if (!Number.isSafeInteger(poolSize) || poolSize < 2) {
    throw new Error('Invalid UV_THREADPOOL_SIZE');
  }
  const maxConcurrency = Math.min(3, poolSize - 1);
  return {
    timeoutMs: integer('STRATEGY_FETCH_TIMEOUT_MS', 8000, 1, 8000),
    maxBytes: integer('STRATEGY_FETCH_MAX_BYTES', 1000000, 1, 1000000),
    maxRedirects: integer('STRATEGY_FETCH_MAX_REDIRECTS', 3, 0, 3),
    concurrency: integer(
      'STRATEGY_FETCH_CONCURRENCY',
      Math.min(2, maxConcurrency),
      1,
      maxConcurrency,
    ),
    ratePerMinute: integer('STRATEGY_FETCH_RATE_PER_MINUTE', 5, 1, 100),
  };
}

export interface WebsiteService {
  start: (company: StrategyRecord<'company'>) => Promise<void>;
}

export interface WebsiteServiceDependencies {
  db: Pick<StrategyMethods, 'saveStrategyWebsite'>;
  read: (url: string, signal?: AbortSignal) => Promise<WebsiteResult>;
  budgets: WebsiteBudgets;
  consume: (key: string) => Promise<boolean>;
  logError: (scope: StrategyScope & { code?: string }) => void;
}

export function createWebsiteService(deps: WebsiteServiceDependencies): WebsiteService {
  type Job = {
    key: string;
    owner: string;
    url: string;
    scope: StrategyScope;
    controller: AbortController;
    done: () => void;
  };
  const jobs = new Map<string, Job>();
  const active = new Set<Job>();
  const owners = new Set<string>();
  const queue: Job[] = [];
  // Security ceilings, independent of injected/configured budgets: three workers,
  // twenty queued jobs, and at most one waiting job per tenant+owner.
  const concurrency = Math.min(3, deps.budgets.concurrency);
  const log = (job: Job, code: string) => deps.logError({ ...job.scope, code });
  const execute = async (job: Job) => {
    const { scope, url, controller } = job;
    const fail = (code: string) =>
      deps.db.saveStrategyWebsite(scope, url, { status: 'failed', code });
    try {
      if (!(await deps.consume(job.owner))) {
        if (!controller.signal.aborted) await fail('RATE_LIMITED');
        return;
      }
      if (controller.signal.aborted) return;
      const result = await deps.read(url, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) {
        log(job, result.error.code);
        await fail(result.error.code);
        return;
      }
      const { value } = result;
      const safe = (text: string) =>
        text.replace(/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '');
      await deps.db.saveStrategyWebsite(scope, url, {
        status: 'ready',
        text: value.text,
        source: {
          url: value.url,
          title: safe(value.title),
          accessedAt: value.accessedAt,
          snippet: safe(value.text.slice(0, 4000)),
        },
      });
    } catch {
      if (controller.signal.aborted) return;
      log(job, 'INTERNAL');
      try {
        await fail('INTERNAL');
      } catch {
        log(job, 'PERSIST_FAILED');
      }
    }
  };
  const drain = () => {
    while (active.size < concurrency) {
      // Skip an occupied owner so their waiting company cannot block other owners.
      const index = queue.findIndex((job) => !owners.has(job.owner));
      if (index < 0) return;
      const job = queue.splice(index, 1)[0];
      active.add(job);
      owners.add(job.owner);
      let abort: () => void = () => {};
      const cancelled = new Promise<void>((resolve) => {
        abort = resolve;
        job.controller.signal.addEventListener('abort', abort, { once: true });
      });
      // The production reader tears down DNS, sockets and its worker on this signal.
      // Race also releases admission when an injected reader ignores cancellation.
      void Promise.race([execute(job), cancelled]).finally(() => {
        job.controller.signal.removeEventListener('abort', abort);
        active.delete(job);
        owners.delete(job.owner);
        if (jobs.get(job.key) === job) jobs.delete(job.key);
        job.done();
        drain();
      });
    }
  };
  return {
    start: async (company) => {
      const scope: StrategyScope = {
        ownerId: company.ownerId,
        companyId: company.id,
        ...(company.tenantId ? { tenantId: company.tenantId } : {}),
      };
      const url = company.websiteUrl;
      const key = JSON.stringify([scope.tenantId ?? '', scope.ownerId, scope.companyId]);
      const previous = jobs.get(key);
      if (previous?.url === url) return;
      if (previous) {
        previous.controller.abort();
        const index = queue.indexOf(previous);
        if (index >= 0) {
          queue.splice(index, 1);
          previous.done();
        }
        jobs.delete(key);
      }
      if (!url) return;
      const targetCode = websiteTargetCode(url);
      if (targetCode) {
        try {
          await deps.db.saveStrategyWebsite(scope, url, { status: 'failed', code: targetCode });
        } catch {
          deps.logError({ ...scope, code: 'PERSIST_FAILED' });
        }
        return;
      }
      const owner = JSON.stringify([scope.tenantId ?? '', scope.ownerId]);
      if (queue.length >= 20 || queue.some((job) => job.owner === owner)) {
        // Keep persisted pending on overflow; an explicit refresh can retry admission.
        deps.logError({ ...scope, code: 'QUEUE_FULL' });
        return;
      }
      await new Promise<void>((done) => {
        const job: Job = { key, owner, url, scope, controller: new AbortController(), done };
        jobs.set(key, job);
        queue.push(job);
        drain();
      });
    },
  };
}

/** Assembly validates env once and initializes the standard expiring limiter store. */
export function assembleWebsiteService({
  db,
  env,
  store = new MemoryStore(),
  logError,
}: {
  db: Pick<StrategyMethods, 'saveStrategyWebsite'>;
  env: Record<string, string | undefined>;
  store?: Store;
  logError: WebsiteServiceDependencies['logError'];
}): WebsiteService {
  const budgets = websiteBudgets(env);
  // rateLimit supplies the Store's full normalized Options and validation contract.
  // Keep initialization through that public API; the returned middleware is never mounted.
  rateLimit({ store, windowMs: 60000, limit: budgets.ratePerMinute });
  return createWebsiteService({
    db,
    budgets,
    logError,
    read: createWebsiteReader(websiteDefaults(budgets)),
    consume: async (key) => (await store.increment(key)).totalHits <= budgets.ratePerMinute,
  });
}
