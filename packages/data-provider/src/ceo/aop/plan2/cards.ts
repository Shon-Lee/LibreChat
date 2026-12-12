import type { ChangeCard, Plan2Question, SwitchState } from './types';
import type { Gathered, Plan2Input } from './figures';
import type { Flows, Months, Walk } from './money';
import type { Estimates } from './sheet';
import type { Lever } from './levers';
import { cap, gather, low, money, signed, sum } from './figures';
import { estimatesOf, thresholdOf } from './sheet';
import { cardAsk, withCardRows } from './answers';
import { switchState } from './switches';
import { months, walk } from './money';
import { pickLevers } from './levers';

export interface Priced {
  lever: Lever;
  months: Months;
  /** Revenue added in the plan year, profit before tax it adds, and what it spends. */
  revenue: number;
  contribution: number;
  recurring: number;
  capex: number;
  /** Month the money spent is back; 0 when it is never behind, null when not this year. */
  payback: number | null;
  /** How much the card moves the lowest cash of the year. */
  cashEffect: number;
}

/** Everything the pages are written from. */
export interface Core {
  g: Gathered;
  state: SwitchState;
  e: Estimates;
  cards: Priced[];
  flows: Flows;
  /** Conservative, base, stretch with all cards. */
  walks: Walk[];
  /** The base year without any card. */
  plain: Walk;
  target: number | null;
  /** What the target needs on top of the plain year. */
  gap: number;
  threshold: ReturnType<typeof thresholdOf>;
}

/** Share of the cards' planned effect reached in each scenario. */
const REACH = [0.6, 1, 1.2];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function paybackOf(m: Months, taxRate: number): number | null {
  let total = 0;
  let behind = 0;
  MONTHS.forEach((month, i) => {
    total += (m.gross[i] - m.cost[i]) * (1 - taxRate) - m.capex[i] + m.speed[i];
    if (total < -1e-9) {
      behind = month;
    }
  });
  if (behind === 12) {
    return null;
  }
  return behind === 0 ? 0 : behind + 1;
}

export function coreOf(input: Plan2Input): Core {
  const g = gather({ ...input, owner: withCardRows(input.owner ?? {}) });
  const state = switchState(g);
  const e = estimatesOf(g, state);
  const { owner } = g;
  const taxRate = g.company.assumptions.find((a) => a.id === 'tax_rate')?.value ?? 0.2;
  const flows: Flows = {
    repay: (owner.loan?.yearly ?? 0) / 12,
    payouts: MONTHS.map((m) =>
      sum((owner.payouts ?? []).filter((p) => p.month === m).map((p) => p.amount)),
    ),
    deferred: e.deferred,
    taxRate,
  };
  const plain = walk(g.baselines[1], [], flows);
  const target = owner.target ?? null;
  const gap = target === null ? plain.revenue * 0.1 : Math.max(target - plain.revenue, 0);
  const levers = pickLevers(g, state, e, gap);
  const all = REACH.map((reach) => levers.map((l) => months(l.effect, reach)));
  const walks = all.map((cards, i) => walk(g.baselines[i], cards, flows));

  const cards = levers.map((lever, i) => {
    const m = all[1][i];
    const without = walk(
      g.baselines[1],
      all[1].filter((_, j) => j !== i),
      flows,
    );
    return {
      lever,
      months: m,
      revenue: sum(m.revenue),
      contribution: sum(m.gross) - sum(m.cost) - sum(m.depreciation),
      recurring: sum(m.cost),
      capex: sum(m.capex),
      payback: paybackOf(m, taxRate),
      cashEffect: walks[1].min - without.min,
    };
  });

  return { g, state, e, cards, flows, walks, plain, target, gap, threshold: thresholdOf(g) };
}

