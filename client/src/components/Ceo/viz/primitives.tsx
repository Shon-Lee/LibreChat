import type { ReactNode } from 'react';
import type { VizTone } from './types';

/** Short Vietnamese money: 1,2 tỷ · 350 tr · 12.000đ, sign kept, tabular in the UI. */
export function formatVnd(value: number): string {
  const sign = value < 0 ? '−' : '';
  const abs = Math.abs(value);
  if (abs >= 1e9) {
    return `${sign}${trim(abs / 1e9)} tỷ`;
  }
  if (abs >= 1e6) {
    return `${sign}${trim(abs / 1e6)} tr`;
  }
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')}đ`;
}

function trim(n: number): string {
  const fixed = n >= 100 ? n.toFixed(0) : n.toFixed(1);
  return fixed.replace(/\.0$/, '').replace('.', ',');
}

export function formatNum(value: number, unit?: string): string {
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  const text = rounded.toLocaleString('vi-VN');
  if (!unit) {
    return text;
  }
  return unit === '%' ? `${text}%` : `${text} ${unit}`;
}

export function clampPct(n: number): number {
  if (!Number.isFinite(n)) {
    return 0;
  }
  return Math.min(100, Math.max(0, n));
}

/** Calm Frappe dot-badge: 6px semantic dot + pale tint. At most one per row. */
export function DotBadge({ tone, children }: { tone: VizTone; children: ReactNode }) {
  return (
    <span className="cos-viz-badge" data-tone={tone}>
      {children}
    </span>
  );
}

/** T1..Tn habit tracker: a fix counts only after it holds for n straight weeks. */
export function HabitDots({ done, required = 4 }: { done: number; required?: number }) {
  const total = Math.max(1, Math.min(12, required || 4));
  return (
    <span
      className="cos-viz-habit"
      role="img"
      aria-label={`Đã giữ ${Math.min(done, total)}/${total} tuần`}
    >
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-done={i < done || undefined}>
          {`T${i + 1}`}
        </i>
      ))}
    </span>
  );
}

export function VizHeader({
  title,
  sub,
  aside,
}: {
  title: string;
  sub?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="cos-viz-hd">
      <div className="cos-viz-hd-copy">
        <h3 className="cos-viz-title">{title}</h3>
        {sub != null && sub !== '' && <p className="cos-viz-sub">{sub}</p>}
      </div>
      {aside}
    </header>
  );
}

export const STEP_TONE_LABEL: Record<'ok' | 'warn' | 'bad', string> = {
  ok: 'Ổn',
  warn: 'Cần để ý',
  bad: 'Đang rò',
};

/** Case- and accent-insensitive key for matching role names across sources. */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
