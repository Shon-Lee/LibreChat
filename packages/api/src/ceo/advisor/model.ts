import type {
  CeoRedLine,
  CeoStageBet,
  CeoCompany,
  CeoDutyConflict,
  CeoEarlyWarning,
  CeoFunctionKey,
  CeoIncentiveHazard,
  CeoOperationalFlow,
} from 'librechat-data-provider';
import type { CeoDomainKey } from './domain';
import type { Owner, FlowSeed, WarnSeed } from './flowseeds';
import { DOMAIN_FLOW_SEEDS } from './flowseeds';
import { formatMoney } from './numbers';
import { CEO_HABIT_WEEKS } from '../flows';

export interface OperationalModel {
  redLines: CeoRedLine[];
  strategicBets: CeoStageBet[];
  flows: CeoOperationalFlow[];
  dutyConflicts: CeoDutyConflict[];
  incentiveHazards: CeoIncentiveHazard[];
}

export interface OperationalModelInput {
  domain: CeoDomainKey;
  company: Pick<CeoCompany, 'cashOnHand' | 'monthlyFixedCost'>;
  /** Last year's revenue in VND and the planned revenue for the year. */
  rev0: number;
  revT: number;
  /** Role key that carries each function's work. */
  owner: (slot: Owner) => string;
  /** Plan target ids per function, in plan order, used to link flows to targets. */
  targetIds?: Partial<Record<CeoFunctionKey, string[]>>;
}

const MANUAL_PROOF = /ghi tay|excel|zalo|tin nhan|viet tay|giay|mieng|bang tinh|so ghi/;

const fold = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Which flow most often blocks a function's targets. */
const FUNCTION_FLOW: Record<CeoFunctionKey, number> = {
  sales: 0,
  marketing: 0,
  ops: 1,
  finance: 3,
  people: 3,
};

function statusOf(
  current: number,
  yellow: number,
  red: number,
  direction: 'max' | 'min',
): CeoRedLine['status'] {
  const sign = direction === 'max' ? 1 : -1;
  if (sign * (current - red) > 0) {
    return 'breached';
  }
  return sign * (current - yellow) > 0 ? 'watch' : 'safe';
}

function stepStatus(isGap: boolean, proofUsed: string): 'bad' | 'warn' | 'ok' {
  if (isGap) {
    return 'bad';
  }
  return MANUAL_PROOF.test(fold(proofUsed)) ? 'warn' : 'ok';
}

function buildFlow(
  seed: FlowSeed,
  index: number,
  input: OperationalModelInput,
  linked: string[],
): CeoOperationalFlow {
  const gapId = `g${index + 1}`;
  const leakVnd = roundTo(Math.max(0, input.rev0) * seed.gap.leakPct, 1e6);
  const leakParts: string[] = [];
  if (leakVnd > 0) {
    leakParts.push(`khoảng ${formatMoney(leakVnd)}/năm (tạm ước)`);
  }
  if (seed.gap.hours) {
    leakParts.push(`${seed.gap.hours} giờ công mỗi tuần`);
  }
  const steps = seed.steps.map(([action, actorRole, proofUsed], i) => {
    const order = i + 1;
    const next = seed.steps[i + 1];
    const isGap = order === seed.gap.step;
    const gateHere = seed.gate?.step === order && !isGap;
    return {
      order,
      action,
      actorRole,
      proofUsed,
      ...(next && next[1] !== actorRole ? { handoffTo: next[1] } : {}),
      ...(gateHere && seed.gate ? { hasGate: true, gateLabel: seed.gate.label } : {}),
      ...(isGap && seed.gate?.step === order ? { hasGate: false, gateLabel: seed.gate.label } : {}),
      status: stepStatus(isGap, proofUsed),
    };
  });
  const ownerOf = (slot: Owner) => input.owner(slot);
  return {
    slug: seed.slug,
    title: seed.title,
    summary: seed.summary,
    linkedTargetIds: linked.slice(0, 20),
    healthMetric: {
      label: seed.health[0],
      current: seed.health[1],
      target: seed.health[2],
      source: 'Em tạm ước theo mức thường gặp của ngành; anh/chị sửa thành số thật khi có.',
    },
    steps,
    gaps: [
      {
        id: gapId,
        stepOrder: seed.gap.step,
        type: seed.gap.type,
        title: seed.gap.title,
        moneyOrHoursLeak: leakParts.length
          ? `Mất ${leakParts.join(' và ')}`
          : 'Chưa ước được mức mất',
        severity: seed.gap.leakPct >= 0.025 ? 'high' : 'medium',
      },
    ],
    patches: [
      {
        id: `p${index + 1}w`,
        gapId,
        stepOrder: seed.gap.step,
        speed: 'this_week',
        before: seed.weekFix.before,
        after: seed.weekFix.after,
        ownerRole: ownerOf(seed.weekFix.owner),
        weeklyTaskTitle: seed.weekFix.task,
        habitWeeksCompleted: 0,
        habitWeeksRequired: CEO_HABIT_WEEKS,
        hoursSavedPerWeek: seed.gap.hours ?? 0,
        status: 'proposed',
      },
      {
        id: `p${index + 1}y`,
        gapId,
        stepOrder: seed.gap.step,
        speed: 'this_year',
        before: seed.yearFix.before,
        after: seed.yearFix.after,
        ownerRole: ownerOf(seed.yearFix.owner),
        habitWeeksCompleted: 0,
        habitWeeksRequired: 0,
        hoursSavedPerWeek: 0,
        status: 'proposed',
      },
    ],
    incidents: [],
  };
}

