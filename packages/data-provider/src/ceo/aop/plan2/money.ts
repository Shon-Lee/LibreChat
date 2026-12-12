import type { Baseline } from './figures';
import { sum } from './figures';

export interface Cost {
  label: string;
  /** Billions over the plan year. */
  amount: number;
  /** First month it is paid. */
  from: number;
  once?: boolean;
}

/** What one change card does to the year, in billions. */
export interface Effect {
  revenue: number;
  /** Gross profit per dong of added revenue. */
  margin: number;
  costs: Cost[];
  capex: Cost[];
  /** Cost the company stops losing; profit without revenue. */
  saving: number;
  /** Money collected sooner by the end of the year; cash without profit. */
  speed: number;
}

export interface Months {
  revenue: number[];
  gross: number[];
  cost: number[];
  capex: number[];
  speed: number[];
  depreciation: number[];
}

export interface Flows {
  /** Loan principal paid each month. */
  repay: number;
  /** Money taken out, by month 1 to 12. */
  payouts: number[];
  /** Customers' money held for work not yet done. */
  deferred: number;
  taxRate: number;
}

export interface Walk {
  quarterRevenue: number[];
  revenue: number;
  gross: number;
  opex: number;
  interest: number;
  depreciation: number;
  profit: number;
  /** Opening then twelve month ends, without customers' money. */
  free: number[];
  min: number;
  minMonth: number;
}

/** Share of a full year's added revenue booked in each quarter while a change ramps up. */
export const RAMP = [0.1, 0.2, 0.3, 0.4];
const LIFE_YEARS = 7;
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const spread = (cost: Cost, month: number): number => {
  if (cost.once) {
    return month === cost.from ? cost.amount : 0;
  }
  return month >= cost.from ? cost.amount / (13 - cost.from) : 0;
};

export function months(effect: Effect, factor: number): Months {
  const ramp = (month: number) => RAMP[Math.floor((month - 1) / 3)] / 3;
  const revenue = MONTHS.map((m) => effect.revenue * factor * ramp(m));
  return {
    revenue,
    gross: MONTHS.map((m, i) => revenue[i] * effect.margin + effect.saving * factor * ramp(m)),
    cost: MONTHS.map((m) => sum(effect.costs.map((c) => spread(c, m)))),
    capex: MONTHS.map((m) => sum(effect.capex.map((c) => spread(c, m)))),
    speed: MONTHS.map((m) => (m >= 4 ? (effect.speed * factor) / 9 : 0)),
    depreciation: MONTHS.map((m) =>
      sum(effect.capex.map((c) => (m >= c.from ? c.amount / (LIFE_YEARS * 12) : 0))),
    ),
  };
}

export function walk(base: Baseline, cards: Months[], flows: Flows): Walk {
  const added = (pick: (c: Months) => number[]) =>
    MONTHS.map((_, i) => sum(cards.map((c) => pick(c)[i])));
  const revenue = added((c) => c.revenue);
  const gross = added((c) => c.gross);
  const cost = added((c) => c.cost);
  const capex = added((c) => c.capex);
  const speed = added((c) => c.speed);
  const depreciation = added((c) => c.depreciation);

  const free = [base.cash[0] - flows.deferred];
  let extra = 0;
  MONTHS.forEach((month, i) => {
    extra += (gross[i] - cost[i]) * (1 - flows.taxRate) - capex[i] + speed[i];
    extra -= flows.repay + flows.payouts[i];
    free.push(base.cash[month] + extra - flows.deferred);
  });

  const quarterRevenue = base.revenue.map(
    (value, q) => value + sum(revenue.slice(q * 3, q * 3 + 3)),
  );
  const totalGross = sum(base.gross) + sum(gross);
  const opex = sum(base.opex) + sum(cost);
  const interest = sum(base.interest);
  const totalDepreciation = sum(base.depreciation) + sum(depreciation);
  const ends = free.slice(1);
  const min = Math.min(...ends);
  return {
    quarterRevenue,
    revenue: sum(quarterRevenue),
    gross: totalGross,
    opex,
    interest,
    depreciation: totalDepreciation,
    profit: totalGross - opex - totalDepreciation - interest + sum(base.other),
    free,
    min,
    minMonth: ends.indexOf(min) + 1,
  };
}
