import { MILESTONE_ASSUMPTIONS } from './bridge';
import {
  itemKey,
  monthId,
  quarterId,
  monthCum,
  splitMonth,
  splitSpan,
  legacySpill,
  windowBalance,
  FLAT_CUM,
  MONTHS,
} from './core';
import type { CashEventT } from './schema';
import type { BuildCtx, Getter } from './core';

export interface CashStream {
  key: string;
  kind: 'one_off' | 'recurring';
  category: CashEventT['category'];
  label: string;
}

/** 8 dòng tiền, mỗi dòng mang nhãn một lần hoặc hằng năm (I1). */
export const CASH_STREAMS: CashStream[] = [
  { key: 'operating.recurring', kind: 'recurring', category: 'operating', label: 'Tiền từ vận hành' },
  { key: 'operating.oneOff', kind: 'one_off', category: 'operating', label: 'Thu nhập khác một lần' },
  { key: 'workingCapital.recurring', kind: 'recurring', category: 'working_capital', label: 'Vốn lưu động theo tăng trưởng' },
  { key: 'workingCapital.oneOff', kind: 'one_off', category: 'working_capital', label: 'Giải phóng hoặc kẹt vốn lưu động một lần' },
  { key: 'deferredRevenueIn.recurring', kind: 'recurring', category: 'deferred_revenue_in', label: 'Biến động doanh thu thu trước chưa ghi nhận' },
  { key: 'financing.recurring', kind: 'recurring', category: 'financing', label: 'Lãi vay' },
  { key: 'tax.recurring', kind: 'recurring', category: 'tax', label: 'Thuế' },
  { key: 'capex.oneOff', kind: 'one_off', category: 'capex', label: 'Chi đầu tư' },
];

const monthSum = (g: Getter, prefix: string, from: number, to: number): number => {
  let s = 0;
  for (let k = from; k <= to; k++) {
    s += g(monthId(prefix, k));
  }
  return s;
};
const monthIds = (prefix: string, from = 1, to = 12): string[] => {
  const out: string[] = [];
  for (let k = from; k <= to; k++) {
    out.push(monthId(prefix, k));
  }
  return out;
};

