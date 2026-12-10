import { aop } from 'librechat-data-provider';
import type { NormalizedSection } from '../normalize';
import { digestItems, ownerDigest } from '../prompts';
import { buildOpenQuestions } from '../questions';
import { groundSynthesis } from '../synth';

const NOW_SRC = [{ title: 'Nguồn', url: 'https://example.vn/bao-cao.pdf' }];
const fig = (label: string, value: number, unit: string, period: string, key?: string): aop.DossierFigure => ({ label, value, unit, period, ...(key ? { key } : {}) } as aop.DossierFigure);
const sourced = (elementId: aop.ElementId, summary: string, figures: aop.DossierFigure[] = []): aop.DossierItem => ({
  elementId,
  status: 'sourced',
  summary,
  sources: NOW_SRC,
  ...(figures.length ? { figures } : {}),
});

/** Công ty niêm yết có kế hoạch năm nay lỗ, mục tiêu số 1 là giữ tiền mặt; tồn kho 192,92 ngày. */
const LOSS: aop.DossierItem[] = [
  sourced('C6', 'Báo cáo hợp nhất 2024 và 2025.', [
    fig('Doanh thu thuần hợp nhất', 35410.59, 'tỷ đồng', '2025'),
    fig('Lợi nhuận gộp hợp nhất', 7683.85, 'tỷ đồng', '2025'),
    fig('Lợi nhuận sau thuế hợp nhất', 2828.5, 'tỷ đồng', '2025'),
    fig('Doanh thu thuần hợp nhất', 28000, 'tỷ đồng', '2024'),
    fig('Lợi nhuận gộp hợp nhất', 6100, 'tỷ đồng', '2024'),
  ]),
  sourced('C8', 'Hàng tồn kho bình quân 192,92 ngày giá vốn.', [fig('Số ngày tồn kho', 192.92, 'ngày', '2025')]),
  sourced('C12', 'Kế hoạch 2026 điều chỉnh: lỗ sau thuế vì dự phòng mua lại hay đổi hàng đã bán.', [
    fig('Doanh thu kế hoạch 2026', 39057.314, 'tỷ đồng', '2026'),
    fig('Lợi nhuận sau thuế kế hoạch 2026', -6270.554, 'tỷ đồng', '2026'),
    fig('Dự phòng mua lại hay đổi hàng đã bán', 7071, 'tỷ đồng', '2026'),
  ]),
  sourced('B10', 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.', [fig('Thị phần đối thủ', 32.4, '%', '2025')]),
  sourced('D1', 'Giữ tiền mặt.'),
];
const E1_CEILING = sourced('E1', 'Vốn dùng được.', [fig('Tiền mặt', 1500, 'tỷ đồng', 'Q3/2026', 'cash'), fig('Tiền gửi có kỳ hạn', 900, 'tỷ đồng', 'Q3/2026', 'term_deposits')]);

const check = (verdict: string, note: string) => [{ elementId: 'E1', verdict, note }];
const option = (direction: string, kind: string, o: '0' | 'A' | 'B', checks: { elementId: string; verdict: string; note: string }[], summary = 'Đổi điều khoản.'): Record<string, unknown> => ({
  kind: 'option',
  direction,
  directionKind: kind,
  basis: ['C12'],
  option: o,
  summary,
  scoreAgainstD1: 'Giữ tiền mặt.',
  gains: ['a'],
  giveUps: ['b'],
  constraintChecks: checks,
});
const direction = (name: string, kind: string, checks = check('ok', 'Không cần vốn thêm.'), summary?: string) =>
  (['0', 'A', 'B'] as const).map((o) => option(name, kind, o, o === '0' ? check('ok', 'Giữ nguyên.') : checks, summary));
const review = (directionKind: string, kept: boolean, line: string, extra: Record<string, unknown> = {}) => ({ directionKind, kept, line, basis: ['C12'], ...extra });
const dropped = (except: string[]) => aop.DIRECTION_KINDS.filter((k) => !except.includes(k)).map((k) => review(k, false, 'Hồ sơ không có dữ kiện cho loại này.'));
const f4 = (over: Record<string, unknown>): aop.DossierItem => ({ elementId: 'F4', status: 'inferred', summary: 'Hướng đi.', basis: ['C12'], ...over }) as aop.DossierItem;

const D1_LINK = ' Phục vụ mục tiêu số 1: chặn khoản phải trả lớn nhất để giữ tiền mặt.';
const DEFEND_LINE = 'Khoản dự phòng mua lại hay đổi hàng đã bán là 7071 tỷ, và kế hoạch 2026 lỗ 6270,554 tỷ.' + D1_LINK;

const run = (item: aop.DossierItem, findings: aop.DossierItem[], ownerText = '') => {
  const out = { items: [item], invalid: [], rejected: [], extra: {}, stats: { accepted: 1, dropped: 0, downgraded: 0, aged: 0, noMitigation: 0 } } as unknown as NormalizedSection;
  groundSynthesis(out, digestItems(findings), findings, ownerText);
  return { f4: out.items.find((i) => i.elementId === 'F4'), rules: out.rejected.map((r) => r.rule) };
};
const kinds = (item?: aop.DossierItem): string[] => [...new Set((item?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.directionKind as string] : [])))];

