import { aop } from 'librechat-data-provider';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import type { ResearchCall, ResearchClient, ResearchProgress } from '../client';
import type { SiteSeed } from '../store';
import { attachResearch, snapshotJob, startResearch } from '../pipeline';
import { createResponsesClient } from '../client';
import { describeProgress, PROGRESS_GAP_MS } from '../progress';
import { createMemoryResearchStore } from '../store';
import { SECTION_ELEMENTS } from '../elements';
import { CeoAiError } from '../../ai/types';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
const SCOPE = { userId: 'u1', companyId: 'c1' };
type StepEvent = Extract<ResearchEvent, { type: 'step' }>;
const stepsOf = (events: ResearchEvent[]): StepEvent[] => events.filter((e): e is StepEvent => e.type === 'step');

describe('describeProgress: plain Vietnamese, no query strings, no keys', () => {
  it('says what is being searched, without web addresses', () => {
    expect(describeProgress({ kind: 'search', query: 'báo cáo tài chính hợp nhất 2025 Nhựa Bình Minh' })).toEqual({
      label: 'Đang tìm: báo cáo tài chính hợp nhất 2025 Nhựa Bình Minh',
      phase: 'search',
      query: 'báo cáo tài chính hợp nhất 2025 Nhựa Bình Minh',
    });
    expect(describeProgress({ kind: 'search', query: 'BMP site:https://x.vn/a?token=abc  thị phần' })?.query).toBe('BMP site: thị phần');
  });

  it('names the page and host for a page that was opened, and drops the query string and fragment', () => {
    const out = describeProgress({ kind: 'read', url: 'https://www.binhminhplastic.com.vn/tai-lieu/bao-cao-thuong-nien-2025.pdf?token=SECRET&x=1#page=4' });
    expect(out).toEqual({
      label: 'Đang đọc: bao cao thuong nien 2025 (binhminhplastic.com.vn)',
      phase: 'read',
      source: { title: 'bao cao thuong nien 2025', host: 'binhminhplastic.com.vn' },
    });
    expect(JSON.stringify(out)).not.toMatch(/SECRET|token|\?|#/);
  });

  it('falls back to the host when the path says nothing, and skips what it cannot show', () => {
    expect(describeProgress({ kind: 'read', url: 'https://hosc.vn/' })).toMatchObject({ label: 'Đang đọc: (hosc.vn)', source: { host: 'hosc.vn' } });
    expect(describeProgress({ kind: 'read', url: 'ftp://x.vn/a' })).toBeNull();
    expect(describeProgress({ kind: 'read', url: 'not a url' })).toBeNull();
    expect(describeProgress({ kind: 'search', query: '  ' })).toBeNull();
    expect(describeProgress({ kind: 'search', query: 'Bearer sk-abcdefghijklmnop12345' })).toBeNull();
  });
});

describe('the responses client reports each search and page the model opens', () => {
  const sse = (events: unknown[]): Response =>
    new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
  const done = { model: 'astra', usage: { input_tokens: 1, output_tokens: 1 }, output: [{ type: 'message', content: [{ type: 'output_text', text: '{"items":[]}' }] }] };

  it('tells every call once, in order, whether the action arrives with the item or when it is done', async () => {
    const told: ResearchProgress[] = [];
    const client = createResponsesClient({
      baseUrl: 'https://api.test/v1',
      apiKey: 'k',
      model: 'astra',
      fetchImpl: (async () =>
        sse([
          { type: 'response.output_item.added', item: { id: 'ws1', type: 'web_search_call' } },
          { type: 'response.output_item.done', item: { id: 'ws1', type: 'web_search_call', action: { type: 'search', query: 'thị phần ống nhựa 2025' } } },
          { type: 'response.output_item.added', item: { id: 'ws2', type: 'web_search_call', action: { type: 'open_page', url: 'https://hosc.vn/bmp?x=1' } } },
          { type: 'response.output_item.done', item: { id: 'ws2', type: 'web_search_call', action: { type: 'open_page', url: 'https://hosc.vn/bmp?x=1' } } },
          { type: 'response.output_item.done', item: { id: 'm1', type: 'message' } },
          { type: 'response.completed', response: done },
        ])) as unknown as typeof fetch,
    });
    await client.search({ input: 'x', timeoutMs: 5_000, onProgress: (p) => told.push(p) });
    expect(told).toEqual([
      { kind: 'search', query: 'thị phần ống nhựa 2025' },
      { kind: 'read', url: 'https://hosc.vn/bmp?x=1' },
    ]);
  });

  it('a callback that throws does not break the call', async () => {
    const client = createResponsesClient({
      baseUrl: 'https://api.test/v1',
      apiKey: 'k',
      model: 'astra',
      fetchImpl: (async () =>
        sse([{ type: 'response.output_item.done', item: { id: 'a', type: 'web_search_call', action: { type: 'search', query: 'abc def' } } }, { type: 'response.completed', response: done }])) as unknown as typeof fetch,
    });
    await expect(
      client.search({
        input: 'x',
        timeoutMs: 5_000,
        onProgress: () => {
          throw new Error('boom');
        },
      }),
    ).resolves.toMatchObject({ text: '{"items":[]}' });
  });
});

const seed: SiteSeed = { companyName: 'Nhựa Bình Minh', industryLabel: 'sản xuất ống nhựa', archetype: 'manufacturing_b2b', products: ['ống nhựa'], pagesRead: ['https://binhminhplastic.com.vn/'], summary: '' };
const META = { name: 'Công ty Cổ phần Nhựa Bình Minh', industryLabel: 'sản xuất ống nhựa', archetype: 'manufacturing_b2b', listed: true, ticker: 'BMP' };
const competitor = (name: string, website?: string) => ({ kind: 'competitor', name, share: 'chưa công bố', ...(website ? { website } : {}), url: URL_A });

/** Một nhà cung cấp giả: mỗi lượt báo tiến độ rồi trả đúng các mục được hỏi. */
function scripted(over: { progress?: (key: string, first: boolean, say: (p: ResearchProgress) => void) => void; fail?: string[]; b10?: unknown[]; b10Extra?: unknown[] } = {}) {
  const calls: Array<{ key: string; ids: string[]; rival: boolean }> = [];
  const client: ResearchClient = {
    async search({ input, onProgress }): Promise<ResearchCall> {
      const key =
        (['macro', 'industry', 'company', 'regulation'] as const).find((k) =>
          input.includes({ macro: 'SECTION: general Vietnam macro', industry: 'SECTION: the industry factors', company: 'SECTION: the company itself', regulation: 'SECTION: regulation' }[k]),
        ) ?? 'synthesis';
      const asked = SECTION_ELEMENTS[key].filter((id) => input.includes(`- ${id} `));
      const rival = input.includes('The company being studied is');
      calls.push({ key, ids: asked, rival });
      const first = asked[0] === SECTION_ELEMENTS[key][0] || rival;
      over.progress?.(key, first, (p) => onProgress?.(p));
      if (over.fail?.includes(key)) throw new CeoAiError('CEO_AI_UNAVAILABLE', 'http 500');
      const items = asked.map((id) => ({
        elementId: id,
        status: 'sourced',
        summary: `Dữ kiện của ${id}.`,
        sources: [{ title: 'Nguồn', url: URL_A }],
        ...(id === 'B10' ? { entries: rival ? over.b10Extra : over.b10 } : {}),
      }));
      return { text: JSON.stringify({ items, ...(key === 'company' ? { company: META } : {}) }), observedUrls: [URL_A], model: 'fake', usage: { input: 1, output: 1 } };
    },
  };
  return { client, calls };
}

function deps(client: ResearchClient, extra: Partial<ResearchDeps> = {}, store = createMemoryResearchStore()): ResearchDeps {
  let n = 0;
  return { client, store, readSite: async () => seed, newId: () => `job${++n}`, callTimeoutMs: 5_000, totalBudgetMs: 60_000, ...extra };
}

async function run(d: ResearchDeps, url = 'https://binhminhplastic.com.vn'): Promise<ResearchEvent[]> {
  const events: ResearchEvent[] = [];
  await startResearch(d, SCOPE, { url }, (e) => events.push(e));
  return events;
}

describe('the stream says what it is doing, section by section', () => {
  it('every section starts before its reads and finishes after them, with the count and the overall progress', async () => {
    let t = 0;
    const { client } = scripted({
      progress: (key, first, say) => {
        if (!first || key === 'synthesis') return;
        say({ kind: 'search', query: `tìm cho ${key}` });
        t += PROGRESS_GAP_MS;
        say({ kind: 'read', url: `https://example.gov.vn/${key}-bao-cao.pdf?k=1` });
      },
    });
    const events = await run(deps(client, { clock: () => t }));
    const steps = stepsOf(events);
    for (const section of ['macro', 'industry', 'company', 'regulation'] as const) {
      const mine = steps.filter((s) => s.section === section);
      const at = (phase: string) => mine.findIndex((s) => s.phase === phase);
      expect(at('start')).toBe(0);
      expect(at('search')).toBeGreaterThan(at('start'));
      expect(at('read')).toBeGreaterThan(at('start'));
      expect(at('done')).toBeGreaterThan(Math.max(at('search'), at('read')));
      const finished = mine[at('done')];
      expect(finished.count).toBeGreaterThan(0);
      expect(finished.label).toMatch(/^Xong phần .+: tìm được \d+ mục/);
    }
    expect(steps.find((s) => s.section === 'site' && s.phase === 'start')?.label).toBe('Đang đọc website của công ty');
    expect(steps.find((s) => s.section === 'site' && s.phase === 'done')).toBeDefined();
    expect(steps.every((s) => typeof s.label === 'string' && s.label.length > 0)).toBe(true);
    expect(steps.every((s) => s.total === 87 && typeof s.landed === 'number')).toBe(true);
    const landed = steps.map((s) => s.landed as number);
    expect([...landed].sort((a, b) => a - b)).toEqual(landed);
    expect(landed[landed.length - 1]).toBeGreaterThan(0);
    const reads = steps.filter((s) => s.phase === 'read');
    expect(reads.every((s) => s.source?.host === 'example.gov.vn' && !/[?#]/.test(s.label))).toBe(true);
  });

  it('holds the reads to one per section in each gap', async () => {
    let t = 0;
    const { client } = scripted({
      progress: (key, first, say) => {
        if (key !== 'industry' || !first) return;
        // 12 lần tìm, cách nhau 500 ms: chỉ những lần cách lần được nói trước ít nhất một khoảng hãm mới được nói.
        for (let i = 0; i < 12; i++) {
          say({ kind: 'search', query: `câu tìm số ${i + 1}` });
          t += 500;
        }
      },
    });
    const steps = stepsOf(await run(deps(client, { clock: () => t }))).filter((s) => s.section === 'industry' && s.phase === 'search');
    expect(steps.map((s) => s.query)).toEqual(['câu tìm số 1', 'câu tìm số 5', 'câu tìm số 9']);
    expect(PROGRESS_GAP_MS).toBe(2000);
  });

  it('a section that could not be read says so, and the others carry on', async () => {
    const { client } = scripted({ fail: ['regulation'] });
    const steps = stepsOf(await run(deps(client)));
    const reg = steps.filter((s) => s.section === 'regulation');
    expect(reg.map((s) => s.phase)).toEqual(['start', 'failed']);
    expect(reg[1].label).toMatch(/thử lại/);
    expect(steps.find((s) => s.section === 'macro' && s.phase === 'done')).toBeDefined();
  });

  it('a reused section still says it is done, with the number of items it brought', async () => {
    const store = createMemoryResearchStore();
    const first = scripted();
    await run(deps(first.client, {}, store));
    const second = scripted();
    const steps = stepsOf(await run(deps(second.client, {}, store)));
    const macro = steps.filter((s) => s.section === 'macro');
    expect(macro.map((s) => s.phase)).toEqual(['done']);
    expect(macro[0].label).toMatch(/dùng lại/);
    expect(macro[0].count).toBeGreaterThan(0);
  });

  it('GET replays the same steps, fields and order as the live stream; the snapshot carries them too', async () => {
    let t = 0;
    const { client } = scripted({
      progress: (key, first, say) => {
        if (first && key !== 'synthesis') {
          say({ kind: 'search', query: `đang tìm ${key}` });
          t += PROGRESS_GAP_MS;
        }
      },
    });
    const store = createMemoryResearchStore();
    const d = deps(client, { clock: () => t }, store);
    const live = await run(d);
    const jobId = (live[0] as { jobId: string }).jobId;
    const replay: ResearchEvent[] = [];
    await attachResearch(d, SCOPE, jobId, (e) => replay.push(e), () => false);
    expect(stepsOf(replay)).toEqual(stepsOf(live));
    expect(stepsOf(live).filter((s) => s.phase === 'search').length).toBeGreaterThan(0);
    const job = await store.getJob(SCOPE, jobId);
    const snap = snapshotJob(job as NonNullable<typeof job>);
    expect(snap.stepEvents?.map((s) => s.label)).toEqual(snap.steps);
    expect(snap.steps).toEqual(stepsOf(live).map((s) => s.label));
  });

  it('an older job saved with labels only still replays, label by label', async () => {
    const { client } = scripted();
    const store = createMemoryResearchStore();
    const d = deps(client, {}, store);
    const live = await run(d);
    const jobId = (live[0] as { jobId: string }).jobId;
    const old = await store.getJob(SCOPE, jobId);
    if (!old) throw new Error('job');
    delete old.stepEvents;
    await store.saveJob(old);
    const replay: ResearchEvent[] = [];
    await attachResearch(d, SCOPE, jobId, (e) => replay.push(e), () => false);
    expect(stepsOf(replay).map((s) => s.label)).toEqual(old.steps);
    expect(stepsOf(replay).every((s) => Object.keys(s).sort().join() === 'label,type')).toBe(true);
  });

  it('keeps the contract: every step event is still valid for the dossier stream types', async () => {
    const { client } = scripted({ progress: (_k, first, say) => first && say({ kind: 'search', query: 'một câu tìm' }) });
    const steps = stepsOf(await run(deps(client, { clock: () => 0 })));
    for (const s of steps) {
      if (s.section) expect(aop.RESEARCH_SECTIONS).toContain(s.section);
      if (s.phase) expect(aop.RESEARCH_PHASES).toContain(s.phase);
    }
  });
});

const lastB10 = (events: ResearchEvent[]): aop.DossierItem | undefined => {
  const all = events.flatMap((e) => (e.type === 'item' && e.item.elementId === 'B10' ? [e.item] : []));
  return all[all.length - 1];
};

describe('B10: a short list after the company is removed gets one company-side pass', () => {
  const OWN_HOST = 'https://binhminhplastic.com.vn';
  it('asks again for this company and keeps the longer list, never listing the company', async () => {
    const { client, calls } = scripted({
      b10: [competitor('Công ty Cổ phần Nhựa Bình Minh', OWN_HOST), competitor('Nhựa Tiền Phong', 'https://tienphong.vn')],
      b10Extra: [competitor('Nhựa Bình Minh', OWN_HOST), competitor('Nhựa Tiền Phong'), competitor('Nhựa Hoa Sen'), competitor('Nhựa Đạt Hòa'), competitor('Nhựa Stroman')],
    });
    const events = await run(deps(client));
    const b10 = lastB10(events);
    const names = (b10?.entries ?? []).map((e) => (e.kind === 'competitor' ? e.name : ''));
    // Không đối thủ nào có doanh thu đọc được: xếp theo tên (bỏ dấu), cùng danh sách luôn ra cùng thứ tự.
    expect(names).toEqual(['Nhựa Đạt Hòa', 'Nhựa Hoa Sen', 'Nhựa Stroman', 'Nhựa Tiền Phong']);
    expect(calls.filter((c) => c.rival)).toHaveLength(1);
    expect(stepsOf(events).some((s) => /đối thủ/.test(s.label))).toBe(true);
    const done = events[events.length - 1] as { type: 'done'; dossier: aop.Dossier };
    expect(JSON.stringify(aop.dossierItemMap(done.dossier).get('B10')?.entries)).not.toMatch(/Bình Minh/);
  });

  it('with three others already there, no extra call is made', async () => {
    const { client, calls } = scripted({
      b10: [competitor('Công ty Cổ phần Nhựa Bình Minh', OWN_HOST), competitor('Nhựa Tiền Phong'), competitor('Nhựa Hoa Sen'), competitor('Nhựa Đạt Hòa')],
    });
    await run(deps(client));
    expect(calls.filter((c) => c.rival)).toHaveLength(0);
  });

  it('when the extra pass finds no more, the list that was there stays', async () => {
    const { client } = scripted({
      b10: [competitor('Công ty Cổ phần Nhựa Bình Minh', OWN_HOST), competitor('Nhựa Tiền Phong')],
      b10Extra: [competitor('Nhựa Tiền Phong')],
    });
    const events = await run(deps(client));
    const b10 = lastB10(events);
    expect((b10?.entries ?? []).map((e) => (e.kind === 'competitor' ? e.name : ''))).toEqual(['Nhựa Tiền Phong']);
  });
});
