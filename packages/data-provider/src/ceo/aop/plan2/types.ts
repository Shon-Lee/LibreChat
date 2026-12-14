/**
 * The shape the AOP version 2 screens render. It mirrors the approved prototype
 * (`so-dieu-hanh-aop-v3.html`): `CO[x]` becomes `Plan2.company`, `EX[x]` becomes `Plan2.extra`.
 *
 * prototype key               -> type field
 * CO.x.name, sub, site        -> company.name, sub, site
 * research.found[i]           -> research.found[i].{text, source, page}
 * research.steps[i]           -> research.steps[i].{name, note, state}; "" state -> 'todo'
 * switches[i].q, opts, pick   -> switches[i].question, options, pick
 * switches[i].multi           -> switches[i].parts[].{who, options, pick}
 * auto[i]                     -> auto[i].{name, value, source, question}
 * nums[i].k, v, note, src     -> numbers[i].name, value, note, source
 * na[i]                       -> notApplicable[i].{name, reason, switch}
 * qs[i].t, ex, ans, calc, tap -> questions[i].question, example, answer, computes, tapOnly
 * QSHORT[x][i]                -> questions[i].short
 * threshold.v                 -> company.threshold.value
 * (not in the prototype)      -> company.switchState, ids on switches, numbers and questions
 *
 * plan.kpis[i]                -> plan.kpis[i].{label, value, sub, source}
 * plan.gap.t, b, alts         -> plan.gap.title, body, alternatives
 * plan.est                    -> plan.estimateCount
 * plan.basis[i], assume[i]    -> {text, source}
 * plan.fall.steps[i]          -> {label, value, total}
 * plan.keep[i]                -> {dept, what, now, source, target}
 * plan.cards[i].st, f         -> status, detail
 * detail.moneyT, ms, dep,week -> moneyTotal, milestones[].{date, output, done, gate}, dependency, weekly
 * plan.cap.rows[i]            -> {label, value}
 * plan.people, peopleTot      -> {dept, now, next, reason}
 * plan.budget, budgetTot      -> {item, recurring, capex}
 * plan.pl, plTot              -> {name, now, next}
 * plan.cash.th                -> plan.cash.threshold
 * plan.th                     -> plan.thresholds[].{name, limit, current, state, why}
 * plan.scen[i]                -> plan.scen[].{name, conservative, base, stretch}
 * plan.riskT                  -> plan.riskTable[].{risk, loss, block, watch}
 * plan.cal[i]                 -> plan.cal[].{month, text, big}
 * plan.meet.m, ask            -> meet.month, asks; rows -> {label, plan, actual, state, stateLabel}
 * plan.chat[CHATKEY[doc]]     -> plan.chat[ArtifactId]
 *
 * EX.th, leak, picked2        -> extra.threshold, leakCard, pickedKeep
 * EX.market[i]                -> {label, value, note, source}
 * EX.flagDocs, warn           -> by ArtifactId instead of document index
 * EX.sliders[i].k, v          -> label, value; the `out` function is `effect` plus `sliderOut()`
 *
 * Document index in the prototype's DOCS -> ArtifactId: 0..10 are today, growth, leaks,
 * data-chat, sheet-1 .. sheet-7, in that order.
 */
import type { ArtifactId } from '../intake';

export type SourceTag = 'Web' | 'Uoc' | 'Chu' | 'Tinh' | 'Chon';
export type RowState = 'ok' | 'wait' | 'bad';
export type SwitchId = 'stock' | 'payment' | 'limit' | 'revenue' | 'season' | 'inputPrice';

/** Option codes, in the order the option labels are shown. */
export const STOCK_LEVELS = ['none', 'some', 'much'] as const;
export const PAYMENT_MODES = ['now', 'later', 'prepaid', 'milestone'] as const;
export const LIMIT_KINDS = ['machine', 'people', 'space', 'crew', 'fleet', 'cash'] as const;
export const REVENUE_KINDS = ['repeat', 'contract', 'recurring'] as const;

export interface SwitchState {
  stock: (typeof STOCK_LEVELS)[number];
  payment: (typeof PAYMENT_MODES)[number][];
  limit: (typeof LIMIT_KINDS)[number];
  revenue: (typeof REVENUE_KINDS)[number];
  season: boolean;
  inputPrice: boolean;
}

export interface SourcedText {
  text: string;
  source: SourceTag;
}