const calcOf = (core: Core, card: Priced): string => {
  const { effect, name } = card.lever;
  const cash = core.g.cash.value;
  let cashText = 'tiền thấp nhất trong năm chưa tính được vì chưa có số tiền trong tài khoản';
  if (cash !== null) {
    const above = core.walks[1].min >= core.threshold.value;
    const size = Math.abs(card.cashEffect);
    const move =
      size < 0.005
        ? 'gần như không đổi'
        : `${card.cashEffect < 0 ? 'giảm' : 'tăng'} ${money(size)}`;
    cashText = `tiền thấp nhất trong năm ${move}, cả kế hoạch ${above ? 'vẫn trên' : 'xuống dưới'} ngưỡng`;
  }
  if (effect.speed > 0) {
    return `Tính cho “${name}”: không làm ra lãi mới, thu về sớm ${money(effect.speed)}; ${cashText}.`;
  }
  let back = 'chưa lấy lại đủ tiền trong năm';
  if (card.payback === 0) {
    back = 'tiền thu về luôn đi trước tiền bỏ ra';
  } else if (card.payback !== null) {
    back = `lấy lại tiền bỏ ra từ tháng ${card.payback}`;
  }
  return `Tính cho “${name}”: năm nay góp ${signed(card.contribution)} tỷ lãi, ${back}; ${cashText}.`;
};

const askOf = ({ ask, name }: Lever, answer: string | null): Plan2Question => ({
  id: ask.id,
  short: name,
  question: ask.question,
  why: ask.now
    ? `App đang ước ${ask.now}, đổi số này thì việc “${name}” đổi theo.`
    : `Đổi số này thì việc “${name}” và đường tiền cả năm đổi theo.`,
  example: ask.example,
  chips: ask.chips,
  answer,
  computes: `Tính lại tiền, lãi và đường tiền của việc “${name}”.`,
});

/** What stopping at the mid-year check keeps unspent. */
const stopOf = (card: Priced, who: string): string => {
  const unspent = sum(card.months.cost.slice(6)) + sum(card.months.capex.slice(6));
  const kept =
    unspent < 0.005
      ? `Dừng lúc đó không phải trả thêm đồng nào cho ${who}`
      : `Dừng lúc đó còn giữ lại ${money(unspent)} chưa chi cho ${who}`;
  return `${card.lever.stop}. ${kept}`;
};

export function changeCards(core: Core): ChangeCard[] {
  const { g } = core;
  return core.cards.map((card, i) => {
    const { lever } = card;
    const n = i + 1;
    const named = g.owner.leads?.[n];
    const lead = named ?? lever.role ?? g.sector.roles[lever.dept];
    const waiting = !named && lever.newHire;
    const spent = card.recurring + card.capex;
    const open = g.owner.openCard === n ? cardAsk(g.owner, lever.ask.id) : null;
    const lines = [
      ...lever.effect.costs.map((c) => {
        const when = c.once ? 'trả một lần' : 'trả dần từ';
        return `${c.label}: ${money(c.amount)}, ${when} tháng ${c.from}`;
      }),
      ...lever.effect.capex.map(
        (c) => `${c.label}: ${money(c.amount)}, mua một lần tháng ${c.from}`,
      ),
    ];
    return {
      n,
      name: lever.name,
      lead,
      money: money(spent),
      goal: lever.goal,
      due: '31/12',
      status: waiting
        ? { state: 'wait', label: 'Chờ tên người dẫn' }
        : { state: 'ok', label: 'Đủ 12 ô' },
      detail: {
        why: lever.why,
        weigh: lever.weigh,
        lead: `${cap(lead)} chịu trách nhiệm việc ${low(lever.name)}, báo lại mỗi thứ Hai`,
        money: lines,
        moneyTotal: `Cả năm bỏ ra ${money(spent)} để ${low(lever.name)}`,
        measure: lever.measure,
        milestones: lever.milestones,
        done: lever.done,
        stop: stopOf(card, low(g.sector.customer)),
        dependency: lever.dependency,
        risk: lever.risk,
        calc: calcOf(core, card),
        weekly: lever.weekly,
        ...(open ? { ask: [askOf(lever, open.answer)] } : {}),
      },
    };
  });
}
