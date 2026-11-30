import type { CeoPlanContent, CeoWeeklyItem } from './ceo';
import {
  ceoWeekOf,
  CEO_FUNCTIONS,
  foldVietnamese,
  ceoPlanDraftSchema,
  computePlanMetrics,
  computeWeeklyProgress,
  CEO_HOURS_PER_PERSON_WEEK,
} from './ceo';

type Plan = Pick<CeoPlanContent, 'functions' | 'roles' | 'routines' | 'leanIdeas'>;

const target = (id: string, ownerRole: string, budget: number) => ({
  id,
  title: `Target ${id}`,
  metric: 'Doanh thu',
  unit: 'tỷ',
  from: 10,
  to: 12,
  ownerRole,
  budget,
  milestones: [{ month: 3, text: 'Quý 1' }],
  source: 'owner' as const,
});

function buildPlan(overrides: Partial<Plan> = {}): Plan {
  return {
    functions: CEO_FUNCTIONS.map((key) => ({
      key,
      focus: `Focus ${key}`,
      targets: [target(`${key}-1`, key === 'sales' ? 'sale' : 'admin', 120_000_000)],
    })),
    roles: [
      { key: 'sale', name: 'Trưởng bán hàng', headcount: 1, monthlyCost: 20_000_000 },
      { key: 'admin', name: 'Hành chính', headcount: 2, monthlyCost: 10_000_000 },
    ],
    routines: [],
    leanIdeas: [],
    ...overrides,
  };
}

const company = { cashOnHand: 600_000_000, monthlyFixedCost: 40_000_000 };

const weeklyItem = (overrides: Partial<CeoWeeklyItem>): CeoWeeklyItem => ({
  id: 'w1',
  function: 'sales',
  title: 'Gọi 20 khách cũ',
  ownerRole: 'sale',
  expectedResult: '5 đơn',
  hoursLimit: 6,
  moneyLimit: 1_000_000,
  status: 'suggested',
  editedByOwner: false,
  ...overrides,
});

describe('computePlanMetrics', () => {
  it('sums budget, payroll, burn and runway in code', () => {
    const metrics = computePlanMetrics(buildPlan(), company);
    expect(metrics.totalBudget).toBe(600_000_000);
    expect(metrics.budgetByFunction.sales).toBe(120_000_000);
    expect(metrics.targetsByFunction.people).toBe(1);
    expect(metrics.headcount).toBe(3);
    expect(metrics.payrollMonthly).toBe(40_000_000);
    expect(metrics.monthlyBurn).toBe(90_000_000);
    expect(metrics.runwayMonths).toBe(6.7);
  });

  it('returns null runway when nothing is spent', () => {
    const plan = buildPlan({
      functions: CEO_FUNCTIONS.map((key) => ({
        key,
        focus: 'f',
        targets: [target(`${key}-1`, 'sale', 0)],
      })),
    });
    const metrics = computePlanMetrics(plan, { cashOnHand: 1, monthlyFixedCost: 0 });
    expect(metrics.runwayMonths).toBeNull();
  });

  it('bands workload: over above 100%, vacant roles with work count as over', () => {
    const plan = buildPlan({
      roles: [
        { key: 'sale', name: 'Sale', headcount: 1, monthlyCost: 1 },
        { key: 'admin', name: 'Admin', headcount: 1, monthlyCost: 1 },
        { key: 'mkt', name: 'Marketing', headcount: 0, monthlyCost: 0 },
      ],
      routines: [
        { roleKey: 'sale', function: 'sales', title: 'Chăm khách', hoursPerWeek: 46 },
        { roleKey: 'admin', function: 'people', title: 'Chấm công', hoursPerWeek: 30 },
        { roleKey: 'mkt', function: 'marketing', title: 'Đăng bài', hoursPerWeek: 4 },
      ],
    });
    const metrics = computePlanMetrics(plan, company);
    const byKey = Object.fromEntries(metrics.roles.map((role) => [role.key, role]));
    expect(byKey.sale.capacityHours).toBe(CEO_HOURS_PER_PERSON_WEEK);
    expect(byKey.sale.loadRatio).toBe(1.05);
    expect(byKey.sale.status).toBe('over');
    expect(byKey.admin.loadRatio).toBe(0.68);
    expect(byKey.admin.status).toBe('ok');
    expect(byKey.mkt.loadRatio).toBeNull();
    expect(byKey.mkt.status).toBe('over');
  });

  it('adds non-skipped weekly hours to the owner load', () => {
    const weekly = {
      items: [
        weeklyItem({ id: 'a', hoursLimit: 6 }),
        weeklyItem({ id: 'b', hoursLimit: 10, status: 'skipped' }),
        weeklyItem({ id: 'c', hoursLimit: 4, status: 'done' }),
      ],
    };
    const metrics = computePlanMetrics(buildPlan(), company, weekly);
    const sale = metrics.roles.find((role) => role.key === 'sale');
    expect(sale?.weeklyHours).toBe(10);
    expect(sale?.loadHours).toBe(10);
  });

  it('finds overlaps by accent-insensitive title and counts only the duplicated hours', () => {
    const plan = buildPlan({
      routines: [
        { roleKey: 'sale', function: 'sales', title: 'Báo giá khách', hoursPerWeek: 6 },
        { roleKey: 'admin', function: 'sales', title: 'bao gia  KHACH', hoursPerWeek: 4 },
        { roleKey: 'admin', function: 'ops', title: 'Báo giá khách', hoursPerWeek: 3 },
      ],
    });
    const metrics = computePlanMetrics(plan, company);
    expect(metrics.overlaps).toHaveLength(1);
    expect(metrics.overlaps[0]).toMatchObject({
      function: 'sales',
      roleKeys: ['sale', 'admin'],
      wastedHoursPerWeek: 4,
    });
    expect(metrics.overlapHoursPerWeek).toBe(4);
  });

  it('suggests automating repeatable work on overloaded roles and keeps advisor ideas', () => {
    const plan = buildPlan({
      routines: [
        {
          roleKey: 'sale',
          function: 'sales',
          title: 'Nhập đơn',
          hoursPerWeek: 30,
          automatable: true,
        },
        { roleKey: 'sale', function: 'sales', title: 'Gặp khách', hoursPerWeek: 20 },
      ],
      leanIdeas: [
        {
          kind: 'no_hire',
          title: 'Chưa tuyển kế toán',
          detail: 'Thuê dịch vụ',
          roleKeys: [],
          hoursSavedPerWeek: 0,
          moneySavedPerMonth: 8_000_000,
        },
      ],
    });
    const metrics = computePlanMetrics(plan, company);
    const automate = metrics.suggestions.find((item) => item.kind === 'automate');
    expect(automate).toMatchObject({
      roleKeys: ['sale'],
      hoursSavedPerWeek: 15,
      origin: 'computed',
    });
    expect(metrics.suggestions.find((item) => item.kind === 'no_hire')?.origin).toBe('advisor');
    expect(metrics.hoursSavedPerWeek).toBe(15);
    expect(metrics.moneySavedPerMonth).toBe(8_000_000);
  });

  it('does not count a role twice when the advisor already has an idea for it', () => {
    const plan = buildPlan({
      routines: [
        {
          roleKey: 'sale',
          function: 'sales',
          title: 'Nhập đơn',
          hoursPerWeek: 60,
          automatable: true,
        },
      ],
      leanIdeas: [
        {
          kind: 'no_hire',
          title: 'Chưa tuyển thêm',
          detail: 'Phần mềm bán hàng',
          roleKeys: ['sale'],
          hoursSavedPerWeek: 10,
          moneySavedPerMonth: 0,
        },
      ],
    });
    const metrics = computePlanMetrics(plan, company);
    expect(metrics.suggestions.filter((item) => item.kind === 'automate')).toHaveLength(0);
    expect(metrics.hoursSavedPerWeek).toBe(10);
  });

  it('suggests merging two under-loaded roles that share a function', () => {
    const plan = buildPlan({
      roles: [
        { key: 'a', name: 'Kho', headcount: 1, monthlyCost: 9_000_000 },
        { key: 'b', name: 'Giao hàng', headcount: 1, monthlyCost: 8_000_000 },
        { key: 'sale', name: 'Sale', headcount: 1, monthlyCost: 1 },
        { key: 'admin', name: 'Admin', headcount: 1, monthlyCost: 1 },
      ],
      routines: [
        { roleKey: 'a', function: 'ops', title: 'Kiểm kho', hoursPerWeek: 12 },
        { roleKey: 'b', function: 'ops', title: 'Giao đơn', hoursPerWeek: 15 },
      ],
    });
    const merge = computePlanMetrics(plan, company).suggestions.find((s) => s.kind === 'merge');
    expect(merge?.roleKeys).toEqual(['a', 'b']);
    expect(merge?.moneySavedPerMonth).toBe(8_000_000);
  });

  it('reports owners that are not in the role list', () => {
    const plan = buildPlan({
      routines: [{ roleKey: 'ghost', function: 'ops', title: 'x', hoursPerWeek: 1 }],
    });
    expect(computePlanMetrics(plan, company).unknownOwners).toEqual(['ghost']);
  });
});