describe('defend: the ninth kind, "Xử lý rủi ro lớn nhất"', () => {
  it('is one of the kinds, with its label', () => {
    expect(aop.DIRECTION_KINDS).toContain('defend');
    expect(aop.DIRECTION_KIND_LABELS.defend).toBe('Xử lý rủi ro lớn nhất');
  });

  it('a loss-plan dossier keeps defend with the size of the threat as its stake', () => {
    const made = f4({
      kindsConsidered: [review('defend', true, DEFEND_LINE), review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), ...dropped(['defend', 'region'])],
      entries: [...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend'), ...direction('Vùng mới: miền Bắc', 'region')],
    });
    const { f4: kept } = run(made, LOSS);
    expect(kinds(kept)).toContain('defend');
    const line = kept?.kindsConsidered?.find((r) => r.directionKind === 'defend');
    expect(line?.kept).toBe(true);
    expect(line?.line).toContain('7.071');
    expect(aop.DossierItemSchema.safeParse(kept).success).toBe(true);
  });

  it('its stake follows the same rules: total revenue alone is not the size of a threat', () => {
    const made = f4({
      kindsConsidered: [review('defend', true, 'Doanh thu thuần hợp nhất 35410,59 tỷ.' + D1_LINK), review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), ...dropped(['defend', 'region'])],
      entries: [...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend'), ...direction('Vùng mới: miền Bắc', 'region')],
    });
    const { f4: kept, rules } = run(made, LOSS);
    expect(kinds(kept)).not.toContain('defend');
    expect(rules).toContain('total_stake');
  });

  it('a healthy dossier may drop it, with a reason', () => {
    const healthy = LOSS.map((i) => (i.elementId === 'D1' ? sourced('D1', 'Giữ biên lãi.') : i.elementId === 'C12' ? sourced('C12', 'Kế hoạch 2026 có lãi.', [fig('Lợi nhuận sau thuế kế hoạch 2026', 3000, 'tỷ đồng', '2026')]) : i));
    const made = f4({
      kindsConsidered: [review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), review('product', true, 'Doanh thu thuần hợp nhất 2025 35410,59 trừ lãi gộp 7683,85 là giá vốn.' + D1_LINK), ...dropped(['region', 'product']).map((r) => (r.directionKind === 'defend' ? { ...r, line: 'Hồ sơ không có mối đe dọa lớn có nguồn.' } : r))],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mở rộng sản phẩm: x', 'product')],
    });
    const { f4: kept, rules } = run(made, healthy);
    expect(rules).toEqual([]);
    expect(kinds(kept)).not.toContain('defend');
    expect(kept?.kindsConsidered?.find((r) => r.directionKind === 'defend')?.line).toMatch(/mối đe dọa/);
  });

  it('an older dossier with eight kinds is still valid', () => {
    const eight = aop.DIRECTION_KINDS.filter((k) => k !== 'defend').map((k) => review(k, false, 'Cũ.'));
    expect(aop.KindReviewSchema.array().max(aop.DIRECTION_KINDS.length).safeParse(eight).success).toBe(true);
  });
});

