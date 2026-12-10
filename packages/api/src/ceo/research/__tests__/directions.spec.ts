import { aop } from 'librechat-data-provider';
import type { NormalizedSection } from '../normalize';
import { digestItems, synthesisPrompt } from '../prompts';
import { groundSynthesis, isTactic } from '../synth';
import { ObservedUrls, normalizeSection } from '../normalize';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
const NOW = new Date('2026-12-10T00:00:00Z');

const src = [{ title: 'Nguồn', url: URL_A }];
const fig = (label: string, value: number, unit: string, period: string): aop.DossierFigure => ({ label, value, unit, period });
const sourced = (elementId: aop.ElementId, summary: string, figures: aop.DossierFigure[] = []): aop.DossierItem => ({
  elementId,
  status: 'sourced',
  summary,
  sources: src,
  ...(figures.length ? { figures } : {}),
});

/** Một công ty lớn, ít nợ, đứng đầu miền Nam, còn đối thủ dẫn đầu miền Bắc với phần lớn thị phần. */
const FINDINGS: aop.DossierItem[] = [
  sourced('C5', 'Doanh thu 5.509 tỷ.', [fig('Doanh thu', 5509, 'tỷ đồng', '2025')]),
  sourced('C6', 'Tiền và tiền gửi.', [fig('Tiền và tương đương tiền', 297, 'tỷ đồng', 'Q3/2026'), fig('Tiền gửi có kỳ hạn', 1760, 'tỷ đồng', 'Q3/2026')]),
  sourced('B10', 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần; công ty đứng thứ hai cả nước.', [fig('Thị phần Tiền Phong', 32.4, '%', '2025')]),
  sourced('C7', 'Nhà máy Hưng Yên ở miền Bắc.'),
  sourced('C1', 'Pháp nhân.'),
  sourced('E1', 'Vốn dùng được.', [fig('Tiền dùng được', 2057, 'tỷ đồng', 'Q3/2026')]),
  sourced('E2', 'Công suất.', [fig('Công suất', 150000, 'tấn', '2025')]),
  sourced('F12', 'Doanh nghiệp cùng ngành mua nhà máy.'),
  sourced('B13', 'Xuất khẩu.'),
  sourced('G4', 'Rủi ro giá hạt nhựa.'),
  sourced('D1', 'Giữ biên lãi.'),
];
const digest = digestItems(FINDINGS);

const option = (direction: string, kind: string | undefined, o: '0' | 'A' | 'B', checks: { elementId: string; verdict: string; note: string }[] = [{ elementId: 'E1', verdict: 'ok', note: 'Cần khoảng 1500 tỷ, trong 2057 tỷ tiền dùng được.' }], basis = ['B10', 'C7']) => ({
  kind: 'option',
  direction,
  ...(kind ? { directionKind: kind } : {}),
  basis,
  option: o,
  summary: `Phương án ${o}.`,
  scoreAgainstD1: 'Phục vụ mục tiêu số 1.',
  gains: ['a'],
  giveUps: ['b'],
  constraintChecks: checks,
});
const direction = (name: string, kind: string | undefined, basis?: string[], checks?: { elementId: string; verdict: string; note: string }[]) =>
  (['0', 'A', 'B'] as const).map((o) => option(name, kind, o, checks, basis));

const review = (directionKind: string, kept: boolean, line: string, basis: string[] = ['B10']) => ({ directionKind, kept, line, basis });
const ALL_DROPPED = (except: string[]) =>
  aop.DIRECTION_KINDS.filter((k) => !except.includes(k)).map((k) => review(k, false, 'Hồ sơ không có dữ kiện cho loại này.'));

const section = (item: aop.DossierItem): NormalizedSection =>
  ({ items: [item], invalid: [], rejected: [], extra: {}, stats: { accepted: 1, dropped: 0, downgraded: 0, aged: 0, noMitigation: 0 } }) as unknown as NormalizedSection;
const f4 = (over: Record<string, unknown>): aop.DossierItem => ({ elementId: 'F4', status: 'inferred', summary: 'Hướng đi.', basis: ['B10'], ...over }) as aop.DossierItem;
const ground = (item: aop.DossierItem) => {
  const out = section(item);
  groundSynthesis(out, digest, FINDINGS);
  return { out, f4: out.items.find((i) => i.elementId === 'F4'), rules: out.rejected.map((r) => r.rule) };
};
const directionsOf = (item?: aop.DossierItem): string[] => [...new Set((item?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.direction] : [])))];