export interface ResearchStep {
  name: string;
  note: string;
  state: 'done' | 'run' | 'todo';
}

export interface ResearchFound extends SourcedText {
  page: string;
}

export interface Research {
  steps: ResearchStep[];
  reading: string[];
  found: ResearchFound[];
}

export interface SwitchPart {
  who: string;
  options: string[];
  pick: number;
}

/** A switch the owner confirms: either one `pick`, or one per customer group in `parts`. */
export interface SwitchCard {
  id: SwitchId;
  name: string;
  question: string;
  options?: string[];
  pick?: number;
  parts?: SwitchPart[];
  why: string;
  source: SourceTag;
}

/** A switch the app is sure of; shown, not asked. */
export interface SwitchAuto {
  id: SwitchId;
  name: string;
  value: string;
  source: SourceTag;
  question: string;
}

export interface NumberRow {
  id: string;
  name: string;
  value: string;
  note: string;
  source: SourceTag;
  /** Why this estimate is worth the owner's eye: it changes a decision. */
  flag?: string;
}

/**
 * One row of `confirmRows(plan)`, the confirm list: the `Uoc` rows plus the flagged `Chon` ranges.
 * A range that could not move the gap by more than a tenth, flip a card's payback or put the cash on
 * the other side of the threshold is left out.
 */
export interface ConfirmRow {
  /** The `NumberRow.id` it stands for. */
  id: string;
  label: string;
  /** The row's current text, as the sheet shows it. */
  text: string;
  /**
   * What `readAnswer` takes to ask the row again: `revenue` or `cash` (worded in
   * `Plan2Company.questions`), or a card question such as `card-waste`. Null when nothing re-asks
   * the row and it is only corrected on the sheet.
   */
  questionId: string | null;
}

export interface NotApplicableRow {
  name: string;
  reason: string;
  switch: SwitchId;
}

export interface Plan2Question {
  id: string;
  short: string;
  question: string;
  why: string;
  example: string;
  chips: string[];
  /** The figure in tỷ behind each chip, in order; null for the chip that asks the app to estimate. */
  values?: (number | null)[];
  answer: string | null;
  computes: string;
  tapOnly?: boolean;
  /** How the owner gave `answer`: a chip tapped or text typed; absent while it is not answered. */
  how?: AnswerHow;
}

export type AnswerHow = 'tap' | 'type';

export interface Plan2Threshold {
  value: string;
  why: string;
  /** Set when the value is not the app's own proposal. */
  source?: SourceTag;
  /** How the owner gave the value; absent while it is still the app's proposal nobody accepted. */
  how?: AnswerHow;
}

export interface Kpi {
  label: string;
  value: string;
  sub: string;
  source: SourceTag;
}

export interface Gap {
  title: string;
  body: string;
  alternatives: string[];
}

export interface Fall {
  min: number;
  max: number;
  unit: string;
  /** The revenue target the owner set; null while they have not set one. */
  target: number | null;
  steps: { label: string; value: number; total?: boolean }[];
}

export interface KeepRow {
  dept: string;
  what: string;
  now: string;
  source: SourceTag;
  target: string;
}

export interface Milestone {
  date: string;
  output: string;
  done: string;
  /** A go or stop decision is taken at this milestone. */
  gate?: boolean;
}

export interface CardDetail {
  why: string;
  weigh: string[];
  lead: string;
  money: string[];
  moneyTotal: string;
  measure: string[];
  milestones: Milestone[];
  done: string;
  stop: string;
  dependency: string;
  risk: string;
  calc: string;
  weekly: string[];
  /** Asked only when the owner opens this card. */
  ask?: Plan2Question[];
}

export interface ChangeCard {
  n: number;
  name: string;
  lead: string;
  money: string;
  goal: string;
  due: string;
  status: { state: RowState; label: string };
  detail: CardDetail;
}

export interface DeptPage {
  name: string;
  goal: string;
  lead: string;
  help: string;
  keep: string[];
  people: string;
  cost: string;
  week: string[];
}

export interface Capacity {
  /** 'q' is quarters of output, 'm' is months of hours used. */
  kind: 'q' | 'm';
  /** Unit appended after each bar value (e.g. ' t' or '%'). Defaults by kind when omitted. */
  unit?: string;
  limit: number;
  limitLabel: string;
  rows: { label: string; value: number }[];
  max: number;
  band?: [number, number];
}

