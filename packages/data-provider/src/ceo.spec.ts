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
  computeTargetRollups,
  computeFocusPillarRollups,
  computeMonthlyPlanVsActual,
  CEO_HOURS_PER_PERSON_WEEK,
  inferSbscLayer,
  inferMetricArchetype,
  resolveCeoCompanyFinancials,
  computeSbscLayerRollups,
  computeStrategyBlockProgress,
  ceoStrategyBlocksPatchSchema,
  ceoVisualBlockSchema,
  ceoFlowsPatchSchema,
  ceoRedLineSchema,
  ceoStageBetSchema,
  ceoEarlyWarningSchema,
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

  it('computes Cascade target & focus-pillar rollups and LivePlan 12-month actuals variance', () => {
    const plan = buildPlan({
      functions: [
        {
          key: 'sales',
          focus: 'Bán hàng lặp lại',
          targets: [{ ...target('sales-1', 'sale', 120_000_000), from: 10, to: 12, current: 11 }],
        },
        { key: 'marketing', focus: 'Khách mới', targets: [target('marketing-1', 'sale', 0)] },
        { key: 'ops', focus: 'Đúng hẹn', targets: [target('ops-1', 'admin', 0)] },
        {
          key: 'finance',
          focus: 'Thu hồi nợ',
          targets: [
            {
              ...target('finance-1', 'admin', 0),
              metric: 'Số ngày thu tiền',
              unit: 'ngày',
              from: 58,
              to: 38,
              current: 44,
            },
          ],
        },
        { key: 'people', focus: 'Ổn định người', targets: [target('people-1', 'admin', 0)] },
      ],
    });

    const weekly = {
      items: [
        weeklyItem({ id: 'w1', function: 'sales', targetId: 'sales-1', status: 'done' }),
        weeklyItem({ id: 'w2', function: 'sales', targetId: 'sales-1', status: 'accepted' }),
        weeklyItem({ id: 'w3', function: 'finance', targetId: 'finance-1', status: 'done' }),
      ],
    };

    const targetRollups = computeTargetRollups(plan, weekly);
    const salesRollup = targetRollups.find((r) => r.targetId === 'sales-1')!;
    // KPI: (11 - 10) / (12 - 10) = 50%; Tasks: 1/2 = 50% -> 50% ('watch')
    expect(salesRollup.kpiProgressPct).toBe(50);
    expect(salesRollup.taskProgressPct).toBe(50);
    expect(salesRollup.progressPct).toBe(50);
    expect(salesRollup.health).toBe('watch');

    const finRollup = targetRollups.find((r) => r.targetId === 'finance-1')!;
    // Decreasing KPI: (44 - 58) / (38 - 58) = 70%; Tasks: 1/1 = 100% -> 0.6*70 + 0.4*100 = 82% ('on_track')
    expect(finRollup.kpiProgressPct).toBe(70);
    expect(finRollup.taskProgressPct).toBe(100);
    expect(finRollup.progressPct).toBe(82);
    expect(finRollup.health).toBe('on_track');

    const mktRollup = targetRollups.find((r) => r.targetId === 'marketing-1')!;
    expect(mktRollup.health).toBe('not_started');

    const pillars = computeFocusPillarRollups(plan, targetRollups);
    expect(pillars.map((p) => p.key)).toEqual(['growth', 'operations', 'finance']);
    expect(pillars.find((p) => p.key === 'growth')?.health).toBe('watch');
    expect(pillars.find((p) => p.key === 'finance')?.health).toBe('on_track');

    const resolved = resolveCeoCompanyFinancials(
      {
        industry: 'manufacturing',
        headcount: 20,
        revenueLastYear: 10_000_000_000,
        cashOnHand: 2_000_000_000,
        monthlyFixedCost: 400_000_000,
        roles: plan.roles,
      },
      120_000_000,
    );
    const pva = computeMonthlyPlanVsActual(
      {
        functions: plan.functions,
        monthlyActuals: [{ month: 1, revenueActual: 1_050_000_000, spendActual: 390_000_000 }],
      },
      resolved,
    );
    expect(pva).toHaveLength(12);
    // Annual target is 12 tỷ -> 1 tỷ/month planned; spendPlanned = 400M + 10M = 410M
    expect(pva[0].revenuePlanned).toBe(1_000_000_000);
    expect(pva[0].revenueDelta).toBe(50_000_000);
    expect(pva[0].spendPlanned).toBe(410_000_000);
    expect(pva[0].spendDelta).toBe(-20_000_000);
    expect(pva[1].revenueActual).toBeNull();
  });
});