describe('F4: a big company gets big directions, with the reasoning shown', () => {
  const stake = {
    region: review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần, còn công ty có nhà máy Hưng Yên: chênh lệch thị phần là phần lợi ích lớn nhất.', ['B10', 'C7']),
    acquire: review('acquire', true, 'Tiền mặt cộng tiền gửi 2057 tỷ cho phép mua lại một nhà máy; cùng ngành đã có một thương vụ.', ['C6', 'E1', 'F12']),
    product: review('product', true, 'Doanh thu 5509 tỷ, mở thêm ống dẫn nước lớn là phần nhỏ hơn.', ['C5']),
  };
  const good = f4({
    kindsConsidered: [stake.region, stake.acquire, stake.product, ...ALL_DROPPED(['region', 'acquire', 'product'])],
    entries: [
      ...direction('Mở rộng sản phẩm: ống HDPE lớn', 'product', ['C5']),
      ...direction('Vùng mới: miền Bắc từ nhà máy Hưng Yên', 'region', ['B10', 'C7']),
      ...direction('Mua lại: một nhà máy ống nhựa', 'acquire', ['C6', 'E1', 'F12']),
    ],
  });

  it('a large regional share gap and a large cash pile give a region and an acquisition candidate, each with its stake line', () => {
    const { f4: kept, rules } = ground(good);
    const kinds = (kept?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.directionKind] : []));
    expect(new Set(kinds)).toEqual(new Set(['region', 'acquire', 'product']));
    const lines = kept?.kindsConsidered?.filter((k) => k.kept) ?? [];
    expect(lines.map((k) => k.directionKind)).toEqual(['region', 'acquire', 'product']);
    expect(lines[0].line).toContain('32,4%');
    expect(lines[1].line).toContain('2057');
    expect(rules).not.toContain('no_stake');
  });

  it('the directions are ordered by the stake the model ranked, the biggest first', () => {
    const { f4: kept } = ground(good);
    expect(directionsOf(kept)).toEqual(['Vùng mới: miền Bắc từ nhà máy Hưng Yên', 'Mua lại: một nhà máy ống nhựa', 'Mở rộng sản phẩm: ống HDPE lớn']);
  });

  it('every kind that was dropped carries a reason, all 8 kinds are accounted for, and the summary shows the reasoning', () => {
    const { f4: kept } = ground(good);
    const reviews = kept?.kindsConsidered ?? [];
    expect(reviews).toHaveLength(aop.DIRECTION_KINDS.length);
    expect(new Set(reviews.map((r) => r.directionKind)).size).toBe(8);
    for (const r of reviews.filter((x) => !x.kept)) expect(r.line.length).toBeGreaterThan(5);
    expect(kept?.summary).toMatch(/vì sao chọn/);
    expect(kept?.summary).toMatch(/Đã xét và bỏ/);
    expect(aop.DossierItemSchema.safeParse(kept).success).toBe(true);
  });

  it('the summary lists dropped kinds by name only; long kept lines shrink, a kind name is never clipped', () => {
    const long = 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần, ' + 'còn công ty có nhà máy Hưng Yên và nhiều cơ hội khác nữa trên thị trường này, '.repeat(5);
    const kinds = aop.DIRECTION_KINDS.filter((k) => k !== 'region' && k !== 'acquire' && k !== 'product');
    const made = f4({
      kindsConsidered: [
        review('region', true, long.slice(0, 480)),
        review('acquire', true, 'Tiền gửi 1760 tỷ và tiền dùng được 2057 tỷ. ' + long.slice(0, 400), ['C6']),
        review('product', true, 'Doanh thu 5509 tỷ. ' + long.slice(0, 400), ['C5']),
        ...kinds.map((k) => review(k, false, 'Hồ sơ không có dữ kiện cho loại này, thiếu cả số đơn hàng lẫn giá bán đến nơi. '.repeat(4).slice(0, 300))),
      ],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6']), ...direction('Mở rộng sản phẩm: ống', 'product', ['C5'])],
    });
    const out = ground(made).f4;
    const summary = out?.summary ?? '';
    expect(summary.length).toBeLessThanOrEqual(1200);
    const names = kinds.map((k) => aop.DIRECTION_KIND_LABELS[k]);
    expect(summary).toContain(`Đã xét và bỏ: ${names.join(', ')} (lý do ở từng dòng).`);
    for (const k of kinds) expect(summary).not.toContain(out?.kindsConsidered?.find((r) => r.directionKind === k)?.line.slice(0, 30) ?? '#');
    expect(out?.kindsConsidered?.find((r) => r.directionKind === 'export')?.line.length).toBeGreaterThan(100);
    expect(aop.DossierItemSchema.safeParse(out).success).toBe(true);
  });

  it('a kept line that fits is shown in full, with no ellipsis', () => {
    const { f4: kept } = ground(good);
    expect(kept?.summary).toContain(stake.region.line);
    expect(kept?.summary).toContain('Đã xét và bỏ: Xuất khẩu, Bán thẳng cho người dùng, Liên minh, Tinh gọn, Làm xanh (lý do ở từng dòng).');
    expect(kept?.summary).not.toContain('…');
  });

  it('keeps only the top three, even when the model keeps a fourth', () => {
    const four = f4({
      kindsConsidered: [stake.region, stake.acquire, stake.product, review('export', true, 'Xuất khẩu có 150000 tấn công suất.', ['E2']), ...ALL_DROPPED(['region', 'acquire', 'product', 'export'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6']), ...direction('Mở rộng sản phẩm: ống', 'product', ['C5']), ...direction('Xuất khẩu: Campuchia', 'export', ['B13'])],
    });
    expect(directionsOf(ground(four).f4)).toHaveLength(3);
  });

  it('a kept direction whose stake line has a number that is not in the findings is dropped', () => {
    const made = f4({
      kindsConsidered: [review('region', true, 'Thị trường miền Bắc trị giá 9999 tỷ.'), stake.acquire, review('product', true, 'Doanh thu 5509 tỷ.', ['C5']), ...ALL_DROPPED(['region', 'acquire', 'product'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6']), ...direction('Mở rộng sản phẩm: ống', 'product', ['C5'])],
    });
    const { f4: kept, rules } = ground(made);
    expect(directionsOf(kept)).toEqual(['Mua lại: nhà máy', 'Mở rộng sản phẩm: ống']);
    expect(kept?.kindsConsidered?.some((r) => r.directionKind === 'region' && r.kept)).toBe(false);
    expect(rules).not.toContain('no_stake');
  });

  it('a direction with no stake line at all is not kept, and when none is left the item is rejected with the rule', () => {
    const made = f4({ kindsConsidered: ALL_DROPPED([]), entries: direction('Vùng mới: miền Bắc', 'region') });
    const { f4: kept, out, rules } = ground(made);
    expect(kept).toBeUndefined();
    expect(out.invalid).toContain('F4');
    expect(rules).toContain('no_stake');
  });

  it('a dropped kind whose reason quotes an invented number loses that line, and the shortfall is logged without retrying', () => {
    const made = f4({
      kindsConsidered: [stake.region, stake.acquire, review('export', false, 'Thị trường xuất khẩu chỉ 777 tỷ.'), ...ALL_DROPPED(['region', 'acquire', 'export'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6'])],
    });
    const { f4: kept, rules } = ground(made);
    expect(kept?.kindsConsidered?.some((r) => r.directionKind === 'export')).toBe(false);
    expect(rules).toContain('kinds_skipped');
  });
});

describe('F4: tactics are not directions', () => {
  it('names a plant or sales tactic as such', () => {
    expect(isTactic('Tinh gọn: giảm hao hụt nhựa trong sản xuất')).toBe(true);
    expect(isTactic('Mở rộng sản phẩm: báo giá theo dự án')).toBe(true);
    expect(isTactic('Vùng mới: miền Bắc từ nhà máy Hưng Yên')).toBe(false);
    expect(isTactic('Mua lại: một nhà máy ống nhựa')).toBe(false);
  });

  it('drops the tactic and keeps the real directions; a tactic alone is rejected as "tactic"', () => {
    const real = review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']);
    const tactic = review('streamline', true, 'Hao hụt nhựa tính trên doanh thu 5509 tỷ.', ['C5']);
    const mixed = ground(f4({ kindsConsidered: [real, tactic, ...ALL_DROPPED(['region', 'streamline'])], entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Tinh gọn: giảm hao hụt nhựa', 'streamline', ['C5'])] }));
    expect(directionsOf(mixed.f4)).toEqual(['Vùng mới: miền Bắc']);
    const only = ground(f4({ kindsConsidered: [tactic, ...ALL_DROPPED(['streamline'])], entries: direction('Tinh gọn: giảm hao hụt nhựa', 'streamline', ['C5']) }));
    expect(only.f4).toBeUndefined();
    expect(only.rules).toContain('tactic');
  });
});

describe('F4: constraint checks use the E figures when they exist', () => {
  const real = review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']);
  const one = (checks: { elementId: string; verdict: string; note: string }[]) =>
    ground(f4({ kindsConsidered: [real, ...ALL_DROPPED(['region'])], entries: direction('Vùng mới: miền Bắc', 'region', ['B10'], checks) }));

  it('"unknown" against an E1 that has a figure is flagged, with the rule that the retry will name', () => {
    expect(one([{ elementId: 'E1', verdict: 'unknown', note: 'Chưa rõ.' }]).rules).toContain('unknown_with_figure');
    expect(one([{ elementId: 'E2', verdict: 'ok', note: 'Còn công suất.' }]).rules).toContain('unknown_with_figure');
  });

  it('a real verdict that quotes the figure passes', () => {
    const rules = one([
      { elementId: 'E1', verdict: 'exceeds', note: 'Nhà máy mới cần hơn 2057 tỷ tiền dùng được.' },
      { elementId: 'E2', verdict: 'ok', note: 'Công suất 150000 tấn còn dư.' },
    ]).rules;
    expect(rules).not.toContain('unknown_with_figure');
  });

  it('"unknown" is fine when the findings carry no figure for that constraint', () => {
    const bare = FINDINGS.filter((i) => i.elementId !== 'E1' && i.elementId !== 'E2');
    const out = section(f4({ kindsConsidered: [real, ...ALL_DROPPED(['region'])], entries: direction('Vùng mới: miền Bắc', 'region', ['B10'], [{ elementId: 'E1', verdict: 'unknown', note: 'Chưa có số.' }]) }));
    groundSynthesis(out, digestItems(bare), bare);
    expect(out.rejected.map((r) => r.rule)).not.toContain('unknown_with_figure');
  });
});

describe('F4 prompt and parsing', () => {
  const text = synthesisPrompt(NOW, 'binhminhplastic.com.vn', undefined, digest, false, ['F4', 'F1']);

  it('asks for every kind, the stake in figures, why chosen, why dropped, real E verdicts, and sends tactics to G5', () => {
    for (const k of aop.DIRECTION_KINDS) expect(text).toContain(`"${k}"`);
    expect(text).toMatch(/ALL 8 kinds/);
    expect(text).toMatch(/vì sao chọn/);
    expect(text).toMatch(/the reason it was dropped/);
    expect(text).toMatch(/FULL commitment/);
    expect(text).toMatch(/Never write "ok" because the first step is cheap/);
    expect(text).toMatch(/ceiling from E1/);
    expect(text).toMatch(/NOT a direction/);
    expect(text).toMatch(/go in G5/);
  });

  it('normalize reads kindsConsidered for F4, once per kind, and ignores it for other items', () => {
    const body = (id: string) => ({
      elementId: id,
      status: 'inferred',
      summary: 'x',
      basis: ['C6'],
      kindsConsidered: [
        { directionKind: 'Region', kept: true, line: 'Dòng một.', basis: ['b10', 'ZZ'] },
        { directionKind: 'region', kept: false, line: 'Trùng loại.' },
        { directionKind: 'nope', kept: false, line: 'Loại lạ.' },
      ],
    });
    const out = normalizeSection(JSON.stringify({ items: [body('F4'), body('F1')] }), { allowed: ['F4', 'F1'], observed: new ObservedUrls([URL_A]), now: NOW });
    expect(out.items.find((i) => i.elementId === 'F4')?.kindsConsidered).toEqual([{ directionKind: 'region', kept: true, line: 'Dòng một.', basis: ['B10'] }]);
    expect(out.items.find((i) => i.elementId === 'F1')?.kindsConsidered).toBeUndefined();
  });
});

describe('F4: constraint checks judge the whole option, not its first step', () => {
  const real = review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']);
  const withB = (note: string, verdict: string, text = 'Mua thiết bị PVC-O mới; vốn thiết bị có thể lớn.') => {
    const entries = direction('Vùng mới: miền Bắc', 'region', ['B10']).map((o) =>
      o.option === 'B'
        ? { ...o, summary: text, constraintChecks: [{ elementId: 'E1', verdict, note }, { elementId: 'E2', verdict: 'ok', note: 'Công suất 150000 tấn còn dư.' }] }
        : { ...o, constraintChecks: [...o.constraintChecks, { elementId: 'E2', verdict: 'ok', note: 'Công suất 150000 tấn còn dư.' }] },
    );
    return ground(f4({ kindsConsidered: [real, ...ALL_DROPPED(['region'])], entries }));
  };
  const e1 = (item?: aop.DossierItem, o = 'B') =>
    (item?.entries ?? []).flatMap((e) => (e.kind === 'option' && e.option === o ? e.constraintChecks.filter((c) => c.elementId === 'E1') : []))[0];

  it('equipment or an acquisition with no sourced cost cannot be "ok" on E1: it becomes unknown with the E1 ceiling, and the rule is raised', () => {
    const r = withB('Chỉ so sánh kỹ thuật, chưa chào giá, nên vừa với tiền dùng được.', 'ok');
    expect(e1(r.f4)?.verdict).toBe('unknown');
    expect(e1(r.f4)?.note).toMatch(/Chưa có giá nguồn/);
    expect(e1(r.f4)?.note).toContain('2.057 tỷ đồng');
    expect(r.rules).toContain('ok_on_first_step');
  });

  it('one number is not a sourced cost: quoting only the E1 ceiling does not earn an "ok"', () => {
    expect(e1(withB('Trong 2057 tỷ tiền dùng được.', 'ok').f4)?.verdict).toBe('unknown');
  });

  it('an acquisition option is judged at the purchase price even when its text says nothing about equipment', () => {
    const entries = direction('Mua lại: một nhà máy', 'acquire', ['C6', 'E1']).map((o) => ({ ...o, summary: 'Sàng lọc mục tiêu trước.', constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: 'Mới sàng lọc.' }, { elementId: 'E2', verdict: 'ok', note: 'Công suất 150000 tấn.' }] }));
    const r = ground(f4({ kindsConsidered: [review('acquire', true, 'Tiền gửi 1760 tỷ.', ['C6']), ...ALL_DROPPED(['acquire'])], entries }));
    expect(e1(r.f4, 'A')?.verdict).toBe('unknown');
    expect(e1(r.f4, '0')?.verdict).toBe('ok');
    expect(r.rules).toContain('ok_on_first_step');
  });

  it('option 0 (keep as is) may stay "ok"', () => {
    const r = withB('Chưa có giá.', 'ok');
    expect(e1(r.f4, '0')?.verdict).toBe('ok');
  });

  it('a sourced cost compared with E1 keeps its verdict, ok or exceeds', () => {
    const ok = withB('Giá thiết bị 1760 tỷ, trong 2057 tỷ tiền dùng được.', 'ok');
    expect(e1(ok.f4)?.verdict).toBe('ok');
    expect(ok.rules).not.toContain('ok_on_first_step');
    const over = withB('Giá thiết bị 2300 tỷ vượt 2057 tỷ tiền dùng được.', 'exceeds');
    expect(over.rules).not.toContain('ok_on_first_step');
  });

  it('"unknown" that gives the ceiling is the right answer for an unpriced commitment, not a flat verdict', () => {
    const r = withB('Chưa có giá mua; trần tiền dùng được khoảng 2057 tỷ (E1), sau khi chừa vốn vận hành.', 'unknown');
    expect(e1(r.f4)?.verdict).toBe('unknown');
    expect(r.rules).not.toContain('unknown_with_figure');
    expect(r.rules).not.toContain('ok_on_first_step');
  });

  it('"unknown" with no figure on an unpriced commitment is repaired in code with the E1 ceiling, not sent back', () => {
    const r = withB('Chưa rõ.', 'unknown');
    expect(e1(r.f4)?.note).toMatch(/trần tiền dùng được khoảng 2\.057 tỷ đồng \(E1\)/);
    expect(r.rules).not.toContain('unknown_with_figure');
  });

  it('"unknown" with no figure on an option with no big commitment is still flagged', () => {
    expect(withB('Chưa rõ.', 'unknown', 'Tăng bán cho đại lý hiện có ở miền Bắc.').rules).toContain('unknown_with_figure');
  });

  it('an option that needs no big commitment keeps "ok" on a cheap move', () => {
    const r = withB('Chỉ thêm đơn hàng, vừa với tiền dùng được.', 'ok', 'Tăng bán cho đại lý hiện có ở miền Bắc.');
    expect(e1(r.f4)?.verdict).toBe('ok');
    expect(r.rules).not.toContain('ok_on_first_step');
  });
});
