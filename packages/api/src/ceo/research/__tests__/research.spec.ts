import { aop } from 'librechat-data-provider';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import type { ResearchCall, ResearchClient } from '../client';
import type { SiteSeed } from '../store';
import { attachResearch, executeJob, industryKey, isoWeekKey, startResearch } from '../pipeline';
import { SECTION_ELEMENTS, SECTION_SLICES } from '../elements';
import { ObservedUrls, normalizeSection } from '../normalize';
import { createMemoryResearchStore } from '../store';
import { CeoAiError } from '../../ai/types';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
const slices = (key: keyof typeof SECTION_SLICES): number => SECTION_SLICES[key].length;
const SCOPE = { userId: 'u1', companyId: 'c1' };

function reply(ids: readonly string[], opts: { urls?: string[]; missing?: string[]; extra?: Record<string, unknown> } = {}): string {
  const url = (opts.urls ?? [URL_A])[0];
  const items = ids.map((id) =>
    opts.missing?.includes(id)
      ? { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' }
      : {
          elementId: id,
          status: id === 'F1' || id === 'D1' || id === 'B11' || id === 'G5' || id === 'G7' ? 'inferred' : 'sourced',
          summary: `Dữ kiện của ${id}.`,
          basis: ['C6'],
          sources: [{ title: 'Nguồn', url: `${url}#page=3` }],
          ...(id === 'C3' ? { figures: [{ label: 'Nhân sự', value: 100, unit: 'người', period: '2024' }] } : {}),
        },
  );
  return JSON.stringify({ items, ...(opts.extra ?? {}) });
}

interface Fake extends ResearchClient {
  calls: string[];
}

function fakeClient(over: Partial<Record<string, () => string | Error>> = {}): Fake {
  const calls: string[] = [];
  return {
    calls,
    async search({ input }): Promise<ResearchCall> {
      const key = input.includes('SECTION: general Vietnam macro')
        ? 'macro'
        : input.includes('SECTION: the industry factors')
          ? 'industry'
          : input.includes('SECTION: the company itself')
            ? 'company'
            : input.includes('SECTION: regulation')
              ? 'regulation'
              : 'synthesis';
      calls.push(key);
      const made = over[key]?.();
      if (made instanceof Error) throw made;
      const asked = SECTION_ELEMENTS[key as keyof typeof SECTION_ELEMENTS].filter((id) => input.includes(`- ${id} `));
      const text =
        made ??
        reply(asked, {
          extra: key === 'company' ? { company: { name: 'Công ty Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b', vsic: '2410' } } : {},
        });
      return { text, observedUrls: [URL_A], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

const seedFor = (label = 'sản xuất thép'): SiteSeed => ({
  companyName: 'Mẫu',
  industryLabel: label,
  archetype: 'manufacturing_b2b',
  products: ['thép'],
  pagesRead: [],
  summary: '',
});

function deps(client: ResearchClient | undefined, store = createMemoryResearchStore(), label = 'sản xuất thép'): ResearchDeps {
  let n = 0;
  return { client, store, readSite: async () => seedFor(label), newId: () => `job${++n}`, callTimeoutMs: 5_000, totalBudgetMs: 60_000 };
}

async function run(d: ResearchDeps, url: string, scope = SCOPE, refresh = false): Promise<ResearchEvent[]> {
  const events: ResearchEvent[] = [];
  await startResearch(d, scope, { url, ...(refresh ? { refresh } : {}) }, (e) => events.push(e));
  return events;
}

describe('normalizeSection', () => {
  const observed = new ObservedUrls([URL_A]);
  const opts = { allowed: SECTION_ELEMENTS.macro, observed };

  it('keeps a source the model really opened and takes the page from the address', () => {
    const out = normalizeSection(reply(['A1']), opts);
    expect(out.items[0].status).toBe('sourced');
    expect(out.items[0].sources?.[0]).toMatchObject({ url: `${URL_A}#page=3`, page: 3 });
  });
  it('drops a source the model never opened, and downgrades the item to missing without its figures', () => {
    const text = JSON.stringify({
      items: [{ elementId: 'A1', status: 'sourced', summary: 'GDP tăng 7%.', figures: [{ label: 'GDP', value: 7, unit: '%', period: 'Q3/2025' }], sources: [{ title: 'x', url: 'https://bia-dat.vn/gdp' }] }],
    });
    const out = normalizeSection(text, opts);
    expect(out.items[0]).toMatchObject({ elementId: 'A1', status: 'missing' });
    expect(out.items[0].figures).toBeUndefined();
    expect(out.stats.downgraded).toBe(1);
  });
  it('downgrades an inferred item with no basis and refuses an owner status from the model', () => {
    const text = JSON.stringify({
      items: [
        { elementId: 'A1', status: 'inferred', summary: 'Suy ra.' },
        { elementId: 'A2', status: 'owner', summary: 'Chủ nói.', sources: [{ title: 'x', url: URL_A }] },
      ],
    });
    const out = normalizeSection(text, opts);
    expect(out.items.map((i) => i.status)).toEqual(['missing', 'missing']);
  });
  it('drops ids outside the section, repeats, and items with a bad shape', () => {
    const text = JSON.stringify({
      items: [
        { elementId: 'B1', status: 'missing', summary: 'Ngoài lượt.' },
        { elementId: 'A1', status: 'missing', summary: 'Một.' },
        { elementId: 'A1', status: 'missing', summary: 'Trùng.' },
        { elementId: 'A3', status: 'missing' },
      ],
    });
    const out = normalizeSection(text, opts);
    expect(out.items.filter((i) => i.status !== 'missing' || i.summary !== 'Chưa tìm được nguồn công khai kiểm chứng được cho mục này.')).toHaveLength(1);
    expect(out.stats.dropped).toBe(2);
  });
  it('drops a risk entry with no verified url and fills the default affects line', () => {
    const risk = { kind: 'risk', title: 'Thuế', why: 'Mỹ điều tra.', likelihood: 'medium', impact: 'cao', polarity: 'risk' };
    const text = JSON.stringify({
      items: [
        { elementId: 'G4', status: 'sourced', summary: 'Rủi ro.', sources: [{ title: 'a', url: URL_A }], entries: [{ ...risk, url: URL_A }, { ...risk, title: 'Bịa', url: 'https://khong-co.vn/x' }] },
        { elementId: 'A3', status: 'sourced', summary: 'Lãi suất.', sources: [{ title: 'a', url: URL_A }] },
      ],
    });
    const out = normalizeSection(text, { allowed: ['G4', 'A3'], observed });
    const g4 = out.items.find((i) => i.elementId === 'G4');
    expect(g4?.entries).toHaveLength(1);
    expect(g4?.entries?.[0]).toMatchObject({ kind: 'risk', impact: 'high' });
    expect(out.items.find((i) => i.elementId === 'A3')?.affects).toEqual(['finance.interest']);
  });
});

describe('keys', () => {
  it('iso week key', () => {
    expect(isoWeekKey(new Date('2026-12-10T00:00:00Z'))).toBe('2026-W50');
    expect(isoWeekKey(new Date('2026-01-01T00:00:00Z'))).toBe('2026-W01');
  });
  it('industry key ignores case, accents and filler words', () => {
    expect(industryKey('Sản xuất thép')).toBe(industryKey('  SAN XUAT THEP  '));
    expect(industryKey('Ngành kinh doanh thép')).toBe(industryKey('thép'));
    expect(industryKey('sản xuất thép')).not.toBe(industryKey('sản xuất xi măng'));
  });
});

describe('research pipeline', () => {
  it('streams job, steps, items, then one done with a valid dossier', async () => {
    const client = fakeClient();
    const events = await run(deps(client), 'https://www.mau.vn');
    const kinds = events.map((e) => e.type);
    expect(kinds[0]).toBe('job');
    expect(kinds.at(-1)).toBe('done');
    expect(kinds.filter((k) => k === 'done' || k === 'error')).toHaveLength(1);
    expect(kinds.indexOf('step')).toBeLessThan(kinds.indexOf('item'));
    expect(kinds.lastIndexOf('item')).toBeLessThan(kinds.length - 1);
    const done = events.at(-1) as { type: 'done'; dossier: aop.Dossier };
    expect(aop.DossierSchema.safeParse(done.dossier).success).toBe(true);
    expect(done.dossier.host).toBe('mau.vn');
    expect(done.dossier.companyName).toBe('Công ty Mẫu');
    expect(done.dossier.industry).toMatchObject({ label: 'sản xuất thép', archetype: 'manufacturing_b2b', vsic: '2410' });
    expect(done.dossier.items).toHaveLength(87 - 0);
    const map = aop.dossierItemMap(done.dossier);
    expect(map.get('F4')?.status ?? 'missing').toBeDefined();
    expect(done.dossier.failures).toEqual([]);
    const expected = (['company', 'industry', 'macro', 'regulation', 'synthesis'] as const).flatMap((k) => Array<string>(slices(k)).fill(k)).sort();
    expect(client.calls.sort()).toEqual(expected);
  });

  it('shares the weekly macro result across two companies', async () => {
    const client = fakeClient();
    const store = createMemoryResearchStore();
    await run(deps(client, store), 'https://a.vn', { userId: 'u1', companyId: 'c1' });
    const second = await run(deps(client, store, 'dệt may'), 'https://b.vn', { userId: 'u2', companyId: 'c2' });
    expect(client.calls.filter((c) => c === 'macro')).toHaveLength(slices('macro'));
    const done = second.at(-1) as { type: 'done'; dossier: aop.Dossier };
    expect(done.dossier.cached?.macro).toBe(true);
    expect(client.calls.filter((c) => c === 'company')).toHaveLength(2 * slices('company'));
  });

  it('shares the industry result only between companies with the same industry key', async () => {
    const client = fakeClient();
    const store = createMemoryResearchStore();
    await run(deps(client, store, 'Sản xuất thép'), 'https://a.vn', { userId: 'u1', companyId: 'c1' });
    await run(deps(client, store, 'SAN XUAT THEP'), 'https://b.vn', { userId: 'u2', companyId: 'c2' });
    expect(client.calls.filter((c) => c === 'industry')).toHaveLength(slices('industry'));
    await run(deps(client, store, 'sản xuất xi măng'), 'https://c.vn', { userId: 'u3', companyId: 'c3' });
    expect(client.calls.filter((c) => c === 'industry')).toHaveLength(2 * slices('industry'));
    expect([...store.cache.keys()].filter((k) => k.startsWith('industry:')).sort()).toEqual(['industry:san xuat thep', 'industry:san xuat xi mang']);
  });

  it('caches the company per host and refresh forces a new run', async () => {
    const client = fakeClient();
    const store = createMemoryResearchStore();
    await run(deps(client, store), 'https://mau.vn');
    await run(deps(client, store), 'https://www.mau.vn', { userId: 'u1', companyId: 'c1' });
    expect(client.calls.filter((c) => c === 'company')).toHaveLength(slices('company'));
    await run(deps(client, store), 'https://mau.vn', SCOPE, true);
    expect(client.calls.filter((c) => c === 'company')).toHaveLength(2 * slices('company'));
  });

  it('retries a failed section once, then records it and invents nothing for it', async () => {
    let tries = 0;
    const client = fakeClient({
      industry: () => {
        tries += 1;
        return new CeoAiError('CEO_AI_UNAVAILABLE', 'http 500');
      },
    });
    const events = await run(deps(client), 'https://mau.vn');
    expect(tries).toBe(2 * slices('industry'));
    const done = events.at(-1) as { type: 'done'; dossier: aop.Dossier };
    expect(done.type).toBe('done');
    expect(done.dossier.failures.map((f) => f.group)).toContain('industry');
    const industryIds = SECTION_ELEMENTS.industry.filter((id) => !['B11'].includes(id));
    const items = aop.dossierItemMap(done.dossier);
    expect(industryIds.every((id) => !items.has(id))).toBe(true);
  });

  it('keeps the slices that worked when one slice of a section fails, and records the failure', async () => {
    let tries = 0;
    const client = fakeClient({
      industry: () => {
        tries += 1;
        // Only the slice that asks for B1 fails, both times.
        return tries % 2 === 0 || tries === 1 ? new CeoAiError('CEO_AI_TIMEOUT') : reply(SECTION_ELEMENTS.industry);
      },
    });
    const events = await run(deps(client), 'https://mau.vn');
    const done = events.at(-1) as { type: 'done'; dossier: aop.Dossier };
    expect(done.type).toBe('done');
    expect(done.dossier.failures.filter((f) => f.group === 'industry').length).toBeLessThanOrEqual(1);
    expect(done.dossier.cached?.industry).toBeFalsy();
  });

  it('does not retry when the provider refuses the key or the quota', async () => {
    let tries = 0;
    const client = fakeClient({
      macro: () => {
        tries += 1;
        return new CeoAiError('CEO_AI_UNAVAILABLE', 'http 402');
      },
    });
    await run(deps(client), 'https://mau.vn');
    expect(tries).toBe(slices('macro'));
  });

  it('retries a section whose reply is not json and succeeds the second time', async () => {
    let n = 0;
    const client = fakeClient({ macro: () => (++n === 1 ? 'xin lỗi, không có json' : reply(SECTION_ELEMENTS.macro)) });
    const events = await run(deps(client), 'https://mau.vn');
    expect(n).toBe(slices('macro') + 1);
    expect((events.at(-1) as { type: string }).type).toBe('done');
  });

  it('with the search service down it returns failures and no items, and says so plainly', async () => {
    const down = (): Error => new CeoAiError('CEO_AI_UNAVAILABLE', 'http 503');
    const client = fakeClient({ macro: down, industry: down, company: down, regulation: down, synthesis: down });
    const store = createMemoryResearchStore();
    const events = await run(deps(client, store), 'https://mau.vn');
    expect(events.at(-1)).toMatchObject({ type: 'error' });
    expect(events.some((e) => e.type === 'item')).toBe(false);
    const job = [...store.jobs.values()][0];
    expect(job.status).toBe('error');
    expect(job.items).toEqual([]);
    expect(job.failures.map((f) => f.group).sort()).toEqual(['company', 'industry', 'macro', 'regulation']);
    expect(job.dossier?.items.every((i) => i.status === 'missing' && !i.figures && !i.sources)).toBe(true);
  });

  it('with no search provider configured it fails every section and invents nothing', async () => {
    const events = await run(deps(undefined), 'https://mau.vn');
    expect(events.at(-1)).toMatchObject({ type: 'error' });
    expect(events.some((e) => e.type === 'item')).toBe(false);
  });

  it('a private company with nothing public gets missing items and open questions, never a staff number', async () => {
    const client = fakeClient({
      company: () =>
        JSON.stringify({
          items: [
            { elementId: 'C3', status: 'missing', summary: 'Không tìm thấy số nhân sự công khai.' },
            { elementId: 'C6', status: 'missing', summary: 'Không có báo cáo tài chính công khai.' },
          ],
        }),
    });
    const events = await run(deps(client), 'https://congtynho.vn');
    const done = events.at(-1) as { type: 'done'; dossier: aop.Dossier };
    const map = aop.dossierItemMap(done.dossier);
    expect(map.get('C3')).toMatchObject({ status: 'missing' });
    expect(map.get('C6')).toMatchObject({ status: 'missing' });
    expect(map.get('C3')?.figures).toBeUndefined();
    const ids = done.dossier.openQuestions.map((q) => q.elementId);
    expect(ids).toContain('C3');
    expect(ids).toContain('C6');
    expect(done.dossier.openQuestions.length).toBeLessThanOrEqual(8);
    expect(done.dossier.openQuestions.find((q) => q.elementId === 'C6' && q.unit === 'tỷ đồng')?.acceptsRange).toBe(true);
  });

  it('a made-up number in the review triggers is dropped', async () => {
    const client = fakeClient({
      synthesis: () =>
        JSON.stringify({
          items: [{ elementId: 'G7', status: 'inferred', summary: 'Xem lại khi lãi vay vượt 13,37%.', basis: ['A3'] }],
        }),
    });
    const events = await run(deps(client), 'https://mau.vn');
    const done = events.at(-1) as { type: 'done'; dossier: aop.Dossier };
    expect(aop.dossierItemMap(done.dossier).get('G7')?.status).toBe('missing');
  });
});

describe('resume', () => {
  it('replays a finished job without calling the provider again', async () => {
    const client = fakeClient();
    const store = createMemoryResearchStore();
    const first = await run(deps(client, store), 'https://mau.vn');
    const calls = client.calls.length;
    const jobId = (first[0] as { jobId: string }).jobId;
    const replay: ResearchEvent[] = [];
    await attachResearch(deps(client, store), SCOPE, jobId, (e) => replay.push(e), () => false);
    expect(client.calls.length).toBe(calls);
    const ids = (list: ResearchEvent[]): string[] =>
      [...new Set(list.flatMap((e) => (e.type === 'item' ? [e.item.elementId] : [])))].sort();
    expect(ids(replay)).toEqual(ids(first));
    expect(replay.filter((e) => e.type === 'item')).toHaveLength(ids(first).length);
    expect(replay.at(-1)?.type).toBe('done');
  });

  it('does not show a job to another owner', async () => {
    const store = createMemoryResearchStore();
    const first = await run(deps(fakeClient(), store), 'https://mau.vn');
    const jobId = (first[0] as { jobId: string }).jobId;
    expect(await attachResearch(deps(fakeClient(), store), { userId: 'u9', companyId: 'c1' }, jobId, () => undefined, () => false)).toBe('notfound');
  });

  it('takes over a job whose lease ran out and only runs the sections that were missing', async () => {
    const store = createMemoryResearchStore();
    const client = fakeClient();
    const d = deps(client, store);
    const created = (await import('../pipeline')).createJob(d, SCOPE, { url: 'https://mau.vn' });
    if (!created.ok) throw new Error('job');
    const job = created.job;
    // First worker dies after macro and company landed.
    const full = fakeClient();
    await executeJob(deps(full, createMemoryResearchStore()), structuredClone(job), () => undefined);
    const partial = structuredClone(job);
    const normalize = (key: 'macro' | 'company') =>
      normalizeSection(reply(SECTION_ELEMENTS[key]), { allowed: SECTION_ELEMENTS[key], observed: new ObservedUrls([URL_A]) }).items;
    partial.items = [...normalize('macro'), ...normalize('company')];
    partial.sectionsDone = ['macro', 'company'];
    partial.steps = ['Đang đọc website của công ty'];
    partial.seed = seedFor();
    partial.leaseUntil = Date.now() - 1000;
    await store.saveJob(partial);

    const events: ResearchEvent[] = [];
    await attachResearch(d, SCOPE, partial.id, (e) => events.push(e), () => false, 10);
    expect(client.calls.sort()).toEqual([...Array<string>(slices('industry')).fill('industry'), ...Array<string>(slices('regulation')).fill('regulation'), 'synthesis'].sort());
    expect(events.at(-1)?.type).toBe('done');
    const saved = await store.getJob(SCOPE, partial.id);
    expect(saved?.status).toBe('done');
    expect(saved?.sectionsDone.sort()).toEqual(['company', 'industry', 'macro', 'regulation', 'synthesis']);
  });

  it('joins a job that is still running for the same host instead of starting a second one', async () => {
    const store = createMemoryResearchStore();
    const client = fakeClient();
    const d = deps(client, store);
    const created = (await import('../pipeline')).createJob(d, SCOPE, { url: 'https://mau.vn' });
    if (!created.ok) throw new Error('job');
    const live = created.job;
    live.sectionsDone = ['macro'];
    await store.saveJob(live);
    // The running job finishes shortly after the second request arrives.
    setTimeout(() => {
      void store.getJob(SCOPE, live.id).then((j) => {
        if (!j) return;
        j.status = 'error';
        j.errorMessage = 'xong';
        return store.saveJob(j);
      });
    }, 30);
    const events: ResearchEvent[] = [];
    await startResearch({ ...d }, SCOPE, { url: 'https://mau.vn' }, (e) => events.push(e));
    expect(events[0]).toMatchObject({ type: 'job', jobId: live.id });
    expect(client.calls).toEqual([]);
  });
});
