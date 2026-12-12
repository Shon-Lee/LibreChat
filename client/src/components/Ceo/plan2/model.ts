import { aop } from 'librechat-data-provider';
import type { Plan2Ui } from './state';
import { DOCS, SCEN, fmt, lowerFirst, parseFigure } from './labels';

type Plan2 = aop.plan2.Plan2;
type SourceTag = aop.plan2.SourceTag;
type RowState = aop.plan2.RowState;

/** 0 is conservative, 1 is base, 2 is stretch. */
export type ScenarioColumn = 0 | 1 | 2;

const SCEN_KEYS = ['conservative', 'base', 'stretch'] as const;

export const scenValue = (row: aop.plan2.ScenarioRow, col: ScenarioColumn): string =>
  row[SCEN_KEYS[col]];

export const srcOf = (plan: Plan2, ui: Plan2Ui, i: number): SourceTag =>
  ui.vals[i] != null ? 'Chu' : plan.company.numbers[i].source;

export const valOf = (plan: Plan2, ui: Plan2Ui, i: number): string =>
  ui.vals[i] ?? plan.company.numbers[i].value;

export const flagIdx = (plan: Plan2): number => plan.company.numbers.findIndex((n) => n.flag);

/** Estimated rows the owner has not confirmed yet. */
export const estIdx = (plan: Plan2, ui: Plan2Ui): number[] =>
  plan.company.numbers
    .map((_, i) => i)
    .filter((i) => srcOf(plan, ui, i) === 'Uoc' && !ui.ok.includes(i));

/** Questions the owner put off, once the plan is built. */
export const skipped = (plan: Plan2, ui: Plan2Ui): number[] =>
  ui.step >= 5 ? plan.company.questions.map((_, i) => i).filter((i) => ui.ans[i] === null) : [];

/** Answers the owner typed, counting a typed threshold. */
export const typedN = (ui: Plan2Ui): number =>
  ui.how.filter((h) => h === 'type').length + (ui.thHow === 'type' ? 1 : 0);

export const usesEstimates = (plan: Plan2, ui: Plan2Ui): boolean =>
  estIdx(plan, ui).length > 0 || skipped(plan, ui).length > 0;

const sliderOf = (plan: Plan2, base: 'cashMin' | 'profit'): number =>
  plan.extra.sliders.findIndex((s) => s.effect.base === base);

/** The figure a slider moves, at its current value, or the scenario's own figure. */
function moved(plan: Plan2, ui: Plan2Ui, base: 'cashMin' | 'profit'): number {
  const k = sliderOf(plan, base);
  const row = plan.company.plan.scen[base === 'cashMin' ? 2 : 1];
  if (k < 0) {
    return parseFigure(scenValue(row, ui.scen));
  }
  const slider = plan.extra.sliders[k];
  return aop.plan2.sliderOut(slider, ui.sl[k] ?? slider.value, plan.company.plan, ui.scen).val;
}

export const cashMinNow = (plan: Plan2, ui: Plan2Ui): number => moved(plan, ui, 'cashMin');
export const profitNow = (plan: Plan2, ui: Plan2Ui): number => moved(plan, ui, 'profit');
export const profitMoved = (plan: Plan2, ui: Plan2Ui): boolean => {
  const k = sliderOf(plan, 'profit');
  return k >= 0 && (ui.sl[k] ?? plan.extra.sliders[k].value) !== plan.extra.sliders[k].value;
};

/** The five thresholds; the first is the cash floor and follows the scenario and the sliders. */
/** build() leaves the month-by-month cash empty when the owner has not given the bank balance. */
export const hasCash = (plan: Plan2): boolean => plan.company.plan.cash.free.length > 0;

export function thRows(plan: Plan2, ui: Plan2Ui): aop.plan2.ThresholdRow[] {
  const cash = hasCash(plan);
  return plan.company.plan.thresholds.map((row, i) => {
    if (i !== 0 || !cash) {
      return row;
    }
    const m = cashMinNow(plan, ui);
    const state: RowState = m < plan.extra.threshold ? 'bad' : 'ok';
    return { ...row, current: fmt(m), state };
  });
}

export const thSafe = (plan: Plan2, ui: Plan2Ui): number =>
  thRows(plan, ui).filter((r) => r.state === 'ok').length;

