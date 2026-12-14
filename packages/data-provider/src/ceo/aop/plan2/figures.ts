import type { IntakeCompanyProfile, FactEntry, FactKey } from '../intake';
import type { SourceTag, SwitchState } from './types';
import type { SectorProfile } from '../sector';
import type { CompanyResult } from '../graph';
import type { Dossier } from '../dossier';
import type { CompanyT } from '../schema';
import {
  buildCompanyFromIntakeFacts,
  extractStoryReceivableDays,
  INDUSTRY_ESTIMATE_SOURCE,
} from '../intake';
import { headcountOf, historyOf } from '../dossierbridge';
import { sectorForProfile } from '../sector';
import { genericStarter } from '../generic';
import { evaluateCompany } from '../graph';
import { fmtNumber } from '../format';
import { ladderNum } from '../scale';

/** An estimate the owner may correct on the confirmation sheet. */
export type EstimateId =
  | 'directCost'
  | 'fixedCost'
  | 'staff'
  | 'topCustomer'
  | 'receivableDays'
  | 'inventoryDays'
  | 'waste'
  | 'churn';

/**
 * What the owner said or tapped. Money is in billions of dong. `null` means asked and skipped,
 * a missing key means not asked yet.
 */
/** The ends, in tỷ, of a range the owner chose. `high` is null when the range has no top. */
export interface Plan2Range {
  low: number;
  high: number | null;
}

export interface Plan2Owner {
  switches?: Partial<SwitchState>;
  revenue?: number | null;
  cash?: number | null;
  /** Set when `revenue` or `cash` stands for a range the owner tapped; null once they type a figure. */
  fromRange?: { revenue?: Plan2Range | null; cash?: Plan2Range | null };
  /** `{ balance: 0, yearly: 0 }` is the "không vay" tap. */
  loan?: { balance: number; yearly: number } | null;
  target?: number | null;
  /** An empty list is the "không rút" tap. */
  payouts?: { month: number; amount: number }[] | null;
  /** Edits on the sheet: days, percent, people, billions; `directCost` is dong per 100 sold. */
  numbers?: Partial<Record<EstimateId, number>>;
  /** The cash threshold, when the owner changed the proposed one. */
  threshold?: number;
  /** Card number to the person the owner named as its lead. */
  leads?: Record<number, string>;
  /** Card question id (`card-waste`, `card-channel`…) to the owner's answer, typed or tapped. */
  cardAnswers?: Record<string, number | string>;
  openCard?: number;
}

export interface Plan2Input {
  profile: IntakeCompanyProfile;
  /** The intake facts, each with its source. */
  facts: Record<FactKey, FactEntry>;
  /** The engine's company, when there is one already. Without it one is built from the facts. */
  company?: CompanyT;
  /** Website and industry research. */
  dossier?: Dossier;
  owner?: Plan2Owner;
}

export interface Figure {
  value: number | null;
  source: SourceTag;
  note: string;
  /** The range `value` stands for, when the owner chose one. */
  range?: Plan2Range;
}

/** One scenario of the plan year before any change card: quarters and month ends, in billions. */
export interface Baseline {
  revenue: number[];
  gross: number[];
  opex: number[];
  interest: number[];
  depreciation: number[];
  other: number[];
  /** Opening balance then the twelve month ends. */
  cash: number[];
}

export interface Gathered {
  input: Plan2Input;
  owner: Plan2Owner;
  sector: SectorProfile;
  company: CompanyT;
  /** Conservative, base, stretch. */
  results: CompanyResult[];
  baselines: Baseline[];
  year: number;
  revenue: Figure;
  staff: Figure;
  directCost: Figure;
  fixedCost: Figure;
  cash: Figure;
}

export const num = (x: number, digits = 1): string => fmtNumber(x, digits).replace(/^-/, '−');
export const ty = (x: number, digits = 1): string => `${num(x, digits)} tỷ`;
/** Small sums keep two decimals so that a card costing 0,42 tỷ does not read as 0,4. */
export const money = (x: number): string => ty(x, Math.abs(x) < 2 ? 2 : 1);
export const signed = (x: number): string => `${x < 0 ? '−' : '+'}${num(Math.abs(x))}`;
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const low = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
/** "khách" + " mua", but a customer word that already ends in "mua" ("khách mua") is not doubled. */
export const buys = (who: string): string => (/(^|\s)mua$/.test(who) ? who : `${who} mua`);
export const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
export const whole = (x: number): string => fmtNumber(Math.round(x), 0);

const BILLION = 1e9;
const SCENARIOS = ['conservative', 'base', 'stretch'] as const;
const WEB_SOURCE = /https?:|website|trang web|địa chỉ web|công bố|nghiên cứu/i;
/** The demo's pretend website: not something the app really read. */
const SIMULATED = /mô phỏng/i;