describe('F4 serves D1 when the plan is a loss or D1 is cash', () => {
  const needsNew = (name: string, kind: string) => direction(name, kind, check('unknown', 'Chưa có giá mua.'), 'Mở thêm cửa hàng mới.');

  it('a kept direction that needs new capital, with no ceiling in E1, is rejected as needs_capital', () => {
    const made = f4({
      kindsConsidered: [review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['region', 'defend'])],
      entries: [...needsNew('Vùng mới: miền Bắc', 'region'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const { f4: kept, rules } = run(made, LOSS);
    expect(kinds(kept)).toEqual(['defend']);
    expect(rules).toContain('needs_capital');
  });

  it('the same direction is kept when its cost is sourced and fits under the E1 ceiling', () => {
    const fits = direction('Vùng mới: miền Bắc', 'region', check('ok', 'Cần khoảng 1500 tỷ, trong trần 2400 tỷ.'), 'Mở thêm cửa hàng mới.');
    const made = f4({
      kindsConsidered: [review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['region', 'defend'])],
      entries: [...fits, ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const findings = [...LOSS, E1_CEILING, sourced('C13', 'Cần khoảng 1500 tỷ, trần dùng được 2400 tỷ.')];
    const { f4: kept, rules } = run(made, findings);
    expect(rules).not.toContain('needs_capital');
    expect(kinds(kept)).toEqual(expect.arrayContaining(['region', 'defend']));
  });

  it('a kept line with no sentence that says how it serves D1 is rejected as no_d1_link', () => {
    const made = f4({
      kindsConsidered: [review('defend', true, 'Khoản dự phòng 7071 tỷ, kế hoạch 2026 lỗ 6270,554 tỷ.'), review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), ...dropped(['defend', 'region'])],
      entries: [...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend'), ...direction('Vùng mới: miền Bắc', 'region')],
    });
    const { f4: kept, rules } = run(made, LOSS);
    expect(kinds(kept)).toEqual(['region']);
    expect(rules).toContain('no_d1_link');
  });

  it('a line on the 2024 figures while 2025 exists is rejected as old_year', () => {
    const made = f4({
      kindsConsidered: [review('product', true, 'Doanh thu thuần hợp nhất 2024 là 28000 tỷ, lãi gộp 6100 tỷ.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['product', 'defend'])],
      entries: [...direction('Mở rộng sản phẩm: x', 'product'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const { f4: kept, rules } = run(made, LOSS);
    expect(kinds(kept)).toEqual(['defend']);
    expect(rules).toContain('old_year');
  });

  it('streamline is judged on the item driving the loss and the stock days: cost of goods alone is streamline_cost_only', () => {
    const noC8 = LOSS.map((i) => (i.elementId === 'C8' ? { ...i, status: 'missing' as const, summary: 'chưa có', figures: undefined } : i));
    const made = f4({
      kindsConsidered: [review('streamline', true, 'Giá vốn 2025 = 35410,59 − 7683,85 = 27726,74 tỷ.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['streamline', 'defend'])],
      entries: [...direction('Tinh gọn: giá vốn', 'streamline'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const { f4: kept, rules } = run(made, noC8);
    expect(kinds(kept)).toEqual(['defend']);
    expect(rules).toContain('streamline_cost_only');
  });

  it('streamline stake is written by code: cost of goods, 1%, stock days and the cash tied in stock, in Vietnamese, at most 2 decimals', () => {
    const made = f4({
      kindsConsidered: [review('streamline', true, 'Giá vốn 2025 = 35410,59 − 7683,85 = 27726,74 tỷ; tồn kho 192,92 ngày.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['streamline', 'defend'])],
      entries: [...direction('Tinh gọn: giá vốn và vốn lưu động', 'streamline'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const { f4: kept } = run(made, LOSS);
    const line = kept?.kindsConsidered?.find((r) => r.directionKind === 'streamline')?.line ?? '';
    expect(line).toMatch(/Giá vốn 2025 = 35\.410,6 − 7\.683,9 ≈ 27\.730 tỷ đồng \(C6, hợp nhất\)/);
    expect(line).toMatch(/mỗi 1% giảm được ≈ 277 tỷ đồng/);
    expect(line).toMatch(/192,9 ngày giá vốn/);
    expect(line).toContain('Phục vụ mục tiêu số 1');
    expect(line).not.toMatch(/\d\.\d{4,}/);
    expect(line).not.toMatch(/\d,\d{3,}/);
  });
});

describe('stock days written as a trend in the C8 sentence', () => {
  it('reads the latest year ("tăng từ 140,4 ngày năm 2024 lên 192,9 ngày năm 2025") so the stake is still written by code', () => {
    const trend = LOSS.map((i) =>
      i.elementId === 'C8' ? { ...i, figures: undefined, summary: 'Số ngày tồn kho của PNJ tăng từ 140,4 ngày năm 2024 lên 192,9 ngày năm 2025; số ngày thu tiền của khách giảm từ 0,68 xuống 0,62 ngày.' } : i,
    );
    const made = f4({
      kindsConsidered: [review('streamline', true, 'Tồn kho tăng lên 192,9 ngày; C6 không cho đủ số để tính giá vốn.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['streamline', 'defend'])],
      entries: [...direction('Tinh gọn: giá vốn và vốn lưu động', 'streamline'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const { f4: kept } = run(made, trend);
    const line = kept?.kindsConsidered?.find((r) => r.directionKind === 'streamline')?.line ?? '';
    expect(line).toMatch(/Giá vốn 2025 = 35\.410,6 − 7\.683,9/);
    expect(line).toMatch(/192,9 ngày giá vốn/);
    expect(line).not.toMatch(/không cho đủ/);
  });
});

describe('a kind waiting for a number only the owner knows', () => {
  const waiting = review('region', false, 'Thiếu thị phần của công ty ở miền Bắc: chỉ chủ biết.', { awaiting: { question: 'Thị phần của công ty ở miền Bắc hiện là bao nhiêu phần trăm?', unit: '%' } });
  const made = () =>
    f4({
      kindsConsidered: [review('defend', true, DEFEND_LINE), review('streamline', true, 'Giá vốn 2025 = 35410,59 − 7683,85 = 27726,74 tỷ.' + D1_LINK), waiting, ...dropped(['defend', 'streamline', 'region'])],
      entries: [...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend'), ...direction('Tinh gọn: giá vốn và vốn lưu động', 'streamline')],
    });

  it('is neither kept nor dropped: it carries its question, is named in the summary, and is not counted as skipped', () => {
    const { f4: out, rules } = run(made(), LOSS);
    const r = out?.kindsConsidered?.find((x) => x.directionKind === 'region');
    expect(r?.kept).toBe(false);
    expect(r?.awaiting?.question).toMatch(/miền Bắc/);
    expect(r?.awaiting?.unit).toBe('%');
    expect(out?.summary).toMatch(/Chờ số từ anh\/chị: Vùng mới/);
    expect(out?.summary).not.toMatch(/Đã xét và bỏ:[^.]*Vùng mới/);
    expect(rules).not.toContain('kinds_skipped');
    expect(aop.DossierItemSchema.safeParse(out).success).toBe(true);
  });

  it('becomes one open question of the dossier, tied to its kind', () => {
    const { f4: out } = run(made(), LOSS);
    const questions = buildOpenQuestions([...LOSS, out as aop.DossierItem]);
    const q = questions.find((x) => x.directionKind === 'region');
    expect(q?.elementId).toBe('F4');
    expect(q?.question).toMatch(/miền Bắc/);
    expect(q?.unit).toBe('%');
    expect(questions.filter((x) => x.directionKind === 'region')).toHaveLength(1);
  });

  it('when the owner answers, the figure is the stake and the kind is ranked again', () => {
    const answers = [{ directionKind: 'region' as const, answer: 'Thị phần của công ty ở miền Bắc là 4%' }];
    expect(ownerDigest(answers)).toMatch(/Vùng mới \(region\): Thị phần của công ty ở miền Bắc là 4%/);
    const again = f4({
      kindsConsidered: [review('defend', true, DEFEND_LINE), review('region', true, 'Thị phần của công ty ở miền Bắc là 4% so với 32,4% của đối thủ dẫn đầu.' + D1_LINK), ...dropped(['defend', 'region'])],
      entries: [...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend'), ...direction('Vùng mới: miền Bắc', 'region')],
    });
    const { f4: out } = run(again, LOSS, answers.map((a) => a.answer).join(' '));
    expect(kinds(out)).toEqual(expect.arrayContaining(['region', 'defend']));
    expect(out?.kindsConsidered?.some((r) => r.awaiting)).toBe(false);
  });
});

describe('a kind the model kept but the code did not keep is shown as dropped, with the reason', () => {
  it('needs_capital and a missing stake appear in kindsConsidered with a sentence in plain Vietnamese', () => {
    const made = f4({
      kindsConsidered: [review('defend', true, DEFEND_LINE), review('region', true, 'Đối thủ dẫn đầu miền Bắc với 32,4% thị phần.' + D1_LINK), review('export', true, 'Xuất khẩu rất hứa hẹn.' + D1_LINK), ...dropped(['defend', 'region', 'export'])],
      entries: [
        ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend'),
        ...direction('Vùng mới: miền Bắc', 'region', check('unknown', 'Chưa có giá mua.'), 'Mở thêm cửa hàng mới.'),
        ...direction('Xuất khẩu: Mỹ', 'export'),
      ],
    });
    const { f4: out } = run(made, LOSS);
    const by = (k: string) => out?.kindsConsidered?.find((r) => r.directionKind === k);
    expect(by('region')).toMatchObject({ kept: false });
    expect(by('region')?.line).toMatch(/vốn mới/);
    expect(by('export')).toMatchObject({ kept: false });
    expect(by('export')?.line).toMatch(/con số của riêng hướng này/);
    expect(out?.kindsConsidered).toHaveLength(aop.DIRECTION_KINDS.length);
    expect(out?.summary).toMatch(/Đã xét và bỏ:.*Vùng mới.*Xuất khẩu/);
  });

  it('"Tinh gọn" about stock is a direction of its own kind, not a plant tactic', () => {
    const made = f4({
      kindsConsidered: [review('streamline', true, 'Giá vốn 2025 = 35410,59 − 7683,85 = 27726,74 tỷ.' + D1_LINK), review('defend', true, DEFEND_LINE), ...dropped(['streamline', 'defend'])],
      entries: [...direction('Tinh gọn: giảm hàng tồn kho và giá vốn', 'streamline'), ...direction('Xử lý rủi ro lớn nhất: dự phòng đổi hàng', 'defend')],
    });
    const { f4: out, rules } = run(made, LOSS);
    expect(rules).not.toContain('tactic');
    expect(kinds(out)).toEqual(expect.arrayContaining(['streamline', 'defend']));
  });
});
