import { BookMarked } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import type { KeyboardEvent } from 'react';
import { isEstimateSource } from './docGuide';
import { CEO_PRODUCT_NAME } from '../paths';
import { SRC_LONG } from '../plan2/labels';
import { rangeOf } from '../aop/evidence';

export function BrandButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="ci-brand-btn" onClick={onClick}>
      <span className="ci-brand-mark" aria-hidden="true">
        <BookMarked size={13} strokeWidth={2.1} />
      </span>
      <span>{CEO_PRODUCT_NAME}</span>
    </button>
  );
}

export function AdvisorLabel({ text }: { text: string }) {
  return (
    <div className="ci-advisor-name">
      <span className="ci-advisor-dot" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

/** The source pill: a picked range carries the documents' "chosen" tag, never an exact figure's. */
export function sourceLabel(source: string): string {
  return rangeOf({ label: '', value: 0, unit: '', source }) ? SRC_LONG.Chon : source;
}

/** Sources that are simulated or estimated read as "check this" (amber); the owner's own input reads as settled (green). */
export function sourceTone(source: string): 'warn' | 'good' {
  return isEstimateSource(source) ? 'warn' : 'good';
}

export function formatFactValue(key: aop.FactKey, entry: aop.FactEntry): string {
  if (entry.value === null || entry.value === '') {
    return 'Chưa có';
  }
  if (key === 'name' || typeof entry.value === 'string') {
    return String(entry.value);
  }
  const num = entry.value;
  if (key === 'staff') {
    return `${aop.fmtNumber(num, 0)} ${entry.unit}`;
  }
  const digits = num !== 0 && Math.abs(num) < 1 ? 2 : 1;
  return `${aop.fmtNumber(num, digits)}${entry.unit === '%' ? '%' : ` ${entry.unit}`}`;
}

/** True for a figure the system guessed from the industry, not one the owner or a file gave. */
export function isIndustryEstimate(entry: aop.FactEntry): boolean {
  return entry.source === aop.INDUSTRY_ESTIMATE_SOURCE && typeof entry.value === 'number';
}

/**
 * An estimated fact (industry estimate, website simulation or sample data) is rounded to two
 * significant figures and marked "khoảng", so it never reads like a figure from the books.
 * A figure estimated from the industry says outright that it is not known yet.
 */
export function formatFactDisplay(key: aop.FactKey, entry: aop.FactEntry): string {
  const range = rangeOf(entry);
  if (range && typeof entry.value === 'number') {
    return `${range}, đang tính tạm ${approxValue(entry.value, entry.unit)}`;
  }
  const industry = isIndustryEstimate(entry);
  if (typeof entry.value !== 'number' || !isEstimateSource(entry.source)) {
    return formatFactValue(key, entry);
  }
  if (entry.value === 0) {
    return industry
      ? `Chưa biết, tạm ước ${formatFactValue(key, entry)} theo ngành`
      : formatFactValue(key, entry);
  }
  const approx = `khoảng ${approxValue(entry.value, entry.unit)}`;
  return industry ? `Chưa biết, tạm ước ${approx} theo ngành` : approx;
}

/** Two significant figures, no trailing ",0": a stand-in figure must not look like it came from the books. */
export function approxValue(value: number, unit: string): string {
  const rounded = Number(value.toPrecision(2));
  let digits = 0;
  if (!Number.isInteger(rounded)) {
    digits = Math.abs(rounded) < 1 ? 2 : 1;
  }
  return `${aop.fmtNumber(rounded, digits)}${unit === '%' ? '%' : ` ${unit}`}`;
}

export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 11) {
    return 'Chào buổi sáng';
  }
  if (hour < 14) {
    return 'Chào buổi trưa';
  }
  if (hour < 18) {
    return 'Chào buổi chiều';
  }
  return 'Chào buổi tối';
}

/**
 * True while an input method (Telex/VNI or other IME) is still composing a word: the Enter that
 * commits the word must not also send the form. Safari reports that Enter with keyCode 229.
 */
export function isComposing(e: KeyboardEvent<HTMLElement>): boolean {
  return e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
}
