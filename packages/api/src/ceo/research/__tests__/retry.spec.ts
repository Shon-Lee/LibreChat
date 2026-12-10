import { aop } from 'librechat-data-provider';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import type { ResearchCall, ResearchClient } from '../client';
import { SECTION_ELEMENTS, SECTION_SLICES } from '../elements';
import { createMemoryResearchStore } from '../store';
import { startResearch } from '../pipeline';
import { rejectionNote } from '../prompts';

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
    ...over,
  };
}

async function run(d: ResearchDeps): Promise<aop.Dossier> {
  const events: ResearchEvent[] = [];
  await startResearch(d, SCOPE, { url: 'https://mau.vn' }, (e) => events.push(e));
  const done = events.at(-1);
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
    expect(f(d, 'F4')).toBeUndefined();
    expect(f(d, 'F1')).toBeUndefined();
    const fail = d.failures.find((x) => x.group === 'synthesis');
    expect(fail?.elementIds).toEqual(expect.arrayContaining(['F4', 'F1']));
    // Lát G vẫn vào hồ sơ.
    expect(f(d, 'G5')?.status).toBe('inferred');
  });

  it('a thrown error on the second try keeps what the first try had and still lists the failed items', async () => {
    const c = client((_a, attempt) => (attempt === 1 ? JSON.stringify({ items: [item('F1'), good(direction('Vùng mới', undefined))] }) : new Error('timeout')));
    const d = await run(deps(c));
    expect(f(d, 'F1')?.status).toBe('inferred');
    expect(f(d, 'F4')).toBeUndefined();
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
