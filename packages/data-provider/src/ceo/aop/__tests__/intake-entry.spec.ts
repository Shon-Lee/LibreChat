import type { FactEntry, FactKey, IntakeCompanyProfile } from '../intake';
import {
  DEMO_WEBSITE_PROFILES,
  INDUSTRY_ESTIMATE_SOURCE,
  buildUnreachableUrlIntake,
  getIntakeQuestionSpec,
  getMissingFactKeys,
  inferIntakeFromFreeText,
  mergeStoryIntoIntake,
  parseFactAnswer,
  splitIntakeInput,
} from '../intake';

const PEPPER = 'gaithanh.com, công ty tôi bán tiêu, 12 người';

function entryFromPepper(raw = PEPPER) {
  const split = splitIntakeInput(raw);
  if (!split.url) {
    throw new Error('expected a url');
  }
  return mergeStoryIntoIntake(buildUnreachableUrlIntake(split.url), split.story);
}

function labels(key: FactKey, profile: IntakeCompanyProfile, facts?: Record<FactKey, FactEntry>) {
  return getIntakeQuestionSpec(key, profile, facts).chips.map((c) => c.label);
}

describe('mục 1: link và lời kể trong cùng một ô', () => {
  it('tách domain trần khỏi lời kể', () => {
    expect(splitIntakeInput(PEPPER)).toEqual({
      url: 'gaithanh.com',
      story: 'công ty tôi bán tiêu, 12 người',
    });
  });

  it('tách địa chỉ đầy đủ ở giữa câu và bỏ dấu câu dính vào cuối', () => {
    const r = splitIntakeInput('Website của tôi là https://www.gaithanh.vn/gioi-thieu. Có 40 nhân viên.');
    expect(r.url).toBe('https://www.gaithanh.vn/gioi-thieu');
    expect(r.story).toContain('40 nhân viên');
    expect(r.story).not.toContain('gaithanh');
  });

  it('chỉ có link thì lời kể rỗng, chỉ có lời kể thì không có link', () => {
    expect(splitIntakeInput('baobiphuan.vn')).toEqual({ url: 'baobiphuan.vn', story: '' });
    const told = splitIntakeInput('Xưởng của tôi ở Bình Dương, 20 người');
    expect(told.url).toBeNull();
    expect(told.story).toBe('Xưởng của tôi ở Bình Dương, 20 người');
  });

  it('không nhầm email, tên tệp hay số thập phân với địa chỉ web', () => {
    expect(splitIntakeInput('liên hệ ceo@gaithanh.com nhé').url).toBeNull();
    expect(splitIntakeInput('so-lieu.xlsx').url).toBeNull();
    expect(splitIntakeInput('doanh thu 3.5 tỷ, 12 người').url).toBeNull();
  });

  it('dùng phần lời kể làm thông tin: số người, ngành, đơn vị sản lượng, không hỏi lại số người', () => {
    const { profile, facts } = entryFromPepper();
    expect(profile.unreachableUrl).toBe(true);
    expect(profile.sourceInput).toBe('gaithanh.com');
    expect(profile.name).toBe('gaithanh.com');
    expect(facts.staff).toMatchObject({ value: 12, source: 'Từ lời kể' });
    expect(profile.unitName).toBe('tấn');
    expect(profile.archetype).toBe('trade_retail');
    expect(profile.industry).toBe('Thương mại nông sản');
    expect(getMissingFactKeys(facts)).not.toContain('staff');
    expect(getMissingFactKeys(facts)).toContain('revenue');
  });

  it('lời kể có doanh thu, tiền mặt, chi phí tháng thì điền luôn đúng số đã nói', () => {
    const { facts } = entryFromPepper(
      'gaithanh.com, bán tiêu, 12 người, doanh thu 18,5 tỷ, tiền mặt 2,5 tỷ, chi phí cố định 80 triệu/tháng, lãi gộp 14%',
    );
    expect(facts.revenue.value).toBe(18.5);
    expect(facts.cash.value).toBe(2.5);
    expect(facts.fixedCost.value).toBeCloseTo(0.08, 6);
    expect(facts.grossMargin.value).toBe(14);
    expect(facts.staff.value).toBe(12);
  });
});

