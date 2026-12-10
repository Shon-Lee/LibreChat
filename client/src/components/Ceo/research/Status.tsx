import { aop } from 'librechat-data-provider';
import { ELEMENT_NAMES } from './elements';

/** The four statuses of the framework, plus a line a failed read left unread and one still being looked for. */
export type ShownStatus = aop.DossierStatus | 'unread' | 'pending';

export const STATUS_TEXT: Record<ShownStatus, string> = {
  sourced: 'có nguồn',
  inferred: 'suy ra',
  owner: 'chủ nói',
  missing: 'chưa có',
  unread: 'chưa đọc được',
  pending: 'đang tìm',
};

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export const fmtNum = (n: number): string => numberFormat.format(n);

/** A figure as the owner reads it: a range stays a range, never folded into one number. */
export function figureText(f: aop.DossierFigure): string {
  const unit = f.unit ? ` ${f.unit}` : '';
  if (typeof f.low === 'number' && typeof f.high === 'number') {
    return f.low === f.high
      ? `${fmtNum(f.low)}${unit}`
      : `${fmtNum(f.low)} đến ${fmtNum(f.high)}${unit}`;
  }
  return typeof f.value === 'number' ? `${fmtNum(f.value)}${unit}` : 'chưa có';
}

export const sourceTitle = (s: Pick<aop.DossierSource, 'title' | 'page'>): string =>
  s.page ? `${s.title}, trang ${s.page}` : s.title;

/** "bsc.com.vn" for a link, so a basis or source never shows a raw URL; null for anything else. */
export function hostOf(text: string): string | null {
  if (!/^https?:\/\//i.test(text.trim())) {
    return null;
  }
  try {
    return new URL(text.trim()).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** "A3, B5" or a link in `basis` written for the owner: the element names, or the site it came from. */
export function basisText(basis: string[] | undefined): string {
  return (basis ?? [])
    .map((b) => (aop.isElementId(b) ? `${b} ${ELEMENT_NAMES[b]}` : (hostOf(b) ?? b)))
    .join('; ');
}

const AHEAD = /dự báo|dự kiến|kế hoạch|mục tiêu|phấn đấu/i;

/** True for a figure whose label looks ahead (a forecast, a plan or a target) rather than one measured. */
export const isForecast = (f: aop.DossierFigure): boolean => AHEAD.test(f.label);

/** A sortable position of a period such as '2024', 'Q3/2026', '11/2026' or '07–08/2026'. */
export function periodRank(period: string): number {
  const years = period.match(/\d{4}/g);
  if (!years) {
    return -1;
  }
  const year = Number(years[years.length - 1]);
  const quarter = period.match(/Q([1-4])/i);
  const months = period.replace(/\d{4}/g, '').match(/\d{1,2}/g);
  const month = quarter
    ? Number(quarter[1]) * 3
    : months
      ? Math.min(12, Number(months[months.length - 1]))
      : 12;
  return year * 100 + month;
}

/**
 * The one figure a folded line shows: the latest period already measured, or, when every figure looks
 * ahead, the latest forecast. A period after the line's own date (`asOf`) counts as ahead too. The first
 * figure wins a tie, in the dossier's order.
 */
export function headlineFigure(
  figures: readonly aop.DossierFigure[],
  asOf?: string,
): { figure: aop.DossierFigure; forecast: boolean } | null {
  const now = asOf ? periodRank(asOf.replace(/^(\d{4})-(\d{2}).*$/, '$2/$1')) : Infinity;
  const measured = figures.filter((f) => !isForecast(f) && periodRank(f.period) <= now);
  const told = figures.filter((f) => !isForecast(f));
  const pool = measured.length > 0 ? measured : told.length > 0 ? told : figures;
  let best: aop.DossierFigure | null = null;
  for (const f of pool) {
    if (!best || periodRank(f.period) > periodRank(best.period)) {
      best = f;
    }
  }
  return best ? { figure: best, forecast: isForecast(best) } : null;
}

/** "Sản lượng ống nhựa (2024)": what a number measures and when, so no number stands alone. */
export function figureLabel(f: aop.DossierFigure, forecast = false): string {
  const label = f.label.trim();
  const ahead = forecast && !AHEAD.test(label) ? ', dự báo' : '';
  return `${label} (${f.period}${f.consolidated ? ', hợp nhất' : ''}${ahead})`;
}

interface StatusTagProps {
  status: ShownStatus;
  source?: Pick<aop.DossierSource, 'title' | 'url' | 'page'>;
  basis?: string;
  /** The basis shows on hover only, for a line that lists it as chips. */
  brief?: boolean;
}

/** The small label beside every number and line: có nguồn (links to the page), suy ra (with its basis), chủ nói, chưa có. */
export function StatusTag({ status, source, basis, brief }: StatusTagProps) {
  const text = STATUS_TEXT[status];
  if (status === 'sourced' && source?.url) {
    return (
      <a
        className="rs-tag"
        data-status={status}
        href={source.url}
        target="_blank"
        rel="noreferrer"
        title={sourceTitle(source)}
        aria-label={`${text}: ${sourceTitle(source)} (mở trang nguồn)`}
      >
        {text}
      </a>
    );
  }
  return (
    <span className="rs-tag" data-status={status} title={basis || undefined}>
      {status === 'inferred' && basis && !brief ? `${text}: ${basis}` : text}
    </span>
  );
}

/** "gợi ý": a number the engine proposed that the owner has not confirmed yet; it can be edited. */
export function SuggestTag() {
  return (
    <span className="rs-tag" data-status="suggested">
      gợi ý
    </span>
  );
}

/** The label for an engine number, from its provenance (prov.ts). */
export function ProvTag({ prov }: { prov: aop.ProvT }) {
  const basis = [prov.basis, prov.cite ? `mục ${prov.cite}` : ''].filter(Boolean).join('; ');
  return <StatusTag status={prov.status} source={prov.source} basis={basis} />;
}
