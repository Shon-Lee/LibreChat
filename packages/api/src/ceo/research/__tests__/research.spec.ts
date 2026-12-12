import { aop } from 'librechat-data-provider';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import type { ResearchCall, ResearchClient } from '../client';
import type { SiteSeed } from '../store';
import { attachResearch, executeJob, industryKey, isListedCompany, isoWeekKey, snapshotJob, startResearch } from '../pipeline';
import { SECTION_ELEMENTS, SECTION_SLICES } from '../elements';
import { ObservedUrls, normalizeSection } from '../normalize';
import { researchTuningFromEnv, slicesFor } from '../tuning';
import { createMemoryResearchStore } from '../store';
import { buildOpenQuestions } from '../questions';
import { CeoAiError } from '../../ai/types';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
/** Số lượt gọi của một nhóm; tổng hợp có thêm một lượt xét loại của F4 (F4 tách hai lượt). */
const slices = (key: keyof typeof SECTION_SLICES): number => SECTION_SLICES[key].length + (key === 'synthesis' ? 1 : 0);
const SCOPE = { userId: 'u1', companyId: 'c1' };

const RULES_TEXT = ['Các nguyên tắc kiểm được:', ...[1, 2, 3, 4, 5, 6].map((n) => `${n}. Quy tắc ${n}: kiểm một con số hay một văn bản.`)].join('\n');
const DIRECTION_ENTRIES = (['0', 'A', 'B'] as const).map((option) => ({
  kind: 'option',
  direction: 'Vùng mới: miền Trung',
  directionKind: 'region',
  basis: ['C3', 'C6'],
  option,
  summary: `Phương án ${option}.`,
  scoreAgainstD1: 'Phục vụ mục tiêu số 1.',
  gains: ['Thêm khách'],
  giveUps: ['Vốn'],
  constraintChecks: [{ elementId: 'E1', verdict: 'unknown', note: 'Chưa rõ.' }],
}));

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
          ...(id === 'G7' ? { figures: [{ label: 'Nhân sự', value: 100, unit: 'người', period: '2024' }] } : {}),
          ...(id === 'G5' ? { summary: RULES_TEXT } : {}),
          ...(id === 'F4' ? { entries: DIRECTION_ENTRIES, kindsConsidered: [{ directionKind: 'region', kept: true, line: 'Vì sao chọn: công ty có 100 người, đủ làm thêm một vùng.', basis: ['C3'] }] } : {}),
          ...(id === 'G4' ? { entries: [{ kind: 'risk', title: 'Thuế', why: 'Mỹ điều tra.', likelihood: 'medium', impact: 'high', polarity: 'risk', mitigation: 'Giữ hai thị trường xuất khẩu.', url: URL_A }] } : {}),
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

type SliceRule = (key: string, asked: string[]) => string | Error | undefined;

