import { aop } from 'librechat-data-provider';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import type { ResearchCall, ResearchClient } from '../client';
import { DEFAULT_SYNTHESIS_MS, startResearch } from '../pipeline';
import { SECTION_ELEMENTS, SECTION_SLICES } from '../elements';
import { createMemoryResearchStore } from '../store';
import { CeoAiError } from '../../ai/types';
import { rejectionNote } from '../prompts';
import { liquidityItem } from '../synth';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
const RULES = ['Các nguyên tắc kiểm được:', ...[1, 2, 3, 4, 5, 6].map((n) => `${n}. Quy tắc ${n}: kiểm một con số hay một văn bản.`)].join('\n');
const SCOPE = { userId: 'u1', companyId: 'c1' };

const option = (o: '0' | 'A' | 'B', direction: string, kind: string | undefined, basis: string[] = ['C3', 'C6']) => ({
  kind: 'option',
  direction,
  ...(kind ? { directionKind: kind } : {}),
  basis,
  option: o,
  summary: `Phương án ${o}.`,
  scoreAgainstD1: 'Phục vụ mục tiêu số 1.',
  gains: ['Thêm khách'],
  giveUps: ['Vốn'],
  constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: 'Cần ít hơn 2057 tỷ tiền dùng được.' }],
});
const direction = (name: string, kind: string | undefined, basis?: string[]) => (['0', 'A', 'B'] as const).map((o) => option(o, name, kind, basis));

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  elementId: id,
  status: id === 'F1' || id === 'F4' || id === 'G5' || id === 'G7' || id === 'D1' || id === 'B11' ? 'inferred' : 'sourced',
  summary: `Dữ kiện của ${id}.`,
  basis: ['C6'],
  sources: [{ title: 'Nguồn', url: `${URL_A}#page=3` }],
  ...(id === 'C3' ? { figures: [{ label: 'Nhân sự', value: 100, unit: 'người', period: '2024' }] } : {}),
  ...(id === 'G7' ? { figures: [{ label: 'Nhân sự', value: 100, unit: 'người', period: '2024' }] } : {}),
  ...(id === 'E1' ? { figures: [{ label: 'Tiền dùng được', value: 2057, unit: 'tỷ đồng', period: 'Q3/2026' }] } : {}),
  ...(id === 'G5' ? { summary: RULES } : {}),
  ...(id === 'G4' ? { entries: [{ kind: 'risk', title: 'Thuế', why: 'Mỹ điều tra.', likelihood: 'medium', impact: 'high', polarity: 'risk', mitigation: 'Giữ hai thị trường xuất khẩu.', url: URL_A }] } : {}),
  ...extra,
});
const kindsOf = (entries: unknown[]): Set<string> => new Set((entries as { directionKind?: string }[]).flatMap((e) => (e.directionKind ? [e.directionKind] : [])));
const reviews = (kept: Set<string>) =>
  aop.DIRECTION_KINDS.map((k) => ({ directionKind: k, kept: kept.has(k), line: kept.has(k) ? 'Vì sao chọn: công ty có 100 người, đủ làm thêm.' : 'Hồ sơ không có dữ kiện cho loại này.', basis: ['C3'] }));
const good = (entries: unknown[]) => ({ elementId: 'F4', status: 'inferred', summary: 'Hướng đi (C3, C6).', basis: ['C3', 'C6'], entries, kindsConsidered: reviews(kindsOf(entries)) });

type Reply = (asked: string[], attempt: number, input: string, timeoutMs: number) => string | Error | undefined;

interface Fake extends ResearchClient {
  calls: string[];
  timeouts: Record<string, number>;
  inputs: string[];
}