/** Ngân sách, nhân sự, lãi lỗ, vốn lưu động, tiền mặt, đường tiền và các chỉ tiêu tiền tệ (T4 đến T6). */
export function buildCash(ctx: BuildCtx): void {
  const { company, add, dep, val, assumptionIds } = ctx;
  const items = company.items;
  const keys = items.map((it) => itemKey(it.id));

  const monthly = (
    prefix: string,
    label: string,
    unit: string,
    tier: number,
    depsOf: (k: number) => string[],
    fn: (g: Getter, k: number) => number,
  ): void => {
    for (const k of MONTHS) {
      add({ id: monthId(prefix, k), label: `${label} tháng ${k}`, unit, tier, deps: depsOf(k), integer: unit === 'dong', compute: (g) => fn(g, k) });
    }
  };
  const rollup = (prefix: string, label: string, unit: string, tier: number, annualId: string = prefix): void => {
    const ids = monthIds(prefix);
    add({ id: annualId, label, unit, tier, deps: ids, integer: true, compute: (g) => ids.reduce((s, id) => s + g(id), 0) });
    for (let q = 1; q <= 4; q++) {
      const qIds = ids.slice((q - 1) * 3, q * 3);
      add({
        id: quarterId(annualId, q),
        label: `${label} quý ${q}`,
        unit,
        tier,
        deps: qIds,
        integer: true,
        compute: (g) => qIds.reduce((s, id) => s + g(id), 0),
      });
    }
  };

  // Ngân sách theo tháng, tách CAPEX khỏi OPEX (F10).
  const lineDeps = (isCapex: boolean): string[] =>
    company.budget
      .filter((b) => b.isCapex === isCapex && b.monthNode && assumptionIds.has(b.monthNode))
      .map((b) => b.monthNode as string);
  const lineAmount = (g: Getter, k: number, isCapex: boolean): number => {
    let s = 0;
    for (const b of company.budget) {
      if (b.isCapex !== isCapex) {
        continue;
      }
      if (b.monthNode && assumptionIds.has(b.monthNode)) {
        s += Math.round(g(b.monthNode)) === k ? b.amount : 0;
      } else {
        s += splitSpan(b.amount, b.startMonth, b.endMonth, k);
      }
    }
    return s;
  };
  monthly('budget.opex', 'Ngân sách vận hành', 'dong', 4, () => lineDeps(false), (g, k) => lineAmount(g, k, false));
  monthly('budget.capex', 'Ngân sách đầu tư', 'dong', 4, () => lineDeps(true), (g, k) => lineAmount(g, k, true));
  monthly(
    'capex.total',
    'Chi đầu tư tổng',
    'dong',
    4,
    (k) => [monthId('budget.capex', k), monthId('capacity.expandCapex', k)],
    (g, k) => g(monthId('budget.capex', k)) + g(monthId('capacity.expandCapex', k)),
  );
  rollup('budget.opex', 'Ngân sách vận hành', 'dong', 4);
  rollup('budget.capex', 'Ngân sách đầu tư', 'dong', 4);
  rollup('capex.total', 'Chi đầu tư tổng', 'dong', 4);

  // Nhân sự.
  const payrollDepts = company.staff.filter((s) => s.costBucket === 'opex');
  const heads = (d: (typeof company.staff)[number], k: number): number => (k >= d.hireMonth ? d.headcountPlan : d.headcountBase);
  monthly('staff.payroll', 'Quỹ lương vận hành', 'dong', 4, () => dep('payroll_delta'), (g, k) => {
    const f = 1 + val(g, 'payroll_delta', 0);
    return payrollDepts.reduce((s, d) => s + Math.round(heads(d, k) * d.monthlyCostPerHead * f), 0);
  });
  monthly('staff.headcount', 'Nhân sự', 'count', 4, () => [], (_g, k) => company.staff.reduce((s, d) => s + heads(d, k), 0));
  add({
    id: 'staff.headcount',
    label: 'Nhân sự cuối năm',
    unit: 'count',
    tier: 4,
    deps: [monthId('staff.headcount', 12)],
    compute: (g) => g(monthId('staff.headcount', 12)),
  });
  rollup('staff.payroll', 'Quỹ lương vận hành', 'dong', 4);

  // Lãi lỗ theo tháng.
  const extraDeps = dep(...MILESTONE_ASSUMPTIONS);
  monthly('pl.revenue.extra', 'Doanh thu thêm theo phạm vi', 'dong', 3, () => extraDeps, (g, k) => {
    let total = 0;
    for (const id of MILESTONE_ASSUMPTIONS) {
      total += val(g, id, 0);
    }
    return splitMonth(Math.round(total), FLAT_CUM, k);
  });
  monthly(
    'pl.revenue',
    'Doanh thu',
    'dong',
    5,
    (k) => [...keys.map((x) => monthId(`item.${x}.revenue`, k)), monthId('pl.revenue.extra', k)],
    (g, k) => keys.reduce((s, x) => s + g(monthId(`item.${x}.revenue`, k)), 0) + g(monthId('pl.revenue.extra', k)),
  );
  monthly(
    'pl.cogs',
    'Giá vốn',
    'dong',
    5,
    (k) => keys.map((x) => monthId(`item.${x}.cogs`, k)),
    (g, k) => keys.reduce((s, x) => s + g(monthId(`item.${x}.cogs`, k)), 0),
  );
  monthly(
    'pl.gross',
    'Lãi gộp',
    'dong',
    5,
    (k) => [monthId('pl.revenue', k), monthId('pl.cogs', k)],
    (g, k) => g(monthId('pl.revenue', k)) - g(monthId('pl.cogs', k)),
  );
  monthly(
    'pl.opex',
    'Chi phí vận hành',
    'dong',
    5,
    (k) => [monthId('budget.opex', k), monthId('staff.payroll', k), ...dep('opex_adjustment')],
    (g, k) =>
      g(monthId('budget.opex', k)) + g(monthId('staff.payroll', k)) + splitMonth(Math.round(val(g, 'opex_adjustment', 0)), FLAT_CUM, k),
  );
  monthly('pl.otherIncome', 'Thu nhập khác', 'dong', 5, () => dep('other_income'), (g, k) =>
    splitMonth(Math.round(val(g, 'other_income', 0)), FLAT_CUM, k),
  );
  monthly(
    'pl.depreciation',
    'Khấu hao',
    'dong',
    5,
    (k) => [...dep('depreciation_annual', 'capex_life_years'), ...monthIds('capex.total', 1, k - 1)],
    (g, k) => {
      const base = splitMonth(Math.round(val(g, 'depreciation_annual', 0)), FLAT_CUM, k);
      const life = Math.max(1, val(g, 'capex_life_years', 5));
      return base + Math.round(monthSum(g, 'capex.total', 1, k - 1) / (life * 12));
    },
  );
  monthly(
    'pl.interest',
    'Lãi vay',
    'dong',
    5,
    () => dep('debt_balance', 'interest_rate'),
    (g, k) => splitMonth(Math.round(val(g, 'debt_balance', 0) * val(g, 'interest_rate', 0)), FLAT_CUM, k),
  );
  monthly(
    'pl.ebit',
    'Lợi nhuận trước lãi và thuế',
    'dong',
    5,
    (k) => [monthId('pl.gross', k), monthId('pl.opex', k), monthId('pl.depreciation', k), monthId('pl.otherIncome', k)],
    (g, k) =>
      g(monthId('pl.gross', k)) - g(monthId('pl.opex', k)) - g(monthId('pl.depreciation', k)) + g(monthId('pl.otherIncome', k)),
  );
  // Thuế theo phương pháp lũy kế: không âm trên lợi nhuận chịu thuế cộng dồn.
  const cumTax = (g: Getter, k: number): number => {
    if (k <= 0) {
      return 0;
    }
    const taxable = Math.max(0, monthSum(g, 'pl.ebit', 1, k) - monthSum(g, 'pl.interest', 1, k));
    return Math.round(taxable * val(g, 'tax_rate', 0));
  };
  monthly(
    'pl.tax',
    'Thuế thu nhập',
    'dong',
    5,
    (k) => [...dep('tax_rate'), ...monthIds('pl.ebit', 1, k), ...monthIds('pl.interest', 1, k)],
    (g, k) => cumTax(g, k) - cumTax(g, k - 1),
  );
  monthly(
    'pl.net',
    'Lãi ròng',
    'dong',
    5,
    (k) => [monthId('pl.ebit', k), monthId('pl.interest', k), monthId('pl.tax', k)],
    (g, k) => g(monthId('pl.ebit', k)) - g(monthId('pl.interest', k)) - g(monthId('pl.tax', k)),
  );
  for (const [prefix, label] of [
    ['pl.revenue', 'Doanh thu'],
    ['pl.cogs', 'Giá vốn'],
    ['pl.gross', 'Lãi gộp'],
    ['pl.opex', 'Chi phí vận hành'],
    ['pl.otherIncome', 'Thu nhập khác'],
    ['pl.depreciation', 'Khấu hao'],
    ['pl.interest', 'Lãi vay'],
    ['pl.ebit', 'Lợi nhuận trước lãi và thuế'],
    ['pl.tax', 'Thuế thu nhập'],
    ['pl.net', 'Lãi ròng'],
  ] as const) {
    rollup(prefix, label, 'dong', 5);
  }
  for (let q = 1; q <= 4; q++) {
    const src = quarterId('pl.revenue', q);
    add({
      id: quarterId('bridge.revenue', q),
      label: `Doanh thu quý ${q}`,
      unit: 'dong',
      tier: 5,
      deps: [src],
      integer: true,
      compute: (g) => g(src),
    });
  }

  // Vốn lưu động (cửa sổ tối đa 180 ngày = 6 tháng).
  const nonUpfront = items.filter((it) => it.billing.mode !== 'upfront');
  const upfront = items.filter((it) => it.billing.mode === 'upfront');
  const priorMonth = (k: number): number => (((11 + k) % 12) + 12) % 12 + 1;
  const preBooked = (k: number): number =>
    nonUpfront.reduce((s, it) => s + splitMonth(it.base.volume, monthCum(it.seasonShare), priorMonth(k)) * it.base.netPrice, 0);
  const preCogs = (k: number): number =>
    items.reduce((s, it) => s + splitMonth(it.base.volume, monthCum(it.seasonShare), priorMonth(k)) * it.base.unitCost, 0);
  monthly(
    'wc.basis',
    'Doanh số xuất hóa đơn',
    'dong',
    5,
    (k) => [...nonUpfront.map((it) => monthId(`item.${itemKey(it.id)}.booked`, k)), monthId('pl.revenue.extra', k)],
    (g, k) => nonUpfront.reduce((s, it) => s + g(monthId(`item.${itemKey(it.id)}.booked`, k)), 0) + g(monthId('pl.revenue.extra', k)),
  );
  const basisAt = (g: Getter, j: number): number => (j >= 1 ? g(monthId('wc.basis', j)) : preBooked(j));
  const cogsAt = (g: Getter, j: number): number => (j >= 1 ? g(monthId('pl.cogs', j)) : preCogs(j));
  const windowDeps = (prefix: string, k: number): string[] => monthIds(prefix, Math.max(1, k - 5), k);
  const daysOf = (g: Getter, id: string, def: number): number => (assumptionIds.has(id) ? g(id) : def);
  const deadRate = (g: Getter, id: string): number => (assumptionIds.has(id) ? g(id) : 0);

  const arOpen = (g: Getter): number =>
    assumptionIds.has('opening_receivable')
      ? g('opening_receivable')
      : windowBalance((j) => basisAt(g, j), 0, daysOf(g, 'dso_days_current', daysOf(g, 'dso_days', 0)));
  const invOpen = (g: Getter): number => {
    if (assumptionIds.has('opening_inventory')) {
      return g('opening_inventory');
    }
    const days = daysOf(g, 'dio_days_current', daysOf(g, 'dio_days', 0));
    return Math.round(windowBalance((j) => cogsAt(g, j), 0, days) * (1 + deadRate(g, assumptionIds.has('wc.deadStockRateCurrent') ? 'wc.deadStockRateCurrent' : 'wc.deadStockRate')));
  };
  const apOpen = (g: Getter): number =>
    assumptionIds.has('opening_payable') ? g('opening_payable') : windowBalance((j) => cogsAt(g, j), 0, daysOf(g, 'dpo_days', 0));
  const openDeps = dep('opening_receivable', 'dso_days_current', 'dso_days', 'opening_inventory', 'dio_days_current', 'dio_days', 'wc.deadStockRateCurrent', 'wc.deadStockRate', 'opening_payable', 'dpo_days');
  add({ id: 'wc.ar.opening', label: 'Phải thu đầu năm', unit: 'dong', tier: 5, deps: [...openDeps], integer: true, compute: arOpen });
  add({ id: 'wc.inv.opening', label: 'Tồn kho đầu năm', unit: 'dong', tier: 5, deps: [...openDeps], integer: true, compute: invOpen });
  add({ id: 'wc.ap.opening', label: 'Phải trả đầu năm', unit: 'dong', tier: 5, deps: [...openDeps], integer: true, compute: apOpen });

  const arDeps = dep('dso_days', 'dso_days_current');
  const invDeps = dep('dio_days', 'dio_days_current', 'wc.deadStockRate', 'wc.deadStockRateCurrent');
  const apDeps = dep('dpo_days');
  const dsoNow = (g: Getter): number => daysOf(g, 'dso_days', 0);
  const dsoCur = (g: Getter): number => daysOf(g, 'dso_days_current', dsoNow(g));
  const dioNow = (g: Getter): number => daysOf(g, 'dio_days', 0);
  const dioCur = (g: Getter): number => daysOf(g, 'dio_days_current', dioNow(g));
  const deadNow = (g: Getter): number => deadRate(g, 'wc.deadStockRate');
  const deadCur = (g: Getter): number => (assumptionIds.has('wc.deadStockRateCurrent') ? g('wc.deadStockRateCurrent') : deadNow(g));
  monthly('wc.ar', 'Phải thu', 'dong', 5, (k) => [...arDeps, ...windowDeps('wc.basis', k)], (g, k) =>
    assumptionIds.has('dso_days') ? windowBalance((j) => basisAt(g, j), k, dsoNow(g)) : 0,
  );
  monthly('wc.arCurrent', 'Phải thu theo điều khoản hiện tại', 'dong', 5, (k) => [...arDeps, ...windowDeps('wc.basis', k)], (g, k) =>
    assumptionIds.has('dso_days') ? windowBalance((j) => basisAt(g, j), k, dsoCur(g)) : 0,
  );
  monthly('wc.inv', 'Tồn kho', 'dong', 5, (k) => [...invDeps, ...windowDeps('pl.cogs', k)], (g, k) =>
    assumptionIds.has('dio_days') ? Math.round(windowBalance((j) => cogsAt(g, j), k, dioNow(g)) * (1 + deadNow(g))) : 0,
  );
  monthly('wc.invCurrent', 'Tồn kho theo điều khoản hiện tại', 'dong', 5, (k) => [...invDeps, ...windowDeps('pl.cogs', k)], (g, k) =>
    assumptionIds.has('dio_days') ? Math.round(windowBalance((j) => cogsAt(g, j), k, dioCur(g)) * (1 + deadCur(g))) : 0,
  );
  monthly('wc.ap', 'Phải trả', 'dong', 5, (k) => [...apDeps, ...windowDeps('pl.cogs', k)], (g, k) =>
    assumptionIds.has('dpo_days') ? windowBalance((j) => cogsAt(g, j), k, g('dpo_days')) : 0,
  );

  // Hai tầng của vốn lưu động: theo tăng trưởng (hằng năm) và do đổi điều khoản (một lần, triệt tiêu theo từng tháng).
  const wcOpenDeps = ['wc.ar.opening', 'wc.inv.opening', 'wc.ap.opening'];
  const prevOrOpen = (g: Getter, prefix: string, openId: string, k: number): number => (k <= 1 ? g(openId) : g(monthId(prefix, k - 1)));
  const arP = (g: Getter, k: number): number => prevOrOpen(g, 'wc.ar', 'wc.ar.opening', k);
  const arCP = (g: Getter, k: number): number => (k <= 1 ? g('wc.ar.opening') : g(monthId('wc.arCurrent', k - 1)));
  const invP = (g: Getter, k: number): number => prevOrOpen(g, 'wc.inv', 'wc.inv.opening', k);
  const invCP = (g: Getter, k: number): number => (k <= 1 ? g('wc.inv.opening') : g(monthId('wc.invCurrent', k - 1)));
  const wcDeps = (k: number): string[] => [
    ...wcOpenDeps,
    monthId('wc.ar', k),
    monthId('wc.arCurrent', k),
    monthId('wc.inv', k),
    monthId('wc.invCurrent', k),
    monthId('wc.ap', k),
    ...(k > 1 ? [monthId('wc.ar', k - 1), monthId('wc.arCurrent', k - 1), monthId('wc.inv', k - 1), monthId('wc.invCurrent', k - 1), monthId('wc.ap', k - 1)] : []),
  ];
  monthly('cash.workingCapital.recurring', 'Vốn lưu động theo tăng trưởng', 'dong', 6, wcDeps, (g, k) => {
    const dAr = g(monthId('wc.arCurrent', k)) - arCP(g, k);
    const dInv = g(monthId('wc.invCurrent', k)) - invCP(g, k);
    const dAp = g(monthId('wc.ap', k)) - prevOrOpen(g, 'wc.ap', 'wc.ap.opening', k);
    return -dAr - dInv + dAp;
  });
  monthly('cash.workingCapital.oneOff', 'Vốn lưu động đổi điều khoản', 'dong', 6, wcDeps, (g, k) => {
    const arGapNow = g(monthId('wc.ar', k)) - g(monthId('wc.arCurrent', k));
    const arGapPrev = k <= 1 ? 0 : arP(g, k) - arCP(g, k);
    const invGapNow = g(monthId('wc.inv', k)) - g(monthId('wc.invCurrent', k));
    const invGapPrev = k <= 1 ? 0 : invP(g, k) - invCP(g, k);
    return -(arGapNow - arGapPrev) - (invGapNow - invGapPrev);
  });

  // Doanh thu thu trước: tách rõ tiền thu trước thực nhận (gross) và biến động nghĩa vụ chưa ghi nhận (net).
  const upBookedDeps = (k: number): string[] =>
    upfront.map((it) => monthId(`item.${itemKey(it.id)}.booked`, k));
  monthly('cash.upfrontReceipts', 'Tiền thu trước thực nhận trong kỳ', 'dong', 6, upBookedDeps, (g, k) =>
    upfront.reduce((s, it) => s + g(monthId(`item.${itemKey(it.id)}.booked`, k)), 0),
  );
  rollup('cash.upfrontReceipts', 'Tiền thu trước thực nhận trong kỳ', 'dong', 6);
  const upDeps = (k: number): string[] =>
    upfront.flatMap((it) => [monthId(`item.${itemKey(it.id)}.booked`, k), monthId(`item.${itemKey(it.id)}.revenue`, k)]);
  monthly('cash.deferredRevenueIn.recurring', 'Biến động doanh thu thu trước chưa ghi nhận', 'dong', 6, upDeps, (g, k) =>
    upfront.reduce((s, it) => s + g(monthId(`item.${itemKey(it.id)}.booked`, k)) - g(monthId(`item.${itemKey(it.id)}.revenue`, k)), 0),
  );
  const deferredOpening = upfront.reduce((s, it) => s + legacySpill(it.base.volume, it.base.netPrice, monthCum(it.seasonShare), it.billing.serviceMonths).total, 0);
  add({ id: 'wc.deferred.opening', label: 'Doanh thu hoãn đầu năm', unit: 'dong', tier: 6, deps: [], integer: true, compute: () => deferredOpening });
  monthly(
    'wc.deferred',
    'Doanh thu hoãn cuối',
    'dong',
    6,
    (k) => [k <= 1 ? 'wc.deferred.opening' : monthId('wc.deferred', k - 1), monthId('cash.deferredRevenueIn.recurring', k)],
    (g, k) => (k <= 1 ? g('wc.deferred.opening') : g(monthId('wc.deferred', k - 1))) + g(monthId('cash.deferredRevenueIn.recurring', k)),
  );

  // Các dòng tiền còn lại.
  monthly(
    'cash.operating.recurring',
    'Tiền từ vận hành',
    'dong',
    6,
    (k) => [monthId('pl.revenue', k), monthId('pl.cogs', k), monthId('pl.opex', k)],
    (g, k) => g(monthId('pl.revenue', k)) - g(monthId('pl.cogs', k)) - g(monthId('pl.opex', k)),
  );
  monthly('cash.operating.oneOff', 'Thu nhập khác một lần', 'dong', 6, (k) => [monthId('pl.otherIncome', k)], (g, k) => g(monthId('pl.otherIncome', k)));
  monthly('cash.financing.recurring', 'Lãi vay', 'dong', 6, (k) => [monthId('pl.interest', k)], (g, k) => -g(monthId('pl.interest', k)));
  monthly('cash.tax.recurring', 'Thuế', 'dong', 6, (k) => [monthId('pl.tax', k)], (g, k) => -g(monthId('pl.tax', k)));
  monthly('cash.capex.oneOff', 'Chi đầu tư', 'dong', 6, (k) => [monthId('capex.total', k)], (g, k) => -g(monthId('capex.total', k)));

  const streamMonth = (key: string, k: number): string => monthId(`cash.${key}`, k);
  monthly(
    'cash.net',
    'Dòng tiền ròng',
    'dong',
    6,
    (k) => CASH_STREAMS.map((s) => streamMonth(s.key, k)),
    (g, k) => CASH_STREAMS.reduce((sum, s) => sum + g(streamMonth(s.key, k)), 0),
  );
  for (const s of CASH_STREAMS) {
    rollup(`cash.${s.key}`, s.label, 'dong', 6);
  }
  rollup('cash.net', 'Dòng tiền ròng', 'dong', 6, 'cash.netAnnual');
  add({
    id: 'cash.netAnnualDelta',
    label: 'Lãi tiền mặt thêm mỗi năm',
    unit: 'dong',
    tier: 6,
    deps: ['cash.netAnnual'],
    integer: true,
    compute: (g) => g('cash.netAnnual'),
  });

  const kindIds = (kind: 'one_off' | 'recurring'): string[] => CASH_STREAMS.filter((s) => s.kind === kind).map((s) => `cash.${s.key}`);
  add({
    id: 'cash.oneOff',
    label: 'Dòng tiền một lần cả năm',
    unit: 'dong',
    tier: 6,
    deps: kindIds('one_off'),
    integer: true,
    compute: (g) => kindIds('one_off').reduce((s, id) => s + g(id), 0),
  });
  add({
    id: 'cash.recurring',
    label: 'Dòng tiền hằng năm',
    unit: 'dong',
    tier: 6,
    deps: kindIds('recurring'),
    integer: true,
    compute: (g) => kindIds('recurring').reduce((s, id) => s + g(id), 0),
  });

  // Số dư tiền và thời gian chống đỡ.
  add({
    id: 'cash.opening',
    label: 'Tiền đầu năm',
    unit: 'dong',
    tier: 6,
    deps: dep('opening_cash'),
    integer: true,
    compute: (g) => Math.round(val(g, 'opening_cash', 0)),
  });
  monthly(
    'cash.balance',
    'Số dư tiền cuối',
    'dong',
    6,
    (k) => [k <= 1 ? 'cash.opening' : monthId('cash.balance', k - 1), monthId('cash.net', k)],
    (g, k) => (k <= 1 ? g('cash.opening') : g(monthId('cash.balance', k - 1))) + g(monthId('cash.net', k)),
  );
  add({ id: 'cash.end', label: 'Tiền cuối năm', unit: 'dong', tier: 6, deps: [monthId('cash.balance', 12)], integer: true, compute: (g) => g(monthId('cash.balance', 12)) });
  const balIds = monthIds('cash.balance');
  add({ id: 'cash.minBalance', label: 'Số dư tiền thấp nhất', unit: 'dong', tier: 6, deps: balIds, integer: true, compute: (g) => Math.min(...balIds.map((id) => g(id))) });
  add({
    id: 'cash.firstShortMonth',
    label: 'Tháng đầu tiên tiền xuống dưới 0',
    unit: 'count',
    tier: 6,
    deps: balIds,
    integer: true,
    compute: (g) => {
      const i = balIds.findIndex((id) => g(id) < 0);
      return i < 0 ? 0 : i + 1;
    },
  });
  add({
    id: 'cash.monthlyBurn',
    label: 'Chi tiền mỗi tháng',
    unit: 'dong',
    tier: 6,
    deps: ['pl.cogs', 'pl.opex', 'pl.interest'],
    compute: (g) => (g('pl.cogs') + g('pl.opex') + g('pl.interest')) / 12,
  });
  add({
    id: 'cash.minRunwayMonths',
    label: 'Tiền đủ chi tối thiểu',
    unit: 'months',
    tier: 6,
    deps: [...balIds, 'cash.monthlyBurn'],
    compute: (g) => {
      const burn = g('cash.monthlyBurn');
      return burn <= 0 ? 99 : Math.min(...balIds.map((id) => g(id))) / burn;
    },
  });
  add({
    id: 'cash.runwayMonths',
    label: 'Tiền mặt đủ chi thấp nhất',
    unit: 'months',
    tier: 6,
    deps: ['cash.minRunwayMonths'],
    compute: (g) => g('cash.minRunwayMonths'),
  });
  const defIds = monthIds('wc.deferred');
  add({
    id: 'wc.deferredShareOfCash',
    label: 'Doanh thu hoãn trên tiền mặt',
    unit: 'ratio',
    tier: 6,
    deps: [...defIds, ...balIds],
    compute: (g) => {
      let worst = 0;
      for (let i = 0; i < 12; i++) {
        const deferred = g(defIds[i]);
        const cash = g(balIds[i]);
        if (deferred <= 0) {
          continue;
        }
        worst = Math.max(worst, cash <= 0 ? 10 : Math.min(10, deferred / cash));
      }
      return worst;
    },
  });
}

/** Mọi dòng tiền khác không theo từng tháng, mang nhãn một lần hoặc hằng năm. */
export function cashEvents(result: { get: (id: string) => number }): CashEventT[] {
  const events: CashEventT[] = [];
  for (const s of CASH_STREAMS) {
    for (const k of MONTHS) {
      const sourceNode = monthId(`cash.${s.key}`, k);
      const amount = result.get(sourceNode);
      if (amount !== 0) {
        events.push({ id: `${s.key}.${k}`, month: k, amount, kind: s.kind, category: s.category, label: s.label, sourceNode });
      }
    }
  }
  return events;
}
