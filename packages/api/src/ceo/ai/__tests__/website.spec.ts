import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../types';
import { SITE_READING_VERSION, readWebsite } from '../website';
import { findSubpages } from '../html';
import { CeoAiError } from '../types';
import { fetchPage } from '../fetch';

const HOME = `<html><head><title>TVP Food - Bánh mì</title><meta name="description" content="TVP Food chuyên sản xuất bánh mì và bột mì cho tiệm bánh"></head>
<body><nav><a href="/gioi-thieu">Giới thiệu</a><a href="/san-pham">Sản phẩm</a><a href="/tin-tuc">Tin tức</a></nav>
<p>Nhà máy tại Bình Dương, hơn 130+ nhân viên.</p></body></html>`;

const html = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html', ...headers } });

const pageFetch = (pages: Record<string, Response | (() => Response)>): typeof fetch =>
  (async (input: RequestInfo | URL) => {
    const hit = pages[String(input)];
    if (!hit) return new Response('', { status: 404, headers: { 'content-type': 'text/html' } });
    return typeof hit === 'function' ? hit() : hit.clone();
  }) as typeof fetch;

const never = async () => null;
const deadline = () => Date.now() + 5000;

describe('fetchPage', () => {
  it('follows redirects by hand and checks every hop', async () => {
    const seen: string[] = [];
    const fetchImpl = pageFetch({
      'http://a.vn/': new Response(null, { status: 301, headers: { location: 'https://a.vn/' } }),
      'https://a.vn/': new Response(null, { status: 302, headers: { location: '/home' } }),
      'https://a.vn/home': html('<p>xin chào</p>'),
    });
    const got = await fetchPage('http://a.vn/', {
      fetchImpl,
      blockedHost: async (u) => (seen.push(u), null),
      deadline: deadline(),
    });
    expect(got).toEqual({ ok: true, url: 'https://a.vn/home', html: '<p>xin chào</p>' });
    expect(seen).toEqual(['http://a.vn/', 'https://a.vn/', 'https://a.vn/home']);
  });

  it('blocks a redirect that lands on an internal host and never requests it', async () => {
    const requested: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      requested.push(String(input));
      return new Response(null, { status: 302, headers: { location: 'http://10.0.0.5/admin' } });
    }) as typeof fetch;
    const got = await fetchPage('https://a.vn/', {
      fetchImpl,
      blockedHost: async (u) => (u.includes('10.0.0.5') ? '10.0.0.5' : null),
      deadline: deadline(),
    });
    expect(got).toEqual({ ok: false, reason: 'blocked' });
    expect(requested).toEqual(['https://a.vn/']);
  });

  it('refuses credentials, odd ports and a redirect loop', async () => {
    const base = { fetchImpl: pageFetch({}), blockedHost: never, deadline: deadline() };
    expect(await fetchPage('https://user:pw@a.vn/', base)).toEqual({
      ok: false,
      reason: 'blocked',
    });
    expect(await fetchPage('https://a.vn:8080/', base)).toEqual({ ok: false, reason: 'blocked' });
    const loop = pageFetch({
      'https://a.vn/': new Response(null, { status: 302, headers: { location: '/' } }),
    });
    expect(await fetchPage('https://a.vn/', { ...base, fetchImpl: loop })).toEqual({
      ok: false,
      reason: 'unreachable',
    });
  });
});

describe('findSubpages', () => {
  it('picks an about page and a products page on the same host', () => {
    const links = findSubpages(
      `${HOME}<a href="https://other.vn/gioi-thieu">x</a><a href="/lien-he">Liên hệ</a>`,
      'https://tvp.vn/',
    );
    expect(links).toEqual(['https://tvp.vn/gioi-thieu', 'https://tvp.vn/san-pham']);
  });
});

