import { aop } from 'librechat-data-provider';
import { applyEightNumbers } from '../companyBridge';

describe('opex budget share', () => {
  it('sets the non-capex budget to the shared share of the yearly fixed cost, same as the API and chat paths', () => {
    const template = aop.buildPreset('phu-an');
    const next = applyEightNumbers(template, {
      name: 'Minh Tâm',
      archetype: 'service_education',
      revenueLastYear: 42_000_000_000,
      grossMarginRatio: 0.3,
      monthlyFixedCost: 650_000_000,
      cashOnHand: 8_500_000_000,
      workingCapitalBalance: 4_000_000_000,
      headcount: 35,
      annualVolume: 1000,
    });
    const opex = next.budget.filter((b) => !b.isCapex).reduce((s, b) => s + b.amount, 0);
    expect(opex / (650_000_000 * 12)).toBeCloseTo(aop.OPEX_BUDGET_SHARE, 3);
  });
});