export interface PeopleRow {
  dept: string;
  now: string;
  next: string;
  reason: string;
}

export interface BudgetRow {
  item: string;
  recurring: string;
  capex: string;
}

export interface ProfitRow {
  name: string;
  now: string;
  next: string;
}

export interface CashSeries {
  /** Opening balance then twelve month ends, in billions. */
  free: number[];
  /** The bank balance, when part of it is customers' money and `free` leaves that out. */
  acct?: number[];
  threshold: number;
  max: number;
  thLabel: string;
}

export interface ThresholdRow {
  name: string;
  limit: string;
  current: string;
  state: RowState;
  why: string;
}

export interface ScenarioRow {
  name: string;
  conservative: string;
  base: string;
  stretch: string;
}

export interface RiskRow {
  risk: string;
  loss: string;
  block: string;
  watch: string;
}

export interface CalendarMonth {
  month: string;
  text: string;
  big?: boolean;
}

export interface MeetingPage {
  month: string;
  rows: { label: string; plan: string; actual: string; state: RowState; stateLabel: string }[];
  asks: string[];
}

export interface ChatLine {
  text: string;
  chips: string[];
}

export interface Plan2Plan {
  kpis: Kpi[];
  gap: Gap;
  fromTo: string;
  cardCap: string;
  risks: string[];
  rhythm: string;
  estimateCount: number;
  basis: SourcedText[];
  basisOk: boolean;
  chanHead: string[];
  chan: string[][];
  chanTot: string[];
  chanNote: string;
  bridgeHead: string[];
  bridge: string[][];
  bridgeTot: string[];
  fall: Fall;
  bridgeSrc: string[];
  keep: KeepRow[];
  cards: ChangeCard[];
  dept: DeptPage;
  capTitle: string;
  capUnit: string;
  cap: Capacity;
  capNote: string;
  people: PeopleRow[];
  peopleTot: PeopleRow;
  budget: BudgetRow[];
  budgetTot: BudgetRow;
  pl: ProfitRow[];
  plTot: ProfitRow;
  cashTitle: string;
  cash: CashSeries;
  cashBridge: string[];
  thresholds: ThresholdRow[];
  scen: ScenarioRow[];
  scenBad: number;
  scenHow: string[];
  plays: string[];
  riskTable: RiskRow[];
  riskNote?: string;
  cal: CalendarMonth[];
  meet: MeetingPage;
  assume: SourcedText[];
  pending: string[];
  chat: Partial<Record<ArtifactId, ChatLine[]>>;
}

export interface Plan2Company {
  name: string;
  sub: string;
  site: string;
  research: Research;
  switchState: SwitchState;
  switches: SwitchCard[];
  auto: SwitchAuto[];
  numbers: NumberRow[];
  notApplicable: NotApplicableRow[];
  questions: Plan2Question[];
  threshold: Plan2Threshold;
  plan: Plan2Plan;
}

/** How one slider moves one figure: `start + (value - at) * perUnit`. */
export interface SliderEffect {
  label: string;
  /** A figure of the chosen scenario, or a fixed number. */
  base: 'cashMin' | 'profit' | number;
  at: number;
  perUnit: number;
  badBelow?: number;
  badAbove?: number;
  badNote?: string;
}

export interface Slider {
  label: string;
  min: number;
  max: number;
  value: number;
  unit: string;
  upGood: boolean;
  effect: SliderEffect;
}

export interface MarketRow {
  label: string;
  value: string;
  note: string;
  source: SourceTag;
}

export interface Plan2Extra {
  threshold: number;
  leakCard: number;
  bars: number[];
  have: string;
  time: string;
  done: string;
  pick: string[];
  picked: string;
  pickedKeep: string;
  flagDocs: ArtifactId[];
  warn: Partial<Record<ArtifactId, string>>;
  market: MarketRow[];
  sliders: Slider[];
  /** What a typed target is measured against: this year's revenue and next year's at today's pace. */
  targetBase?: { revenue: number; market: number };
}

export interface Plan2Check {
  /** The number of the check in section 7 of the framework, 1 to 9. */
  id: number;
  message: string;
}

export interface Plan2 {
  company: Plan2Company;
  extra: Plan2Extra;
  /** `draft` is true when a check failed; `failures` says why. */
  checks: { draft: boolean; failures: Plan2Check[] };
}
