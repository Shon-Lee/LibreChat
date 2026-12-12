import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { NormalizedSection } from '../normalize';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import { UNEXAMINED, groundSynthesis } from '../synth';
import { SECTION_ELEMENTS } from '../elements';
import { createMemoryResearchStore } from '../store';
import { digestItems, kindReviewText, synthesisPrompt } from '../prompts';
import { researchTuningFromEnv } from '../tuning';
import { startResearch } from '../pipeline';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
const SRC = [{ title: 'Nguồn', url: URL_A }];
const fig = (label: string, value: number, unit: string, period: string): aop.DossierFigure => ({ label, value, unit, period });
const sourced = (elementId: aop.ElementId, summary: string, figures: aop.DossierFigure[] = []): aop.DossierItem => ({ elementId, status: 'sourced', summary, sources: SRC, ...(figures.length ? { figures } : {}) });

/** Công ty niêm yết có kế hoạch lỗ và mục tiêu số 1 là giữ tiền mặt (số của hồ sơ PNJ). */
const LOSS: aop.DossierItem[] = [
  sourced('C6', 'Báo cáo hợp nhất 2024 và 2025.', [
    fig('Doanh thu thuần hợp nhất', 35410.59, 'tỷ đồng', '2025'),
    fig('Lợi nhuận gộp hợp nhất', 7683.85, 'tỷ đồng', '2025'),
    fig('Lợi nhuận sau thuế hợp nhất', 2828.5, 'tỷ đồng', '2025'),
  ]),
  sourced('C8', 'Hàng tồn kho bình quân 192,92 ngày giá vốn.', [fig('Số ngày tồn kho', 192.92, 'ngày', '2025')]),
  sourced('C12', 'Kế hoạch 2026 điều chỉnh: lỗ sau thuế vì dự phòng mua lại hay đổi hàng đã bán.', [fig('Lợi nhuận sau thuế kế hoạch 2026', -6270.554, 'tỷ đồng', '2026'), fig('Dự phòng mua lại hay đổi hàng đã bán', 7071, 'tỷ đồng', '2026')]),
  sourced('B10', 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.', [fig('Thị phần đối thủ', 32.4, '%', '2025')]),
  sourced('D1', 'Giữ tiền mặt.'),
];
const HEALTHY = LOSS.map((i) => (i.elementId === 'D1' ? sourced('D1', 'Giữ biên lãi.') : i.elementId === 'C12' ? sourced('C12', 'Kế hoạch 2026 có lãi.', [fig('Lợi nhuận sau thuế kế hoạch 2026', 3000, 'tỷ đồng', '2026')]) : i));

const LINK = ' Phục vụ mục tiêu số 1: giữ tiền mặt.';
const option = (direction: string, kind: string, o: '0' | 'A' | 'B') => ({
  kind: 'option',
  direction,
  directionKind: kind,
  basis: ['C12'],
  option: o,
  summary: 'Đổi điều khoản.',
  scoreAgainstD1: 'Giữ tiền mặt.',
  gains: ['a'],
  giveUps: ['b'],
  constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: o === '0' ? 'Giữ nguyên.' : 'Không cần vốn thêm.' }],
});
const direction = (name: string, kind: string) => (['0', 'A', 'B'] as const).map((o) => option(name, kind, o));
const review = (directionKind: string, kept: boolean, line: string) => ({ directionKind, kept, line: kept && !line.includes('mục tiêu số 1') ? line + LINK : line, basis: ['C12'] });
const rest = (except: string[]) => aop.DIRECTION_KINDS.filter((k) => !except.includes(k)).map((k) => review(k, false, 'Hồ sơ không có dữ kiện cho loại này.'));
const f4 = (over: Record<string, unknown>): aop.DossierItem => ({ elementId: 'F4', status: 'inferred', summary: 'Hướng đi.', basis: ['C12'], ...over }) as aop.DossierItem;
const ground = (item: aop.DossierItem, findings: aop.DossierItem[]) => {
  const out = { items: [item], invalid: [], rejected: [], extra: {}, stats: { accepted: 1, dropped: 0, downgraded: 0, aged: 0, noMitigation: 0 } } as unknown as NormalizedSection;
  groundSynthesis(out, digestItems(findings), findings);
  return { f4: out.items.find((i) => i.elementId === 'F4'), rules: out.rejected.map((r) => r.rule) };
};
const kindsOf = (item?: aop.DossierItem): string[] => [...new Set((item?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.directionKind as string] : [])))];