describe('computeWeeklyProgress', () => {
  it('counts statuses and sums limits for active items only', () => {
    const progress = computeWeeklyProgress({
      items: [
        weeklyItem({ id: 'a', status: 'accepted', hoursLimit: 2.25, moneyLimit: 100 }),
        weeklyItem({ id: 'b', status: 'done', hoursLimit: 3, moneyLimit: 50 }),
        weeklyItem({ id: 'c', status: 'skipped', hoursLimit: 9, moneyLimit: 999 }),
        weeklyItem({ id: 'd', status: 'suggested', hoursLimit: 1, moneyLimit: 0 }),
      ],
    });
    expect(progress).toEqual({
      suggested: 1,
      accepted: 1,
      skipped: 1,
      done: 1,
      active: 3,
      hours: 6.3,
      money: 150,
    });
  });
});

describe('helpers', () => {
  it('folds Vietnamese text for search', () => {
    expect(foldVietnamese('  Kế hoạch   ĐẦU tư ')).toBe('ke hoach dau tu');
    expect(foldVietnamese('Tủ hồ sơ')).toBe('tu ho so');
  });

  it('returns the Monday of the week', () => {
    expect(ceoWeekOf(new Date(2026, 10, 30))).toBe('2026-11-30');
    expect(ceoWeekOf(new Date(2026, 11, 6))).toBe('2026-11-30');
    expect(ceoWeekOf(new Date(2026, 11, 7))).toBe('2026-12-07');
  });

  it('rejects a draft plan that skips a function', () => {
    const draft = {
      year: 2027,
      headline: 'Tăng trưởng có lãi',
      notDo: [],
      functions: CEO_FUNCTIONS.slice(0, 4).map((key) => ({
        key,
        focus: 'f',
        targets: [{ ...target('x', 'sale', 1), id: undefined }],
      })),
      roles: [{ key: 'sale', name: 'Sale', headcount: 1, monthlyCost: 1 }],
      routines: [],
      leanIdeas: [],
      assumptions: [],
    };
    expect(ceoPlanDraftSchema.safeParse(draft).success).toBe(false);
  });
});