/** Lát nào hỏi F4 thì cho `onF` quyết định theo số lần đã gọi lát đó; các lát khác trả bình thường. */
function client(onF: Reply): Fake {
  const calls: string[] = [];
  const timeouts: Record<string, number> = {};
  const inputs: string[] = [];
  const seen = new Map<string, number>();
  return {
    calls,
    timeouts,
    inputs,
    async search({ input, timeoutMs }): Promise<ResearchCall> {
      const key =
        (['macro', 'industry', 'company', 'regulation'] as const).find(
          (k) => input.includes({ macro: 'SECTION: general Vietnam macro', industry: 'SECTION: the industry factors', company: 'SECTION: the company itself', regulation: 'SECTION: regulation' }[k]),
        ) ?? 'synthesis';
      const asked = SECTION_ELEMENTS[key].filter((id) => input.includes(`- ${id} `));
      const tag = `${key}:${asked.join(',')}`;
      calls.push(tag);
      timeouts[tag] = timeoutMs;
      if (key === 'synthesis') inputs.push(input);
      const slot = asked.includes('F4') ? 'synthesis:F' : tag;
      const attempt = (seen.get(slot) ?? 0) + 1;
      seen.set(slot, attempt);
      let made: string | Error | undefined;
      if (key === 'synthesis' && asked.includes('F4')) made = onF(asked, attempt, input, timeoutMs);
      if (made instanceof Error) throw made;
      const meta = { company: { name: 'Công ty Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b' } };
      const text = made ?? JSON.stringify({ items: asked.map((id) => item(id, id === 'F4' ? good(direction('Vùng mới: miền Trung', 'region')) : {})), ...(key === 'company' ? meta : {}) });
      return { text, observedUrls: [URL_A], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

function deps(c: ResearchClient, over: Partial<ResearchDeps> = {}): ResearchDeps {
  let n = 0;
  return {
    client: c,
    store: createMemoryResearchStore(),
    readSite: async () => ({ companyName: 'Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b', products: [], pagesRead: [], summary: '' }),
    newId: () => `job${++n}`,
    callTimeoutMs: 5_000,
    totalBudgetMs: 60_000,
    // Các phép thử này đếm lượt hỏi lại của F4 ở chế độ một lượt; chế độ hai lượt có spec riêng (kinds.spec.ts).
    tuning: { splitKinds: false },
    ...over,
  };
}

async function run(d: ResearchDeps): Promise<aop.Dossier> {
  const events: ResearchEvent[] = [];
  await startResearch(d, SCOPE, { url: 'https://mau.vn' }, (e) => events.push(e));
  const done = events[events.length - 1];
  if (done?.type !== 'done') throw new Error('not done');
  return done.dossier;
}

const isF = (t: string): boolean => /^synthesis:(F1,)?F4$/.test(t);
const f = (d: aop.Dossier, id: string) => d.items.find((i) => i.elementId === id);
const directions = (d: aop.Dossier) => [...new Set((f(d, 'F4')?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.direction] : [])))];

let warn: jest.SpyInstance;
const logged = () => warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('research item rejected')).map((l) => JSON.parse(l) as Record<string, unknown>);
beforeEach(() => {
  warn = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('synthesis in two steps: D1 first, then F4 reads it', () => {
  it('the slice with D1 runs before the slice with F4, and F4 gets the D1 answer in its findings', async () => {
    const c = client(() => undefined);
    await run(deps(c));
    const d1 = c.calls.findIndex((t) => t.startsWith('synthesis:') && t.includes('D1'));
    const f4 = c.calls.findIndex(isF);
    expect(d1).toBeGreaterThanOrEqual(0);
    expect(d1).toBeLessThan(f4);
    const input = c.inputs.find((i) => i.includes('- F4 ')) ?? '';
    expect(input).toContain('D1 ');
    expect(input).toContain('Dữ kiện của D1.');
  });

  it('what the owner answered about a kind goes into the synthesis findings', async () => {
    const c = client(() => undefined);
    const d = deps(c);
    const events: ResearchEvent[] = [];
    await startResearch(d, SCOPE, { url: 'https://mau.vn', ownerAnswers: [{ directionKind: 'region', answer: 'Thị phần của công ty ở miền Bắc là 4%' }] }, (e) => events.push(e));
    const input = c.inputs.find((i) => i.includes('- F4 ')) ?? '';
    expect(input).toMatch(/OWNER ANSWERS/);
    expect(input).toContain('Vùng mới (region): Thị phần của công ty ở miền Bắc là 4%');
  });
});

describe('synthesis retry when F1 or F4 is rejected', () => {
  const noKind = JSON.stringify({ items: [item('F1'), good(direction('Vùng mới: miền Trung', undefined))] });

  it('a direction with no kind is rejected, rerun once naming the rule, and the second answer lands', async () => {
    const c = client((_a, attempt) => (attempt === 1 ? noKind : undefined));
    const d = await run(deps(c));
    const fCalls = c.calls.filter(isF);
    expect(fCalls).toHaveLength(2);
    // Lần hai chỉ hỏi mục bị loại, không hỏi lại F1 đã đạt.
    expect(fCalls[1]).toBe('synthesis:F4');
    const retry = c.inputs.find((i) => i.includes('was rejected')) ?? '';
    expect(retry).toMatch(/- F4: every option entry needs "directionKind"/);
    expect(retry).not.toContain('Phương án');
    expect(f(d, 'F4')?.status).toBe('inferred');
    expect(directions(d)).toEqual(['Vùng mới: miền Trung']);
    expect(f(d, 'F1')?.status).toBe('inferred');
    expect(d.failures.find((x) => x.group === 'synthesis')).toBeUndefined();
    // Lát G không bị gọi lại.
    expect(c.calls.filter((t) => t.startsWith('synthesis:G5'))).toHaveLength(1);
  });

  it('logs the element id and the rule per rejection, never the content', async () => {
    const c = client((_a, attempt) => (attempt === 1 ? noKind : undefined));
    await run(deps(c));
    const rows = logged();
    expect(rows).toContainEqual(expect.objectContaining({ section: 'synthesis', elementId: 'F4', rule: 'no_direction_kind', attempt: 1 }));
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(['attempt', 'elementId', 'level', 'msg', 'rule', 'section']);
    expect(JSON.stringify(rows)).not.toMatch(/Phương án|Vùng mới/);
  });

  it('names every distinct rule that failed: basis ids not in the findings, a missing option, a repeated kind', async () => {
    const entries = [...direction('Vùng mới', 'region', ['Z9']), ...direction('Xuất khẩu', 'export').slice(0, 2)];
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('F1'), good(entries)] }) : undefined));
    await run(deps(c));
    const rules = logged().filter((r) => r.attempt === 1).map((r) => r.rule);
    expect(rules).toEqual(expect.arrayContaining(['unknown_basis', 'missing_option']));
  });

  it('F1 and F4 missing from the reply count as rejected and are asked again', async () => {
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('D1')] }) : undefined));
    const d = await run(deps(c));
    expect(logged()).toContainEqual(expect.objectContaining({ elementId: 'F4', rule: 'absent' }));
    expect(c.calls.filter(isF)).toHaveLength(2);
    expect(f(d, 'F4')?.status).toBe('inferred');
    expect(f(d, 'F1')?.status).toBe('inferred');
  });

  it('F4 with one usable direction is kept without another call, and the shortfall is logged', async () => {
    const one = good(direction('Vùng mới: miền Trung', 'region'));
    const c = client(() => JSON.stringify({ items: [item('F1', { summary: 'Tầm nhìn lần đầu.' }), one] }));
    const d = await run(deps(c));
    expect(c.calls.filter(isF)).toHaveLength(1);
    expect(logged()).toContainEqual(expect.objectContaining({ elementId: 'F4', rule: 'too_few_directions' }));
    expect(directions(d)).toHaveLength(1);
    expect(f(d, 'F1')?.summary).toBe('Tầm nhìn lần đầu.');
  });

  it('keeps F1 from the first answer when only F4 had to be rerun', async () => {
    const c = client((_a, attempt) =>
      attempt === 1 ? JSON.stringify({ items: [item('F1', { summary: 'Tầm nhìn lần đầu.' }), good(direction('Vùng mới', undefined))] }) : JSON.stringify({ items: [good(direction('Xuất khẩu: sang Mỹ', 'export'))] }),
    );
    const d = await run(deps(c));
    expect(f(d, 'F1')?.summary).toBe('Tầm nhìn lần đầu.');
    expect(directions(d)).toEqual(['Xuất khẩu: sang Mỹ']);
  });

  it('rejected twice: F4 and F1 go to failures and nothing is made up', async () => {
    const bad = JSON.stringify({ items: [{ ...item('F1'), basis: [] }, good(direction('Vùng mới', undefined))] });
    const c = client(() => bad);
    const d = await run(deps(c));
    expect(c.calls.filter(isF)).toHaveLength(2);
    // Dossier luôn đủ 87 dòng: F4 và F1 là `missing` kèm lý do bấm chạy lại, không bịa gì.
    expect(d.items).toHaveLength(aop.ELEMENT_IDS.length);
    expect(f(d, 'F4')).toMatchObject({ status: 'missing', summary: expect.stringMatching(/bấm chạy lại phần này/) });
    expect(f(d, 'F1')).toMatchObject({ status: 'missing', summary: expect.stringMatching(/bấm chạy lại phần này/) });
    const fail = d.failures.find((x) => x.group === 'synthesis');
    expect(fail?.elementIds).toEqual(expect.arrayContaining(['F4', 'F1']));
    // Lát G vẫn vào hồ sơ.
    expect(f(d, 'G5')?.status).toBe('inferred');
  });

  it('a thrown error on the second try keeps what the first try had and still lists the failed items', async () => {
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('F1'), good(direction('Vùng mới', undefined))] }) : new Error('timeout')));
    const d = await run(deps(c));
    expect(f(d, 'F1')?.status).toBe('inferred');
    expect(f(d, 'F4')?.status).toBe('missing');
    expect(d.failures.find((x) => x.group === 'synthesis')?.elementIds).toEqual(['F4']);
  });

  it('an option that says "unknown" against an E1 figure that exists is repaired in code with the ceiling, with no extra call', async () => {
    const unknown = direction('Vùng mới: miền Trung', 'region').map((o) => ({ ...o, constraintChecks: [{ elementId: 'E1', verdict: 'unknown', note: 'Chưa rõ.' }] }));
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('F1'), good(unknown)] }) : undefined));
    const d = await run(deps(c));
    expect(logged()).not.toContainEqual(expect.objectContaining({ rule: 'unknown_with_figure' }));
    expect(c.inputs.some((i) => i.includes('was rejected'))).toBe(false);
    const entries = (f(d, 'F4')?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e] : []));
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.filter((e) => e.option === '0').every((e) => e.constraintChecks.every((x) => x.verdict === 'ok'))).toBe(true);
    expect(entries.filter((e) => e.option !== '0').flatMap((e) => e.constraintChecks.filter((x) => x.elementId === 'E1')).every((x) => /Trần tiền dùng được/.test(x.note))).toBe(true);
  });

  it('an option that needs new equipment, marked "ok" on E1 from its first step, is repaired in code and logged, with no extra call', async () => {
    const heavy = direction('Vùng mới: miền Trung', 'region').map((o) =>
      o.option === 'B' ? { ...o, summary: 'Mua thiết bị mới.', constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: 'Chỉ so sánh kỹ thuật, chưa chào giá.' }, { elementId: 'E2', verdict: 'ok', note: 'Công suất còn dư.' }] } : o,
    );
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('F1'), good(heavy)] }) : undefined));
    const d = await run(deps(c));
    expect(logged()).toContainEqual(expect.objectContaining({ elementId: 'F4', rule: 'ok_on_first_step', attempt: 1 }));
    expect(c.inputs.some((i) => i.includes('was rejected'))).toBe(false);
    const checks = (f(d, 'F4')?.entries ?? []).flatMap((e) => (e.kind === 'option' && e.option === 'B' ? e.constraintChecks.filter((x) => x.elementId === 'E1') : []));
    expect(checks[0]?.verdict).toBe('unknown');
    expect(checks[0]?.note).toMatch(/Trần tiền dùng được/);
  });

  it('a valid first answer is not retried', async () => {
    const c = client(() => undefined);
    await run(deps(c));
    expect(c.calls.filter((t) => t.startsWith('synthesis'))).toHaveLength(2);
    expect(c.inputs.some((i) => i.includes('was rejected'))).toBe(false);
  });
});

