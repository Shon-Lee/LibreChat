import { evaluateCompany } from './graph';
import type { CompanyT } from './schema';
import type { EvalOpts } from './graph';

export interface GoalSeekInput {
  /** Nút kết quả cần chạm mục tiêu. */
  nodeId: string;
  target: number;
  /** Giả định được điều chỉnh. */
  variable: string;
  lo?: number;
  hi?: number;
  opts?: EvalOpts;
  /** Sai số tuyệt đối chấp nhận được trên nút kết quả. */
  tolerance?: number;
  maxIterations?: number;
}

export interface GoalSeekValue {
  variable: string;
  value: number;
  achieved: number;
  iterations: number;
}

export type GoalSeekCode = 'unknown_variable' | 'unknown_node' | 'not_bracketed';
export type GoalSeekResult =
  | { ok: true; value: GoalSeekValue }
  | { ok: false; error: { code: GoalSeekCode; message?: string } };

const withVariable = (opts: EvalOpts | undefined, variable: string, x: number): EvalOpts => ({
  ...(opts ?? {}),
  overrides: { ...(opts?.overrides ?? {}), [variable]: x },
});

/** Chiều xuôi: đặt giả định, đọc kết quả. */
export function goalForward(company: CompanyT, variable: string, x: number, nodeId: string, opts?: EvalOpts): number {
  return evaluateCompany(company, withVariable(opts, variable, x)).get(nodeId);
}

/** Chiều ngược: tìm giá trị giả định để nút chạm mục tiêu, bằng chia đôi. */
export function goalSeek(company: CompanyT, input: GoalSeekInput): GoalSeekResult {
  const assumption = company.assumptions.find((a) => a.id === input.variable);
  if (!assumption) {
    return { ok: false, error: { code: 'unknown_variable', message: input.variable } };
  }
  const probe = evaluateCompany(company, input.opts ?? {});
  if (!probe.has(input.nodeId)) {
    return { ok: false, error: { code: 'unknown_node', message: input.nodeId } };
  }
  let lo = input.lo ?? assumption.min;
  let hi = input.hi ?? assumption.max;
  const tol = input.tolerance ?? 1;
  const maxIter = input.maxIterations ?? 60;
  const f = (x: number): number => goalForward(company, input.variable, x, input.nodeId, input.opts) - input.target;
  let fLo = f(lo);
  const fHi = f(hi);
  const done = (value: number, achieved: number, iterations: number): GoalSeekResult => ({
    ok: true,
    value: { variable: input.variable, value, achieved, iterations },
  });
  if (Math.abs(fLo) <= tol) {
    return done(lo, fLo + input.target, 0);
  }
  if (Math.abs(fHi) <= tol) {
    return done(hi, fHi + input.target, 0);
  }
  if (fLo * fHi > 0) {
    return { ok: false, error: { code: 'not_bracketed', message: `${input.variable} trong [${lo}, ${hi}]` } };
  }
  let mid = lo;
  let fMid = fLo;
  for (let i = 1; i <= maxIter; i++) {
    mid = (lo + hi) / 2;
    fMid = f(mid);
    if (Math.abs(fMid) <= tol || hi - lo < 1e-12) {
      return done(mid, fMid + input.target, i);
    }
    if (fLo * fMid < 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return done(mid, fMid + input.target, maxIter);
}
