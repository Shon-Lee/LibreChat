import { MemoryStore } from 'express-rate-limit';
import type { StrategyRecord } from 'librechat-data-provider';
import type { WebsiteServiceDependencies } from './websiteService';
import type { WebsiteResult } from './website';
import { createWebsiteService, assembleWebsiteService, websiteBudgets } from './websiteService';

const budgets = websiteBudgets({});
const company: StrategyRecord<'company'> = {
  id: 'b'.repeat(24),
  companyId: 'b'.repeat(24),
  ownerId: 'a'.repeat(24),
  createdAt: '2026-10-27T00:00:00.000Z',
  updatedAt: '2026-10-27T00:00:00.000Z',
  name: 'Company',
  industry: null,
  region: null,
  websiteUrl: 'https://example.com',
  ownerDescription: 'Owner fallback',
  ownerSaidAt: '2026-10-27T00:00:00.000Z',
  websiteText: '',
  websiteFetch: 'pending',
  activeAt: '2026-10-27T00:00:00.000Z',
  profileSummary: null,
};
const success: WebsiteResult = {
  ok: true,
  value: {
    url: 'https://example.com/final',
    title: 'Title',
    text: 'Untrusted company evidence',
    accessedAt: '2026-10-27T00:00:01.000Z',
  },
};
function fixture() {
  const db = {
    saveStrategyWebsite: jest.fn(
      async (..._args: Parameters<WebsiteServiceDependencies['db']['saveStrategyWebsite']>) => null,
    ),
  };
  const read = jest.fn(
    async (_url: string, _signal?: AbortSignal): Promise<WebsiteResult> => success,
  );
  const consume = jest.fn(async (_key: string) => true);
  const logError = jest.fn();
  const deps = { db, read, consume, logError, budgets };
  return { ...deps, deps, service: createWebsiteService(deps) };
}