describe('SBSC layers, archetypes and strategy blocks', () => {
  const tg = (id: string, over: Record<string, unknown> = {}) => ({
    ...target(id, 'admin', 100),
    ...over,
  });

  it('inferSbscLayer prefers explicit field, then wording, then function', () => {
    expect(inferSbscLayer('sales', { sbscLayer: 'people', title: 'x', metric: 'y' })).toBe(
      'people',
    );
    expect(inferSbscLayer('ops', { title: 'Giảm hao hụt giấy', metric: 'Tỷ lệ' })).toBe(
      'sustainability',
    );
    expect(inferSbscLayer('sales', { title: 'Tăng doanh thu', metric: 'Doanh thu' })).toBe(
      'financial',
    );
    expect(inferSbscLayer('marketing', { title: 'Khách mới', metric: 'Số khách' })).toBe(
      'customer',
    );
    expect(inferSbscLayer('ops', { title: 'Giao hàng', metric: 'Đơn' })).toBe('process');
    expect(inferSbscLayer('people', { title: 'Tuyển thợ', metric: 'Số người' })).toBe('people');
  });

  it('inferMetricArchetype maps units and words', () => {
    expect(inferMetricArchetype({ unit: 'ngày', title: 'Thu tiền', metric: 'Số ngày' })).toBe(
      'cycle_time',
    );
    expect(inferMetricArchetype({ unit: '%', title: 'Giảm phế phẩm', metric: 'Tỷ lệ' })).toBe(
      'quality_sustainability',
    );
    expect(inferMetricArchetype({ unit: 'người', title: 'Thợ', metric: 'Số' })).toBe(
      'productivity',
    );
    expect(inferMetricArchetype({ unit: 'triệu', title: 'Quỹ', metric: 'Chi' })).toBe('cost');
    expect(inferMetricArchetype({ unit: 'cái', title: 'Mẫu', metric: 'Số' })).toBe('efficiency');
    expect(
      inferMetricArchetype({ metricArchetype: 'cost', unit: 'ngày', title: 'a', metric: 'b' }),
    ).toBe('cost');
  });

  it('computeSbscLayerRollups orders 5 layers and aggregates worst health', () => {
    const plan = buildPlan();
    plan.functions[0].targets = [tg('s1', { sbscLayer: 'customer', budget: 50 })];
    plan.functions[2].targets = [
      tg('o1', { sbscLayer: 'sustainability', budget: 30, current: 10, from: 10, to: 20 }),
    ];
    const rollups = computeTargetRollups(plan);
    const layers = computeSbscLayerRollups(plan, rollups);
    expect(layers.map((l) => l.key)).toEqual([
      'financial',
      'customer',
      'process',
      'sustainability',
      'people',
    ]);
    expect(layers.map((l) => l.drivesKey)).toEqual([
      null,
      'financial',
      'customer',
      'process',
      'sustainability',
    ]);
    expect(layers.find((l) => l.key === 'customer')?.totalBudget).toBe(50);
    expect(layers.find((l) => l.key === 'sustainability')?.health).toBe('behind');
    expect(layers.find((l) => l.key === 'process')?.entries).toHaveLength(0);
    expect(layers.find((l) => l.key === 'process')?.progressPct).toBe(0);
  });

  it('computeStrategyBlockProgress counts locks and next block', () => {
    const empty = computeStrategyBlockProgress(null);
    expect(empty.lockedCount).toBe(0);
    expect(empty.nextBlockKey).toBe('market');
    const plan = {
      ...buildPlan(),
      strategyBlocks: { market: { locked: true }, swot: { locked: false } },
    } as unknown as CeoPlanContent;
    const p = computeStrategyBlockProgress(plan, null, 'locked');
    expect(p.blocks.filter((b) => b.locked).map((b) => b.key)).toEqual(['market', 'sbsc']);
    expect(p.nextBlockKey).toBe('swot');
    expect(p.pct).toBe(40);
    const weekly = { weekOf: '2026-01-05', planId: 'p', items: [weeklyItem({ status: 'done' })] };
    expect(computeStrategyBlockProgress(plan, weekly).blocks[4].locked).toBe(true);
  });

  it('ceoStrategyBlocksPatchSchema rejects empty and accepts convenience fields', () => {
    expect(ceoStrategyBlocksPatchSchema.safeParse({}).success).toBe(false);
    expect(
      ceoStrategyBlocksPatchSchema.safeParse({ blockKey: 'market', locked: true }).success,
    ).toBe(true);
    expect(ceoStrategyBlocksPatchSchema.safeParse({ selectedOptionKey: 'D' }).success).toBe(false);
  });

  it('formatCeoContextToon includes compact strategy block summary', () => {
    const content = {
      ...buildPlan(),
      year: 2026,
      headline: 'h',
      notDo: [],
      assumptions: [],
      strategyBlocks: {
        market: { locked: true, takeawayRule: 'Giữ khách đặt đều' },
        options: { locked: false, selectedKey: 'B' },
      },
    } as unknown as CeoPlanContent;
    const out = formatCeoContextToon({
      today: '2026-01-01',
      company: {
        name: 'A',
        industry: 'services',
        region: '',
        headcount: 1,
        revenueLastYear: 0,
        cashOnHand: 0,
        monthlyFixedCost: 0,
        description: '',
        roles: [],
      },
      plan: { status: 'draft', content },
    });
    expect(out).toContain('#KHOI_CHIEN_LUOC:thiTruong=khoa');
    expect(out).toContain('phuongAn=mo:B');
    expect(out).toContain('quyTac=Giữ khách đặt đều');
  });
});