/** Red lines, staged bets, the four backbone flows, duty conflicts and incentive hazards for a domain. */
export function buildOperationalModel(input: OperationalModelInput): OperationalModel {
  const seed = DOMAIN_FLOW_SEEDS[input.domain];
  const { company } = input;

  const flowLinks = new Map<number, string[]>();
  for (const [fn, ids] of Object.entries(input.targetIds ?? {}) as [CeoFunctionKey, string[]][]) {
    const idx = FUNCTION_FLOW[fn];
    flowLinks.set(idx, [...(flowLinks.get(idx) ?? []), ...ids]);
  }
  const flows = seed.flows.map((flow, index) =>
    buildFlow(flow, index, input, flowLinks.get(index) ?? []),
  );

  const redLines: CeoRedLine[] = [];
  if (company.monthlyFixedCost > 0 && company.cashOnHand > 0) {
    const months = Math.round((company.cashOnHand / company.monthlyFixedCost) * 10) / 10;
    redLines.push({
      id: 'cash-floor',
      label: 'Tiền mặt tối thiểu',
      metric: 'Số tháng chi phí cố định có sẵn tiền',
      unit: 'tháng',
      current: months,
      yellowThreshold: 3,
      redLimit: 2,
      direction: 'min',
      autoRule:
        'Dưới 2 tháng thì dừng mọi khoản chi ngoài lương và vật tư thiết yếu, họp chủ trong 48 giờ.',
      status: statusOf(months, 3, 2, 'min'),
      source: `Tính từ tiền mặt ${formatMoney(company.cashOnHand)} chia chi phí cố định ${formatMoney(company.monthlyFixedCost)}/tháng.`,
    });
  }
  redLines.push({
    id: 'top-customer',
    label: 'Một khách không quá lớn',
    metric: 'Khách lớn nhất trong doanh thu',
    unit: '%',
    current: seed.topCustomerPct,
    yellowThreshold: 30,
    redLimit: 40,
    direction: 'max',
    autoRule:
      'Trên 40% thì ngừng nhận thêm phần của khách này và chào thêm ít nhất 3 khách mới trong tháng.',
    status: statusOf(seed.topCustomerPct, 30, 40, 'max'),
    source: 'Em tạm ước theo mức thường gặp của ngành; anh/chị cho biết số thật để em cập nhật.',
  });

  const strategicBets: CeoStageBet[] = seed.bets.map((bet, index) => {
    const raw = Math.max(0, input.rev0) * bet.capShare;
    const cap = company.cashOnHand > 0 ? Math.min(raw, company.cashOnHand * 0.3) : raw;
    return {
      id: `bet-${index + 1}`,
      title: bet.title,
      assumption: bet.assumption,
      stage1Title: bet.stage1,
      stage1CapVnd: Math.max(1e6, roundTo(cap, 1e6)),
      gateQuestion: bet.gate,
      scaleTrigger: bet.scale,
      stage2Title: bet.stage2,
      killTrigger: bet.kill,
      status: 'testing',
    };
  });

  const dutyConflicts: CeoDutyConflict[] = seed.duties.map((duty, index) => ({
    id: `d${index + 1}`,
    roleKey: input.owner(duty.owner),
    flowSlug: flows[Math.min(flows.length, Math.max(1, duty.flow)) - 1].slug,
    stepA: duty.stepA,
    stepB: duty.stepB,
    riskNote: duty.risk,
    compensatingRule: duty.rule,
    resolved: false,
  }));

  const incentiveHazards: CeoIncentiveHazard[] = [
    {
      id: 'h1',
      roleKey: input.owner(seed.hazard.owner),
      currentRule: seed.hazard.rule,
      hazardNote: seed.hazard.hazard,
      safeFormula: seed.hazard.formula,
      applied: false,
    },
  ];

  return { redLines, strategicBets, flows, dutyConflicts, incentiveHazards };
}

const GENERIC_WARN: Record<'marketing' | 'people', WarnSeed> = {
  marketing: {
    indicator: 'Số khách mới hỏi trong tuần',
    yellow: 'Dưới mức tuần trước 20%',
    red: 'Dưới mức tuần trước 40%',
    action: 'Gọi lại 10 khách cũ và nhờ 3 khách quen giới thiệu trong tuần.',
  },
  people: {
    indicator: 'Số người giỏi báo xin nghỉ',
    yellow: '1 người',
    red: '2 người trong 30 ngày',
    action: 'Chủ nói chuyện riêng với từng người trong 3 ngày và chia lại việc trong tổ.',
  },
};

/** Early warning and blocking flow for each function's lead target. */
export function earlyWarningFor(
  domain: CeoDomainKey,
  fn: CeoFunctionKey,
): { earlyWarning: CeoEarlyWarning; blockingFlowSlug: string } {
  const seed = DOMAIN_FLOW_SEEDS[domain];
  const slug = seed.flows[FUNCTION_FLOW[fn]].slug;
  const warn: WarnSeed =
    fn === 'sales' || fn === 'ops' || fn === 'finance' ? seed.warn[fn] : GENERIC_WARN[fn];
  return {
    blockingFlowSlug: slug,
    earlyWarning: {
      indicator: warn.indicator,
      yellowThreshold: warn.yellow,
      redThreshold: warn.red,
      precommittedAction: warn.action,
      status: 'ok',
    },
  };
}