describe('website background admission and results', () => {
  it('saves one Source with bounded snippet and ready evidence under the exact tenant/owner/company scope', async () => {
    const f = fixture();
    await f.service.start({ ...company, tenantId: 'tenant-a' });
    expect(f.consume).toHaveBeenCalledWith(JSON.stringify(['tenant-a', company.ownerId]));
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledTimes(1);
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledWith(
      { companyId: company.id, ownerId: company.ownerId, tenantId: 'tenant-a' },
      company.websiteUrl,
      {
        status: 'ready',
        text: success.ok && success.value.text,
        source: {
          url: 'https://example.com/final',
          title: 'Title',
          accessedAt: '2026-10-27T00:00:01.000Z',
          snippet: 'Untrusted company evidence',
        },
      },
    );
    expect(company.ownerDescription).toBe('Owner fallback');
  });

  it.each([
    'SOCIAL_LINK',
    'DNS',
    'TIMEOUT',
    'TOO_LARGE',
    'BLOCKED_ADDRESS',
    'BAD_TYPE',
    'HTTP_ERROR',
    'REDIRECT_LIMIT',
  ] as const)('persists safe failure %s without losing the company', async (code) => {
    const f = fixture();
    f.read.mockResolvedValueOnce({ ok: false, error: { code } });
    await f.service.start(company);
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledWith(
      { ownerId: company.ownerId, companyId: company.id },
      company.websiteUrl,
      { status: 'failed', code },
    );
  });

  it('consumes the owner bucket before HTTP, records RATE_LIMITED, and releases the slot', async () => {
    const f = fixture();
    f.consume.mockResolvedValueOnce(false);
    await f.service.start(company);
    expect(f.read).not.toHaveBeenCalled();
    expect(f.db.saveStrategyWebsite).toHaveBeenLastCalledWith(
      expect.any(Object),
      company.websiteUrl,
      { status: 'failed', code: 'RATE_LIMITED' },
    );
    await f.service.start(company);
    expect(f.read).toHaveBeenCalledTimes(1);
  });

  it('queues other owners in FIFO order instead of persisting terminal BUSY', async () => {
    const f = fixture();
    let finish: (value: WebsiteResult) => void = () => {};
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const service = createWebsiteService({ ...f.deps, budgets: { ...budgets, concurrency: 1 } });
    const first = service.start(company);
    await Promise.resolve();
    const second = service.start({ ...company, ownerId: 'other', id: 'c'.repeat(24) });
    const third = service.start({ ...company, ownerId: 'third', id: 'd'.repeat(24) });
    expect(f.read).toHaveBeenCalledTimes(1);
    expect(f.db.saveStrategyWebsite).not.toHaveBeenCalled();
    finish(success);
    await Promise.all([first, second, third]);
    expect(f.db.saveStrategyWebsite.mock.calls.map(([scope]) => scope.ownerId)).toEqual([
      company.ownerId,
      'other',
      'third',
    ]);
  });

  it('aborts a replaced URL and releases its slot even when the old reader never settles', async () => {
    const f = fixture();
    let finish: (value: WebsiteResult) => void = () => {};
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const service = createWebsiteService({ ...f.deps, budgets: { ...budgets, concurrency: 1 } });
    const first = service.start(company);
    await Promise.resolve();
    const signal = f.read.mock.calls[0][1];
    await service.start({ ...company, websiteUrl: 'https://new.example' });
    expect(signal?.aborted).toBe(true);
    expect(f.read).toHaveBeenCalledTimes(2);
    finish(success);
    await first;
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledTimes(1);
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledWith(
      expect.any(Object),
      'https://new.example',
      expect.objectContaining({ status: 'ready' }),
    );
  });

  it('ignores companies without a URL', async () => {
    const f = fixture();
    await f.service.start({ ...company, websiteUrl: undefined });
    expect(f.consume).not.toHaveBeenCalled();
    expect(f.read).not.toHaveBeenCalled();
  });

  it('marks social links SOCIAL_LINK before rate or concurrency admission', async () => {
    const f = fixture();
    f.consume.mockResolvedValue(false);
    await f.service.start({ ...company, websiteUrl: 'https://www.facebook.com/example' });
    expect(f.consume).not.toHaveBeenCalled();
    expect(f.read).not.toHaveBeenCalled();
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledWith(
      expect.any(Object),
      'https://www.facebook.com/example',
      { status: 'failed', code: 'SOCIAL_LINK' },
    );
  });

  it('contains operational errors and logs only scoped identity', async () => {
    const f = fixture();
    f.read.mockRejectedValueOnce(new Error('secret token in upstream diagnostic'));
    await expect(f.service.start(company)).resolves.toBeUndefined();
    expect(f.logError).toHaveBeenCalledWith({
      ownerId: company.ownerId,
      companyId: company.id,
      code: 'INTERNAL',
    });
    expect(f.db.saveStrategyWebsite).toHaveBeenLastCalledWith(
      expect.any(Object),
      company.websiteUrl,
      { status: 'failed', code: 'INTERNAL' },
    );
    expect(JSON.stringify(f.logError.mock.calls)).not.toContain('secret');
    f.db.saveStrategyWebsite.mockRejectedValue(new Error('secret DB error'));
    await expect(f.service.start(company)).resolves.toBeUndefined();
  });

  it('fails closed when the rate store is unavailable', async () => {
    const f = fixture();
    f.consume.mockRejectedValueOnce(new Error('secret store error'));
    await f.service.start(company);
    expect(f.read).not.toHaveBeenCalled();
    expect(f.db.saveStrategyWebsite).toHaveBeenLastCalledWith(
      expect.any(Object),
      company.websiteUrl,
      { status: 'failed', code: 'INTERNAL' },
    );
  });

  it('initializes an injected standard rate store at assembly and validates config before use', () => {
    const f = fixture();
    const store = new MemoryStore();
    const init = jest.spyOn(store, 'init');
    assembleWebsiteService({ db: f.db, env: {}, store, logError: f.logError });
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ windowMs: 60000, limit: 5 }));
    store.shutdown();
    expect(() =>
      assembleWebsiteService({
        db: f.db,
        env: { STRATEGY_FETCH_CONCURRENCY: '0' },
        logError: f.logError,
      }),
    ).toThrow('Invalid STRATEGY_FETCH_CONCURRENCY');
  });
});

