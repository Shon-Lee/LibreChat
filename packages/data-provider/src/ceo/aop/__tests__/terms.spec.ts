import type { FactKey } from '../intake';
import {
  MONEY_TERMS,
  MONEY_TERM_IDS,
  findMoneyTerm,
  plainMoneyLabel,
  moneyTermWorking,
} from '../terms';
import { getIntakeQuestionSpec, makeEmptyFacts } from '../intake';
import { DEMO_WEBSITE_PROFILES } from '../intake';
import { OpenQuestionSchema } from '../dossier';

const figures = (values: Record<string, number>) => (id: string) => values[id];

describe('MONEY_TERMS', () => {
  it('gives every term a plain label, a meaning and a formula in words', () => {
    for (const id of MONEY_TERM_IDS) {
      const t = MONEY_TERMS[id];
      expect(t.id).toBe(id);
      expect(t.plain.length).toBeGreaterThan(0);
      expect(t.meaning.length).toBeGreaterThan(10);
      expect(t.formula.length).toBeGreaterThan(5);
      expect(t.formula).not.toMatch(/\d\s*(tỷ|triệu|đồng|%)/);
    }
  });

  it('covers the terms the owner named', () => {
    const named = [
      'Vốn lưu động',
      'Biên lãi gộp',
      'Vòng quay',
      'Số ngày thu tiền',
      'Số ngày tồn kho',
      'Đòn bẩy',
      'Dòng tiền hoạt động',
      'Khả năng thanh toán',
      'EBITDA',
      'Điểm hòa vốn',
      'Chi phí cố định',
      'Ngưỡng an toàn',
    ];
    for (const label of named) {
      expect(findMoneyTerm(label)).not.toBeNull();
    }
  });
});

describe('findMoneyTerm', () => {
  it('matches the book term, an alias, and keeps the suffix', () => {
    expect(findMoneyTerm('Lãi gộp')?.term.id).toBe('gross');
    expect(findMoneyTerm('Tổng lãi gộp')?.term.id).toBe('gross');
    expect(findMoneyTerm('Lãi gộp / đơn vị')).toMatchObject({ suffix: ' / đơn vị' });
    expect(findMoneyTerm('Lãi ròng sau thuế (ước)')).toMatchObject({
      term: { id: 'net' },
      suffix: ' (ước)',
    });
    expect(findMoneyTerm('Ngày thu tiền (2025)')?.term.id).toBe('dso');
    expect(findMoneyTerm('Giải ngân tháng 3')).toMatchObject({
      term: { id: 'disbursement' },
      suffix: ' tháng 3',
    });
  });

  it('prefers the longer term', () => {
    expect(findMoneyTerm('Vốn lưu động theo tăng trưởng')?.term.id).toBe('workingCapitalGrowth');
    expect(findMoneyTerm('Dòng tiền ròng trong tháng')?.term.id).toBe('netCash');
  });

  it('keeps the period and the qualifier in the plain label', () => {
    expect(plainMoneyLabel('Dòng tiền ròng cả năm')).toBe('Tiền vào trừ tiền ra cả năm');
    expect(plainMoneyLabel('Dòng tiền ròng trong tháng')).toBe('Tiền vào trừ tiền ra trong tháng');
    expect(plainMoneyLabel('Tiền mặt đủ chi thấp nhất')).toBe('Số tháng tiền đủ chi thấp nhất');
    expect(plainMoneyLabel('Lãi ròng sau thuế (ước)')).toBe(
      'Lãi còn lại sau mọi chi phí và thuế (ước)',
    );
  });

  it('leaves ordinary labels alone', () => {
    expect(findMoneyTerm('Mặt hàng hoặc gói')).toBeNull();
    expect(findMoneyTerm('Lãi ròng cả năm không lỗ quá mức chịu được')).toBeNull();
    expect(plainMoneyLabel('Mặt hàng hoặc gói')).toBe('Mặt hàng hoặc gói');
  });

  it('writes the plain label with the suffix', () => {
    expect(plainMoneyLabel('Số ngày thu tiền')).toBe('Khách trả tiền sau bao nhiêu ngày');
    expect(plainMoneyLabel('Lãi gộp / đơn vị')).toBe('Lãi sau khi trừ tiền hàng / đơn vị');
  });
});