describe('synthesis keeps its own time when the earlier sections used the budget', () => {
  it('gets a full call timeout and a retry window even when the total budget is already spent', async () => {
    const c = client(() => undefined);
    await run(deps(c, { callTimeoutMs: 170_000, totalBudgetMs: 1 }));
    expect(c.timeouts['synthesis:F1,F4']).toBeGreaterThan(100_000);
    expect(c.timeouts['synthesis:G5,G7,D1,B11']).toBeGreaterThan(100_000);
    const macro = Object.entries(c.timeouts).find(([k]) => k.startsWith('macro:'));
    expect(macro?.[1]).toBeLessThanOrEqual(5_000);
  });

  it('a rejected F4 is still retried after the budget ran out', async () => {
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('F1'), good(direction('Vùng mới', undefined))] }) : undefined));
    const d = await run(deps(c, { callTimeoutMs: 170_000, totalBudgetMs: 1 }));
    expect(f(d, 'F4')?.status).toBe('inferred');
  });
});

describe('the two synthesis calls keep the same set of items', () => {
  it('slices together cover exactly the synthesis elements, each once', () => {
    expect(SECTION_SLICES.synthesis.flat().sort()).toEqual([...SECTION_ELEMENTS.synthesis].sort());
    expect(SECTION_SLICES.synthesis[0]).toEqual(['F4', 'F1']);
  });

  it('the rejection note names only the rule and the element id', () => {
    const note = rejectionNote([{ elementId: 'F4', rule: 'missing_option' }]);
    expect(note).toMatch(/- F4: every direction needs all three options/);
    expect(note).not.toMatch(/\d{3}/);
  });
});

