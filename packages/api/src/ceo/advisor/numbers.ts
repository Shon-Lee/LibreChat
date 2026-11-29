import { foldVietnamese } from 'librechat-data-provider';
import type { CeoCompanyNumbers } from './types';

/** One number as Vietnamese owners type it: "18,2", "1.200", "600.000.000", "45". */
const NUM = String.raw`(\d{1,3}(?:[.,]\d{3})+(?![.,]?\d)|\d+(?:[.,]\d+)?)`;
const SCALE = String.raw`(ty|trieu|tr|nghin|ngan|k|dong|d|vnd)`;

const SCALES: Record<string, number> = {
  ty: 1e9,
  trieu: 1e6,
  tr: 1e6,
  nghin: 1e3,
  ngan: 1e3,
  k: 1e3,
  dong: 1,
  d: 1,
  vnd: 1,
};

/** "18,2" -> 18.2; "1.200" / "1,200" -> 1200; "600.000.000" -> 600000000. */
export function parseVnNumber(raw: string): number {
  if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) {
    return Number(raw.replace(/[.,]/g, ''));
  }
  return Number(raw.replace(',', '.'));
}

const money = (raw: string, scale: string) => parseVnNumber(raw) * (SCALES[scale] ?? 1);

function findMoney(folded: string, keyword: string): number | undefined {
  const match = new RegExp(`(?:${keyword})[^\\d]{0,30}?${NUM}\\s*${SCALE}\\b`).exec(folded);
  if (!match) {
    return undefined;
  }
  const value = money(match[1], match[2]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Company numbers the owner stated ("doanh thu 18 tỷ", "45 người", "chi phí cố định 600 triệu/tháng"). */
export function parseCompanyNumbers(text: string): CeoCompanyNumbers {
  const folded = foldVietnamese(text);
  const patch: CeoCompanyNumbers = {};
  const revenue = findMoney(folded, 'doanh thu|doanh so');
  if (revenue) {
    patch.revenueLastYear = Math.round(revenue);
  }
  const cash = findMoney(folded, 'tien mat|tien trong tai khoan|tien san co|tien dang co');
  if (cash) {
    patch.cashOnHand = Math.round(cash);
  }
  const fixed = new RegExp(
    `chi phi co dinh[^\\d]{0,30}?${NUM}\\s*${SCALE}\\b(\\s*(?:\\/|moi|mot|1)\\s*(thang|nam))?`,
  ).exec(folded);
  if (fixed) {
    const value = money(fixed[1], fixed[2]) / (fixed[4] === 'nam' ? 12 : 1);
    if (Number.isFinite(value) && value > 0) {
      patch.monthlyFixedCost = Math.round(value);
    }
  }
  const people = new RegExp(`${NUM}\\s*(nguoi|nhan vien|lao dong|cong nhan)\\b`).exec(folded);
  if (people) {
    const value = parseVnNumber(people[1]);
    if (Number.isInteger(value) && value > 0 && value <= 100000) {
      patch.headcount = value;
    }
  }
  return patch;
}

/** First money amount with a unit anywhere in the text ("khoảng 10 tỷ" -> 10e9). */
export function parseAnyMoney(text: string): number | undefined {
  const match = new RegExp(`${NUM}\\s*(ty|trieu|tr)\\b`).exec(foldVietnamese(text));
  return match ? money(match[1], match[2]) : undefined;
}

export interface StatedValue {
  value: number;
  /** 'vnd' when the owner gave a money amount, '%' for percentages, '' for a bare number. */
  unit: 'vnd' | '%' | '';
}

/** The last number in a revision request ("tăng doanh thu lên 25 tỷ"), ignoring plan years. */
export function parseStatedValue(text: string): StatedValue | undefined {
  const folded = foldVietnamese(text);
  const pattern = new RegExp(`${NUM}\\s*(ty\\b|trieu\\b|tr\\b|%|phan tram)?`, 'g');
  let found: StatedValue | undefined;
  for (const match of folded.matchAll(pattern)) {
    const value = parseVnNumber(match[1]);
    const unit = match[2];
    const before = folded.slice(Math.max(0, (match.index ?? 0) - 4), match.index);
    if (!unit && value >= 2020 && value <= 2100 && /nam\s*$/.test(before)) {
      continue;
    }
    if (!Number.isFinite(value)) {
      continue;
    }
    if (unit === '%' || unit === 'phan tram') {
      found = { value, unit: '%' };
    } else if (unit) {
      found = { value: money(match[1], unit), unit: 'vnd' };
    } else {
      found = { value, unit: '' };
    }
  }
  return found;
}

/** Vietnamese number: "21,5", "1.250", at most `digits` decimals. */
export function formatNumber(value: number, digits = 1): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  const [int, dec] = Math.abs(rounded).toString().split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}${grouped}${dec ? `,${dec}` : ''}`;
}

/** VND as an owner says it: "18,2 tỷ", "620 triệu". */
export function formatMoney(vnd: number): string {
  if (Math.abs(vnd) >= 1e9) {
    return `${formatNumber(vnd / 1e9)} tỷ`;
  }
  if (Math.abs(vnd) >= 1e6) {
    return `${formatNumber(vnd / 1e6, 0)} triệu`;
  }
  return `${formatNumber(vnd, 0)} đồng`;
}

/** A target value with its unit: "21,5 tỷ", "96%", "45 ngày". */
export function formatValue(value: number, unit: string): string {
  if (unit === '%') {
    return `${formatNumber(value)}%`;
  }
  const short = unit.replace(/ đồng$/, '');
  return `${formatNumber(value)} ${short}`;
}

/** Converts what the owner stated into the target's unit. */
export function toTargetUnit(stated: StatedValue, unit: string): number {
  if (stated.unit !== 'vnd') {
    return stated.value;
  }
  const folded = foldVietnamese(unit);
  if (folded.startsWith('ty')) {
    return Math.round((stated.value / 1e9) * 100) / 100;
  }
  if (folded.startsWith('trieu')) {
    return Math.round((stated.value / 1e6) * 10) / 10;
  }
  return stated.value;
}