describe('website assembly budgets', () => {
  it('caps concurrency below the configured threadpool size', () => {
    expect(websiteBudgets({ UV_THREADPOOL_SIZE: '2' }).concurrency).toBe(1);
    expect(() => websiteBudgets({ UV_THREADPOOL_SIZE: '1' })).toThrow('Invalid UV_THREADPOOL_SIZE');
    expect(() => websiteBudgets({ STRATEGY_FETCH_CONCURRENCY: '4' })).toThrow(
      'Invalid STRATEGY_FETCH_CONCURRENCY',
    );
  });
  it('uses the specified defaults and accepts stricter budgets', () => {
    expect(budgets).toEqual({
      timeoutMs: 8000,
      maxBytes: 1000000,
      maxRedirects: 3,
      concurrency: 2,
      ratePerMinute: 5,
    });
    expect(
      websiteBudgets({
        STRATEGY_FETCH_TIMEOUT_MS: '4000',
        STRATEGY_FETCH_MAX_BYTES: '1000',
        STRATEGY_FETCH_MAX_REDIRECTS: '0',
        STRATEGY_FETCH_CONCURRENCY: '1',
        STRATEGY_FETCH_RATE_PER_MINUTE: '2',
      }),
    ).toEqual({
      timeoutMs: 4000,
      maxBytes: 1000,
      maxRedirects: 0,
      concurrency: 1,
      ratePerMinute: 2,
    });
  });
  it.each([
    ['STRATEGY_FETCH_TIMEOUT_MS', '8001'],
    ['STRATEGY_FETCH_MAX_BYTES', '1000001'],
    ['STRATEGY_FETCH_MAX_REDIRECTS', '4'],
    ['STRATEGY_FETCH_CONCURRENCY', '33'],
    ['STRATEGY_FETCH_RATE_PER_MINUTE', '101'],
    ['STRATEGY_FETCH_MAX_BYTES', 'Infinity'],
    ['STRATEGY_FETCH_TIMEOUT_MS', '-1'],
    ['STRATEGY_FETCH_CONCURRENCY', '1.5'],
    ['STRATEGY_FETCH_RATE_PER_MINUTE', 'abc'],
    ['STRATEGY_FETCH_RATE_PER_MINUTE', '0'],
  ])('rejects invalid %s=%s at assembly', (name, value) => {
    expect(() => websiteBudgets({ [name]: value })).toThrow(`Invalid ${name}`);
  });
});

