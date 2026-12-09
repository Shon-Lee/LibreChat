import type { ArchetypeAdapterT, CompanyT } from './schema';

export type Getter = (id: string) => number;

export interface NodeSpec {
  id: string;
  label: string;
  unit: string;
  /** 0 giả định, 1 mặt hàng, 2 và 3 cầu nối và năng lực, 4 ngân sách, 5 lãi lỗ, 6 tiền mặt, 7 ngưỡng, 8 quyết định. -1: tự suy từ các nút phụ thuộc. */
  tier: number;
  deps: string[];
  compute: (get: Getter) => number;
  /** Làm tròn về số nguyên sau khi áp rủi ro cơ hội. */
  integer?: boolean;
}

export type GraphErrorCode =
  | 'cycle'
  | 'missing_dep'
  | 'duplicate'
  | 'tier'
  | 'unknown_node'
  | 'not_editable';

export class AopGraphError extends Error {
  readonly code: GraphErrorCode;
  constructor(code: GraphErrorCode, message: string) {
    super(message);
    this.name = 'AopGraphError';
    this.code = code;
  }
}

export interface BuildCtx {
  company: CompanyT;
  adapter: ArchetypeAdapterT;
  specs: NodeSpec[];
  ids: Set<string>;
  assumptionIds: Set<string>;
  add: (spec: NodeSpec) => void;
  has: (id: string) => boolean;
  /** Danh sách phụ thuộc chỉ gồm giả định có thật. */
  dep: (...ids: string[]) => string[];
  /** Đọc giả định nếu có, nếu không dùng mặc định. */
  val: (get: Getter, id: string, def: number) => number;
}

export const itemKey = (id: string): string => id.toLowerCase().replace(/[^a-z0-9_]/g, '_');

export const monthId = (prefix: string, k: number): string => `${prefix}.month.${k}`;
export const quarterId = (prefix: string, q: number): string => `${prefix}.q${q}`;

export const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Cộng dồn tỷ trọng theo 12 tháng, cum[0] = 0 và cum[12] = 1 chính xác. */
export function monthCum(share: number[]): number[] {
  const cum = [0];
  for (let m = 1; m <= 12; m++) {
    if (share.length === 12) {
      cum.push(cum[m - 1] + share[m - 1]);
    } else {
      const q = Math.floor((m - 1) / 3);
      cum.push(cum[m - 1] + share[q] / 3);
    }
  }
  cum[12] = 1;
  return cum;
}

export const FLAT_CUM: number[] = MONTHS.reduce(
  (acc, m) => {
    acc.push(m === 12 ? 1 : m / 12);
    return acc;
  },
  [0] as number[],
);

/** Chia số nguyên theo cộng dồn làm tròn: tổng 12 tháng bằng đúng số cả năm. */
export function splitMonth(total: number, cum: number[], k: number): number {
  return Math.round(total * cum[k]) - Math.round(total * cum[k - 1]);
}

/** Chia đều theo tháng cho khoảng [start, end]. */
export function splitSpan(total: number, start: number, end: number, k: number): number {
  if (k < start || k > end) {
    return 0;
  }
  const n = end - start + 1;
  return Math.round((total * (k - start + 1)) / n) - Math.round((total * (k - start)) / n);
}

/** Phần ghi nhận ở bước t (0 là tháng thu) khi một khoản thu chia đều cho S tháng phục vụ. */
export function recognizeStep(amount: number, serviceMonths: number, t: number): number {
  if (t < 0 || t >= serviceMonths) {
    return 0;
  }
  return Math.round((amount * (t + 1)) / serviceMonths) - Math.round((amount * t) / serviceMonths);
}

/**
 * Doanh thu thu trước của năm gốc còn ghi nhận dồn vào năm kế hoạch.
 * byMonth[k-1] là phần ghi nhận ở tháng k của năm kế hoạch, total gồm cả phần rơi sau tháng 12.
 */
export function legacySpill(
  baseVolume: number,
  baseNetPrice: number,
  cum: number[],
  serviceMonths: number,
): { byMonth: number[]; total: number } {
  const byMonth = MONTHS.map(() => 0);
  let total = 0;
  for (let j = 1; j <= 12; j++) {
    const booked = splitMonth(baseVolume, cum, j) * baseNetPrice;
    for (let t = 12 - j + 1; t < serviceMonths; t++) {
      const part = recognizeStep(booked, serviceMonths, t);
      total += part;
      const k = j + t - 12;
      if (k >= 1 && k <= 12) {
        byMonth[k - 1] += part;
      }
    }
  }
  return { byMonth, total };
}

export const sumOf =(get: Getter, ids: string[]): number => {
  let s = 0;
  for (const id of ids) {
    s += get(id);
  }
  return s;
};

/** Số dư theo cửa sổ ngày (tối đa 180 ngày = 6 tháng): tháng gần nhất 30 ngày, rồi các tháng trước. series(k) với k <= 0 là giá trị trước kỳ. */
export function windowBalance(series: (k: number) => number, k: number, days: number): number {
  let total = 0;
  for (let w = 0; w < 6; w++) {
    const portion = Math.min(30, Math.max(0, days - 30 * w)) / 30;
    if (portion > 0) {
      total += portion * series(k - w);
    }
  }
  return Math.round(total);
}
