import type { EstimateId, Plan2Input, Plan2Owner } from './figures';
import type { NumberRow, Plan2, Plan2Company, Plan2Question } from './types';
import type { Core } from './cards';
import { numberRows, questionsOf, rangeOf, researchOf } from './sheet';
import { notApplicable, switchCards } from './switches';
import { low, num, siteOf, spoken } from './figures';
import { changeCards, coreOf } from './cards';
import { extraOf, planOf } from './pages';
import { targetChipValues } from './read';
import { checkPlan } from './checks';

const ESTIMATES: EstimateId[] = [
  'staff',
  'directCost',
  'fixedCost',
  'receivableDays',
  'inventoryDays',
  'waste',
  'churn',
];

function valueOf(core: Core, id: EstimateId): number {
  const { g, e } = core;
  const values: Record<EstimateId, number> = {
    staff: g.staff.value as number,
    directCost: g.directCost.value as number,
    fixedCost: g.fixedCost.value as number,
    topCustomer: e.topCustomer,
    receivableDays: e.receivableDays.value,
    inventoryDays: e.inventoryDays.value,
    waste: e.waste.value,
    churn: e.churn.value,
  };
  return values[id];
}

/** What the plan would decide differently: the gap, whether a card pays back, or the threshold. */
function changes(base: Core, other: Core): string | null {
  if (Math.abs(other.gap - base.gap) > Math.max(base.gap, base.plain.revenue * 0.01) * 0.1) {
    return 'phần còn thiếu so với đích đổi hơn một phần mười';
  }
  const flipped = base.cards.findIndex(
    (card, i) => other.cards[i] && (card.payback === null) !== (other.cards[i].payback === null),
  );
  if (flipped >= 0) {
    return `việc ở thẻ ${flipped + 1} đổi giữa lấy lại được tiền và chưa lấy lại được`;
  }
  const under = (core: Core) => core.walks[1].min < core.threshold.value;
  if (base.g.cash.value !== null && under(base) !== under(other)) {
    return 'tiền thấp nhất đổi phía so với ngưỡng';
  }
  return null;
}

interface Trial {
  said: string;
  owner: Plan2Owner;
}

/** What else one row could be: the ends of a range the owner chose, or of an industry estimate. */
function trialsOf(input: Plan2Input, core: Core, row: NumberRow): Trial[] {
  const owner = input.owner ?? {};
  const figure = row.id === 'revenue' || row.id === 'cash' ? row.id : null;
  const range = figure ? core.g[figure]?.range : undefined;
  if (figure && range) {
    return [range.low, range.high]
      .filter((end): end is number => end !== null && (end > 0 || figure === 'cash'))
      .map((end) => ({
        said: spoken(end),
        owner: { ...owner, [figure]: end, fromRange: { ...owner.fromRange, [figure]: null } },
      }));
  }
  const id = ESTIMATES.find((e) => e === row.id);
  if (!id || row.source !== 'Uoc') {
    return [];
  }
  return rangeOf(id, valueOf(core, id)).map((end) => {
    const value = Math.round(end * 100) / 100;
    return {
      said: num(value),
      owner: { ...owner, numbers: { ...owner.numbers, [id]: value } },
    };
  });
}

/** A figure that is not exact goes back to the owner only when its likely range changes a decision. */
function flagged(input: Plan2Input, core: Core, rows: NumberRow[]): NumberRow[] {
  return rows.map((row) => {
    for (const { said, owner } of trialsOf(input, core, row)) {
      const why = changes(core, coreOf({ ...input, owner }));
      if (why) {
        return {
          ...row,
          flag: `Nếu ${low(row.name)} thật ra là ${said} thì ${why}. Anh/chị xem kỹ số này.`,
        };
      }
    }
    return row;
  });
}

/** Marks the target answer tapped when it is the figure one of its chips sets, typed otherwise. */
function withTargetHow(
  questions: Plan2Question[],
  target: number | null,
  base: Plan2['extra']['targetBase'],
): Plan2Question[] {
  if (target === null) {
    return questions;
  }
  const tapped = base ? targetChipValues(base).includes(target) : false;
  return questions.map((q) => (q.id === 'target' ? { ...q, how: tapped ? 'tap' : 'type' } : q));
}

const subtitle = (core: Core): string =>
  [core.g.sector.industry, core.g.input.profile.location, `Kế hoạch năm ${core.g.year}`]
    .filter(Boolean)
    .join(' · ');

/** Turns what the engine and the research know about one company into what the screens show. */
export function build(input: Plan2Input): Plan2 {
  const core = coreOf(input);
  const { g, state } = core;
  const numbers = flagged(input, core, numberRows(g, state, core.e));
  const cards = changeCards(core);
  /** A chosen range is still for the owner to firm up, like an industry estimate. */
  const estimates = numbers.filter((n) => n.source === 'Uoc' || n.source === 'Chon').length;
  const extra = extraOf(core, cards, numbers.length);
  const company: Plan2Company = {
    name: g.input.profile.name,
    sub: subtitle(core),
    site: siteOf(g.input.profile.sourceInput),
    research: researchOf(g),
    switchState: state,
    ...switchCards(g, state),
    numbers,
    notApplicable: notApplicable(state),
    questions: withTargetHow(questionsOf(g), core.target, extra.targetBase),
    threshold: core.threshold.row,
    plan: planOf(core, cards, estimates),
  };
  return {
    company,
    extra,
    checks: checkPlan(core, company),
  };
}
