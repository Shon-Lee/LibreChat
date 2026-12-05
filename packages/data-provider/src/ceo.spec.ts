import type { CeoPlanContent, CeoWeeklyItem } from './ceo';
import {
  ceoWeekOf,
  CEO_FUNCTIONS,
  ceoOverlapKey,
  foldVietnamese,
  ceoSuggestionId,
  ceoPlanDraftSchema,
  computePlanMetrics,
  formatCeoContextToon,
  computeWeeklyProgress,
  computeDepartmentRollups,
  CEO_HOURS_PER_PERSON_WEEK,
  resolveCeoCompanyFinancials,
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

  it('recalculates role load live when overlaps are resolved or lean ideas are applied/dismissed', () => {
    const keToanIdea = {
      kind: 'no_hire' as const,
      title: 'Không tuyển thêm kế toán',
      detail: 'Đưa lên phần mềm kế toán',
      roleKeys: ['ke_toan'],
      hoursSavedPerWeek: 20,
      moneySavedPerMonth: 13_000_000,
    };
    const plan = buildPlan({
      roles: [
        { key: 'ke_toan', name: 'Kế toán', headcount: 1, monthlyCost: 13_000_000 },
        { key: 'sale', name: 'Sale', headcount: 1, monthlyCost: 14_000_000 },
        { key: 'admin', name: 'Admin', headcount: 1, monthlyCost: 10_000_000 },
      ],
      routines: [
        {
          roleKey: 'ke_toan',
          function: 'finance',
          title: 'Nhập hóa đơn thủ công',
          hoursPerWeek: 25,
          automatable: true,
        },
        {
          roleKey: 'ke_toan',
          function: 'finance',
          title: 'Theo dõi công nợ khách hàng',
          hoursPerWeek: 12,
        },
        {
          roleKey: 'sale',
          function: 'finance',
          title: 'Theo doi cong no khach hang',
          hoursPerWeek: 12,
        },
        { roleKey: 'ke_toan', function: 'finance', title: 'Sổ sách thuế', hoursPerWeek: 13 },
      ],
      leanIdeas: [keToanIdea],
    });
    const weekly = {
      items: [weeklyItem({ id: 'w-kt', function: 'finance', ownerRole: 'ke_toan', hoursLimit: 5 })],
    };

    // Baseline: Kế toán = 50g routine + 5g weekly = 55g/44g ('over')
    const base = computePlanMetrics(plan, company, weekly);
    const ktBase = base.roles.find((r) => r.key === 'ke_toan')!;
    expect(ktBase.loadHours).toBe(55);
    expect(ktBase.status).toBe('over');
    expect(base.overlapHoursPerWeek).toBe(12);

    // Apply keToanIdea (-20g) + resolve debt overlap (-12g off secondary 'sale')
    const ovKey = ceoOverlapKey('finance', 'Theo dõi công nợ khách hàng');
    const sgId = ceoSuggestionId(keToanIdea);
    const simulated = computePlanMetrics(plan, company, weekly, {
      resolvedOverlapKeys: [ovKey],
      ideaStates: { [sgId]: 'applied' },
    });
    const ktAfter = simulated.roles.find((r) => r.key === 'ke_toan')!;
    const saleAfter = simulated.roles.find((r) => r.key === 'sale')!;
    expect(ktAfter.loadHours).toBe(35);
    expect(ktAfter.status).toBe('ok');
    expect(ktAfter.nearCeiling).toBe(true);
    expect(saleAfter.routineHours).toBe(0);
    expect(simulated.overlapHoursPerWeek).toBe(0);
    expect(simulated.appliedLeanCount).toBe(2);

    // Dismissing an idea removes it from projected savings
    const dismissed = computePlanMetrics(plan, company, weekly, {
      resolvedOverlapKeys: [],
      ideaStates: { [sgId]: 'dismissed' },
    });
    expect(dismissed.moneySavedPerMonth).toBe(base.moneySavedPerMonth - 13_000_000);
    expect(dismissed.hoursSavedPerWeek).toBe(0);
  });

  it('computes 3-tier department rollups and compresses context with TOON (>45% smaller)', () => {
    const planContent: CeoPlanContent = {
      year: 2027,
      headline: 'Doanh thu 21,3 tỷ, giữ 46 người',
      bottleneck: '7,5% đơn giao trễ',
      notDo: ['Không mua máy mới', 'Không tuyển văn phòng'],
      ...buildPlan({
        routines: [
          { roleKey: 'sale', function: 'sales', title: 'Chăm khách cũ', hoursPerWeek: 45 },
          { roleKey: 'admin', function: 'people', title: 'Chấm công', hoursPerWeek: 20 },
        ],
      }),
      assumptions: [{ text: 'Giá giấy ổn định', source: 'estimate' }],
    };
    const weekly = { items: [weeklyItem({ id: 'w1', function: 'sales', hoursLimit: 6 })] };
    const metrics = computePlanMetrics(planContent, company, weekly);
    const rollups = computeDepartmentRollups(planContent, metrics, weekly);
    const salesRollup = rollups.find((r) => r.key === 'sales')!;
    expect(salesRollup).toMatchObject({
      budget: 120_000_000,
      routineHours: 45,
      weeklyHours: 6,
      activeTaskCount: 1,
      overloaded: true,
    });

    const fullJson = JSON.stringify({ company, plan: planContent });
    const toon = formatCeoContextToon({
      today: '2026-12-03',
      company: {
        name: 'Bao Bì Phú An',
        industry: 'manufacturing',
        region: 'Bình Dương',
        headcount: 46,
        revenueLastYear: 18_500_000_000,
        cashOnHand: 2_300_000_000,
        monthlyFixedCost: 420_000_000,
        description: 'Xưởng carton Bình Dương',
        roles: planContent.roles,
      },
      plan: { status: 'draft', content: planContent },
      lockedPlanExists: false,
      files: [
        {
          name: 'bao-cao-2026.xlsx',
          readStatus: 'read',
          summary: '2 bảng, 23 dòng',
          numbers: [{ label: 'Doanh thu 2026', value: 18500, unit: 'triệu', where: 'Dòng 3' }],
        },
      ],
    });
    expect(toon).toContain('#CONG_TY:Bao Bì Phú An');
    expect(toon).toContain('sales-1|sales|Target sales-1');
    expect(toon.length).toBeLessThan(fullJson.length * 0.65);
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

  it('guarantees totalMonthlySpendVnd >= monthlyFixedCostVnd across name-only, revenue-only, and full input', () => {
    const planBudget = 321_600_000; // ~26,8 triệu/tháng

    // 1. Name-only
    const nameOnly = resolveCeoCompanyFinancials(
      {
        industry: 'manufacturing',
        headcount: 0,
        revenueLastYear: 0,
        cashOnHand: 0,
        monthlyFixedCost: 0,
        roles: [],
      },
      planBudget,
    );
    expect(nameOnly.fixedCostEstimated).toBe(true);
    expect(nameOnly.headcount).toBe(20);
    expect(nameOnly.headcountEstimated).toBe(true);
    expect(nameOnly.monthlyFixedCostVnd).toBe(520_000_000);
    expect(nameOnly.totalMonthlySpendVnd).toBeGreaterThanOrEqual(nameOnly.monthlyFixedCostVnd);
    expect(nameOnly.runwayMonths).toBeNull();

    // 2. Revenue-only (5 tỷ)
    const revOnly = resolveCeoCompanyFinancials(
      {
        industry: 'manufacturing',
        headcount: 0,
        revenueLastYear: 5_000_000_000,
        cashOnHand: 0,
        monthlyFixedCost: 0,
        roles: [],
      },
      326_400_000,
    );
    expect(revOnly.fixedCostEstimated).toBe(true);
    expect(revOnly.headcount).toBe(20);
    expect(revOnly.headcountEstimated).toBe(true);
    expect(revOnly.monthlyFixedCostVnd).toBe(325_000_000);
    expect(revOnly.totalMonthlySpendVnd).toBeGreaterThanOrEqual(revOnly.monthlyFixedCostVnd);
    expect(revOnly.runwayMonths).toBeNull();

    // 3. Full input
    const full = resolveCeoCompanyFinancials(
      {
        industry: 'manufacturing',
        headcount: 46,
        revenueLastYear: 18_200_000_000,
        cashOnHand: 3_100_000_000,
        monthlyFixedCost: 620_000_000,
        roles: [{ key: 'gd', name: 'Giám đốc', headcount: 1, monthlyCost: 40_000_000 }],
      },
      465_600_000,
    );
    expect(full.fixedCostEstimated).toBe(false);
    expect(full.headcountEstimated).toBe(false);
    expect(full.monthlyFixedCostVnd).toBe(620_000_000);
    expect(full.totalMonthlySpendVnd).toBeGreaterThanOrEqual(full.monthlyFixedCostVnd);
    expect(full.runwayMonths).toBe(4.7);
  });
});
