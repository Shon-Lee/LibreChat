import { foldVietnamese } from 'librechat-data-provider';
import type { CeoActiveSkill } from 'librechat-data-provider';

/**
 * CEO-Kit v12.0 Deterministic Financial, Operations & Game-Theory Engine (`ceo-math`)
 * Enforces Iron Law #1: zero LLM mental arithmetic for runway, TDABC whale curves,
 * Bounded Ackerman negotiation, Weitzman incentives, Flyvbjerg RCF P80, Hubbard Rule of Five,
 * McKinsey ROIC Driver Trees, and Morlidge/Jordan SPC & Sales Activity reverse math.
 */

const round2 = (n: number): number => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const CEO_MATH_ENGINES = [
  'runway',
  'whale_curve',
  'ackerman',
  'weitzman',
  'rcf',
  'rule_of_five',
  'valuation_roic',
  'forecast_spc',
] as const;
export type CeoMathEngineName = (typeof CEO_MATH_ENGINES)[number];

/* ------------------------------------------------------------------------------------------ */
/* 1. Runway, CSI (Cash Survival Index) & PZD (Projected Zero Cash Date)                      */
/* ------------------------------------------------------------------------------------------ */

export interface RunwayInput {
  /** Cash on hand in million VND (triệu đồng). */
  cash?: number;
  /** Monthly gross burn in million VND. */
  burn?: number;
  /** Expected monthly cash inflow in million VND. */
  inflow?: number;
  /** Overdue accounts receivable in million VND. */
  arOverdue?: number;
  /** Number of active strategic initiatives (WIP). */
  wip?: number;
  runwayFloorDays?: number;
  wipCap?: number;
}

export interface RunwayResult {
  module: 'runway';
  inputs: { cash: number; burn: number; inflow: number; arOverdue: number; wip: number };
  metrics: {
    grossDailyBurn: number;
    netMonthlyBurn: number;
    netDailyBurn: number;
    grossRunwayDays: number;
    netRunwayDays: number;
    effectiveRunwayDays: number;
    pzdWeeks: number | null;
    csiScore: number;
    alertLevel: 'RED_EMERGENCY' | 'AMBER_WARNING' | 'GREEN_HEALTHY';
  };
  constitutionalViolations: string[];
  recommendedAction: string;
}

