import type { Plan2Plan, Slider } from './types';
import { fmtNumber } from '../format';

/** 0 is conservative, 1 is base, 2 is stretch: the columns of `plan.scen`. */
export type ScenarioColumn = 0 | 1 | 2;

export interface SliderResult {
  label: string;
  val: number;
  /** The figure alone. */
  txt0: string;
  /** The figure with the warning, when it is past its limit. */
  txt: string;
  bad: boolean;
}

const COLUMNS = ['conservative', 'base', 'stretch'] as const;
/** Rows of `plan.scen`: revenue, profit before tax, lowest cash. */
const SCEN_ROW = { profit: 1, cashMin: 2 } as const;

const parseFigure = (s: string) => parseFloat(s.replace('−', '-').replace(',', '.'));

export function sliderOut(
  slider: Slider,
  value: number,
  plan: Plan2Plan,
  column: ScenarioColumn,
): SliderResult {
  const { effect } = slider;
  const start =
    typeof effect.base === 'number'
      ? effect.base
      : parseFigure(plan.scen[SCEN_ROW[effect.base]][COLUMNS[column]]);
  const val = start + (value - effect.at) * effect.perUnit;
  const bad =
    (effect.badBelow != null && val < effect.badBelow) ||
    (effect.badAbove != null && val > effect.badAbove);
  const txt0 = `${fmtNumber(val, 1)} tỷ`;
  const txt = bad && effect.badNote ? `${txt0}${effect.badNote}` : txt0;
  return { label: effect.label, val, txt0, txt, bad };
}