const rules = (h: string) => ({ ...aop.inferIntakeFromWebsiteHtml('tvp.vn', h) });
const fetchImpl = pageFetch({
  'https://tvp.vn/': html(HOME),
  'https://tvp.vn/gioi-thieu': html('<p>Khách hàng chính là các tiệm bánh mì.</p>'),
  'https://tvp.vn/san-pham': html('<p>Bánh mì que, bột mì đa dụng.</p>'),
});
const base = {
  url: 'https://tvp.vn/',
  host: 'www.tvp.vn',
  input: 'tvp.vn',
  fetchImpl,
  blockedHost: never,
  rules,
};

const answer = {
  name: 'TVP Food',
  sectorId: 'food_processing',
  archetype: 'manufacturing_b2b',
  industry: 'sản xuất bánh mì và bột mì',
  products: ['bánh mì que', 'bột mì đa dụng'],
  channels: null,
  customers: 'các tiệm bánh mì',
  location: 'Bình Dương',
  scaleHints: [{ kind: 'staff', value: 130, floor: false, quote: '130+ nhân viên' }],
  evidence: [
    { field: 'name', quote: 'TVP Food' },
    { field: 'sectorId', quote: 'chuyên sản xuất bánh mì và bột mì' },
    { field: 'archetype', quote: 'Nhà máy tại Bình Dương' },
    { field: 'industry', quote: 'chuyên sản xuất bánh mì và bột mì' },
    { field: 'products', quote: 'Bánh mì que, bột mì đa dụng' },
    { field: 'customers', quote: 'các tiệm bánh mì' },
    { field: 'location', quote: 'Bình Dương' },
  ],
};
const aiReturning = (value: unknown): CeoAiClient => ({
  json: async () => ({ value, model: 'test-model' }),
  text: async () => ({ value: '', model: 'test-model' }),
});

