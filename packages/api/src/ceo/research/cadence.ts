import type { aop } from 'librechat-data-provider';
import { periodWords } from './period';

type ElementId = aop.ElementId;

/** Chuỗi vĩ mô: mỗi số ra theo nhịp riêng nên "mới nhất" tính theo nhịp (phép kiểm `latest`). */
export const MACRO_SERIES: readonly ElementId[] = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];

export type Cadence = 'month' | 'quarter' | 'year';

/** Số ngày một chuỗi tháng và một chuỗi quý được cũ; chuỗi năm được 15 tháng. */
export const MONTH_DAYS = 45;
export const QUARTER_DAYS = 100;
export const YEAR_MONTHS = 15;

/** Nhịp mặc định của yếu tố khi dòng không có số nào mang kỳ: GDP ra theo quý, các chuỗi còn lại theo tháng. */
const DEFAULT_CADENCE: Readonly<Partial<Record<ElementId, Cadence>>> = { A1: 'quarter' };

const DAY = 86_400_000;

interface Point {
  cadence: Cadence;
  /** Ngày cuối kỳ. */
  end: number;
  label: string;
}

function pointOf(period: string): Point | undefined {
  const text = period.trim();
  const q = /^Q([1-4])\/(\d{4})$/i.exec(text);
  if (q) return { cadence: 'quarter', end: Date.UTC(Number(q[2]), Number(q[1]) * 3, 0), label: text };
  const day = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (day) return { cadence: 'month', end: Date.UTC(Number(day[3]), Number(day[2]) - 1, Number(day[1])), label: text };
  const m = /^(\d{1,2})\/(\d{4})$/.exec(text);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return { cadence: 'month', end: Date.UTC(Number(m[2]), Number(m[1]), 0), label: text };
  const y = /^(\d{4})$/.exec(text);
  return y ? { cadence: 'year', end: Date.UTC(Number(y[1]), 11, 31), label: text } : undefined;
}

/** `asOf` ("2026-09-28", "2026-09", "2026") thành điểm của nhịp mặc định; không đọc được thì undefined. */
function pointOfAsOf(asOf: string | undefined, id: ElementId): Point | undefined {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(asOf ?? '');
  if (!m) return undefined;
  const cadence = DEFAULT_CADENCE[id] ?? 'month';
  const end = m[2] === undefined ? Date.UTC(Number(m[1]), 11, 31) : m[3] === undefined ? Date.UTC(Number(m[1]), Number(m[2]), 0) : Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return { cadence, end, label: asOf as string };
}

const FINENESS: Readonly<Record<Cadence, number>> = { month: 0, quarter: 1, year: 2 };

/** Mốc muộn nhất mà kỳ cuối của một chuỗi theo nhịp `cadence` còn được coi là mới tại `now`. */
export function newestAllowed(cadence: Cadence, now: Date): number {
  if (cadence === 'month') return now.getTime() - MONTH_DAYS * DAY;
  if (cadence === 'quarter') return now.getTime() - QUARTER_DAYS * DAY;
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - YEAR_MONTHS);
  return d.getTime();
}

export interface LateSeries {
  cadence: Cadence;
  /** Kỳ mới nhất dòng có, đúng như dòng ghi. */
  newest: string;
}

/**
 * Dòng vĩ mô đã `sourced` mà kỳ mới nhất của chuỗi cũ hơn nhịp của nó: tháng 45 ngày, quý 100 ngày, năm 15 tháng.
 * Nhịp là của số mịn nhất dòng có (tháng, rồi quý, rồi năm); dòng không có số mang kỳ thì lấy `asOf` theo nhịp mặc định của yếu tố.
 */
export function lateSeries(item: aop.DossierItem, now: Date): LateSeries | undefined {
  if (item.status !== 'sourced' || !MACRO_SERIES.includes(item.elementId)) return undefined;
  const points = (item.figures ?? []).map((f) => pointOf(f.period)).filter((p): p is Point => p !== undefined);
  const finest = points.length ? Math.min(...points.map((p) => FINENESS[p.cadence])) : undefined;
  const of = points.filter((p) => FINENESS[p.cadence] === finest);
  const newest = of.length ? of.reduce((a, b) => (b.end > a.end ? b : a)) : pointOfAsOf(item.asOf, item.elementId);
  if (!newest || newest.end >= newestAllowed(newest.cadence, now)) return undefined;
  return { cadence: newest.cadence, newest: newest.label };
}

const LIMIT_WORDS: Readonly<Record<Cadence, string>> = { month: '45 ngày', quarter: '100 ngày', year: '15 tháng' };

/** Câu ghi vào dòng khi sau lần hỏi lại vẫn chỉ có kỳ cũ. */
export function lateNote(late: LateSeries): string {
  const what = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(late.newest) ? `ngày ${late.newest}` : periodWords(late.newest);
  return `Số mới nhất tìm được của chuỗi này là ${what}, đã quá ${LIMIT_WORDS[late.cadence]} so với nhịp công bố của nó; chưa tìm được kỳ mới hơn.`;
}

/** Ba mốc ngày cho lời nhắc vĩ mô: tháng, quý, năm phải có kỳ cuối không sớm hơn mốc tương ứng. */
export function cadenceFloors(now: Date): { month: string; quarter: string; year: string } {
  const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);
  return { month: iso(newestAllowed('month', now)), quarter: iso(newestAllowed('quarter', now)), year: iso(newestAllowed('year', now)) };
}
