import { atom } from 'jotai';
import { aop } from 'librechat-data-provider';
import type { ScenarioColumn } from './model';

/**
 * Where the owner is in the plan flow: 2 the site is being read, 3 the confirmation sheet,
 * 4 the questions only the owner can answer, 5 the plan with its 11 documents.
 */
export type Plan2Step = 2 | 3 | 4 | 5;
export type AnswerHow = 'tap' | 'type' | 'skip';
export type DiffTone = 'good' | 'bad' | '';
export type Pane = 'chat' | 'doc';

export interface DiffChip {
  label: string;
  from: string;
  to: string;
  tone: DiffTone;
}

export interface ChatExtra {
  who: 'me' | 'qs';
  text: string;
}

/** Everything the owner has done on screen; the plan itself stays as it came. */
export interface Plan2Ui {
  step: Plan2Step;
  /** Index into `DOCS`. */
  doc: number;
  /** The open change card on the calendar document, 0 for the list. */
  card: number;
  /** The calendar document's sub-tab. */
  sub: number;
  scen: ScenarioColumn;
  pane: Pane;
  drawer: boolean;
  /** Number rows the owner confirmed, by index. */
  ok: number[];
  /** Number rows the owner rewrote, by index. */
  vals: Record<number, string>;
  /** Switch picks the owner changed: `si` or `si-ri` to the option index. */
  sw: Record<string, number>;
  /** How the sheet was left: confirmed as a whole or put off. */
  sheet: 'all' | 'later';
  q: number;
  ans: Array<string | null>;
  /** How each question was answered; null while it is not. */
  how: Array<AnswerHow | null>;
  thEdit: boolean;
  thVal: string | null;
  /** How the cash threshold was given; null while it is still the app's proposal. */
  thHow: AnswerHow | null;
  edit: number | null;
  hl: number | null;
  /** The target the owner chose: 0 not yet, 1 the proposed target, 2 kept their own. */
  gap: 0 | 1 | 2;
  diff: DiffChip[] | null;
  sl: Record<number, number>;
  extra: Record<number, ChatExtra[]>;
  built: boolean;
}

export const initialUi = (step: Plan2Step = 2): Plan2Ui => ({
  step,
  doc: step >= 5 ? 0 : 3,
  card: 0,
  sub: 0,
  scen: 1,
  pane: step >= 5 ? 'doc' : 'chat',
  drawer: false,
  ok: [],
  vals: {},
  sw: {},
  sheet: 'all',
  q: 0,
  ans: [],
  how: [],
  thEdit: false,
  thVal: null,
  thHow: null,
  edit: null,
  hl: null,
  gap: 0,
  diff: null,
  sl: {},
  extra: {},
  built: false,
});

/**
 * The state a finished plan opens in: every row confirmed but the one that can change the plan,
 * every question answered the way the plan was built, tapped or typed as the plan records it.
 */
export function finishedUi(plan: aop.plan2.Plan2): Plan2Ui {
  const { numbers, questions, threshold } = plan.company;
  const flag = numbers.findIndex((n) => n.flag);
  return {
    ...initialUi(5),
    ok: numbers.map((_, i) => i).filter((i) => i !== flag),
    ans: questions.map((q) => q.answer),
    how: questions.map((q) => (q.answer === null ? null : (q.how ?? null))),
    thHow: threshold.how ?? null,
    built: true,
  };
}

/**
 * The state a real company opens in: no industry estimate is pre-marked confirmed until the owner
 * confirms or edits it; answers mirror what the owner has already given.
 */
export function realUi(plan: aop.plan2.Plan2): Plan2Ui {
  const { questions, threshold } = plan.company;
  return {
    ...initialUi(5),
    ok: [],
    ans: questions.map((q) => q.answer),
    how: questions.map((q) => (q.answer === null ? null : (q.how ?? null))),
    thHow: threshold.how ?? null,
    built: true,
  };
}

export type SampleKey = 'a' | 'b';

export const SAMPLES: Record<SampleKey, aop.plan2.Plan2> = {
  a: aop.plan2.SAMPLE_A,
  b: aop.plan2.SAMPLE_B,
};

/** The sample site typed or picked on the Start screen, when it is one of the two samples. */
export function sampleOfSite(text: string): SampleKey | null {
  const t = text.trim().toLowerCase().replace(/\/+$/, '');
  if (!t) {
    return null;
  }
  for (const key of ['a', 'b'] as const) {
    const site = SAMPLES[key].company.site.toLowerCase();
    if (
      t === site ||
      t.endsWith(`//${site}`) ||
      t.endsWith(`//www.${site}`) ||
      t === `www.${site}`
    ) {
      return key;
    }
  }
  return null;
}

export interface SampleFlow {
  key: SampleKey;
  ui: Plan2Ui;
}

/** The sample the owner is trying, with its screen state; null outside the sample flow. */
export const sampleFlowAtom = atom<SampleFlow | null>(null);