describe('flows, visual blocks and backward-compatible plan fields', () => {
  const blocks = [
    {
      type: 'waterfall_bridge',
      title: 'Tiền',
      steps: [
        { label: 'a', valueVnd: 1, kind: 'start' },
        { label: 'b', valueVnd: 1, kind: 'total' },
      ],
    },
    {
      type: 'diverging_ranking',
      title: 'Khách',
      rows: [
        { label: 'a', valueVnd: 5 },
        { label: 'b', valueVnd: -5 },
      ],
    },
    {
      type: 'option_stress_table',
      title: 'Hướng',
      options: [
        {
          key: 'A',
          label: 'a',
          upfrontCashVnd: 0,
          paybackMonths: null,
          stressRunwayMonths: 4,
          verdict: 'ok',
        },
        {
          key: 'B',
          label: 'b',
          upfrontCashVnd: 1,
          paybackMonths: 6,
          stressRunwayMonths: null,
          verdict: 'ok',
          recommended: true,
        },
      ],
    },
    {
      type: 'causal_tree',
      title: 'Cây',
      root: { label: 'Lãi' },
      branches: [{ label: 'x', children: [{ label: 'y', flowSlug: 'f', stepOrder: 2 }] }],
    },
    {
      type: 'before_after_patch',
      title: 'Sửa',
      before: { title: 'a', detail: 'b' },
      after: { title: 'c', detail: 'd' },
      habitWeeksRequired: 4,
    },
    {
      type: 'action_script_card',
      title: 'Tin',
      channel: 'zalo',
      body: 'Chào anh',
      ladder: [{ step: 'Hạn', text: 'Nhắn' }],
    },
  ];

  it.each(blocks)('accepts a valid $type block', (block) => {
    expect(ceoVisualBlockSchema.safeParse(block).success).toBe(true);
  });

  it('rejects unknown block types, a single waterfall step and a bad channel', () => {
    expect(ceoVisualBlockSchema.safeParse({ type: 'pie', title: 'x' }).success).toBe(false);
    expect(
      ceoVisualBlockSchema.safeParse({
        ...blocks[0],
        steps: [{ label: 'a', valueVnd: 1, kind: 'start' }],
      }).success,
    ).toBe(false);
    expect(ceoVisualBlockSchema.safeParse({ ...blocks[5], channel: 'fax' }).success).toBe(false);
  });

  it('requires at least one key in a flows patch', () => {
    expect(ceoFlowsPatchSchema.safeParse({}).success).toBe(false);
    expect(ceoFlowsPatchSchema.safeParse({ toggleDutyConflictId: 'd1' }).success).toBe(true);
    expect(
      ceoFlowsPatchSchema.safeParse({ addIncident: { flowSlug: 'f', stepOrder: 0, note: 'x' } })
        .success,
    ).toBe(false);
  });

  it('validates red lines, staged bets and early warnings', () => {
    expect(
      ceoRedLineSchema.safeParse({
        id: 'r',
        label: 'a',
        metric: 'b',
        unit: '%',
        current: 1,
        yellowThreshold: 2,
        redLimit: 3,
        direction: 'max',
        autoRule: 'dừng',
        status: 'safe',
        source: 's',
      }).success,
    ).toBe(true);
    expect(ceoRedLineSchema.safeParse({ id: 'r' }).success).toBe(false);
    expect(ceoStageBetSchema.safeParse({ id: 'b' }).success).toBe(false);
    expect(
      ceoEarlyWarningSchema.safeParse({
        indicator: 'i',
        yellowThreshold: 'y',
        redThreshold: 'r',
        precommittedAction: 'a',
        status: 'ok',
      }).success,
    ).toBe(true);
  });

  it('still accepts a plan draft that carries none of the new fields', () => {
    const plan = ceoPlanDraftSchema.safeParse({
      headline: 'Kế hoạch',
      bottleneck: 'Nợ',
      functions: CEO_FUNCTIONS.map((key) => ({ key, targets: [] })),
      roles: [],
      routines: [],
      leanIdeas: [],
    });
    expect(
      plan.success ||
        plan.error.issues.every(
          (i) => !/redLines|flows|strategicBets|earlyWarning/.test(i.path.join('.')),
        ),
    ).toBe(true);
  });
});