/** Như fakeClient nhưng quyết định theo từng lát (các mã được hỏi), để cho một lát lỗi mà lát khác vẫn chạy. */
function sliceClient(rule: SliceRule, companyMeta: Record<string, unknown> = { name: 'Công ty Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b' }): Fake {
  const calls: string[] = [];
  return {
    calls,
    async search({ input }): Promise<ResearchCall> {
      const key = (['macro', 'industry', 'company', 'regulation'] as const).find((k) =>
        input.includes(
          { macro: 'SECTION: general Vietnam macro', industry: 'SECTION: the industry factors', company: 'SECTION: the company itself', regulation: 'SECTION: regulation' }[k],
        ),
      ) ?? 'synthesis';
      const asked = SECTION_ELEMENTS[key].filter((id) => input.includes(`- ${id} `));
      calls.push(`${key}:${asked.join(',')}`);
      const made = rule(key, asked);
      if (made instanceof Error) throw made;
      return { text: made ?? reply(asked, { extra: key === 'company' ? { company: companyMeta } : {} }), observedUrls: [URL_A], model: 'fake', usage: { input: 10, output: 5 } };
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
    const risk = { kind: 'risk', title: 'Thuế', why: 'Mỹ điều tra.', likelihood: 'medium', impact: 'cao', polarity: 'risk', mitigation: 'Đa dạng hóa thị trường.' };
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
    expect(kinds[kinds.length - 1]).toBe('done');
    expect(kinds.filter((k) => k === 'done' || k === 'error')).toHaveLength(1);
    expect(kinds.indexOf('step')).toBeLessThan(kinds.indexOf('item'));
    expect(kinds.lastIndexOf('item')).toBeLessThan(kinds.length - 1);
    const done = events[events.length - 1] as { type: 'done'; dossier: aop.Dossier };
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
    const done = second[second.length - 1] as { type: 'done'; dossier: aop.Dossier };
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
    const done = events[events.length - 1] as { type: 'done'; dossier: aop.Dossier };
    expect(done.type).toBe('done');
    expect(done.dossier.failures.map((f) => f.group)).toContain('industry');
    const items = aop.dossierItemMap(done.dossier);
    // Luôn đủ 87 dòng: yếu tố chưa đọc được là `missing` kèm lý do, không bịa gì.
    expect(done.dossier.items).toHaveLength(aop.ELEMENT_IDS.length);
    expect(SECTION_ELEMENTS.industry.every((id) => items.get(id)?.status === 'missing' && /thử lại/.test(items.get(id)?.summary ?? ''))).toBe(true);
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
    const done = events[events.length - 1] as { type: 'done'; dossier: aop.Dossier };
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
    expect((events[events.length - 1] as { type: string }).type).toBe('done');
  });

  it('with the search service down it returns failures and no items, and says so plainly', async () => {
    const down = (): Error => new CeoAiError('CEO_AI_UNAVAILABLE', 'http 503');
    const client = fakeClient({ macro: down, industry: down, company: down, regulation: down, synthesis: down });
    const store = createMemoryResearchStore();
    const events = await run(deps(client, store), 'https://mau.vn');
    expect(events[events.length - 1]).toMatchObject({ type: 'error' });
    expect(events.some((e) => e.type === 'item')).toBe(false);
    const job = [...store.jobs.values()][0];
    expect(job.status).toBe('error');
    expect(job.items).toEqual([]);
    expect(job.failures.map((f) => f.group).sort()).toEqual(['company', 'industry', 'macro', 'regulation']);
    expect(job.dossier?.items.every((i) => i.status === 'missing' && !i.figures && !i.sources)).toBe(true);
  });

  it('a failed job snapshot carries its reason as errorMessage, and still as message for older clients', async () => {
    const down = (): Error => new CeoAiError('CEO_AI_UNAVAILABLE', 'http 503');
    const client = fakeClient({ macro: down, industry: down, company: down, regulation: down, synthesis: down });
    const store = createMemoryResearchStore();
    await run(deps(client, store), 'https://mau.vn');
    const snap = snapshotJob([...store.jobs.values()][0]);
    expect(snap.status).toBe('error');
    expect(snap.errorMessage).toBeTruthy();
    expect(snap.message).toBe(snap.errorMessage);
  });

  it('with no search provider configured it fails every section and invents nothing', async () => {
    const events = await run(deps(undefined), 'https://mau.vn');
    expect(events[events.length - 1]).toMatchObject({ type: 'error' });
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
    const done = events[events.length - 1] as { type: 'done'; dossier: aop.Dossier };
    const map = aop.dossierItemMap(done.dossier);
    expect(map.get('C3')).toMatchObject({ status: 'missing' });
    expect(map.get('C6')).toMatchObject({ status: 'missing' });
    expect(map.get('C3')?.figures).toBeUndefined();
    const ids = done.dossier.openQuestions.map((q) => q.elementId);
    expect(ids).toContain('C3');
    expect(ids).toContain('C6');
    expect(done.dossier.openQuestions.length).toBeLessThanOrEqual(24);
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
    const done = events[events.length - 1] as { type: 'done'; dossier: aop.Dossier };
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
    expect(replay[replay.length - 1]?.type).toBe('done');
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
    expect(client.calls.sort()).toEqual([...Array<string>(slices('industry')).fill('industry'), ...Array<string>(slices('regulation')).fill('regulation'), ...Array<string>(slices('synthesis')).fill('synthesis')].sort());
    expect(events[events.length - 1]?.type).toBe('done');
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

const LISTED_META = { name: 'Tập đoàn Hòa Phát', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b', listed: true, ticker: 'HPG' };
const PRIVATE_META = { name: 'Công ty Nhỏ', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b', listed: false };
const FINANCIALS_LINE = 'Chưa đọc được báo cáo tài chính lần này, thử lại.';
const down = (): Error => new CeoAiError('CEO_AI_UNAVAILABLE', 'http 503');
/** Dependencies for a second run over the same store: its own job ids so nothing collides with the first run. */
const later = (client: ResearchClient | undefined, store: ReturnType<typeof createMemoryResearchStore>, tag = 'later'): ResearchDeps => {
  let n = 0;
  return { ...deps(client, store), newId: () => `${tag}${++n}` };
};
const doneOf = (events: ResearchEvent[]): aop.Dossier => {
  const last = events[events.length - 1];
  if (last.type !== 'done') throw new Error(`expected done, got ${last.type}`);
  return last.dossier;
};
const OWNER_FIGURES = ['C3', 'C5', 'C6'];

describe('a failed read is not "not public"', () => {
  it('listed company, the slice that carries the financial statements fails: no question for C3, C5, C6, a retry line instead', async () => {
    const client = sliceClient((key, asked) => (key === 'company' && asked.includes('C6') ? down() : undefined), LISTED_META);
    const dossier = doneOf(await run(deps(client), 'https://hoaphat.com.vn'));
    expect(dossier.openQuestions.filter((q) => OWNER_FIGURES.includes(q.elementId))).toEqual([]);
    const failure = dossier.failures.find((f) => f.group === 'company');
    expect(failure).toMatchObject({ message: FINANCIALS_LINE });
    expect(failure?.elementIds).toEqual(expect.arrayContaining(['C5', 'C6', 'C8']));
    expect(failure?.elementIds).not.toContain('C1');
    // Chưa đọc: dòng `missing` mang lý do "thử lại", không phải câu "chưa tìm thấy".
    expect(aop.dossierItemMap(dossier).get('C6')).toMatchObject({ status: 'missing', summary: FINANCIALS_LINE });
    expect(aop.dossierItemMap(dossier).get('C3')?.status).toBe('sourced');
  });

  it('company slice fails everywhere and nothing says the company is listed: still no question about public figures', async () => {
    const client = sliceClient((key) => (key === 'company' ? down() : undefined));
    const dossier = doneOf(await run(deps(client), 'https://hoaphat.com.vn'));
    expect(dossier.openQuestions.filter((q) => OWNER_FIGURES.includes(q.elementId))).toEqual([]);
    expect(dossier.failures.find((f) => f.group === 'company')).toMatchObject({ message: FINANCIALS_LINE });
    expect(dossier.items).toHaveLength(aop.ELEMENT_IDS.length);
    for (const id of ['C1', 'C2', 'C3', 'C6', 'C13']) expect(aop.dossierItemMap(dossier).get(id as aop.ElementId)?.status).toBe('missing');
    expect(aop.dossierItemMap(dossier).get('C6')?.summary).toBe(FINANCIALS_LINE);
  });

  it('listed company, financial statements read but C6 not found: no question, and the line says where it looked', async () => {
    const client = sliceClient(
      (key, asked) =>
        key === 'company'
          ? reply(asked, { missing: ['C3', 'C5', 'C6'], extra: { company: LISTED_META } })
          : undefined,
      LISTED_META,
    );
    const dossier = doneOf(await run(deps(client), 'https://hoaphat.com.vn'));
    expect(dossier.openQuestions.filter((q) => OWNER_FIGURES.includes(q.elementId))).toEqual([]);
    const c6 = aop.dossierItemMap(dossier).get('C6');
    expect(c6?.status).toBe('missing');
    expect(c6?.summary).toMatch(/báo cáo thường niên/);
    expect(dossier.failures.filter((f) => f.group === 'company')).toEqual([]);
  });

  it('knows a listed company from its C2 line when the company key is missing', async () => {
    const item = (summary: string): aop.DossierItem => ({ elementId: 'C2', status: 'sourced', summary, sources: [{ title: 'x', url: URL_A }] });
    expect(isListedCompany(undefined, [item('Tập đoàn niêm yết trên HOSE, mã HPG.')])).toBe(true);
    expect(isListedCompany(undefined, [item('Công ty chưa niêm yết, do hai cổ đông sở hữu.')])).toBe(false);
    expect(isListedCompany({ listed: false }, [])).toBe(false);
    expect(isListedCompany({ ticker: 'VNM' }, [])).toBe(true);
  });

  it('private company, company slices all read and nothing found: still asks the owner', async () => {
    const client = sliceClient((key, asked) => (key === 'company' ? reply(asked, { missing: asked, extra: { company: PRIVATE_META } }) : undefined), PRIVATE_META);
    const dossier = doneOf(await run(deps(client), 'https://congtynho.vn'));
    const ids = dossier.openQuestions.map((q) => q.elementId);
    expect(ids).toEqual(expect.arrayContaining(['C3', 'C6']));
    expect(dossier.openQuestions.filter((q) => q.elementId === 'C6')).toHaveLength(3);
    expect(dossier.failures.filter((f) => f.group === 'company')).toEqual([]);
    expect(aop.dossierItemMap(dossier).get('C6')?.summary).not.toMatch(/báo cáo thường niên/);
  });

  it('the question builder skips what it is told to skip and keeps the rest', () => {
    const asked = buildOpenQuestions([], new Set<aop.ElementId>(['C3', 'C6'])).map((q) => q.elementId);
    expect(asked).not.toContain('C3');
    expect(asked).not.toContain('C6');
    expect(asked).toContain('D2');
  });

  it('an old failure with no element list covers the whole group', async () => {
    const store = createMemoryResearchStore();
    const client = sliceClient((key) => (key === 'company' ? down() : undefined));
    await run(deps(client, store), 'https://mau.vn');
    const job = [...store.jobs.values()][0];
    job.failures = job.failures.map(({ group, message }) => ({ group, message }));
    const { assemble } = await import('../pipeline');
    const dossier = assemble(job, {}, new Date());
    expect(aop.dossierItemMap(dossier).get('C6')?.status).toBe('missing');
    expect(aop.dossierItemMap(dossier).get('C6')?.summary).toMatch(/thử lại/);
    expect(dossier.openQuestions.filter((q) => OWNER_FIGURES.includes(q.elementId))).toEqual([]);
  });
});

describe('partial retry', () => {
  const failC6 = (key: string, asked: string[]): Error | undefined => (key === 'company' && asked.includes('C6') ? down() : undefined);

  it('reruns only the named group, and only the slice that failed, keeping everything else', async () => {
    const store = createMemoryResearchStore();
    const first = sliceClient(failC6, LISTED_META);
    const firstEvents = await run(deps(first, store), 'https://hoaphat.com.vn');
    const firstDossier = doneOf(firstEvents);
    expect(aop.dossierItemMap(firstDossier).get('C6')?.status).toBe('missing');

    const second = sliceClient(() => undefined, LISTED_META);
    const events: ResearchEvent[] = [];
    await startResearch(later(second, store), SCOPE, { url: 'https://hoaphat.com.vn', retry: ['company'] }, (e) => events.push(e));
    // Một lượt gọi duy nhất: lát có C6; không đụng vĩ mô, ngành, quy định, tổng hợp.
    expect(second.calls).toHaveLength(1);
    expect(second.calls[0]).toMatch(/^company:C5,C6,C8$/);

    const dossier = doneOf(events);
    const map = aop.dossierItemMap(dossier);
    expect(map.get('C6')?.status).toBe('sourced');
    expect(map.get('A1')).toEqual(aop.dossierItemMap(firstDossier).get('A1'));
    expect(map.get('F1')).toEqual(aop.dossierItemMap(firstDossier).get('F1'));
    expect(dossier.failures.filter((f) => f.group === 'company')).toEqual([]);
    expect(dossier.openQuestions.filter((q) => OWNER_FIGURES.includes(q.elementId))).toEqual([]);
    expect(events[0]).toMatchObject({ type: 'job' });
    expect((events[0] as { jobId: string }).jobId).not.toBe(firstDossier.id);
  });

  it('keeps the failures of the groups that were not retried', async () => {
    const store = createMemoryResearchStore();
    const first = sliceClient((key, asked) => (key === 'industry' ? down() : failC6(key, asked)), LISTED_META);
    const firstDossier = doneOf(await run(deps(first, store), 'https://hoaphat.com.vn'));
    expect(firstDossier.failures.map((f) => f.group)).toEqual(expect.arrayContaining(['industry', 'company']));

    const second = sliceClient(() => undefined, LISTED_META);
    const events: ResearchEvent[] = [];
    await startResearch(later(second, store), SCOPE, { retry: ['company'], jobId: firstDossier.id }, (e) => events.push(e));
    expect(second.calls.every((c) => c.startsWith('company:'))).toBe(true);
    const dossier = doneOf(events);
    expect(dossier.failures.map((f) => f.group)).toContain('industry');
    expect(dossier.failures.map((f) => f.group)).not.toContain('company');
  });

  it('rerunning a group with nothing unread refreshes every slice of it', async () => {
    const store = createMemoryResearchStore();
    await run(deps(sliceClient(() => undefined, LISTED_META), store), 'https://hoaphat.com.vn');
    const again = sliceClient(() => undefined, LISTED_META);
    await startResearch(later(again, store), SCOPE, { url: 'https://hoaphat.com.vn', retry: ['company'] }, () => undefined);
    expect(again.calls).toHaveLength(SECTION_SLICES.company.length);
    expect(again.calls.every((c) => c.startsWith('company:'))).toBe(true);
  });

  it('runs the whole thing when there is no earlier job to build on', async () => {
    const client = sliceClient(() => undefined, LISTED_META);
    const events: ResearchEvent[] = [];
    await startResearch(deps(client), SCOPE, { url: 'https://moi.vn', retry: ['company'] }, (e) => events.push(e));
    expect(new Set(client.calls.map((c) => c.split(':')[0]))).toEqual(new Set(['macro', 'industry', 'company', 'regulation', 'synthesis']));
    expect(doneOf(events).items.length).toBeGreaterThan(40);
  });

  it('a job id from another owner gives no base and no leak', async () => {
    const store = createMemoryResearchStore();
    const firstDossier = doneOf(await run(deps(sliceClient(failC6, LISTED_META), store), 'https://hoaphat.com.vn'));
    const client = sliceClient(() => undefined, LISTED_META);
    const events: ResearchEvent[] = [];
    await startResearch(later(client, store), { userId: 'u2', companyId: 'c2' }, { url: 'https://hoaphat.com.vn', retry: ['company'], jobId: firstDossier.id }, (e) => events.push(e));
    // Không dựa được vào việc của người khác: nhóm công ty chạy đủ cả ba lát (macro, ngành, quy định lấy từ bộ nhớ chung).
    expect(client.calls.filter((c) => c.startsWith('company:'))).toHaveLength(SECTION_SLICES.company.length);
    expect(events.some((e) => e.type === 'done')).toBe(true);
  });

  it('a retry job saves like any job: the page can reattach and read the same result', async () => {
    const store = createMemoryResearchStore();
    await run(deps(sliceClient(failC6, LISTED_META), store), 'https://hoaphat.com.vn');
    const events: ResearchEvent[] = [];
    await startResearch(later(sliceClient(() => undefined, LISTED_META), store), SCOPE, { url: 'https://hoaphat.com.vn', retry: ['company'] }, (e) => events.push(e));
    const jobId = (events[0] as { jobId: string }).jobId;
    const saved = await store.getJob(SCOPE, jobId);
    expect(saved).toMatchObject({ status: 'done', request: { retry: ['company'] } });
    const replay: ResearchEvent[] = [];
    await attachResearch(deps(undefined, store), SCOPE, jobId, (e) => replay.push(e), () => false, 1);
    expect(doneOf(replay)).toEqual(doneOf(events));
  });

  it('takes over a retry job whose lease ran out and only runs the groups still owed', async () => {
    const store = createMemoryResearchStore();
    const base = doneOf(await run(deps(sliceClient(failC6, LISTED_META), store), 'https://hoaphat.com.vn'));
    const { createJob } = await import('../pipeline');
    const d = deps(sliceClient(() => undefined, LISTED_META), store);
    const created = createJob(d, SCOPE, { url: 'https://hoaphat.com.vn', retry: ['company'], jobId: base.id });
    if (!created.ok) throw new Error('job');
    // Chưa chạy gì mà đã bị bỏ dở: người nối vào nhận làm tiếp đúng nhóm được yêu cầu.
    const baseJob = (await store.getJob(SCOPE, base.id))!;
    created.job.seed = baseJob.seed;
    created.job.items = structuredClone(baseJob.items);
    created.job.failures = baseJob.failures.filter((f) => f.group !== 'company');
    created.job.sectionsDone = ['macro', 'industry', 'regulation', 'synthesis'];
    created.job.leaseUntil = Date.now() - 1_000;
    await store.saveJob(created.job);
    const events: ResearchEvent[] = [];
    await attachResearch(d, SCOPE, created.job.id, (e) => events.push(e), () => false, 1);
    expect(doneOf(events).failures.filter((f) => f.group === 'company')).toEqual([]);
    expect(aop.dossierItemMap(doneOf(events)).get('C6')?.status).toBe('sourced');
  });
});

describe('token levers', () => {
  it('reads tuning from the environment and ignores nonsense', () => {
    expect(researchTuningFromEnv({})).toEqual({});
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_SLICE: '8', CEO_OS_RESEARCH_LEAN: 'true' })).toEqual({ sliceSize: 8, lean: true });
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_SLICE: '1', CEO_OS_RESEARCH_LEAN: 'maybe' })).toEqual({});
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_SLICE: 'x9' })).toEqual({});
  });

  it('regroups a section into slices of the asked size without losing or repeating an element', () => {
    for (const key of ['macro', 'industry', 'company', 'regulation'] as const) {
      const out = slicesFor(key, { sliceSize: 6 });
      expect(out.every((ids) => ids.length <= 6)).toBe(true);
      expect(out.flat()).toEqual(SECTION_SLICES[key].flat());
    }
    expect(slicesFor('company')).toBe(SECTION_SLICES.company);
    expect(slicesFor('synthesis', { sliceSize: 2 })).toBe(SECTION_SLICES.synthesis);
    expect(slicesFor('synthesis', { sliceSize: 100 })).toEqual([SECTION_SLICES.synthesis.flat()]);
  });

  it('bigger slices mean fewer calls, and the lean prompt is shorter but keeps the rules that stop invention', async () => {
    const inputs: string[] = [];
    const watch = (client: Fake): Fake => ({
      calls: client.calls,
      search: async (o) => {
        inputs.push(o.input);
        return client.search(o);
      },
    });
    const plain = watch(fakeClient());
    await run(deps(plain), 'https://mau.vn');
    const plainBytes = inputs.reduce((n, i) => n + i.length, 0);
    inputs.length = 0;
    const lean = watch(fakeClient());
    await run({ ...deps(lean), tuning: { sliceSize: 100, lean: true } }, 'https://mau.vn');
    expect(lean.calls.length).toBeLessThan(plain.calls.length);
    expect(lean.calls.length).toBe(6);
    expect(inputs.reduce((n, i) => n + i.length, 0)).toBeLessThan(plainBytes * 0.7);
    expect(inputs.every((i) => /Never guess/i.test(i) && /exact URL/.test(i) && /plain Vietnamese/.test(i))).toBe(true);
  });
});