describe('mục 2: khoảng chọn xoay quanh quy mô đã biết', () => {
  it('chủ nói 12 người thì chip doanh thu có mức nhỏ và phủ 15 đến 25 tỷ, không nhảy lên 35 tỷ', () => {
    const { profile, facts } = entryFromPepper();
    const spec = getIntakeQuestionSpec('revenue', profile, facts);
    const names = spec.chips.map((c) => c.label);
    expect(names).toEqual([
      'Dưới 5 tỷ',
      '5 đến 10 tỷ',
      '10 đến 25 tỷ',
      'Trên 25 tỷ',
      'Không rõ, ước theo ngành giúp',
    ]);
    const estimate = spec.chips.find((c) => c.isEstimate);
    expect(Number(estimate?.value)).toBeGreaterThan(5);
    expect(Number(estimate?.value)).toBeLessThan(25);
    expect(spec.chips.every((c) => c.value !== 35)).toBe(true);
  });

  it('doanh thu khai theo khoảng "15-25 tỷ" thì lấy điểm giữa và ghi rõ nguồn là khoảng', () => {
    const { facts } = entryFromPepper('gaithanh.com, bán tiêu, 12 người, doanh thu khoảng 15-25 tỷ');
    expect(facts.revenue.value).toBe(20);
    expect(facts.revenue.source).toMatch(/15 đến 25 tỷ/);
  });

  it('doanh thu đã nói thì chip nhân sự, tiền mặt, chi phí tháng xoay quanh doanh thu đó', () => {
    const { profile, facts } = entryFromPepper('gaithanh.com, bán tiêu, doanh thu 20 tỷ');
    expect(labels('staff', profile, facts)).toEqual([
      'Dưới 5 người',
      '5 đến 10 người',
      '10 đến 20 người',
      'Trên 20 người',
      'Không rõ, ước theo ngành giúp',
    ]);
    const cash = getIntakeQuestionSpec('cash', profile, facts);
    expect(cash.chips[0].label).toMatch(/triệu|tỷ/);
    expect(Math.max(...cash.chips.filter((c) => !c.isEstimate).map((c) => Number(c.value)))).toBeLessThan(20);
    const fixed = getIntakeQuestionSpec('fixedCost', profile, facts);
    expect(fixed.chips[0].label).toContain('triệu');
    expect(fixed.chips[0].label).toContain('/ tháng');
  });

  it('công ty lớn vẫn nhận khoảng cũ: 214 người, khoảng 100 đến 250 tỷ ứng với 186,4 tỷ', () => {
    const base = buildUnreachableUrlIntake('baobiphuan.example');
    const { profile, facts } = mergeStoryIntoIntake(base, 'xưởng thùng carton, 214 người');
    const rev = getIntakeQuestionSpec('revenue', profile, facts);
    expect(rev.chips.map((c) => c.label).slice(0, 4)).toEqual([
      'Dưới 50 tỷ',
      '50 đến 100 tỷ',
      '100 đến 250 tỷ',
      'Trên 250 tỷ',
    ]);
    expect(rev.chips[2].value).toBe(186.4);
    const withRevenue = { ...facts, revenue: { ...facts.revenue, value: 186.4 } };
    expect(getIntakeQuestionSpec('cash', profile, withRevenue).chips[2]).toMatchObject({
      label: '20 đến 35 tỷ',
      value: 29,
    });
    expect(getIntakeQuestionSpec('wc', profile, withRevenue).chips[2]).toMatchObject({
      label: '20 đến 35 tỷ',
      value: 27.6,
    });
    expect(labels('fixedCost', profile, withRevenue).slice(0, 4)).toEqual([
      'Dưới 0,5 tỷ / tháng',
      '0,5 đến 1,2 tỷ / tháng',
      '1,2 đến 2,5 tỷ / tháng',
      'Trên 2,5 tỷ / tháng',
    ]);
  });

  it('chưa biết quy mô: công ty thật nhận thang doanh nghiệp nhỏ, chỉ bản mẫu giữ thang cỡ Phú An', () => {
    const { profile } = buildUnreachableUrlIntake('chua-biet.vn');
    expect(labels('revenue', profile)[2]).toBe('30 đến 100 tỷ');
    const demo = DEMO_WEBSITE_PROFILES['baobiphuan.vn'].profile;
    expect(labels('revenue', demo)[2]).toBe('100 đến 250 tỷ');
  });
});