describe('synthesis timeout', () => {
  it('synthesis calls get their own 300 s while search calls keep theirs', async () => {
    expect(DEFAULT_SYNTHESIS_MS).toBe(300_000);
    const c = client(() => undefined);
    await run(deps(c, { callTimeoutMs: 170_000, totalBudgetMs: 900_000 }));
    for (const [tag, ms] of Object.entries(c.timeouts)) {
      if (tag.startsWith('synthesis')) expect(ms).toBe(300_000);
      else expect(ms).toBeLessThanOrEqual(170_000);
    }
  });

  it('the synthesis timeout is configurable and leaves the search timeout alone', async () => {
    const c = client(() => undefined);
    await run(deps(c, { callTimeoutMs: 5_000, synthesisTimeoutMs: 42_000 }));
    expect(c.timeouts['synthesis:F1,F4']).toBe(42_000);
    expect(c.timeouts['macro:' + SECTION_ELEMENTS.macro.slice(0, 1).join(',')] ?? 5_000).toBeLessThanOrEqual(5_000);
  });
});

describe('a failed synthesis never takes F1 and F4 out of the dossier', () => {
  const timedOut: ResearchClient = {
    async search() {
      throw new CeoAiError('CEO_AI_TIMEOUT', '');
    },
  };

  it('first run, synthesis times out: all 87 items, F1 and F4 missing with a reason the screen can show', async () => {
    const real = client(() => undefined);
    const wrapped: ResearchClient = { search: async (o) => (/SECTION: (general Vietnam macro|the industry|the company|regulation)/.test(o.input) ? real.search(o) : timedOut.search(o)) };
    const d = await run(deps(wrapped));
    expect(d.items).toHaveLength(aop.ELEMENT_IDS.length);
    for (const id of ['F1', 'F4', 'D1', 'G5']) expect(f(d, id)).toMatchObject({ status: 'missing', summary: expect.stringMatching(/bấm chạy lại phần này/) });
    expect(d.failures.find((x) => x.group === 'synthesis')?.elementIds).toEqual(expect.arrayContaining(['F1', 'F4']));
    expect(logged()).toContainEqual(expect.objectContaining({ section: 'synthesis', elementId: 'F4', rule: 'call_failed' }));
  });

  it('retry whose synthesis times out: F1 and F4 stay exactly as they were, still 87 items, failure recorded', async () => {
    const store = createMemoryResearchStore();
    const first = await run(deps(client(() => undefined), { store }));
    expect(f(first, 'F4')?.status).toBe('inferred');
    const events: ResearchEvent[] = [];
    await startResearch(deps(timedOut, { store, newId: () => 'job-retry' }), SCOPE, { url: 'https://mau.vn', retry: ['synthesis'] }, (e) => events.push(e));
    const done = events[events.length - 1];
    if (done?.type !== 'done') throw new Error('not done');
    expect(done.dossier.items).toHaveLength(aop.ELEMENT_IDS.length);
    expect(f(done.dossier, 'F1')).toEqual(f(first, 'F1'));
    expect(f(done.dossier, 'F4')).toEqual(f(first, 'F4'));
    expect(done.dossier.failures.find((x) => x.group === 'synthesis')).toBeDefined();
  });
});