/** Bốn loại đã qua kiểm, xếp: vùng mới, liên minh, xuất khẩu, rồi xử lý rủi ro; chỉ giữ được ba. */
const FOUR = (): aop.DossierItem =>
  f4({
    kindsConsidered: [
      review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.'),
      review('alliance', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần, qua nhà phân phối.'),
      review('export', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần, bán ra ngoài nước.'),
      review('defend', true, 'Khoản dự phòng mua lại hay đổi hàng đã bán là 7071 tỷ, và kế hoạch 2026 lỗ 6270,554 tỷ.'),
      ...rest(['region', 'alliance', 'export', 'defend']),
    ],
    entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Liên minh: nhà phân phối', 'alliance'), ...direction('Xuất khẩu: thị trường mới', 'export'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
  });

describe('F4 under cash pressure keeps "defend" ahead of the lower-ranked kinds (forced)', () => {
  it('a loss plan with D1 = hold cash: the threat is kept even when the model ranked it fourth, and the last-ranked kind is the one that drops', () => {
    const { f4: kept } = ground(FOUR(), LOSS);
    expect(kindsOf(kept)).toEqual(expect.arrayContaining(['defend', 'region', 'alliance']));
    expect(kindsOf(kept)).not.toContain('export');
    expect(kindsOf(kept)).toHaveLength(3);
    const exp = kept?.kindsConsidered?.find((r) => r.directionKind === 'export');
    expect(exp).toMatchObject({ kept: false, line: 'Lợi ích nhỏ hơn các hướng đã giữ.' });
  });

  it('a healthy dossier keeps the model ranking: the fourth kind drops', () => {
    const { f4: kept } = ground(FOUR(), HEALTHY);
    expect(kindsOf(kept)).toEqual(['region', 'alliance', 'export']);
  });

  it('a threat that fails its own checks is not forced in', () => {
    const made = FOUR();
    (made.kindsConsidered as aop.KindReview[]).find((r) => r.directionKind === 'defend')!.line = 'Doanh thu thuần hợp nhất 35410,59 tỷ.' + LINK;
    expect(kindsOf(ground(made, LOSS).f4)).not.toContain('defend');
  });
});

describe('own_scale: the method code for a stake that is not the company\'s own scale', () => {
  it('macro_stake and total_stake are still logged, with own_scale beside them', () => {
    const findings = [...LOSS, sourced('A7', 'Đầu tư công cả nước.', [fig('Vốn đầu tư công giải ngân', 809390, 'tỷ đồng', '11 tháng 2026')])];
    const made = f4({
      kindsConsidered: [review('alliance', true, 'Cả nước giải ngân 809390 tỷ đồng vốn đầu tư công, nên đáng ưu tiên liên minh.'), review('streamline', true, 'Doanh thu thuần hợp nhất 35410,59 tỷ, tinh gọn giúp giữ tiền.'), review('defend', true, 'Khoản dự phòng 7071 tỷ.'), ...rest(['alliance', 'streamline', 'defend'])],
      entries: [...direction('Liên minh: nhà phân phối', 'alliance'), ...direction('Tinh gọn: chi phí', 'streamline'), ...direction('Xử lý rủi ro lớn nhất: dự phòng', 'defend')],
    });
    const { rules } = ground(made, findings);
    expect(rules).toEqual(expect.arrayContaining(['macro_stake', 'total_stake', 'own_scale']));
  });
});

describe('a kind the model leaves out is listed as "Chưa xét lần này", not dropped from the nine', () => {
  it('seven kinds are listed with a reason and two are absent: the two appear with the unexamined line, and the summary names them', () => {
    const made = f4({
      kindsConsidered: [review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.'), review('defend', true, 'Khoản dự phòng 7071 tỷ, kế hoạch lỗ 6270,554 tỷ.'), ...rest(['region', 'defend', 'green', 'direct'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Xử lý rủi ro lớn nhất: dự phòng', 'defend')],
    });
    const { f4: kept, rules } = ground(made, LOSS);
    const list = kept?.kindsConsidered ?? [];
    expect(list).toHaveLength(aop.DIRECTION_KINDS.length);
    expect(list.filter((r) => r.line === UNEXAMINED).map((r) => r.directionKind).sort()).toEqual(['direct', 'green']);
    expect(kept?.summary).toContain('Chưa xét lần này: ');
    expect(rules).toContain('kinds_skipped');
    expect(aop.DossierItemSchema.safeParse(kept).success).toBe(true);
  });
});

describe('the F4 prompt in two steps', () => {
  const seed = undefined;
  const now = new Date('2026-12-11T00:00:00Z');
  const digest = digestItems(LOSS);

  it('the kind step asks for the nine stakes and no entries; the option step carries the decided kinds and the entry shape', () => {
    const kinds = synthesisPrompt(now, 'mau.vn', seed, digest, false, ['F4'], '', 'kinds');
    expect(kinds).toContain('STEP ONE');
    expect(kinds).toContain('ONLY steps (1) to (4)');
    expect(kinds).not.toContain('"entries" of kind "option"');
    const reviews: aop.KindReview[] = [{ directionKind: 'defend', kept: true, line: 'Dự phòng 7071 tỷ.', basis: ['C12'] }];
    const options = synthesisPrompt(now, 'mau.vn', seed, digest, false, ['F4', 'F1'], '', 'options', kindReviewText(reviews));
    expect(options).toContain('KIND REVIEW');
    expect(options).toContain('defend (KEPT): Dự phòng 7071 tỷ. [basis C12]');
    expect(options).toContain('"entries" of kind "option"');
    expect(options).not.toContain('STEP ONE');
    expect(options).toContain('- F1:');
  });

  it('the one-call prompt is unchanged apart from the new streamline sentence, and the two steps together cost the findings twice', () => {
    const whole = synthesisPrompt(now, 'mau.vn', seed, digest, false, ['F4', 'F1']);
    const kinds = synthesisPrompt(now, 'mau.vn', seed, digest, false, ['F4'], '', 'kinds');
    const options = synthesisPrompt(now, 'mau.vn', seed, digest, false, ['F4', 'F1'], '', 'options', 'x');
    expect(whole).toContain('"entries" of kind "option"');
    expect(whole).toContain('STEP ONE');
    // Phần lặp lại của hai lượt: luật chung và bản tìm thấy; phần việc thì chia đôi.
    expect(kinds.length + options.length).toBeGreaterThan(whole.length);
    expect(kinds.length + options.length).toBeLessThan(whole.length * 2);
  });

  it('the switch: CEO_OS_RESEARCH_SPLIT_KINDS=0 turns it off, empty leaves it on', () => {
    expect(researchTuningFromEnv({})).toEqual({});
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_SPLIT_KINDS: '0' })).toEqual({ splitKinds: false });
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_SPLIT_KINDS: 'off' })).toEqual({ splitKinds: false });
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_SPLIT_KINDS: '1' })).toEqual({});
  });
});