describe('mục 3: nhập tiền theo triệu, đơn vị sản lượng theo ngành', () => {
  it.each([
    ['80 triệu', 0.08],
    ['80tr', 0.08],
    ['80 tr', 0.08],
    ['1,2 tỷ', 1.2],
    ['1,65', 1.65],
    ['0,08', 0.08],
    ['80', 0.08],
    ['80 triệu/tháng', 0.08],
  ])('chi phí mỗi tháng "%s" là %s tỷ', (text, expected) => {
    expect(parseFactAnswer('fixedCost', text)).toBeCloseTo(expected, 6);
  });

  it.each([
    ['revenue', '800 triệu', 0.8],
    ['revenue', '15 tỷ', 15],
    ['revenue', '186,4', 186.4],
    ['cash', '500tr', 0.5],
    ['cash', '0', 0],
    ['wc', '2,5 tỷ', 2.5],
    ['revenue', '15000000000', 15],
  ] as Array<[FactKey, string, number]>)('%s "%s" là %s tỷ', (key, text, expected) => {
    expect(parseFactAnswer(key, text)).toBeCloseTo(expected, 6);
  });

  it('không đoán số khi người dùng nói không rõ', () => {
    expect(parseFactAnswer('revenue', 'không rõ')).toBeNull();
    expect(parseFactAnswer('fixedCost', 'chưa biết')).toBeNull();
  });

  it('câu hỏi chi phí tháng cho ví dụ bằng triệu, không bắt gõ 0,08', () => {
    const { profile } = buildUnreachableUrlIntake('x.vn');
    const spec = getIntakeQuestionSpec('fixedCost', profile);
    expect(`${spec.hint} ${spec.placeholder}`).toMatch(/80 triệu/);
    expect(`${spec.hint} ${spec.placeholder}`).toMatch(/80tr/);
    expect(`${spec.hint} ${spec.placeholder}`).not.toContain('0,08');
  });

  it('đơn vị sản lượng hỏi theo ngành, không còn "(đơn vị)"', () => {
    const agri = entryFromPepper();
    const agriSpec = getIntakeQuestionSpec('volume', agri.profile, agri.facts);
    expect(agriSpec.title).toContain('tấn');
    expect(agriSpec.hint + agriSpec.placeholder).toMatch(/kg/);

    const school = mergeStoryIntoIntake(
      buildUnreachableUrlIntake('anhngusaomai.vn'),
      'trung tâm anh ngữ nhỏ, 9 người',
    );
    expect(school.profile.unitName).toBe('học viên');
    expect(getIntakeQuestionSpec('volume', school.profile, school.facts).title).toContain('học viên');

    const shop = mergeStoryIntoIntake(
      buildUnreachableUrlIntake('quancaphe.vn'),
      'quán cà phê, 6 người',
    );
    expect(shop.profile.unitName).toBe('đơn hàng');
    expect(getIntakeQuestionSpec('volume', shop.profile, shop.facts).title).toContain('đơn hàng');

    for (const state of [agri, school, shop, buildUnreachableUrlIntake('chua-ro.vn')]) {
      const spec = getIntakeQuestionSpec('volume', state.profile, state.facts);
      expect(`${spec.title} ${spec.hint} ${spec.placeholder}`).not.toContain('(đơn vị)');
      expect(spec.chips.map((c) => c.label).join(' ')).not.toContain('đơn vị');
    }
  });

  it('sản lượng gõ bằng kg được đổi sang tấn, gõ nghìn được nhân lên theo đơn vị', () => {
    expect(parseFactAnswer('volume', '120 tấn', { unitName: 'tấn' })).toBe(120);
    expect(parseFactAnswer('volume', '120000 kg', { unitName: 'tấn' })).toBe(120);
    expect(parseFactAnswer('volume', '3000 đơn hàng', { unitName: 'đơn hàng' })).toBe(3000);
    expect(parseFactAnswer('volume', '3k', { unitName: 'đơn hàng' })).toBe(3000);
    expect(parseFactAnswer('volume', '250 học viên', { unitName: 'học viên' })).toBe(250);
  });

  it('đoán ngành từ lời kể, nông sản không bị nhầm với hàng tiêu dùng', () => {
    expect(inferIntakeFromFreeText('công ty tôi bán tiêu, 12 người').profile.unitName).toBe('tấn');
    expect(inferIntakeFromFreeText('thu mua hạt điều xuất khẩu').profile.unitName).toBe('tấn');
    expect(inferIntakeFromFreeText('sản xuất hàng tiêu dùng nhanh').profile.unitName).not.toBe('tấn');
  });
});

describe('mục 4 và 5: thiếu số thì ước theo ngành và ghi rõ là ước', () => {
  it('có một hằng số nhãn nguồn duy nhất cho số ước theo ngành', () => {
    expect(INDUSTRY_ESTIMATE_SOURCE).toBe('Ước theo ngành');
  });

  it('mọi câu hỏi đều có lối "Không rõ, ước theo ngành giúp" và đó là số ước, không phải số công ty', () => {
    const { profile, facts } = entryFromPepper();
    (['revenue', 'grossMargin', 'fixedCost', 'cash', 'wc', 'staff', 'volume'] as FactKey[]).forEach((k) => {
      const chips = getIntakeQuestionSpec(k, profile, facts).chips;
      const estimate = chips.find((c) => c.isEstimate);
      expect(estimate?.label).toBe('Không rõ, ước theo ngành giúp');
      expect(typeof estimate?.value).toBe('number');
    });
  });
});
