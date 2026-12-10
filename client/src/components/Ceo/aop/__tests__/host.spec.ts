import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import {
  isDemoHost,
  applyEightNumbers,
  buildSheetDelimited,
  hydrateFromHostCompany,
  buildStarterForArchetype,
} from '../companyBridge';

const owner: CeoCompany = {
  id: '65f0000000000000000000a1',
  name: 'Xưởng Gỗ Minh Phát',
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 46,
  revenueLastYear: 18_200_000_000,
  cashOnHand: 3_100_000_000,
  monthlyFixedCost: 620_000_000,
  description: 'Xưởng gỗ nội thất',
  roles: [],
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

const baseRevenue = (company: aop.CompanyT) =>
  company.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
const baseHeads = (company: aop.CompanyT) => company.staff.reduce((s, d) => s + d.headcountBase, 0);

describe('the studio starts from the host company', () => {
  it('builds a real company from its own headcount, revenue and cash', () => {
    const company = hydrateFromHostCompany(owner);
    const result = aop.evaluateCompany(company);

    expect(company.isDemo).toBe(false);
    expect(company.name).toBe('Xưởng Gỗ Minh Phát');
    expect(baseHeads(company)).toBe(46);
    expect(result.get('staff.headcount')).toBe(46);
    expect(baseRevenue(company) / 1e9).toBeCloseTo(18.2, 1);
    expect(company.assumptions.find((a) => a.id === 'opening_cash')?.value).toBe(3_100_000_000);

    const staffSheet = buildSheetDelimited(5, company, result, '\t');
    expect(staffSheet).toContain('"Tổng nhân sự và quỹ lương vận hành năm"\t""\t""\t"46"');
  });

  it('keeps the full sample for the demo company, whatever the letter case', () => {
    const preset = aop.buildPreset('phu-an');
    for (const name of [preset.name, 'Bao Bì Phú An', ' BAO BÌ PHÚ AN ']) {
      expect(isDemoHost({ name })).toBe(true);
      const company = hydrateFromHostCompany({ ...owner, name });
      expect(company.isDemo).toBe(true);
      expect(baseHeads(company)).toBe(baseHeads(preset));
      expect(baseRevenue(company)).toBe(baseRevenue(preset));
    }
    expect(isDemoHost(owner)).toBe(false);
  });

  it('opens a real company with no revenue yet on its sector frame, not on the sample', () => {
    const company = hydrateFromHostCompany({ ...owner, revenueLastYear: 0 });
    const phuAn = aop.buildPreset('phu-an');
    expect(company.name).toBe('Xưởng Gỗ Minh Phát');
    expect(company.isDemo).toBe(false);
    expect(company.sector).toBe('manufacturing');
    expect(baseHeads(company)).toBe(46);
    expect(baseRevenue(company)).toBeGreaterThan(0);
    expect(company.items.map((it) => it.name)).not.toEqual(phuAn.items.map((it) => it.name));
    expect(company.items.some((it) => it.isNew)).toBe(false);
    expect(company.riskOpps.map((r) => r.owner)).not.toContain('Anh Minh');
  });

  it('reads the sector from the owner words and keeps debt and big assets at zero', () => {
    const company = hydrateFromHostCompany({
      ...owner,
      name: 'Vận tải Minh Hạnh',
      industry: 'services',
      customIndustry: 'Vận tải container',
      description: '',
    });
    expect(company.archetype).toBe('project_agency');
    expect(company.sector).toBe('transport');
    expect(company.assumptions.find((a) => a.id === 'debt_balance')).toMatchObject({
      value: 0,
      note: aop.NOT_COUNTED,
    });
    expect(company.assumptions.find((a) => a.id === 'opening_cash')?.label).not.toMatch(/ước/);
    const noCash = hydrateFromHostCompany({ ...owner, cashOnHand: 0 });
    expect(noCash.assumptions.find((a) => a.id === 'opening_cash')?.label).toMatch(
      /ước theo ngành/,
    );
  });
});

describe('starter by archetype', () => {
  it('keeps the sample with no name or a sample name, builds the sector frame for a real name', () => {
    expect(buildStarterForArchetype('manufacturing_b2b').isDemo).toBe(true);
    expect(buildStarterForArchetype('service_education', 'Anh ngữ Sao Mai').isDemo).toBe(true);
    const real = buildStarterForArchetype('trade_retail', 'Gai Thành', 'agri_trade');
    expect(real.isDemo).toBe(false);
    expect(real.sector).toBe('agri_trade');
    expect(real.name).toBe('Gai Thành');
    expect(real.items.every((it) => it.unitLabel === 'tấn')).toBe(true);
  });

  it('applies the eight numbers on the sector frame of the open company', () => {
    const start = buildStarterForArchetype('trade_retail', 'Gai Thành', 'agri_trade');
    const company = applyEightNumbers(start, {
      name: 'Gai Thành',
      archetype: 'trade_retail',
      revenueLastYear: 20_000_000_000,
      grossMarginRatio: 0.12,
      monthlyFixedCost: 150_000_000,
      cashOnHand: 2_000_000_000,
      workingCapitalBalance: 3_000_000_000,
      headcount: 12,
      annualVolume: 400,
    });
    expect(company.sector).toBe('agri_trade');
    expect(baseHeads(company)).toBe(12);
    expect(baseRevenue(company) / 1e9).toBeCloseTo(20, 0);
    expect(aop.adapterFor(company).vocabulary.outputUnit).toBe('tấn');
  });
});

describe('sheet 7 export', () => {
  const company = buildStarterForArchetype('trade_retail', 'Gai Thành', 'agri_trade');
  const result = aop.evaluateCompany(company, { scenarioId: 'base' });
  const given = (value: number, unit: string): aop.FactEntry => ({
    label: '',
    value,
    unit,
    source: 'Anh/chị nhập',
  });
  const thresholdRows = (csv: string) =>
    csv
      .split('\n')
      .filter((line) => company.thresholds.some((t) => line.startsWith(`"${t.label}"`)));

  it('gives no verdict and names the estimated figures while a money fact is estimated', () => {
    const intake = aop.createInitialIntakeV2State(company);
    intake.facts.revenue = { ...given(20, 'tỷ'), source: aop.INDUSTRY_ESTIMATE_SOURCE };
    intake.facts.grossMargin = given(12, '%');
    const csv = buildSheetDelimited(7, company, result, ',', intake);
    const rows = thresholdRows(csv);
    expect(rows).toHaveLength(company.thresholds.length);
    expect(
      rows.every((r) => r.includes('"Chưa đủ số để kết luận","ngưỡng gợi ý theo ngành"')),
    ).toBe(true);
    expect(csv).toContain('Mốc do ai đặt');
    expect(csv).toContain('Chưa đủ số để kết luận: đang ước doanh thu năm trước');
    expect(csv).not.toMatch(/Đạt ngưỡng|Vi phạm ngưỡng|"An toàn"|"Cảnh báo"/);
  });

  it('gives the verdict on given numbers and credits the limit the owner set', () => {
    const intake = aop.createInitialIntakeV2State(company);
    intake.facts.revenue = given(20, 'tỷ');
    intake.facts.grossMargin = given(12, '%');
    intake.ownerThresholdIds = [company.thresholds[0].id];
    const rows = thresholdRows(buildSheetDelimited(7, company, result, ',', intake));
    company.thresholds.forEach((t, i) => {
      const passes = result.get(`thr.${t.id}.ok`) === 1;
      expect(rows[i]).toContain(passes ? '"An toàn"' : '"Cảnh báo"');
      expect(rows[i]).toContain(i === 0 ? 'ngưỡng anh/chị đặt' : 'ngưỡng gợi ý theo ngành');
    });
  });
});