/** Một máy khách có kịch bản cho lượt xét loại và lượt phương án của F4; các lượt khác trả mục `sourced` bình thường. */
function scripted(on: { kinds?: (n: number, input: string) => string | Error; options?: (n: number, input: string) => string | Error | undefined }) {
  const calls: string[] = [];
  const inputs: { step: string; input: string }[] = [];
  const seen = { kinds: 0, options: 0 };
  const client: ResearchClient = {
    async search({ input }): Promise<ResearchCall> {
      const key =
        (['macro', 'industry', 'company', 'regulation'] as const).find((k) => input.includes({ macro: 'SECTION: general Vietnam macro', industry: 'SECTION: the industry factors', company: 'SECTION: the company itself', regulation: 'SECTION: regulation' }[k])) ?? 'synthesis';
      const asked = SECTION_ELEMENTS[key].filter((id) => input.includes(`- ${id} `));
      let step = key as string;
      let made: string | Error | undefined;
      if (key === 'synthesis' && input.includes('ONLY steps (1) to (4)')) {
        step = 'kinds';
        inputs.push({ step, input });
        made = on.kinds?.(++seen.kinds, input);
      } else if (key === 'synthesis' && asked.includes('F4')) {
        step = 'options';
        inputs.push({ step, input });
        made = on.options?.(++seen.options, input);
      }
      calls.push(`${step}:${asked.join(',')}`);
      if (made instanceof Error) throw made;
      const meta = { company: { name: 'Công ty Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b' } };
      const plain = (id: string) => ({ elementId: id, status: id === 'F1' || id === 'F4' || id === 'G5' || id === 'G7' || id === 'D1' || id === 'B11' ? 'inferred' : 'sourced', summary: `Dữ kiện của ${id}.`, basis: ['C6'], sources: [{ title: 'Nguồn', url: `${URL_A}#page=3` }], ...(id === 'C3' ? { figures: [{ label: 'Nhân sự', value: 100, unit: 'người', period: '2024' }] } : {}), ...(id === 'G7' ? { figures: [{ label: 'Nhân sự', value: 100, unit: 'người', period: '2024' }] } : {}) });
      return { text: made ?? JSON.stringify({ items: asked.map(plain), ...(key === 'company' ? meta : {}) }), observedUrls: [URL_A], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
  return { client, calls, inputs };
}

const kindsReply = (kept: string[]): string =>
  JSON.stringify({
    items: [{ elementId: 'F4', status: 'inferred', summary: 'Chín loại đã xét (C3, C6).', basis: ['C3', 'C6'], kindsConsidered: aop.DIRECTION_KINDS.map((k) => ({ directionKind: k, kept: kept.includes(k), line: kept.includes(k) ? 'Vì sao chọn: công ty có 100 người, đủ làm thêm.' : 'Hồ sơ không có dữ kiện cho loại này.', basis: ['C3'] })) }],
  });
const optionRows = (kind: string, name: string) => (['0', 'A', 'B'] as const).map((o) => ({ kind: 'option', direction: name, directionKind: kind, basis: ['C3', 'C6'], option: o, summary: `Phương án ${o}.`, scoreAgainstD1: 'Phục vụ mục tiêu số 1.', gains: ['Thêm khách'], giveUps: ['Vốn'], constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: 'Cần ít hơn 2057 tỷ tiền dùng được.' }] }));
const optionsReply = (rows: unknown[]): string => JSON.stringify({ items: [{ elementId: 'F4', status: 'inferred', summary: 'Hướng đi (C3, C6).', basis: ['C3', 'C6'], entries: rows }, { elementId: 'F1', status: 'inferred', summary: 'Tầm nhìn.', basis: ['C6'] }] });

function deps(client: ResearchClient, over: Partial<ResearchDeps> = {}): ResearchDeps {
  let n = 0;
  return { client, store: createMemoryResearchStore(), readSite: async () => ({ companyName: 'Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b', products: [], pagesRead: [], summary: '' }), newId: () => `job${++n}`, callTimeoutMs: 5_000, totalBudgetMs: 60_000, ...over };
}
async function run(d: ResearchDeps): Promise<aop.Dossier> {
  const events: ResearchEvent[] = [];
  await startResearch(d, { userId: 'u1', companyId: 'c1' }, { url: 'https://mau.vn' }, (e) => events.push(e));
  const done = events[events.length - 1];
  if (done?.type !== 'done') throw new Error('not done');
  return done.dossier;
}
const item = (d: aop.Dossier, id: string) => d.items.find((i) => i.elementId === id);

describe('F4 in two calls, in a run', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('kind review first, then the options for the kept kinds; the nine lines come from the first call', async () => {
    const s = scripted({ kinds: () => kindsReply(['region']), options: () => optionsReply(optionRows('region', 'Vùng mới: miền Trung')) });
    const d = await run(deps(s.client));
    expect(s.calls.filter((c) => c.startsWith('kinds') || c.startsWith('options'))).toEqual(['kinds:F4', 'options:F1,F4']);
    const f4 = item(d, 'F4');
    expect(f4?.status).toBe('inferred');
    expect(f4?.kindsConsidered).toHaveLength(aop.DIRECTION_KINDS.length);
    expect(f4?.kindsConsidered?.find((r) => r.directionKind === 'region')?.kept).toBe(true);
    expect(kindsOf(f4)).toEqual(['region']);
    const second = s.inputs.find((i) => i.step === 'options')?.input ?? '';
    expect(second).toContain('region (KEPT)');
    expect(item(d, 'F1')?.status).toBe('inferred');
  });

  it('the kind call failing leaves F4 unread (listed in failures) and F1 still lands', async () => {
    const s = scripted({ kinds: () => new Error('boom') });
    const d = await run(deps(s.client));
    expect(s.calls.some((c) => c.startsWith('options:F4'))).toBe(false);
    expect(s.calls).toContain('synthesis:F1');
    expect(item(d, 'F1')?.status).toBe('inferred');
    expect(item(d, 'F4')?.status).toBe('missing');
    expect(d.failures.some((f) => f.elementIds?.includes('F4'))).toBe(true);
  });

  it('a kind-level rule (no stake) reruns the kind step first, then the options with the new kinds; an option-level rule reruns only the options', async () => {
    const badKinds = JSON.stringify({ items: [{ elementId: 'F4', status: 'inferred', summary: 'x (C3).', basis: ['C3'], kindsConsidered: aop.DIRECTION_KINDS.map((k) => ({ directionKind: k, kept: k === 'region', line: k === 'region' ? 'Nên mở thêm vùng mới.' : 'Hồ sơ không có dữ kiện cho loại này.', basis: ['C3'] })) }] });
    const s = scripted({
      kinds: (n) => (n === 1 ? badKinds : kindsReply(['region'])),
      options: () => optionsReply(optionRows('region', 'Vùng mới: miền Trung')),
    });
    const d = await run(deps(s.client));
    const steps = s.calls.filter((c) => c.startsWith('kinds') || c.startsWith('options'));
    expect(steps).toEqual(['kinds:F4', 'options:F1,F4', 'kinds:F4', 'options:F4']);
    expect(s.inputs.filter((i) => i.step === 'kinds')[1].input).toContain('was rejected');
    expect(kindsOf(item(d, 'F4'))).toEqual(['region']);

    const t = scripted({ kinds: () => kindsReply(['region']), options: (n) => (n === 1 ? optionsReply(optionRows('region', 'Vùng mới').slice(0, 2)) : optionsReply(optionRows('region', 'Vùng mới: miền Trung'))) });
    const e = await run(deps(t.client));
    expect(t.calls.filter((c) => c.startsWith('kinds') || c.startsWith('options'))).toEqual(['kinds:F4', 'options:F1,F4', 'options:F4']);
    expect(kindsOf(item(e, 'F4'))).toEqual(['region']);
  });

  it('with the switch off F4 is one call, as before', async () => {
    const whole = JSON.parse(kindsReply(['region'])).items[0] as Record<string, unknown>;
    const s = scripted({ options: () => JSON.stringify({ items: [{ ...whole, entries: optionRows('region', 'Vùng mới: miền Trung') }, { elementId: 'F1', status: 'inferred', summary: 'Tầm nhìn.', basis: ['C6'] }] }) });
    await run(deps(s.client, { tuning: { splitKinds: false } }));
    expect(s.calls.some((c) => c.startsWith('kinds'))).toBe(false);
    expect(s.calls.filter((c) => c.startsWith('options'))).toHaveLength(1);
  });
});