describe('moneyTermWorking', () => {
  const plan = figures({
    'pl.revenue': 44e9,
    'pl.cogs': 33e9,
    'pl.gross': 11e9,
    'pl.opex': 6e9,
    'pl.depreciation': 1e9,
    'pl.ebit': 4e9,
    'pl.interest': 0.5e9,
    'pl.tax': 0.7e9,
    'pl.net': 2.8e9,
    'wc.ar.month.12': 5.5e9,
    'wc.inv.month.12': 4e9,
    'wc.ap.month.12': 2e9,
    'cash.minRunwayMonths': 2,
    'cash.minBalance': 6.5e9,
    'cash.monthlyBurn': 3.25e9,
  });

  it('writes the company own numbers into the formula', () => {
    expect(moneyTermWorking('gross', plan)).toBe('11,0 tỷ = 44,0 tỷ doanh thu − 33,0 tỷ tiền hàng');
    expect(moneyTermWorking('dso', plan)).toBe(
      '46 ngày = 5,5 tỷ khách còn nợ cuối năm ÷ 44,0 tỷ doanh thu năm × 365',
    );
    expect(moneyTermWorking('net', plan)).toBe(
      '2,8 tỷ = 4,0 tỷ lãi từ kinh doanh − 500,0 triệu tiền lãi vay − 700,0 triệu thuế',
    );
    expect(moneyTermWorking('runway', plan)).toBe(
      '2,0 tháng = 6,5 tỷ tiền thấp nhất trong năm ÷ 3,3 tỷ tiền chi mỗi tháng',
    );
    expect(moneyTermWorking('tax', plan)).toContain(
      '20,0% × (4,0 tỷ lãi từ kinh doanh − 500,0 triệu tiền lãi vay)',
    );
  });

  it('returns null when a figure is missing or the term has no working', () => {
    expect(moneyTermWorking('gross', figures({ 'pl.gross': 1 }))).toBeNull();
    expect(moneyTermWorking('leverage', plan)).toBeNull();
    expect(
      moneyTermWorking(
        'runway',
        figures({ ...{}, 'cash.minRunwayMonths': 99, 'cash.minBalance': 1, 'cash.monthlyBurn': 0 }),
      ),
    ).toBeNull();
  });
});

describe('plain question fields', () => {
  const { profile } = DEMO_WEBSITE_PROFILES['baobiphuan.vn'];
  const facts = makeEmptyFacts(profile.wcLabel, profile.unitName);
  const keys: FactKey[] = [
    'name',
    'revenue',
    'grossMargin',
    'fixedCost',
    'cash',
    'wc',
    'staff',
    'volume',
  ];

  it('gives every intake question an explanation, an example and what the app computes', () => {
    for (const key of keys) {
      const spec = getIntakeQuestionSpec(key, profile, facts);
      expect(spec.explain.length).toBeGreaterThan(20);
      expect(spec.example.length).toBeGreaterThan(0);
      expect(spec.computes).toMatch(/^(App|Tên)/);
    }
    expect(getIntakeQuestionSpec('wc', profile, facts).explain).toContain(profile.wcLabel);
  });

  it('accepts open questions with and without the plain fields', () => {
    const base = {
      elementId: 'D3',
      question: 'Giữ tối thiểu bao nhiêu tháng tiền?',
      acceptsRange: false,
      why: 'Đặt ngưỡng tiền.',
      priority: 1,
    };
    expect(OpenQuestionSchema.safeParse(base).success).toBe(true);
    expect(
      OpenQuestionSchema.safeParse({
        ...base,
        explain: 'Tiền đủ trả lương mấy tháng.',
        example: '3 tháng',
        computes: 'App đổi ra số tiền.',
      }).success,
    ).toBe(true);
    expect(OpenQuestionSchema.safeParse({ ...base, explain: '' }).success).toBe(false);
  });
});