export function computeRunway({
  cash = 420,
  burn = 950,
  inflow = 500,
  arOverdue = 620,
  wip = 1,
  runwayFloorDays = 45,
  wipCap = 2,
}: RunwayInput = {}): RunwayResult {
  const cashNum = Math.max(0, Number(cash));
  const burnNum = Math.max(1, Number(burn));
  const inflowNum = Math.max(0, Number(inflow));
  const arNum = Math.max(0, Number(arOverdue));
  const wipNum = Math.max(0, Number(wip));

  const grossDailyBurn = burnNum / 30;
  const netMonthlyBurn = burnNum - inflowNum;
  const netDailyBurn = netMonthlyBurn / 30;

  const grossRunwayDays = round2(cashNum / grossDailyBurn);
  const netRunwayDays = netDailyBurn <= 0 ? 999 : round2(cashNum / netDailyBurn);
  const effectiveRunwayDays = netRunwayDays;
  const pzdWeeks = netDailyBurn <= 0 ? null : round2(netRunwayDays / 7);

  const coverageRatio = Math.min(1.5, (cashNum + inflowNum * 0.5) / burnNum);
  const inflowCoverage = Math.min(1.2, inflowNum / burnNum);
  const arTrapRatio = Math.min(1.0, arNum / Math.max(1, cashNum + inflowNum));
  const rawCsi = coverageRatio * 55 + inflowCoverage * 45 - arTrapRatio * 20;
  const csiScore = Math.max(0, Math.min(100, round2(rawCsi)));

  let alertLevel: RunwayResult['metrics']['alertLevel'] = 'GREEN_HEALTHY';
  if (effectiveRunwayDays < 15 || csiScore < 30) {
    alertLevel = 'RED_EMERGENCY';
  } else if (effectiveRunwayDays < runwayFloorDays || csiScore < 65) {
    alertLevel = 'AMBER_WARNING';
  }

  const constitutionalViolations: string[] = [];
  if (effectiveRunwayDays < 15) {
    constitutionalViolations.push(
      `Tiền mặt hiện có chỉ đủ chi ${effectiveRunwayDays} ngày (dưới mức tối thiểu 15 ngày) — cần tạm dừng mua sắm và mở rộng mới.`,
    );
  } else if (effectiveRunwayDays < runwayFloorDays) {
    constitutionalViolations.push(
      `Tiền mặt hiện có chỉ đủ chi ${effectiveRunwayDays} ngày (thấp hơn mức an toàn ${runwayFloorDays} ngày).`,
    );
  }
  if (wipNum > wipCap) {
    constitutionalViolations.push(
      `Đang làm cùng lúc ${wipNum} việc lớn (nên giữ tối đa ${wipCap} việc lớn để không hụt người và tiền).`,
    );
  }

  let recommendedAction =
    'Tiền mặt đang ở mức an toàn. Nên để riêng ít nhất 2 tháng tiền lương và chi phí cố định làm khoản dự phòng.';
  if (alertLevel === 'RED_EMERGENCY') {
    recommendedAction =
      'Cần giữ tiền ngay trong 3 ngày tới: tạm dừng mua sắm lớn, chưa giao thêm hàng cho khách nợ quá hạn trên 15 ngày, và thu ít nhất 35% nợ quá hạn trước Thứ Sáu.';
  } else if (alertLevel === 'AMBER_WARNING') {
    recommendedAction =
      'Tiền mặt hơi mỏng: cần thu đặt cọc 40–50% cho đơn mới và xem lại các đơn làm riêng đang giam vốn.';
  }

  return {
    module: 'runway',
    inputs: { cash: cashNum, burn: burnNum, inflow: inflowNum, arOverdue: arNum, wip: wipNum },
    metrics: {
      grossDailyBurn: round2(grossDailyBurn),
      netMonthlyBurn: round2(netMonthlyBurn),
      netDailyBurn: round2(netDailyBurn),
      grossRunwayDays,
      netRunwayDays,
      effectiveRunwayDays,
      pzdWeeks,
      csiScore,
      alertLevel,
    },
    constitutionalViolations,
    recommendedAction,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 2. Kaplan TDABC Whale Curve + Warrillow +35% Custom Complexity Tax                         */
/* ------------------------------------------------------------------------------------------ */

export interface WhaleAccountInput {
  name: string;
  revenue: number;
  directMaterial: number;
  stdHours?: number;
  customSetupHours?: number;
  reworkHours?: number;
  arOverdueDays?: number;
  arBalance?: number;
}

export interface WhaleCurveRow {
  rank: number;
  name: string;
  revenue: number;
  accountingGrossProfit: number;
  customBloatCost: number;
  arCarryingPenalty: number;
  trueCashContribution: number;
  trueMarginPct: number;
  tier: 'WHALE_FEEDER' | 'CORE_PROFITABLE' | 'MARGIN_DILUTER' | 'PROFIT_KILLER_WHALE';
  prescription: string;
  cumulativeProfit: number;
  cumulativePctOfTotal: number;
}

export interface WhaleCurveResult {
  module: 'whale-curve';
  summary: {
    totalAccounts: number;
    peakCumulativeProfit: number;
    netRetainedProfit: number;
    profitErodedByKillerWhales: number;
    peakToNetRatioPct: number;
  };
  curve: WhaleCurveRow[];
}

export const DEFAULT_WHALE_ACCOUNTS: WhaleAccountInput[] = [
  {
    name: 'Khách đặt đều, trả đúng hạn',
    revenue: 2400,
    directMaterial: 1100,
    stdHours: 600,
    customSetupHours: 20,
    reworkHours: 5,
    arOverdueDays: 0,
    arBalance: 200,
  },
  {
    name: 'Khách ký hợp đồng theo kỳ',
    revenue: 1650,
    directMaterial: 820,
    stdHours: 450,
    customSetupHours: 35,
    reworkHours: 10,
    arOverdueDays: 12,
    arBalance: 350,
  },
  {
    name: 'Khách hay yêu cầu sửa lặt vặt',
    revenue: 1100,
    directMaterial: 640,
    stdHours: 380,
    customSetupHours: 140,
    reworkHours: 45,
    arOverdueDays: 38,
    arBalance: 480,
  },
  {
    name: 'Đơn đặt làm riêng, nợ kéo dài',
    revenue: 1850,
    directMaterial: 1080,
    stdHours: 620,
    customSetupHours: 540,
    reworkHours: 190,
    arOverdueDays: 55,
    arBalance: 620,
  },
];

export function computeWhaleCurve(
  accounts: WhaleAccountInput[] = DEFAULT_WHALE_ACCOUNTS,
  options: {
    hourlyRate?: number;
    annualCapitalCostRate?: number;
    customTaxMultiplier?: number;
  } = {},
): WhaleCurveResult {
  const hourlyRate = Number(options.hourlyRate ?? 0.45);
  const annualCapitalCostRate = Number(options.annualCapitalCostRate ?? 0.18);
  const customTaxMultiplier = Number(options.customTaxMultiplier ?? 1.35);

  const analyzed = accounts.map((acc) => {
    const rev = Number(acc.revenue);
    const mat = Number(acc.directMaterial);
    const stdHrs = Number(acc.stdHours ?? 0);
    const customHrs = Number(acc.customSetupHours ?? 0);
    const reworkHrs = Number(acc.reworkHours ?? 0);
    const arDays = Number(acc.arOverdueDays ?? 0);
    const arBalance = Number(acc.arBalance ?? rev * 0.4);

    const stdTimeCost = round2(stdHrs * hourlyRate);
    const customBloatCost = round2((customHrs + reworkHrs) * hourlyRate * 1.5);
    const arCarryingPenalty = round2(arBalance * (annualCapitalCostRate / 365) * arDays);

    const accountingGrossProfit = round2(rev - mat - stdTimeCost);
    const trueCashContribution = round2(
      rev - mat - stdTimeCost - customBloatCost - arCarryingPenalty,
    );
    const trueMarginPct = rev > 0 ? round2((trueCashContribution / rev) * 100) : 0;

    let tier: WhaleCurveRow['tier'] = 'CORE_PROFITABLE';
    let prescription = 'Giữ chất lượng phục vụ, thu đặt cọc 40% đúng hẹn.';
    if (trueCashContribution < 0) {
      tier = 'PROFIT_KILLER_WHALE';
      const minReprice = round2(rev * customTaxMultiplier);
      prescription = `Đang lỗ ${Math.abs(trueCashContribution)} triệu tiền mặt. Cần cộng thêm 35% phí làm riêng (tối thiểu ${minReprice} triệu, đặt cọc 50%) hoặc ngừng nhận.`;
    } else if (trueMarginPct < 12) {
      tier = 'MARGIN_DILUTER';
      prescription = 'Bớt sửa lặt vặt, hướng khách chọn mẫu có sẵn và thu đặt cọc 40%.';
    } else if (trueMarginPct >= 25) {
      tier = 'WHALE_FEEDER';
      prescription = 'Nhóm khách mang lại lãi chính: ưu tiên giao đúng hẹn, không để trễ lịch.';
    }

    return {
      name: acc.name,
      revenue: rev,
      accountingGrossProfit,
      customBloatCost,
      arCarryingPenalty,
      trueCashContribution,
      trueMarginPct,
      tier,
      prescription,
    };
  });

  analyzed.sort((a, b) => b.trueCashContribution - a.trueCashContribution);
  const totalTrueProfit = round2(analyzed.reduce((sum, x) => sum + x.trueCashContribution, 0));

  let cumulative = 0;
  const curve: WhaleCurveRow[] = analyzed.map((item, idx) => {
    cumulative = round2(cumulative + item.trueCashContribution);
    const cumulativePctOfTotal =
      totalTrueProfit > 0 ? round2((cumulative / totalTrueProfit) * 100) : 0;
    return {
      rank: idx + 1,
      ...item,
      cumulativeProfit: cumulative,
      cumulativePctOfTotal,
    };
  });

  const peakProfit = Math.max(...curve.map((c) => c.cumulativeProfit), 0);
  const profitErodedByWhales = round2(peakProfit - totalTrueProfit);

  return {
    module: 'whale-curve',
    summary: {
      totalAccounts: curve.length,
      peakCumulativeProfit: peakProfit,
      netRetainedProfit: totalTrueProfit,
      profitErodedByKillerWhales: profitErodedByWhales,
      peakToNetRatioPct: totalTrueProfit > 0 ? round2((peakProfit / totalTrueProfit) * 100) : 0,
    },
    curve,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 3. Bounded Ackerman 4-Step Negotiation + Overdue AR Prerequisite Lock                      */
/* ------------------------------------------------------------------------------------------ */

export interface AckermanStep {
  step: number;
  amount: number;
  discountOrPct: number;
  condition: string;
}

export interface AckermanResult {
  module: 'ackerman';
  mode: 'sell' | 'buy';
  targetPrice: number;
  marginFloorPrice: number;
  prerequisiteGate: {
    locked: boolean;
    rule: string;
    mandatoryCondition: string;
  };
  steps: AckermanStep[];
}

export function computeAckerman({
  mode = 'sell',
  target = 800_000_000,
  floor = 770_000_000,
  arOverdue = 0,
}: {
  mode?: 'sell' | 'buy';
  target?: number;
  floor?: number;
  arOverdue?: number;
} = {}): AckermanResult {
  const targetNum = Math.max(100_000, Number(target));
  const floorNum = Math.max(0, Math.min(targetNum, Number(floor)));
  const arNum = Math.max(0, Number(arOverdue));

  const fmtArLabel =
    arNum >= 1_000_000_000
      ? `${String(Math.round((arNum / 1_000_000_000) * 10) / 10).replace('.', ',')} tỷ`
      : `${String(Math.round((arNum / 1_000_000) * 10) / 10).replace('.', ',')} triệu`;

  const prerequisiteGate =
    arNum > 0
      ? {
          locked: true,
          rule: 'PATCH_P12_AR_PREREQUISITE_LOCK',
          mandatoryCondition: `Chưa giao thêm hàng mới khi khách còn nợ quá hạn (mức tính thử ${fmtArLabel}). Chỉ giảm giá hoặc giao đơn mới khi khách trả nợ cũ và đặt cọc ít nhất 40% trước 16h Thứ Sáu.`,
        }
      : {
          locked: false,
          rule: 'STANDARD_CASH_DEPOSIT_LOCK',
          mandatoryCondition: 'Chỉ giảm giá khi khách đặt cọc ngay 40–50% giá trị đơn.',
        };

  if (mode === 'buy') {
    const preciseStep4 = Math.round((targetNum * 0.9968) / 1000) * 1000 + 32000;
    return {
      module: 'ackerman',
      mode: 'buy',
      targetPrice: targetNum,
      marginFloorPrice: floorNum,
      prerequisiteGate,
      steps: [
        {
          step: 1,
          amount: Math.round(targetNum * 0.65),
          discountOrPct: 65,
          condition: 'Đề xuất mức đầu tiên bằng 65% ngân sách, nói nhẹ nhàng và thiện chí.',
        },
        {
          step: 2,
          amount: Math.round(targetNum * 0.85),
          discountOrPct: 85,
          condition: 'Tăng lên 85% kèm điều kiện giao đúng ngày và bảo hành rõ ràng.',
        },
        {
          step: 3,
          amount: Math.round(targetNum * 0.95),
          discountOrPct: 95,
          condition: 'Tăng nhẹ lên 95% để báo hiệu đã sát mức tối đa có thể chi.',
        },
        {
          step: 4,
          amount: preciseStep4,
          discountOrPct: 100,
          condition: 'Chốt bằng con số lẻ cụ thể và đề nghị hỗ trợ thêm bảo trì hoặc vận chuyển.',
        },
      ],
    };
  }

  const maxDiscountPool = Math.max(0, targetNum - floorNum);
  const step1Price = targetNum;
  const step2Price = Math.round(targetNum - maxDiscountPool * 0.5);
  const step3Price = Math.round(targetNum - maxDiscountPool * 0.8);
  const rawStep4Discount = Math.round((maxDiscountPool * 0.912) / 10000) * 10000;
  const step4Price = Math.max(floorNum, targetNum - rawStep4Discount);

  return {
    module: 'ackerman',
    mode: 'sell',
    targetPrice: targetNum,
    marginFloorPrice: floorNum,
    prerequisiteGate,
    steps: [
      {
        step: 1,
        amount: step1Price,
        discountOrPct: 0,
        condition:
          'Giữ nguyên giá báo ban đầu; chỉ bàn giảm giá sau khi khách chốt ngày trả nợ cũ.',
      },
      {
        step: 2,
        amount: step2Price,
        discountOrPct: round2(((targetNum - step2Price) / targetNum) * 100),
        condition:
          'Bớt lần 1 nếu khách trả ít nhất 70% nợ cũ và đặt cọc 40% đơn mới trong 2 ngày tới.',
      },
      {
        step: 3,
        amount: step3Price,
        discountOrPct: round2(((targetNum - step3Price) / targetNum) * 100),
        condition: 'Bớt thêm lần 2 nếu khách trả hết 100% nợ cũ và đặt cọc 50% đơn mới.',
      },
      {
        step: 4,
        amount: step4Price,
        discountOrPct: round2(((targetNum - step4Price) / targetNum) * 100),
        condition:
          'Mức chốt cuối cùng bằng số lẻ (không giảm thêm), tặng kèm 1 hỗ trợ nhỏ và hẹn rõ giờ chuyển khoản.',
      },
    ],
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 4. Weitzman Truth-Telling Bonus + 30% Post-Tết Retention Escrow                            */
/* ------------------------------------------------------------------------------------------ */

export interface WeitzmanResult {
  module: 'weitzman';
  parameters: {
    baseline: number;
    pledged: number;
    actual: number;
    bonusBase: number;
    alpha: number;
    beta: number;
    gamma: number;
    escrowRate: number;
  };
  result: {
    totalBonus: number;
    immediatePayout70Pct: number;
    postTetEscrow30Pct: number;
    escrowReleaseCondition: string;
    optimalTruthfulBonus: number;
    sandbaggingPenaltyIncurred: number;
  };
  payoffMatrix: {
    pledgedTarget: number;
    actualCashResult: number;
    totalBonus: number;
    note: string;
  }[];
}

export function computeWeitzman({
  baseline = 1400,
  pledged = 1750,
  actual = 1800,
  bonusBase = 30,
  beta = 0.1,
  alpha = 0.06,
  gamma = 0.13,
  escrowRate = 0.3,
}: {
  baseline?: number;
  pledged?: number;
  actual?: number;
  bonusBase?: number;
  beta?: number;
  alpha?: number;
  gamma?: number;
  escrowRate?: number;
} = {}): WeitzmanResult {
  const T0 = Number(baseline);
  const That = Number(pledged);
  const Y = Number(actual);
  const B0 = Number(bonusBase);
  const b = Number(beta);
  const a = Number(alpha);
  const g = Number(gamma);
  const esc = Number(escrowRate);

  if (!(a < b && b < g)) {
    throw new Error(`He so thuong bat buoc alpha (${a}) < beta (${b}) < gamma (${g}).`);
  }

  const calcBonus = (pledgeVal: number, actualVal: number): number => {
    const plannedBoost = b * (pledgeVal - T0);
    const varianceAdjustment =
      actualVal >= pledgeVal ? a * (actualVal - pledgeVal) : -g * (pledgeVal - actualVal);
    return Math.max(0, round2(B0 + plannedBoost + varianceAdjustment));
  };

  const totalBonus = calcBonus(That, Y);
  const optimalTruthfulBonus = calcBonus(Y, Y);
  const sandbaggingLoss = round2(optimalTruthfulBonus - totalBonus);
  const immediatePayout = round2(totalBonus * (1 - esc));
  const postTetEscrowPayout = round2(totalBonus * esc);

  const candidatePledges = [T0, round2(T0 + (Y - T0) * 0.5), That, Y, round2(Y * 1.15)];
  const uniquePledges = [...new Set(candidatePledges)].sort((x, y) => x - y);
  const payoffMatrix = uniquePledges.map((p) => {
    let note = 'Bị trừ thưởng vì đăng ký quá sức rồi không đạt';
    if (p === Y) {
      note = 'Mức thưởng cao nhất (nhận đúng sức thật là có lợi nhất)';
    } else if (p < Y) {
      note = 'Thưởng thấp hơn vì đăng ký mục tiêu thấp hơn sức thật';
    }
    return {
      pledgedTarget: p,
      actualCashResult: Y,
      totalBonus: calcBonus(p, Y),
      note,
    };
  });

  return {
    module: 'weitzman',
    parameters: {
      baseline: T0,
      pledged: That,
      actual: Y,
      bonusBase: B0,
      alpha: a,
      beta: b,
      gamma: g,
      escrowRate: esc,
    },
    result: {
      totalBonus,
      immediatePayout70Pct: immediatePayout,
      postTetEscrow30Pct: postTetEscrowPayout,
      escrowReleaseCondition:
        'Giải ngân 70% vào 28 Tết; giữ 30% giải ngân ngày 15/04 kèm cộng thêm +5% khi bàn giao đủ danh sách khách mới (Giỏ 2) và thu hồi nợ >= 95%.',
      optimalTruthfulBonus,
      sandbaggingPenaltyIncurred: sandbaggingLoss,
    },
    payoffMatrix,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 5. Flyvbjerg RCF P80 CAPEX Gate + Lego Modularity                                          */
/* ------------------------------------------------------------------------------------------ */

export type RcfCategory =
  | 'factory_construction'
  | 'machinery_import'
  | 'erp_it'
  | 'new_branch'
  | 'vehicle_fleet';

const RCF_CLASSES: Record<
  RcfCategory,
  {
    label: string;
    meanCostOverrun: number;
    p80CostMultiplier: number;
    tailRiskProb: number;
    tailCostMultiplier: number;
    scheduleMultiplier: number;
  }
> = {
  factory_construction: {
    label: 'Xây dựng nhà xưởng & PCCC',
    meanCostOverrun: 0.62,
    p80CostMultiplier: 1.62,
    tailRiskProb: 0.39,
    tailCostMultiplier: 2.06,
    scheduleMultiplier: 1.85,
  },
  machinery_import: {
    label: 'Mua & lắp dây chuyền máy móc',
    meanCostOverrun: 0.35,
    p80CostMultiplier: 1.38,
    tailRiskProb: 0.22,
    tailCostMultiplier: 1.75,
    scheduleMultiplier: 1.45,
  },
  erp_it: {
    label: 'Làm phần mềm quản lý',
    meanCostOverrun: 1.07,
    p80CostMultiplier: 2.07,
    tailRiskProb: 0.18,
    tailCostMultiplier: 4.47,
    scheduleMultiplier: 2.1,
  },
  vehicle_fleet: {
    label: 'Mua thêm xe / đầu kéo / đội xe',
    meanCostOverrun: 0.22,
    p80CostMultiplier: 1.35,
    tailRiskProb: 0.2,
    tailCostMultiplier: 1.7,
    scheduleMultiplier: 1.3,
  },
  new_branch: {
    label: 'Mở chi nhánh / cửa hàng mới',
    meanCostOverrun: 0.42,
    p80CostMultiplier: 1.45,
    tailRiskProb: 0.28,
    tailCostMultiplier: 1.9,
    scheduleMultiplier: 1.5,
  },
};

export interface RcfResult {
  module: 'rcf';
  referenceClass: { category: RcfCategory; label: string; p80CostMultiplier: number };
  inputs: { baseCost: number; baseMonths: number; liquidCash: number };
  forecast: {
    naiveEstimateCost: number;
    p50Cost: number;
    p80RequiredCapital: number;
    p80RequiredReserve: number;
    tailWorstCaseCost: number;
    realisticScheduleMonths: number;
    capitalShortfallAtP80: number;
    insolvencyVerdict: string;
  };
  legoModularAlternative: { phase: string; action: string }[];
}

export function computeRcf({
  baseCost = 3000,
  baseMonths = 6,
  category = 'machinery_import',
  liquidCash = 1200,
}: {
  baseCost?: number;
  baseMonths?: number;
  category?: RcfCategory;
  liquidCash?: number;
} = {}): RcfResult {
  const ref = RCF_CLASSES[category] ?? RCF_CLASSES.machinery_import;
  const cost = Math.max(10, Number(baseCost));
  const months = Math.max(1, Number(baseMonths));
  const cash = Math.max(0, Number(liquidCash));

  const p50Cost = round2(cost * (1 + ref.meanCostOverrun * 0.6));
  const p80RequiredCapital = round2(cost * ref.p80CostMultiplier);
  const tailWorstCaseCost = round2(cost * ref.tailCostMultiplier);
  const p80RequiredReserve = round2(p80RequiredCapital - cost);
  const realisticScheduleMonths = round2(months * ref.scheduleMultiplier);

  const capitalShortfallAtP80 = round2(Math.max(0, p80RequiredReserve - cash));
  const insolvencyVerdict =
    capitalShortfallAtP80 > 0
      ? `Dễ thiếu tiền giữa chừng: chi phí phát sinh thực tế thường cần thêm khoảng ${p80RequiredReserve} triệu, vượt số tiền mặt hiện có (${cash} triệu) khoảng ${capitalShortfallAtP80} triệu.`
      : 'Tiền mặt hiện có đủ dự phòng phát sinh, nhưng vẫn nên chia làm 3 bước nhỏ để không dồn tiền một cục.';

  const legoUnitCost = round2(cost * 0.2);
  return {
    module: 'rcf',
    referenceClass: { category, label: ref.label, p80CostMultiplier: ref.p80CostMultiplier },
    inputs: { baseCost: cost, baseMonths: months, liquidCash: cash },
    forecast: {
      naiveEstimateCost: cost,
      p50Cost,
      p80RequiredCapital,
      p80RequiredReserve,
      tailWorstCaseCost,
      realisticScheduleMonths,
      capitalShortfallAtP80,
      insolvencyVerdict,
    },
    legoModularAlternative:
      category === 'vehicle_fleet'
        ? [
            {
              phase: 'Bước 1 (2 tuần đầu · hầu như không tốn tiền)',
              action:
                'Đo tỷ lệ xe chạy rỗng và số chuyến/xe/tháng của đội đầu kéo hiện tại; nếu xe còn rỗng trên 30% thì ghép hàng chiều về trước khi mua thêm.',
            },
            {
              phase: `Bước 2 (Tháng 1–2 · khoảng ${legoUnitCost} triệu)`,
              action:
                'Thuê hoặc mua thử 1 đầu kéo, chạy cho khách ký hợp đồng đều để xem có phủ được chi phí cố định của xe không.',
            },
            {
              phase: 'Bước 3 (Lấy tiền thu được mở tiếp)',
              action:
                'Chỉ mua thêm xe tiếp theo khi xe mới chạy đều trên 75% số chuyến mục tiêu và khách chính trả trong 45 ngày.',
            },
          ]
        : [
            {
              phase: 'Bước 1 (2 tuần đầu · hầu như không tốn tiền)',
              action:
                'Đo thử 5 ca làm việc thực tế xem máy hiện tại có bận trên 70% thời gian không; phần vượt tạm gửi gia công ngoài.',
            },
            {
              phase: `Bước 2 (Tháng 1–2 · khoảng ${legoUnitCost} triệu)`,
              action:
                'Thuê hoặc mua thử 1 cụm nhỏ làm ra tiền ngay trong tháng đầu thay vì đầu tư cả dây chuyền.',
            },
            {
              phase: 'Bước 3 (Lấy tiền thu được mở tiếp)',
              action:
                'Chỉ đầu tư phần tiếp theo khi bước 2 chạy đều trên 75% công suất và tự trả được chi phí hằng tháng.',
            },
          ],
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 6. Hubbard Rule of Five (93.75% CI True Capacity Check)                                    */
/* ------------------------------------------------------------------------------------------ */

export interface RuleOfFiveResult {
  module: 'rule-of-five';
  sortedSamples: number[];
  confidenceIntervalPct: number;
  medianRange: [number, number];
  sampleMedian: number;
  verdict: string;
}

export function computeRuleOfFive({
  samples = [52, 58, 61, 49, 64],
}: {
  samples?: number[] | string;
} = {}): RuleOfFiveResult {
  const nums = Array.isArray(samples)
    ? samples.map(Number)
    : String(samples)
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));

  const padded = nums.length >= 5 ? nums.slice(0, 5) : [52, 58, 61, 49, 64];
  const sorted = [...padded].sort((a, b) => a - b);
  const minVal = sorted[0];
  const maxVal = sorted[4];
  const sampleMedian = sorted[2];
  const confidencePct = 93.75;

  const verdict =
    sampleMedian < 70
      ? `Chưa bận hết công suất: đo 5 lần thực tế chỉ chạy khoảng ${sampleMedian}% thời gian (từ ${minVal}% đến ${maxVal}%). Phần lớn thời gian đang mất ở khâu chờ đợi, đổi việc và làm lại.`
      : `Đã chạy gần hết công suất (${sampleMedian}% thời gian). Có thể mở rộng nhưng nên chia thành từng bước nhỏ.`;

  return {
    module: 'rule-of-five',
    sortedSamples: sorted,
    confidenceIntervalPct: confidencePct,
    medianRange: [minVal, maxVal],
    sampleMedian,
    verdict,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 7. McKinsey ROIC Value Driver Tree & Working Capital Unlock                                */
/* ------------------------------------------------------------------------------------------ */

export interface ValuationRoicResult {
  module: 'valuation-roic';
  driverTree: {
    ebita: number;
    noplat: number;
    operatingWorkingCapital: number;
    investedCapital: number;
    roicPct: number;
    waccPct: number;
    roicSpreadPct: number;
    economicProfit: number;
    intrinsicEnterpriseValue: number;
  };
  workingCapitalUnlock: {
    cashUnlocked: number;
    enterpriseValueUplift: number;
  };
  verdict: string;
}

export function computeValuationRoic({
  revenue = 30000,
  ebitaMarginPct = 11,
  taxRatePct = 20,
  dsoDays = 48,
  dioDays = 40,
  dpoDays = 25,
  cogsPct = 68,
  netPpe = 6000,
  waccPct = 12,
  growthPct = 6,
}: {
  revenue?: number;
  ebitaMarginPct?: number;
  taxRatePct?: number;
  dsoDays?: number;
  dioDays?: number;
  dpoDays?: number;
  cogsPct?: number;
  netPpe?: number;
  waccPct?: number;
  growthPct?: number;
} = {}): ValuationRoicResult {
  const rev = Math.max(100, Number(revenue));
  const ebita = round2(rev * (Number(ebitaMarginPct) / 100));
  const noplat = round2(ebita * (1 - Number(taxRatePct) / 100));
  const cogs = round2(rev * (Number(cogsPct) / 100));

  const ar = round2((rev * Number(dsoDays)) / 365);
  const inv = round2((cogs * Number(dioDays)) / 365);
  const ap = round2((cogs * Number(dpoDays)) / 365);
  const operatingWorkingCapital = round2(ar + inv - ap);
  const investedCapital = Math.max(1, round2(operatingWorkingCapital + Number(netPpe)));

  const roicPct = round2((noplat / investedCapital) * 100);
  const wacc = Number(waccPct) / 100;
  const g = Number(growthPct) / 100;
  const roic = roicPct / 100;

  const economicProfit = round2(noplat - investedCapital * wacc);
  const intrinsicEnterpriseValue =
    wacc > g && roic > 0 ? round2((noplat * (1 - g / roic)) / (wacc - g)) : 0;

  const arOpt = round2((rev * Math.max(15, Number(dsoDays) - 14)) / 365);
  const invOpt = round2((cogs * Math.max(15, Number(dioDays) - 10)) / 365);
  const icOpt = Math.max(1, round2(arOpt + invOpt - ap + Number(netPpe)));
  const noplatOpt = round2(
    rev * ((Number(ebitaMarginPct) + 1.4) / 100) * (1 - Number(taxRatePct) / 100),
  );
  const roicOpt = noplatOpt / icOpt;
  const valueOpt = wacc > g ? round2((noplatOpt * (1 - g / roicOpt)) / (wacc - g)) : 0;
  const cashUnlocked = Math.max(0, round2(investedCapital - icOpt));
  const enterpriseValueUplift = Math.max(0, round2(valueOpt - intrinsicEnterpriseValue));

  const verdict =
    roicPct < Number(waccPct)
      ? `CẦN THU HỒI VỐN TRƯỚC (Sinh lời vốn ${roicPct}% < Chi phí vốn ${waccPct}%): Mở rộng lúc này làm hụt tiền mặt (${economicProfit} triệu/năm). Cần thu nợ sớm hơn và giảm tồn kho trước.`
      : `SINH LỜI TỐT (Sinh lời vốn ${roicPct}% > Chi phí vốn ${waccPct}%): Nếu thu nợ sớm hơn 14 ngày và giảm 10 ngày tồn kho, công ty có thêm khoảng +${cashUnlocked} triệu tiền mặt hiện có.`;

  return {
    module: 'valuation-roic',
    driverTree: {
      ebita,
      noplat,
      operatingWorkingCapital,
      investedCapital,
      roicPct,
      waccPct: Number(waccPct),
      roicSpreadPct: round2(roicPct - Number(waccPct)),
      economicProfit,
      intrinsicEnterpriseValue,
    },
    workingCapitalUnlock: {
      cashUnlocked,
      enterpriseValueUplift,
    },
    verdict,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 8. Morlidge SPC Signal-vs-Noise & Jordan Weekly Sales Activity Reverse Math                */
/* ------------------------------------------------------------------------------------------ */

export interface ForecastSpcResult {
  module: 'forecast-spc';
  spc: {
    mean: number;
    lowerLimit: number;
    upperLimit: number;
    latestValue: number;
    isTrueSignal: boolean;
    directive: string;
  };
  salesActivityReverse: {
    quarterRevenueMillion: number;
    requiredWinsQuarter: number;
    requiredQualifiedDeals: number;
    requiredWeeklyVisits: number;
  };
}

export function computeForecastSpc({
  weeklySeries = [3.9, 4.1, 3.8, 4.0, 4.2, 4.5, 4.8, 5.1],
  targetValue = 2.8,
  higherIsBetter = false,
  salesTargetRevenue = 7500,
  avgDealSize = 350,
  winRatePct = 25,
  proposalsPerVisitPct = 40,
  weeksInQuarter = 13,
}: {
  weeklySeries?: number[];
  targetValue?: number;
  higherIsBetter?: boolean;
  salesTargetRevenue?: number;
  avgDealSize?: number;
  winRatePct?: number;
  proposalsPerVisitPct?: number;
  weeksInQuarter?: number;
} = {}): ForecastSpcResult {
  const series = weeklySeries.length >= 3 ? weeklySeries : [3.9, 4.1, 3.8, 4.0];
  const mean = round2(series.reduce((a, b) => a + b, 0) / series.length);
  const movingRanges: number[] = [];
  for (let i = 1; i < series.length; i++) {
    movingRanges.push(Math.abs(series[i] - series[i - 1]));
  }
  const avgMr = movingRanges.length
    ? movingRanges.reduce((a, b) => a + b, 0) / movingRanges.length
    : 0;
  const upperLimit = round2(mean + 2.66 * avgMr);
  const lowerLimit = round2(mean - 2.66 * avgMr);
  const latestValue = series[series.length - 1];
  const last3 = series.slice(-3);
  const threeWeekStreak = higherIsBetter
    ? last3.length === 3 && last3.every((v) => v < targetValue)
    : last3.length === 3 && last3.every((v) => v > targetValue);
  const isTrueSignal = latestValue > upperLimit || latestValue < lowerLimit || threeWeekStreak;

  const requiredWinsQuarter = Math.max(1, Math.ceil(salesTargetRevenue / Math.max(1, avgDealSize)));
  const requiredQualifiedDeals = Math.ceil(requiredWinsQuarter / (Math.max(5, winRatePct) / 100));
  const requiredVisitsQuarter = Math.ceil(
    requiredQualifiedDeals / (Math.max(5, proposalsPerVisitPct) / 100),
  );
  const requiredWeeklyVisits = Math.max(1, Math.ceil(requiredVisitsQuarter / weeksInQuarter));

  return {
    module: 'forecast-spc',
    spc: {
      mean,
      lowerLimit,
      upperLimit,
      latestValue,
      isTrueSignal,
      directive: isTrueSignal
        ? 'LỆCH THẬT SỰ (3 tuần trượt liên tiếp / vượt biên tự nhiên) — Cần họp gỡ nguyên nhân gốc ngay.'
        : 'DAO ĐỘNG BÌNH THƯỜNG — Không cần họp khẩn chấn chỉnh để tránh làm loạn nhịp anh em.',
    },
    salesActivityReverse: {
      quarterRevenueMillion: salesTargetRevenue,
      requiredWinsQuarter,
      requiredQualifiedDeals,
      requiredWeeklyVisits,
    },
  };
}

/* ------------------------------------------------------------------------------------------ */
/* 9. Anti-Rationalization Hard Counters & Constitutional Gate (`hard-gates.md`)              */
/* ------------------------------------------------------------------------------------------ */

export interface HardCounterMatch {
  id: string;
  title: string;
  counterRule: string;
  recommendedSkill: CeoActiveSkill;
}

const HARD_COUNTER_PATTERNS: {
  id: string;
  pattern: RegExp;
  title: string;
  counterRule: string;
  recommendedSkill: CeoActiveSkill;
}[] = [
  {
    id: 'PATCH_P12_NO_DEPOSIT',
    pattern: /khach quen|khoi can coc|khoi coc|cho no them|xuat them lo|no cu chua tra/,
    title: 'Lưu ý: Khách quen vẫn cần thu nợ cũ và đặt cọc trước khi giao thêm',
    counterRule:
      'Không giao thêm hàng hoặc giảm giá khi khách còn nợ quá hạn. Cần thu nợ cũ và nhận đặt cọc ít nhất 40% tiền nguyên liệu trước khi làm đơn mới.',
    recommendedSkill: 'negotiate',
  },
  {
    id: 'PATCH_P10_CUSTOM_TRAP',
    pattern: /lai mong|lay tieng|lam thua|do thua|don le theo yeu cau|nhan cho vui/,
    title: 'Lưu ý: Đơn làm riêng lãi mỏng rất dễ tốn công và lỗ tiền mặt',
    counterRule:
      'Đơn làm riêng tốn nhiều giờ chỉnh sửa và hay chậm thu tiền. Nên cộng thêm 35% phí làm riêng và thu đặt cọc 50%, hoặc từ chối để giữ lịch cho khách đặt đều.',
    recommendedSkill: 'whale-curve',
  },
  {
    id: 'PATCH_P15_CAPEX_ILLUSION',
    pattern:
      /xuong chat|mua may|xay xuong|vay ngan hang mua|mo them chi nhanh|mo xuong|dau tu day chuyen/,
    title: 'Lưu ý: Kiểm tra thời gian chạy máy thật trước khi vay tiền mua mới',
    counterRule:
      'Nhiều nơi thấy chật nhưng thực tế máy chỉ chạy dưới 60% thời gian vì chờ nguyên liệu và sửa lỗi. Nên đo thử 5 ca làm việc và làm thử 2 tuần quy mô nhỏ trước khi chi tiền lớn.',
    recommendedSkill: 'capex-gate',
  },
  {
    id: 'PATCH_P11_FAKE_COMPLIANCE',
    pattern: /da vang|co gang|gat dau|cong than|ngai va cham|thuong tet|giau bai/,
    title: 'Lưu ý: Nhân sự nhận lời cho qua hoặc ngại nhận mục tiêu cao',
    counterRule:
      'Nên áp dụng cách tính thưởng ai tự đăng ký sát sức thật được thưởng cao nhất, trả 70% dịp Tết và giữ 30% trả vào giữa tháng 4 để giữ người.',
    recommendedSkill: 'org-bonus',
  },
  {
    id: 'GATE_39_BLIND_REVENUE_KPI',
    pattern: /giao khoan doanh thu|tu chay doanh so|khoan trang doanh thu/,
    title: 'Lưu ý: Không chỉ giao con số doanh thu cuối tháng mà thiếu việc hằng tuần',
    counterRule:
      'Cần đổi mục tiêu doanh thu thành số cuộc gọi, số buổi gặp khách và số báo giá cụ thể mỗi tuần để dễ theo dõi.',
    recommendedSkill: 'diagnose',
  },
];

export function detectHardCounters(text: string): HardCounterMatch[] {
  const folded = foldVietnamese(text);
  return HARD_COUNTER_PATTERNS.filter((item) => item.pattern.test(folded)).map(
    ({ id, title, counterRule, recommendedSkill }) => ({
      id,
      title,
      counterRule,
      recommendedSkill,
    }),
  );
}

export function runCeoMathEngine(
  engine: CeoMathEngineName,
  params: Record<string, unknown> = {},
): Record<string, unknown> {
  switch (engine) {
    case 'runway':
      return computeRunway(params as RunwayInput) as unknown as Record<string, unknown>;
    case 'whale_curve':
      return computeWhaleCurve(
        Array.isArray(params.accounts)
          ? (params.accounts as WhaleAccountInput[])
          : DEFAULT_WHALE_ACCOUNTS,
      ) as unknown as Record<string, unknown>;
    case 'ackerman':
      return computeAckerman(params as Parameters<typeof computeAckerman>[0]) as unknown as Record<
        string,
        unknown
      >;
    case 'weitzman':
      return computeWeitzman(params as Parameters<typeof computeWeitzman>[0]) as unknown as Record<
        string,
        unknown
      >;
    case 'rcf':
      return computeRcf(params as Parameters<typeof computeRcf>[0]) as unknown as Record<
        string,
        unknown
      >;
    case 'rule_of_five':
      return computeRuleOfFive(
        params as Parameters<typeof computeRuleOfFive>[0],
      ) as unknown as Record<string, unknown>;
    case 'valuation_roic':
      return computeValuationRoic(
        params as Parameters<typeof computeValuationRoic>[0],
      ) as unknown as Record<string, unknown>;
    case 'forecast_spc':
      return computeForecastSpc(
        params as Parameters<typeof computeForecastSpc>[0],
      ) as unknown as Record<string, unknown>;
  }
}

/** Formats deterministic math output into ultra-compact TOON (~65% fewer tokens than JSON). */
export function formatMathToon(engine: CeoMathEngineName, result: Record<string, unknown>): string {
  switch (engine) {
    case 'runway': {
      const r = result as unknown as RunwayResult;
      return `#TOAN_DONG_TIEN:ngayChiu=${r.metrics.effectiveRunwayDays}ng|CSI=${r.metrics.csiScore}/100|canhBao=${r.metrics.alertLevel}|viPham=${r.constitutionalViolations.length}`;
    }
    case 'whale_curve': {
      const w = result as unknown as WhaleCurveResult;
      const killers = w.curve.filter((c) => c.tier === 'PROFIT_KILLER_WHALE').length;
      return `#TOAN_CA_VOI:dinhLai=${w.summary.peakCumulativeProfit}tr|laiConLai=${w.summary.netRetainedProfit}tr|biAnMon=${w.summary.profitErodedByKillerWhales}tr|donLoNgam=${killers}`;
    }
    case 'ackerman': {
      const a = result as unknown as AckermanResult;
      const steps = a.steps.map((s) => `B${s.step}:${s.amount}`).join('>');
      return `#TOAN_DAM_PHAN:cheDo=${a.mode}|khoaNoCu=${a.prerequisiteGate.locked ? 1 : 0}|4Nac=${steps}`;
    }
    case 'weitzman': {
      const wz = result as unknown as WeitzmanResult;
      return `#TOAN_THUONG:tong=${wz.result.totalBonus}tr|truocTet70=${wz.result.immediatePayout70Pct}tr|giuSauTet30=${wz.result.postTetEscrow30Pct}tr|thietDoGiauBai=${wz.result.sandbaggingPenaltyIncurred}tr`;
    }
    case 'rcf': {
      const rcf = result as unknown as RcfResult;
      return `#TOAN_CAPEX_P80:duToanGoc=${rcf.forecast.naiveEstimateCost}tr|vonAnToanP80=${rcf.forecast.p80RequiredCapital}tr|thieuHut=${rcf.forecast.capitalShortfallAtP80}tr|thoiGianThuc=${rcf.forecast.realisticScheduleMonths}th`;
    }
    case 'rule_of_five': {
      const rof = result as unknown as RuleOfFiveResult;
      return `#TOAN_5_MAU:trungVi=${rof.sampleMedian}%|khoang=[${rof.medianRange[0]}%,${rof.medianRange[1]}%]|ketLuan=${rof.sampleMedian < 70 ? 'NGHEN_AO' : 'QUA_TAI_THAT'}`;
    }
    case 'valuation_roic': {
      const val = result as unknown as ValuationRoicResult;
      return `#TOAN_ROIC:roic=${val.driverTree.roicPct}%|wacc=${val.driverTree.waccPct}%|laiKinhTe=${val.driverTree.economicProfit}tr|rutVonLuuDong=${val.workingCapitalUnlock.cashUnlocked}tr`;
    }
    case 'forecast_spc': {
      const spc = result as unknown as ForecastSpcResult;
      return `#TOAN_SPC_BAN_HANG:tinHieu=${spc.spc.isTrueSignal ? 'LECH_THAT' : 'NHIEU_BINH_THUONG'}|soCuocGapTuan=${spc.salesActivityReverse.requiredWeeklyVisits}`;
    }
  }
}