/** Why a document needs the owner's eye, or '' when it does not. */
export function warnReason(plan: Plan2, ui: Plan2Ui, i: number): string {
  if (ui.step < 5) {
    return '';
  }
  if (DOCS[i].id === 'sheet-2' && ui.gap !== 1 && plan.company.plan.fall.target !== null) {
    return 'Đích anh/chị đặt còn phần chưa có thẻ';
  }
  return plan.extra.warn[DOCS[i].id] ?? '';
}

export type Ring = '' | 'ok' | 'warn';
export type DocChip = { tone: 'plain' | 'base' | 'warn'; text: string } | null;

export function docState(plan: Plan2, ui: Plan2Ui, i: number): { ring: Ring; chip: DocChip } {
  if (ui.step < 5) {
    if (i !== 3) {
      return { ring: '', chip: { tone: 'plain', text: 'chưa làm' } };
    }
    if (ui.step === 2) {
      return { ring: '', chip: { tone: 'base', text: 'đang làm' } };
    }
    if (ui.step === 3) {
      return { ring: 'warn', chip: { tone: 'warn', text: 'chờ anh/chị' } };
    }
    return { ring: 'ok', chip: null };
  }
  if (warnReason(plan, ui, i)) {
    return { ring: 'warn', chip: { tone: 'warn', text: 'cần chú ý' } };
  }
  if (usesEstimates(plan, ui) && plan.extra.flagDocs.includes(DOCS[i].id)) {
    return { ring: 'ok', chip: { tone: 'base', text: 'số ước' } };
  }
  return { ring: 'ok', chip: null };
}

export const scenSuffix = (ui: Plan2Ui): string =>
  ui.scen !== 1 ? ` ở kịch bản ${SCEN[ui.scen].toLowerCase()}` : '';

/** Names of what is still estimated, for the "Đang ước" banner. */
export function estimateNames(plan: Plan2, ui: Plan2Ui): string[] {
  const { numbers, questions } = plan.company;
  return [
    ...estIdx(plan, ui).map((i) => lowerFirst(numbers[i].name)),
    ...skipped(plan, ui).map((i) => questions[i].short),
  ];
}

/** Rows counted per source tag, in the order they first appear. */
export function srcCounts(plan: Plan2, ui: Plan2Ui): Array<[SourceTag, number]> {
  const counts = new Map<SourceTag, number>();
  plan.company.numbers.forEach((_, i) => {
    const s = srcOf(plan, ui, i);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  });
  return [...counts.entries()];
}

/** The month the cash is lowest in, 1 to 12. */
export function lowMonth(free: number[]): number {
  let mi = 1;
  for (let i = 1; i < free.length; i++) {
    if (free[i] < free[mi]) {
      mi = i;
    }
  }
  return mi;
}

export const cashLow = (cash: aop.plan2.CashSeries): string => {
  if (cash.free.length < 2) {
    return '';
  }
  const mi = lowMonth(cash.free);
  return `${fmt(cash.free[mi])} tỷ, tháng ${mi}`;
};

/** Splits "Thu từ khách +3,2" into its label and signed figure. */
export function splitBridge(line: string): { label: string; value: string } {
  const m = line.match(/^(.*)\s([+−-]?[\d,]+)$/);
  return m ? { label: m[1], value: m[2] } : { label: line, value: '' };
}

export type ChipAction =
  | { kind: 'gap'; pick: 1 | 2 }
  | { kind: 'fix'; row: number }
  | { kind: 'card'; card: number }
  | { kind: 'doc'; doc: number }
  | { kind: 'note' };

/** What a chat chip does; chips without a screen of their own are noted in the chat. */
export function chipAction(plan: Plan2, text: string): ChipAction {
  const { pick } = plan.extra;
  if (text === pick[0]) {
    return { kind: 'gap', pick: 1 };
  }
  if (text === pick[1]) {
    return { kind: 'gap', pick: 2 };
  }
  if (text === 'Sửa số này') {
    const row = flagIdx(plan);
    return row >= 0 ? { kind: 'fix', row } : { kind: 'doc', doc: 3 };
  }
  if (text === 'Sửa người dẫn') {
    const card = plan.company.plan.cards.find((c) => c.status.state !== 'ok');
    return card ? { kind: 'card', card: card.n } : { kind: 'doc', doc: 7 };
  }
  if (text === 'Xem tháng cao điểm') {
    return { kind: 'doc', doc: 6 };
  }
  if (text.startsWith('Xem tháng') || text === 'Xem bảng tiền') {
    return { kind: 'doc', doc: 9 };
  }
  return { kind: 'note' };
}
