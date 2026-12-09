import { aop } from 'librechat-data-provider';

/** One money unit and number of decimals shared by every cell of a table. */
export type MoneyScale = { unit: 'ty' | 'trieu' | 'dong'; digits: number };

const DIVISOR: Record<MoneyScale['unit'], number> = { ty: 1e9, trieu: 1e6, dong: 1 };

/** Picks the unit from the largest value in the table, so small and large cells read alike. */
export function pickScale(values: number[], digits = 1): MoneyScale {
  const max = values.reduce((m, v) => (Number.isFinite(v) ? Math.max(m, Math.abs(v)) : m), 0);
  const unit: MoneyScale['unit'] = max >= 1e9 ? 'ty' : max >= 1e6 ? 'trieu' : 'dong';
  return { unit, digits: unit === 'dong' ? 0 : digits };
}

/** Size of one displayed step, in đồng (0,1 tỷ for tỷ with one decimal). */
export const stepOf = (scale: MoneyScale): number => DIVISOR[scale.unit] / 10 ** scale.digits;

/** A value rounded to whole displayed steps. */
export const toSteps = (value: number, scale: MoneyScale): number =>
  Math.round(value / stepOf(scale));

/**
 * Largest-remainder rounding: whole steps for each part that add up exactly to `targetSteps`.
 * Only parts that are not zero absorb the rounding, so an empty cell never shows a stray step.
 * The underlying numbers are not touched; this only decides what is printed.
 */
export function apportion(parts: number[], targetSteps: number, stepSize: number): number[] {
  const exact = parts.map((p) => p / stepSize);
  const out = exact.map((x) => Math.round(x));
  let diff = targetSteps - out.reduce((s, x) => s + x, 0);
  if (diff === 0) {
    return out;
  }
  const nonZero = exact.map((x, i) => ({ i, rest: x - out[i] })).filter(({ i }) => parts[i] !== 0);
  const pool = nonZero.length > 0 ? nonZero : exact.map((x, i) => ({ i, rest: x - out[i] }));
  if (pool.length === 0) {
    return out;
  }
  const dir = Math.sign(diff);
  pool.sort((a, b) => (dir > 0 ? b.rest - a.rest : a.rest - b.rest));
  let k = 0;
  while (diff !== 0) {
    out[pool[k % pool.length].i] += dir;
    diff -= dir;
    k++;
  }
  return out;
}

/** Prints whole steps in the table's unit, for example 12 steps of 0,1 tỷ as "1,2 tỷ". */
export function formatSteps(steps: number, scale: MoneyScale, signed = false): string {
  const value = (steps * DIVISOR[scale.unit]) / 10 ** scale.digits;
  return aop.fmtMoney(steps === 0 ? 0 : value, {
    unit: scale.unit,
    digits: scale.digits,
    signed,
  });
}

/** Prints a share counted in tenths of a percent, for example 12 as "1,2%". */
export const formatPctSteps = (tenths: number, signed = false): string =>
  aop.fmtNumber(tenths / 10, 1, signed) + '%';