function factFigure(entry: FactEntry): Figure | null {
  if (typeof entry.value !== 'number') {
    return null;
  }
  if (entry.source === INDUSTRY_ESTIMATE_SOURCE || SIMULATED.test(entry.source)) {
    return { value: entry.value, source: 'Uoc', note: 'ước theo ngành' };
  }
  const source = WEB_SOURCE.test(entry.source) ? 'Web' : 'Chu';
  return {
    value: entry.value,
    source,
    note: source === 'Web' ? entry.source : 'anh/chị đã cho',
  };
}

/**
 * A stored industry guess was sized for the revenue assumed when it was tapped, which research may
 * have replaced since. The opening receivables and the unit count follow from revenue and the walk's
 * own days, so a guess of either is never read; a fixed-cost guess is read only while it can still
 * pay the salaries.
 */
const isGuess = (entry: FactEntry): boolean => entry.source === INDUSTRY_ESTIMATE_SOURCE;
const unread = (entry: FactEntry): FactEntry => ({ ...entry, value: null });

/** Salaries outside the unit cost, in billions a month. */
const payrollOf = (company: CompanyT): number =>
  sum(
    company.staff
      .filter((dept) => dept.costBucket === 'opex')
      .map((dept) => dept.headcountBase * dept.monthlyCostPerHead),
  ) / BILLION;

const told = (value: number): Figure => ({ value, source: 'Chu', note: 'anh/chị đã sửa' });

/** An amount written the way the range chips write it: no trailing zeros, small sums in triệu. */
export const spoken = (x: number): string =>
  x > 0 && x < 0.5 ? `${ladderNum(x * 1000)} triệu` : `${ladderNum(x)} tỷ`;

export const rangeText = ({ low, high }: Plan2Range): string => {
  if (high === null) {
    return `trên ${spoken(low)}`;
  }
  return low === 0 ? `dưới ${spoken(high)}` : `${spoken(low)} đến ${spoken(high)}`;
};

/** An owner's figure that stands for a chosen range. A figure since moved outside it is exact again. */
function chosen(figure: Figure | null, range: Plan2Range | null | undefined): Figure | null {
  const value = figure?.value;
  const inside =
    range && value != null && value >= range.low && (range.high === null || value <= range.high);
  if (figure?.source !== 'Chu' || !inside) {
    return figure;
  }
  const note = `anh/chị đã chọn khoảng này, app tính bằng ${spoken(value as number)}`;
  return { value: figure.value, source: 'Chon', note, range };
}

function webRevenue(dossier: Dossier | undefined): Figure | null {
  if (!dossier) {
    return null;
  }
  const years = historyOf(dossier)
    .filter((y) => y.revenue != null)
    .sort((a, b) => b.year - a.year);
  const latest = years[0];
  if (!latest) {
    return null;
  }
  const page = latest.prov.source?.title ?? dossier.host;
  return {
    value: (latest.revenue as number) / BILLION,
    source: 'Web',
    note: `${page}, số năm ${latest.year}`,
  };
}

function webStaff(dossier: Dossier | undefined): Figure | null {
  const found = dossier ? headcountOf(dossier) : null;
  if (!found) {
    return null;
  }
  return {
    value: found.amount.value,
    source: 'Web',
    note: found.item.sources?.[0]?.title ?? (dossier as Dossier).host,
  };
}

/** The web address the owner gave, or '' when they told a story instead. */
export function siteOf(sourceInput: string): string {
  const text = sourceInput.trim();
  return /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? text : '';
}

const quarters = (result: CompanyResult, id: string): number[] =>
  [1, 2, 3, 4].map((n) => result.get(`${id}.q${n}`) / BILLION);

function baselineOf(result: CompanyResult): Baseline {
  const cash = [result.get('cash.opening') / BILLION];
  for (let month = 1; month <= 12; month++) {
    cash.push(result.get(`cash.balance.month.${month}`) / BILLION);
  }
  return {
    revenue: quarters(result, 'pl.revenue'),
    gross: quarters(result, 'pl.gross'),
    opex: quarters(result, 'pl.opex'),
    interest: quarters(result, 'pl.interest'),
    depreciation: quarters(result, 'pl.depreciation'),
    other: quarters(result, 'pl.otherIncome'),
    cash,
  };
}

/**
 * The plan year spends the fixed cost on the confirmation sheet. The engine spreads it over its own
 * budget and salary lines, so its total is moved to that figure and the cash walk follows.
 */
function withFixedCost(base: Baseline, month: number, taxRate: number): Baseline {
  const more = month * 12 - sum(base.opex);
  return {
    ...base,
    opex: base.opex.map((v) => v + more / 4),
    cash: base.cash.map((v, m) => v - (more / 12) * m * (1 - taxRate)),
  };
}

