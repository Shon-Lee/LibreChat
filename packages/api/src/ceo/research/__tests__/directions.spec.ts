import { aop } from 'librechat-data-provider';
import type { NormalizedSection } from '../normalize';
import { REASON_UNGROUNDED, UNEXAMINED, e1Ceiling, groundSynthesis, isTactic } from '../synth';
import { ObservedUrls, normalizeSection } from '../normalize';
import { digestItems, synthesisPrompt } from '../prompts';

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
  sourced('C6', 'Tiền và tiền gửi; lãi gộp 2025.', [
    fig('Doanh thu thuần', 5509, 'tỷ đồng', '2025'),
    fig('Lãi gộp', 2539, 'tỷ đồng', '2025'),
    fig('Tiền và tương đương tiền', 297, 'tỷ đồng', 'Q3/2026'),
    fig('Tiền gửi có kỳ hạn', 1760, 'tỷ đồng', 'Q3/2026'),
  ]),
  sourced('B10', 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần; công ty đứng thứ hai cả nước.', [fig('Thị phần Tiền Phong', 32.4, '%', '2025')]),
  sourced('C7', 'Nhà máy Hưng Yên ở miền Bắc.'),
  sourced('C1', 'Pháp nhân.'),
  sourced('E1', 'Vốn dùng được.', [fig('Tiền dùng được', 2057, 'tỷ đồng', 'Q3/2026')]),
  sourced('E2', 'Công suất.', [fig('Công suất', 150000, 'tấn', '2025')]),
  sourced('F12', 'Doanh nghiệp cùng ngành mua nhà máy; một nhà máy công suất 60000 tấn đang rao bán ở miền Bắc.', [fig('Công suất nhà máy rao bán', 60000, 'tấn', '2026')]),
  sourced('B13', 'Ống HDPE lớn: thị trường 120000 tấn mỗi năm.', [fig('Nhu cầu ống HDPE lớn', 120000, 'tấn', '2025')]),
  sourced('G4', 'Rủi ro giá hạt nhựa.'),
  sourced('D1', 'Giữ biên lãi.'),
  sourced('A7', 'Đầu tư công cả nước.', [fig('Vốn đầu tư công giải ngân', 809390, 'tỷ đồng', '11 tháng 2026')]),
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

const D1_SENTENCE = ' Phục vụ mục tiêu số 1: giữ biên lãi nhờ phần lợi ích này.';
const review = (directionKind: string, kept: boolean, line: string, basis: string[] = ['B10']) => ({ directionKind, kept, line: kept && !line.includes('mục tiêu số 1') ? line + D1_SENTENCE : line, basis });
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
    acquire: review('acquire', true, 'Một nhà máy công suất 60000 tấn đang rao bán ở miền Bắc; tiền mặt cộng tiền gửi 2057 tỷ là nguồn mua.', ['C6', 'E1', 'F12']),
    product: review('product', true, 'Thị trường ống HDPE lớn 120000 tấn mỗi năm (B13), công ty mới chiếm một phần nhỏ.', ['B13']),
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
    expect(lines[1].line).toContain('60.000');
    expect(rules).not.toContain('no_stake');
  });

  it('the directions are ordered by the stake the model ranked, the biggest first', () => {
    const { f4: kept } = ground(good);
    expect(directionsOf(kept)).toEqual(['Vùng mới: miền Bắc từ nhà máy Hưng Yên', 'Mua lại: một nhà máy ống nhựa', 'Mở rộng sản phẩm: ống HDPE lớn']);
  });

  it('every kind that was dropped carries a reason, all kinds are accounted for, and the summary shows the reasoning', () => {
    const { f4: kept } = ground(good);
    const reviews = kept?.kindsConsidered ?? [];
    expect(reviews).toHaveLength(aop.DIRECTION_KINDS.length);
    expect(new Set(reviews.map((r) => r.directionKind)).size).toBe(aop.DIRECTION_KINDS.length);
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
        review('acquire', true, 'Nhà máy rao bán 60000 tấn, tiền gửi 1760 tỷ. ' + long.slice(0, 400), ['C6']),
        review('product', true, 'Thị trường 120000 tấn. ' + long.slice(0, 400), ['B13']),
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
    expect(kept?.summary).toContain('Đã xét và bỏ: Xuất khẩu, Bán thẳng cho người dùng, Liên minh, Tinh gọn, Làm xanh, Xử lý rủi ro lớn nhất (lý do ở từng dòng).');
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
      kindsConsidered: [review('region', true, 'Thị trường miền Bắc trị giá 9999 tỷ.'), stake.acquire, stake.product, ...ALL_DROPPED(['region', 'acquire', 'product'])],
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

  it('a dropped kind whose reason quotes an invented number stays a considered kind with the invented number removed, so the list is not short and no retry is spent on it', () => {
    const made = f4({
      kindsConsidered: [stake.region, stake.acquire, review('export', false, 'Thị trường xuất khẩu chỉ 777 tỷ.'), ...ALL_DROPPED(['region', 'acquire', 'export'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6'])],
    });
    const { f4: kept, rules } = ground(made);
    const shown = kept?.kindsConsidered?.find((r) => r.directionKind === 'export');
    expect(shown).toMatchObject({ kept: false, line: REASON_UNGROUNDED });
    expect(shown?.line).not.toContain('777');
    expect(shown?.line).not.toBe(UNEXAMINED);
    expect(kept?.kindsConsidered?.length).toBe(aop.DIRECTION_KINDS.length);
    expect(rules).not.toContain('kinds_skipped');
  });

  it('a dropped reason keeps the sentences whose numbers are in the findings and loses only the sentence with an invented one', () => {
    const made = f4({
      kindsConsidered: [stake.region, stake.acquire, review('export', false, 'Thị trường xuất khẩu chỉ 777 tỷ. Nhu cầu ống HDPE lớn 120000 tấn mỗi năm chưa đủ để mở thêm.'), ...ALL_DROPPED(['region', 'acquire', 'export'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6'])],
    });
    const shown = ground(made).f4?.kindsConsidered?.find((r) => r.directionKind === 'export');
    expect(shown?.kept).toBe(false);
    expect(shown?.line).toContain('120.000');
    expect(shown?.line).not.toContain('777');
  });

  it('a kept stake line with one sentence of invented figures is trimmed to its grounded sentences and kept, instead of losing the whole direction', () => {
    const made = f4({
      kindsConsidered: [review('region', true, 'Thị trường miền Bắc trị giá 9999 tỷ. Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.'), stake.acquire, stake.product, ...ALL_DROPPED(['region', 'acquire', 'product'])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6']), ...direction('Mở rộng sản phẩm: ống', 'product', ['C5'])],
    });
    const { f4: kept, rules } = ground(made);
    expect(directionsOf(kept)).toContain('Vùng mới: miền Bắc');
    const line = kept?.kindsConsidered?.find((r) => r.directionKind === 'region' && r.kept)?.line ?? '';
    expect(line).toContain('32,4%');
    expect(line).not.toContain('9999');
    expect(rules).not.toContain('no_stake');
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

  const checksOf = (item?: aop.DossierItem, o = '0', id = 'E1') =>
    (item?.entries ?? []).flatMap((e) => (e.kind === 'option' && e.option === o ? e.constraintChecks.filter((c) => c.elementId === id) : []));

  it('"unknown" against an E1 that has a figure is repaired in code, not sent back: option 0 is "ok", A and B keep "unknown" with the code ceiling', () => {
    const r = one([{ elementId: 'E1', verdict: 'unknown', note: 'Chưa rõ.' }]);
    expect(r.rules).not.toContain('unknown_with_figure');
    expect(checksOf(r.f4, '0')[0]).toMatchObject({ verdict: 'ok' });
    expect(checksOf(r.f4, 'A')[0].note).toContain('2.057 tỷ đồng');
  });

  it('a constraint that has figures but was left out is added by code: option 0 "ok", A and B "unknown" with the figure', () => {
    const r = one([{ elementId: 'E1', verdict: 'ok', note: 'Trong 2057 tỷ.' }]);
    expect(r.rules).not.toContain('unknown_with_figure');
    expect(checksOf(r.f4, '0', 'E2')[0]).toMatchObject({ verdict: 'ok' });
    expect(checksOf(r.f4, 'A', 'E2')[0]).toMatchObject({ verdict: 'unknown' });
    expect(checksOf(r.f4, 'A', 'E2')[0].note).toContain('150.000');
  });

  it('"unknown" on E2 gets the capacity figure appended by code; on option 0 it becomes "ok"', () => {
    const r = one([{ elementId: 'E1', verdict: 'ok', note: 'Trong 2057 tỷ.' }, { elementId: 'E2', verdict: 'unknown', note: 'Chưa rõ mức tăng công suất cần.' }]);
    expect(r.rules).not.toContain('unknown_with_figure');
    expect(checksOf(r.f4, 'A', 'E2')[0]).toMatchObject({ verdict: 'unknown' });
    expect(checksOf(r.f4, 'A', 'E2')[0].note).toMatch(/Chưa rõ mức tăng công suất cần\. Số hiện có: Công suất 150\.000 tấn \(2025\)/);
    expect(checksOf(r.f4, '0', 'E2')[0].verdict).toBe('ok');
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
    expect(text).toMatch(/ALL 9 kinds/);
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
    const r = ground(f4({ kindsConsidered: [review('acquire', true, 'Nhà máy công suất 60000 tấn đang rao bán.', ['F12']), ...ALL_DROPPED(['acquire'])], entries }));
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
    expect(e1(r.f4)?.note).toMatch(/Trần tiền dùng được khoảng 2\.057 tỷ đồng \(E1, Q3\/2026\)/);
    expect(r.rules).not.toContain('unknown_with_figure');
  });

  it('"unknown" on any A/B option gets the code ceiling and is not sent back, even when the option text names no big commitment', () => {
    const r = withB('Chưa rõ. Trần tham chiếu là 1435,646 tỷ đồng tiền gửi.', 'unknown', 'Tăng bán cho đại lý hiện có ở miền Bắc.');
    expect(e1(r.f4)?.verdict).toBe('unknown');
    expect(e1(r.f4)?.note).toMatch(/Trần tiền dùng được khoảng 2\.057 tỷ đồng/);
    expect(e1(r.f4)?.note).not.toContain('Trần tham chiếu');
    expect(r.rules).not.toContain('unknown_with_figure');
  });

  it('"unknown" on option 0 has no price to wait for: it is repaired to "ok" (nothing new is committed), not sent back', () => {
    const entries = direction('Vùng mới: miền Bắc', 'region', ['B10']).map((o) =>
      o.option === '0' ? { ...o, constraintChecks: [{ elementId: 'E1', verdict: 'unknown', note: 'Chưa rõ.' }, { elementId: 'E2', verdict: 'ok', note: 'Công suất 150000 tấn còn dư.' }] } : o,
    );
    const r = ground(f4({ kindsConsidered: [real, ...ALL_DROPPED(['region'])], entries }));
    expect(r.rules).not.toContain('unknown_with_figure');
    expect(e1(r.f4, '0')).toMatchObject({ verdict: 'ok' });
    expect(e1(r.f4, '0')?.note).toMatch(/Giữ nguyên, không cần vốn thêm/);
  });

  it('an option that needs no big commitment keeps "ok" on a cheap move', () => {
    const r = withB('Chỉ thêm đơn hàng, vừa với tiền dùng được.', 'ok', 'Tăng bán cho đại lý hiện có ở miền Bắc.');
    expect(e1(r.f4)?.verdict).toBe('ok');
    expect(r.rules).not.toContain('ok_on_first_step');
  });
});

describe('F4: the E1 ceiling is computed by code from cash plus term deposits', () => {
  const e1 = (figures: aop.DossierFigure[], extra: aop.DossierItem[] = []) => [sourced('E1', 'Vốn dùng được.', figures), ...extra];
  const keyed = (period: string, cash: number, deposits: number): aop.DossierFigure[] => [
    { ...fig('Tiền và tương đương tiền', cash, 'tỷ đồng', period), key: 'cash' },
    { ...fig('Tiền gửi có kỳ hạn', deposits, 'tỷ đồng', period), key: 'term_deposits' },
  ];

  it('adds the cash and the term deposits of the latest period, matched by key', () => {
    const c = e1Ceiling(e1([...keyed('Q2/2026', 100, 200), ...keyed('Q3/2026', 713.155875013, 1435.645958907)]));
    expect(c?.total).toBeCloseTo(2148.8018, 3);
    expect(c?.text).toContain('2.148,8 tỷ đồng');
    expect(c?.text).toContain('tiền 713,16');
    expect(c?.text).toContain('tiền gửi có kỳ hạn 1.435,65');
    expect(c?.text).toContain('Q3/2026');
  });

  it('subtracts a restricted amount only when it is sourced for the same period', () => {
    const same = e1Ceiling(e1(keyed('Q3/2026', 700, 1400), [sourced('C6', 'Tiền.', [fig('Tiền bị hạn chế sử dụng', 50, 'tỷ đồng', 'Q3/2026')])]));
    expect(same?.total).toBe(2050);
    expect(same?.text).toContain('khoản bị hạn chế 50');
    expect(same?.restricted).toBe('');
  });

  it('names an older restricted amount in words and does not subtract it', () => {
    const older = e1Ceiling(e1(keyed('Q3/2026', 700, 1400), [sourced('C6', 'Tiền.', [fig('Tiền bị hạn chế sử dụng', 42, 'tỷ đồng', '2025')])]));
    expect(older?.total).toBe(2100);
    expect(older?.restricted).toBe('chưa trừ khoản bị hạn chế (2025: 42 tỷ đồng)');
  });

  it('falls back to the single "dùng được" figure when E1 carries no keyed figures, and to nothing without a figure', () => {
    expect(e1Ceiling(e1([fig('Tiền dùng được', 2057, 'tỷ đồng', 'Q3/2026')]))?.total).toBe(2057);
    expect(e1Ceiling([sourced('E1', 'Chưa có số.')])).toBeUndefined();
  });

  const heavyDirection = (checkNote: string) => {
    const entries = direction('Vùng mới: miền Bắc', 'region', ['B10']).map((o) => ({
      ...o,
      summary: o.option === 'B' ? 'Mua thiết bị mới.' : 'Dùng đại lý có sẵn.',
      constraintChecks: [{ elementId: 'E1', verdict: o.option === 'B' ? 'unknown' : 'ok', note: checkNote }, { elementId: 'E2', verdict: 'ok', note: 'Công suất 150000 tấn.' }],
    }));
    const keyedFindings = [...FINDINGS.filter((i) => i.elementId !== 'E1'), ...e1(keyed('Q3/2026', 713.155875013, 1435.645958907))];
    const out = section(f4({ kindsConsidered: [review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']), ...ALL_DROPPED(['region'])], entries }));
    groundSynthesis(out, digestItems(keyedFindings), keyedFindings);
    return out.items.find((i) => i.elementId === 'F4');
  };
  const note = (item: aop.DossierItem | undefined, o: string) =>
    (item?.entries ?? []).flatMap((e) => (e.kind === 'option' && e.option === o ? e.constraintChecks.filter((c) => c.elementId === 'E1') : []))[0]?.note ?? '';

  it('the unknown note carries the code total, not the figure the model picked, and keeps its reason without numbers', () => {
    const item = heavyDirection('Chưa có giá mua quyền kiểm soát. Trần tham chiếu là 1.435,646 tỷ đồng tiền gửi.');
    expect(note(item, 'B')).toBe('Chưa có giá mua quyền kiểm soát. Trần tiền dùng được khoảng 2.148,8 tỷ đồng (E1: tiền 713,16 + tiền gửi có kỳ hạn 1.435,65, Q3/2026), chưa trừ vốn vận hành.');
    expect(note(item, 'B')).not.toContain('Trần tham chiếu');
  });

  it('option 0 is compared against the same total', () => {
    const item = heavyDirection('Vốn tăng thêm bằng 0 so với 713,156 tỷ đồng tiền.');
    expect(note(item, '0')).toBe('Giữ nguyên, không cần vốn thêm; tiền dùng được 2.148,8 tỷ đồng (E1: tiền 713,16 + tiền gửi có kỳ hạn 1.435,65, Q3/2026).');
  });
});

describe('F4: a national total is not a stake', () => {
  const macro = review('alliance', true, 'Cả nước giải ngân 809390 tỷ đồng vốn đầu tư công trong 11 tháng 2026, nên đáng ưu tiên liên minh.', ['A7']);
  const own = review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']);

  it('a kind whose only stake figure is a national total is not kept, and the rule is named', () => {
    const made = f4({
      kindsConsidered: [macro, own, review('acquire', true, 'Nhà máy công suất 60000 tấn đang rao bán.', ['F12']), ...ALL_DROPPED(['alliance', 'region', 'acquire'])],
      entries: [...direction('Liên minh: nhà phân phối', 'alliance', ['A7']), ...direction('Vùng mới: miền Bắc', 'region'), ...direction('Mua lại: nhà máy', 'acquire', ['C6'])],
    });
    const { f4: kept } = ground(made);
    expect(directionsOf(kept)).toEqual(['Vùng mới: miền Bắc', 'Mua lại: nhà máy']);
    expect(kept?.kindsConsidered?.some((r) => r.directionKind === 'alliance' && r.kept)).toBe(false);
  });

  it('when only national-total kinds are left the item is rejected with macro_stake', () => {
    const made = f4({ kindsConsidered: [macro, ...ALL_DROPPED(['alliance'])], entries: direction('Liên minh: nhà phân phối', 'alliance', ['A7']) });
    const { f4: kept, rules } = ground(made);
    expect(kept).toBeUndefined();
    expect(rules).toContain('macro_stake');
  });

  it('with a national total as context beside a company-scale figure, the kind is kept', () => {
    const both = review('alliance', true, 'Cả nước giải ngân 809390 tỷ đồng vốn đầu tư công; Tiền Phong dẫn đầu với 32,4% thị phần nên liên minh giúp giành phần của công ty.', ['A7', 'B10']);
    const made = f4({ kindsConsidered: [both, own, ...ALL_DROPPED(['alliance', 'region'])], entries: [...direction('Liên minh: nhà phân phối', 'alliance', ['A7', 'B10']), ...direction('Vùng mới: miền Bắc', 'region')] });
    expect(directionsOf(ground(made).f4)).toEqual(['Liên minh: nhà phân phối', 'Vùng mới: miền Bắc']);
  });

  it('the prompt orders the reasoning: all eight stakes first at company scale, then the top two or three', () => {
    const text = synthesisPrompt(NOW, 'binhminhplastic.com.vn', undefined, digest, false, ['F4', 'F1']);
    expect(text).toMatch(/STEP ONE, before you choose anything: write the stake for ALL 9 kinds/);
    expect(text).toMatch(/STEP TWO, only after all 9 stakes are written: keep the 2 or 3/);
    expect(text).toMatch(/whole-economy total/);
    expect(text.indexOf('STEP ONE')).toBeLessThan(text.indexOf('STEP TWO'));
  });
});

describe('F4: the stake is the part a direction moves, never total revenue or total cash alone', () => {
  const own = review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']);
  const rest = (kinds: string[]) => ALL_DROPPED(kinds);
  const both = (line: string, kind = 'streamline') =>
    f4({
      kindsConsidered: [own, review(kind, true, line, ['C6']), ...rest(['region', kind])],
      entries: [...direction('Vùng mới: miền Bắc', 'region'), ...direction(`${aop.DIRECTION_KIND_LABELS[kind as aop.DirectionKind]}: x`, kind, ['C6'])],
    });
  const keptKinds = (item: aop.DossierItem): string[] => [...new Set((ground(item).f4?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.directionKind as string] : [])))];

  it('a streamline line that cites only the total revenue is not kept, and the rule is total_stake', () => {
    const made = both('Doanh thu thuần 5509 tỷ, tinh gọn giúp giữ biên lãi.');
    const r = ground(made);
    expect(keptKinds(made)).toEqual(['region']);
    expect(r.rules).toContain('total_stake');
    expect(r.f4?.kindsConsidered?.some((k) => k.directionKind === 'streamline' && k.kept)).toBe(false);
  });

  it('a streamline line that shows cost of goods = revenue - gross profit, from dossier figures, is kept', () => {
    const made = both('Giá vốn 2025 = 5509 - 2539 = 2970 tỷ; mỗi 1% của nó là 29,7 tỷ.');
    expect(keptKinds(made)).toEqual(['region', 'streamline']);
    expect(ground(made).rules).not.toContain('total_stake');
  });

  it('written the Vietnamese way (dot for thousands, comma for decimals) the same arithmetic still checks', () => {
    expect(keptKinds(both('Giá vốn = 5.509 - 2.539 = 2.970 tỷ, 1% là 29,7 tỷ.'))).toContain('streamline');
  });

  it('arithmetic on the totals alone is still a total: revenue minus cash is not a stake', () => {
    const made = both('Doanh thu 5509 trừ tiền 1760 còn 3749 tỷ.');
    expect(keptKinds(made)).not.toContain('streamline');
    expect(ground(made).rules).toContain('total_stake');
  });

  it('a derived number whose input is not in the findings is not accepted', () => {
    const made = both('Giá vốn = 5509 - 1111 = 4398 tỷ.');
    expect(keptKinds(made)).not.toContain('streamline');
    expect(ground(made).rules).toContain('no_stake');
  });

  it('a purchase backed only by the cash pile is not kept; what would be bought makes it kept, with the cash beside it', () => {
    const cashOnly = both('Tiền gửi 1760 tỷ và tiền dùng được 2057 tỷ cho phép mua lại.', 'acquire');
    expect(keptKinds(cashOnly)).not.toContain('acquire');
    expect(ground(cashOnly).rules).toContain('total_stake');
    const bought = both('Một nhà máy công suất 60000 tấn đang rao bán; tiền dùng được 2057 tỷ là nguồn mua.', 'acquire');
    expect(keptKinds(bought)).toContain('acquire');
  });

  it('when only total-revenue kinds are left the item is rejected with total_stake', () => {
    const made = f4({ kindsConsidered: [review('streamline', true, 'Doanh thu thuần 5509 tỷ.', ['C6']), ...rest(['streamline'])], entries: direction('Tinh gọn: x', 'streamline', ['C6']) });
    const r = ground(made);
    expect(r.f4).toBeUndefined();
    expect(r.rules).toContain('total_stake');
  });

  it('the prompt names the stake of each kind and says cash is the means of a purchase, not its stake', () => {
    const text = synthesisPrompt(NOW, 'binhminhplastic.com.vn', undefined, digest, false, ['F4', 'F1']);
    expect(text).toMatch(/total revenue and its total cash are NOT stakes/);
    expect(text).toMatch(/streamline.*cost line it cuts/);
    expect(text).toMatch(/Cash is the means, not the stake/);
  });
});

describe('F4: missing options are mended in code where nothing has to be invented', () => {
  const own = review('region', true, 'Tiền Phong dẫn đầu miền Bắc với 32,4% thị phần.', ['B10']);
  const one = (entries: unknown[]) => ground(f4({ kindsConsidered: [own, ...ALL_DROPPED(['region'])], entries }));
  const optionsOf = (item?: aop.DossierItem) => (item?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [`${e.option}|${e.direction}`] : []));

  it('options of one kind whose direction text differs between rows are merged under the first name', () => {
    const rows = direction('Vùng mới: miền Bắc', 'region').map((o) => (o.option === 'B' ? { ...o, direction: 'Vùng mới: mở ở miền Bắc' } : o));
    const r = one(rows);
    expect(optionsOf(r.f4)).toEqual(['0|Vùng mới: miền Bắc', 'A|Vùng mới: miền Bắc', 'B|Vùng mới: miền Bắc']);
    expect(r.rules).not.toContain('missing_option');
  });

  it('a fragment of a kind that already has a complete direction is dropped, not counted as a missing option', () => {
    const r = one([...direction('Vùng mới: miền Bắc', 'region'), ...direction('Vùng mới: miền Trung', 'region').slice(0, 1)]);
    expect(optionsOf(r.f4)).toEqual(['0|Vùng mới: miền Bắc', 'A|Vùng mới: miền Bắc', 'B|Vùng mới: miền Bắc']);
    expect(r.rules).not.toContain('missing_option');
  });

  it('a missing option 0 is a plain "keep as is" row, with the constraint rows written by code', () => {
    const r = one(direction('Vùng mới: miền Bắc', 'region').filter((o) => o.option !== '0'));
    expect(optionsOf(r.f4)).toEqual(['0|Vùng mới: miền Bắc', 'A|Vùng mới: miền Bắc', 'B|Vùng mới: miền Bắc']);
    const zero = (r.f4?.entries ?? []).find((e) => e.kind === 'option' && e.option === '0');
    expect(zero && zero.kind === 'option' && zero.constraintChecks.map((c) => `${c.elementId}:${c.verdict}`)).toEqual(['E1:ok', 'E2:ok']);
    expect(aop.DossierItemSchema.safeParse(r.f4).success).toBe(true);
    expect(r.rules).not.toContain('missing_option');
  });

  it('a missing option A or B is the model\'s to write: the item is sent back with missing_option', () => {
    const r = one(direction('Vùng mới: miền Bắc', 'region').filter((o) => o.option !== 'B'));
    expect(r.f4).toBeUndefined();
    expect(r.rules).toContain('missing_option');
  });
});
