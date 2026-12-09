import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { buildSheetDelimited, hydrateFromHostCompany, isDemoHost } from '../companyBridge';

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

  it('falls back to the industry sample when the profile has no revenue yet', () => {
    const company = hydrateFromHostCompany({ ...owner, revenueLastYear: 0 });
    expect(company.name).toBe('Xưởng Gỗ Minh Phát');
    expect(baseRevenue(company)).toBe(baseRevenue(aop.buildPreset('phu-an')));
  });
});