export function gather(input: Plan2Input): Gathered {
  const owner = input.owner ?? {};
  const edits = owner.numbers ?? {};
  const { facts, profile, dossier } = input;

  const saidRevenue = owner.revenue != null ? told(owner.revenue) : null;
  /** The range the intake stored on a fact counts until a figure is given on the plan itself. */
  const stated = saidRevenue ? undefined : facts.revenue.range;
  const revenue = chosen(
    saidRevenue ?? webRevenue(dossier) ?? factFigure(facts.revenue),
    owner.fromRange?.revenue ?? stated,
  );
  const staff =
    edits.staff != null ? told(edits.staff) : (webStaff(dossier) ?? factFigure(facts.staff));
  const margin =
    edits.directCost != null ? told(100 - edits.directCost) : factFigure(facts.grossMargin);
  let fixed = edits.fixedCost != null ? told(edits.fixedCost) : factFigure(facts.fixedCost);
  const fromFacts = factFigure(facts.cash);
  const ownCash = fromFacts && fromFacts.source !== 'Uoc' ? fromFacts : null;
  let cash: Figure | null = ownCash;
  if (owner.cash !== undefined) {
    cash = owner.cash === null ? null : told(owner.cash);
  }
  const statedCash = owner.cash === undefined ? facts.cash.range : undefined;
  cash = chosen(cash, owner.fromRange?.cash ?? statedCash);

  const merged = { ...facts };
  for (const key of ['wc', 'volume'] as const) {
    if (isGuess(facts[key])) {
      merged[key] = unread(facts[key]);
    }
  }
  const merge = (key: FactKey, figure: Figure | null) => {
    if (figure) {
      merged[key] = { ...facts[key], value: figure.value, source: figure.note };
    }
  };
  merge('revenue', revenue);
  merge('staff', staff);
  merge('grossMargin', margin);
  merge('fixedCost', fixed);
  merge('cash', cash);

  const base = input.company?.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
  const rebuild =
    !input.company ||
    (saidRevenue !== null &&
      Math.abs((base ?? 0) / BILLION - (saidRevenue.value as number)) >
        (saidRevenue.value as number) * 0.01);
  const companyFrom = (read: Record<FactKey, FactEntry>): CompanyT =>
    rebuild
      ? buildCompanyFromIntakeFacts(
          profile,
          read,
          null,
          (archetype, name) => genericStarter(archetype, { name }),
          input.company,
        )
      : (input.company as CompanyT);
  let company = companyFrom(merged);
  const guessedFixed = edits.fixedCost == null && isGuess(facts.fixedCost) ? fixed?.value : null;
  if (guessedFixed != null && guessedFixed < payrollOf(company)) {
    fixed = null;
    company = companyFrom({ ...merged, fixedCost: unread(facts.fixedCost) });
  }

  const overrides: Record<string, number> = {};
  const override = (id: string, value: number) => {
    if (company.assumptions.some((a) => a.id === id)) {
      overrides[id] = value;
    }
  };
  if (cash?.value != null) {
    override('opening_cash', Math.round(cash.value * BILLION));
  }
  const storyDso = extractStoryReceivableDays(profile);
  if (edits.receivableDays != null) {
    override('dso_days', edits.receivableDays);
  } else if (storyDso != null) {
    override('dso_days', storyDso);
  }
  if (edits.inventoryDays != null) {
    override('dio_days', edits.inventoryDays);
  }
  if (owner.loan) {
    override('debt_balance', Math.round(owner.loan.balance * BILLION));
  }
  const results = SCENARIOS.map((scenarioId) =>
    evaluateCompany(company, { scenarioId, overrides }),
  );
  const engine = results[1];
  const taxRate = company.assumptions.find((a) => a.id === 'tax_rate')?.value ?? 0.2;
  const spent = results.map(baselineOf);
  const baselines = fixed
    ? spent.map((b) => withFixedCost(b, fixed.value as number, taxRate))
    : spent;
  const sector = sectorForProfile(profile);
  const engineRevenue = engine.get('bridge.base') / BILLION;
  const engineStaff = engine.get('staff.headcount');
  const revenueNow = revenue?.value ?? engineRevenue;
  const engineMargin =
    sum(baselines[1].gross) / Math.max(sum(baselines[1].revenue), Number.EPSILON);
  const usual = Math.round(100 - sector.grossMargin);
  const directCost: Figure = margin
    ? { value: 100 - (margin.value as number), source: margin.source, note: margin.note }
    : {
        value: Math.round((1 - engineMargin) * 100),
        source: 'Uoc',
        note: `${low(sector.industry)} thường ${usual - 5} đến ${usual + 5} đồng`,
      };

  return {
    input,
    owner,
    sector,
    company,
    results,
    baselines,
    year: company.fiscalYear,
    revenue: revenue ?? {
      value: engineRevenue,
      source: 'Uoc',
      note: `${whole(engineStaff)} người theo doanh thu mỗi người của ${low(sector.industry)}`,
    },
    staff: staff ?? {
      value: engineStaff,
      source: 'Uoc',
      note: `doanh thu ${ty(revenueNow)} chia mức mỗi người của ${low(sector.industry)}`,
    },
    directCost,
    fixedCost: fixed ?? {
      value: sum(baselines[1].opex) / 12,
      source: 'Uoc',
      note: `${whole(engineStaff)} người theo lương ngành, cộng ${low(sector.budget[0])}`,
    },
    cash: cash ?? { value: null, source: 'Chu', note: 'chưa có số' },
  };
}