describe('E1 comes from C6 when the statements hold the cash', () => {
  const c6 = (extra: Record<string, unknown> = {}) =>
    item('C6', {
      figures: [
        { label: 'Tiền và tương đương tiền', value: 1242.214, unit: 'tỷ đồng', period: 'Q3/2026', key: 'cash', consolidated: true },
        { label: 'Tiền gửi có kỳ hạn', value: 82.583, unit: 'tỷ đồng', period: 'Q3/2026', key: 'term_deposits', consolidated: true },
        { label: 'Tiền và tương đương tiền', value: 900, unit: 'tỷ đồng', period: '2025', key: 'cash', consolidated: true },
      ],
      ...extra,
    });

  it('liquidityItem fills only the latest period, with the sources of C6', () => {
    const e1 = liquidityItem([c6() as aop.DossierItem, { elementId: 'E1', status: 'missing', summary: 'Chưa tìm được nguồn.' }]);
    expect(e1).toMatchObject({ elementId: 'E1', status: 'sourced' });
    expect(e1?.summary).toBe('Theo báo cáo hợp nhất quý III/2026: tiền 1.242,21 + tiền gửi có kỳ hạn 82,58 = 1.324,8 tỷ đồng.');
    expect(e1?.figures?.map((x) => `${x.key}:${x.period}:${x.value}`)).toEqual(['cash:Q3/2026:1242.214', 'term_deposits:Q3/2026:82.583']);
    expect(e1?.sources).toEqual((c6() as aop.DossierItem).sources);
    expect(liquidityItem([c6() as aop.DossierItem])?.elementId).toBe('E1');
  });

  it('does not touch an E1 that has its own cash figures, or a C6 with no source', () => {
    const own = { elementId: 'E1', status: 'sourced', summary: 'Có số.', figures: [{ label: 'Tiền', value: 10, unit: 'tỷ đồng', period: 'Q3/2026', key: 'cash' }], sources: [{ title: 'x', url: URL_A }] } as aop.DossierItem;
    expect(liquidityItem([c6() as aop.DossierItem, own])).toBeUndefined();
    expect(liquidityItem([c6({ sources: undefined }) as aop.DossierItem])).toBeUndefined();
    expect(liquidityItem([c6({ status: 'missing' }) as aop.DossierItem])).toBeUndefined();
  });

  it('a dossier with E1 missing and C6 keyed: E1 is filled, and every E1 check of options A and B carries the ceiling', async () => {
    const store = createMemoryResearchStore();
    await run(deps(client(() => undefined), { store }));
    const job = [...store.jobs.values()][0];
    job.items = job.items.map((i) => (i.elementId === 'C6' ? (c6() as aop.DossierItem) : i.elementId === 'E1' ? { elementId: 'E1', status: 'missing', summary: 'Chưa tìm được nguồn.' } : i));
    job.failures = [{ group: 'regulation', message: 'Chưa đọc được quy định và rủi ro lần này, thử lại.', elementIds: ['E1', 'E2'] }];
    await store.saveJob(job);
    const unknown = direction('Vùng mới: miền Trung', 'region').map((o) => ({ ...o, constraintChecks: [{ elementId: 'E1', verdict: 'unknown', note: 'Chưa có trần E1.' }] }));
    const c = client(() => JSON.stringify({ items: [item('F1'), good(unknown)] }));
    const events: ResearchEvent[] = [];
    await startResearch(deps(c, { store, newId: () => 'job-retry' }), SCOPE, { url: 'https://mau.vn', retry: ['synthesis'] }, (e) => events.push(e));
    const done = events[events.length - 1];
    if (done?.type !== 'done') throw new Error('not done');
    const e1 = f(done.dossier, 'E1');
    expect(e1?.status).toBe('sourced');
    expect(e1?.summary).toMatch(/quý III\/2026: tiền 1\.242,21 \+ tiền gửi có kỳ hạn 82,58 = 1\.324,8 tỷ đồng/);
    expect(done.dossier.failures.flatMap((x) => x.elementIds ?? [])).not.toContain('E1');
    const checks = (f(done.dossier, 'F4')?.entries ?? []).flatMap((e) => (e.kind === 'option' && e.option !== '0' ? e.constraintChecks.filter((x) => x.elementId === 'E1') : []));
    expect(checks).toHaveLength(2);
    for (const x of checks) expect(x.note).toMatch(/Trần tiền dùng được khoảng 1\.324,8 tỷ đồng/);
  });
});