describe('readWebsite', () => {
  it('reads three pages and keeps only grounded fields', async () => {
    const bad = {
      ...answer,
      name: 'Vinamilk',
      evidence: [...answer.evidence, { field: 'channels', quote: 'bán qua đại lý khắp cả nước' }],
      channels: 'đại lý',
    };
    const out = await readWebsite({ ...base, ai: aiReturning(bad) });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.ai?.pagesRead).toHaveLength(3);
    expect(out.ai?.model).toBe('test-model');
    expect(out.profile.industry).toContain('bánh mì');
    expect(aop.detectSector(out.profile.industry.toLowerCase())?.id).toBe('food_processing');
    expect(out.profile.products).toBe('bánh mì que, bột mì đa dụng');
    expect(out.profile.name).not.toBe('Vinamilk');
    expect(out.facts.staff.value).toBe(130);
    expect(out.facts.staff.source).toContain('130+');
    expect(out.facts.revenue.value).toBeNull();
    expect(out.ai?.evidence.some((e) => e.field === 'channels')).toBe(false);
  });

  it('never takes a count of premises as the location, and records it in the channels', async () => {
    const home = `<html><head><title>Trung tâm Sao Mai</title></head><body><p>Trung tâm Sao Mai dạy thêm có 2 cơ sở tại Cầu Giấy, 15 giáo viên.</p></body></html>`;
    const pages = pageFetch({ 'https://saomai.vn/': html(home) });
    const read = {
      ...answer,
      name: 'Trung tâm Sao Mai',
      sectorId: null,
      archetype: 'service_education',
      industry: 'dạy thêm',
      products: [],
      customers: null,
      location: '2 cơ sở',
      channels: 'dạy trực tiếp tại cơ sở',
      scaleHints: [
        { kind: 'branches', value: 2, floor: false, quote: 'có 2 cơ sở tại Cầu Giấy' },
        { kind: 'staff', value: 15, floor: false, quote: '15 giáo viên' },
      ],
      evidence: [
        { field: 'name', quote: 'Trung tâm Sao Mai' },
        { field: 'industry', quote: 'Trung tâm Sao Mai dạy thêm' },
        { field: 'channels', quote: 'có 2 cơ sở tại Cầu Giấy' },
        { field: 'location', quote: '2 cơ sở' },
      ],
    };
    const out = await readWebsite({
      ...base,
      url: 'https://saomai.vn/',
      host: 'saomai.vn',
      input: 'saomai.vn',
      fetchImpl: pages,
      ai: aiReturning(read),
    });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.profile.location).not.toContain('cơ sở');
    expect(out.profile.channels).toContain('2 cơ sở');
    expect(out.facts.staff.value).toBe(15);
  });

  it.each([
    [
      'throws',
      {
        json: async () => {
          throw new CeoAiError('CEO_AI_TIMEOUT');
        },
        text: async () => ({ value: '', model: 'x' }),
      } as CeoAiClient,
    ],
    ['returns junk', aiReturning('not an object')],
    ['returns nothing grounded', aiReturning({ ...answer, evidence: [], scaleHints: [] })],
  ])('falls back to the rule-based reading when the model %s', async (_n, ai) => {
    const out = await readWebsite({ ...base, ai });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.ai?.model).toBe('rules');
    expect(out.profile.name).toContain('TVP Food');
  });

  it('reports blocked and unreachable hosts', async () => {
    expect(await readWebsite({ ...base, blockedHost: async () => 'x' })).toEqual({
      kind: 'blocked',
    });
    expect(await readWebsite({ ...base, fetchImpl: pageFetch({}) })).toEqual({
      kind: 'unreachable',
    });
  });

  it('serves the second visit from the cache without fetching', async () => {
    const store = new Map<string, unknown>();
    const siteCache = {
      get: async (h: string) => store.get(h) ?? null,
      put: async (h: string, v: unknown) => void store.set(h, v),
    };
    await readWebsite({ ...base, ai: aiReturning(answer), siteCache });
    expect([...store.keys()]).toEqual(['tvp.vn']);
    const second = await readWebsite({
      ...base,
      input: 'www.tvp.vn',
      fetchImpl: pageFetch({}),
      ai: aiReturning({}),
      siteCache,
    });
    if (second.kind !== 'ok') throw new Error('expected ok');
    expect(second.ai?.cached).toBe(true);
    expect(second.profile.sourceInput).toBe('www.tvp.vn');
  });

  it('reads the host again when the cached reading was made before the size signs were read', async () => {
    const store = new Map<string, unknown>();
    const siteCache = {
      get: async (h: string) => store.get(h) ?? null,
      put: async (h: string, v: unknown) => void store.set(h, v),
    };
    await readWebsite({ ...base, ai: aiReturning(answer), siteCache });
    const { readingVersion: _v, ...old } = store.get('tvp.vn') as Record<string, unknown>;
    store.set('tvp.vn', old);
    const again = await readWebsite({ ...base, ai: aiReturning(answer), siteCache });
    if (again.kind !== 'ok') throw new Error('expected ok');
    expect(again.ai?.cached).toBeUndefined();
    expect(store.get('tvp.vn')).toMatchObject({ readingVersion: SITE_READING_VERSION });
    const third = await readWebsite({
      ...base,
      fetchImpl: pageFetch({}),
      ai: aiReturning({}),
      siteCache,
    });
    if (third.kind !== 'ok') throw new Error('expected ok');
    expect(third.ai?.cached).toBe(true);
    expect(third).not.toHaveProperty('readingVersion');
  });

  it('caps and cancels oversized streaming HTML responses before OOM', async () => {
    const chunk = new Uint8Array(64 * 1024).fill(97); // 64 KB of 'a'
    let pulls = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls > 80) {
          controller.close();
          return;
        }
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    const fetchImpl = (async () =>
      new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })) as unknown as typeof fetch;

    const got = await fetchPage('https://huge.example.com', {
      fetchImpl,
      blockedHost: async () => null,
      deadline: Date.now() + 5000,
    });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.html.length).toBeLessThanOrEqual(300_000);
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThan(10);
  });
});