describe('website scheduling fairness and lifecycle', () => {
  const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  it('runs only one job per tenant+owner while allowing another owner to use the free slot', async () => {
    const f = fixture();
    const finish: ((result: WebsiteResult) => void)[] = [];
    f.read.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
    const first = f.service.start(company);
    const waiting = f.service.start({ ...company, id: 'second' });
    const other = f.service.start({ ...company, ownerId: 'other' });
    await flush();
    expect(f.read).toHaveBeenCalledTimes(2);
    expect(f.consume.mock.calls.map(([key]) => key)).toEqual([
      JSON.stringify(['', company.ownerId]),
      JSON.stringify(['', 'other']),
    ]);
    finish[0](success);
    await flush();
    expect(f.read).toHaveBeenCalledTimes(3);
    finish[1](success);
    finish[2](success);
    await Promise.all([first, waiting, other]);
  });

  it('treats same-URL refresh during a fetch as a no-op', async () => {
    const f = fixture();
    let finish: (result: WebsiteResult) => void = () => {};
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = f.service.start(company);
    await flush();
    await f.service.start(company);
    expect(f.consume).toHaveBeenCalledTimes(1);
    expect(f.read).toHaveBeenCalledTimes(1);
    expect(f.read.mock.calls[0][1]?.aborted).toBe(false);
    expect(f.db.saveStrategyWebsite).not.toHaveBeenCalled();
    finish(success);
    await first;
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledTimes(1);
  });

  it('replaces queued URLs and cancels a running URL when it is removed', async () => {
    const f = fixture();
    let finish: (result: WebsiteResult) => void = () => {};
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const service = createWebsiteService({ ...f.deps, budgets: { ...budgets, concurrency: 1 } });
    const first = service.start(company);
    const old = service.start({ ...company, id: 'queued' });
    const replacement = service.start({
      ...company,
      id: 'queued',
      websiteUrl: 'https://new.example',
    });
    await old;
    await flush();
    await service.start({ ...company, websiteUrl: undefined });
    await Promise.all([first, replacement]);
    expect(f.read.mock.calls[0][1]?.aborted).toBe(true);
    expect(f.read.mock.calls.map(([url]) => url)).toEqual([
      company.websiteUrl,
      'https://new.example',
    ]);
    finish(success);
    await flush();
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledTimes(1);
  });

  it('bounds the FIFO at twenty entries and leaves overflow pending without terminal BUSY', async () => {
    const f = fixture();
    let finish: (result: WebsiteResult) => void = () => {};
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const service = createWebsiteService({ ...f.deps, budgets: { ...budgets, concurrency: 1 } });
    const first = service.start(company);
    const waiting = Array.from({ length: 20 }, (_, index) =>
      service.start({ ...company, id: `c${index}`, ownerId: `owner${index}` }),
    );
    await service.start({ ...company, ownerId: 'overflow' });
    await flush();
    expect(f.read).toHaveBeenCalledTimes(1);
    expect(f.db.saveStrategyWebsite).not.toHaveBeenCalled();
    expect(f.logError).toHaveBeenCalledWith(expect.objectContaining({ code: 'QUEUE_FULL' }));
    finish(success);
    await Promise.all([first, ...waiting]);
    expect(f.read).toHaveBeenCalledTimes(21);
  });

  it('keeps tenants distinct even when owner identifiers match', async () => {
    const f = fixture();
    let finish: (result: WebsiteResult) => void = () => {};
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = f.service.start({ ...company, tenantId: 'one' });
    await f.service.start({ ...company, tenantId: 'two' });
    expect(f.read).toHaveBeenCalledTimes(2);
    finish(success);
    await first;
  });

  it('releases admission while a cancelled rate-store call is still outstanding', async () => {
    const f = fixture();
    let consume: (allowed: boolean) => void = () => {};
    f.consume.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          consume = resolve;
        }),
    );
    const service = createWebsiteService({ ...f.deps, budgets: { ...budgets, concurrency: 1 } });
    const first = service.start(company);
    await service.start({ ...company, websiteUrl: 'https://new.example' });
    await first;
    expect(f.read.mock.calls.map(([url]) => url)).toEqual(['https://new.example']);
    consume(true);
    await flush();
    expect(f.read).toHaveBeenCalledTimes(1);
  });

  it('removes control and bidi characters from stored title and snippet', async () => {
    const f = fixture();
    f.read.mockResolvedValueOnce({
      ok: true,
      value: {
        url: 'https://example.com',
        title: 'Title\u202e',
        text: 'Text\u0000\u2066',
        accessedAt: '2026-10-27T00:00:00Z',
      },
    });
    await f.service.start(company);
    expect(f.db.saveStrategyWebsite).toHaveBeenCalledWith(
      expect.any(Object),
      company.websiteUrl,
      expect.objectContaining({
        source: expect.objectContaining({ title: 'Title', snippet: 'Text' }),
      }),
    );
  });
});
