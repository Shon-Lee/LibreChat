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

/** "A3, B5" or a link in `basis` written for the owner: the element names, or the page it came from. */
export function basisText(basis: string[] | undefined): string {
  return (basis ?? []).map((b) => (aop.isElementId(b) ? `${b} ${ELEMENT_NAMES[b]}` : b)).join('; ');
}

interface StatusTagProps {
  status: ShownStatus;
  source?: Pick<aop.DossierSource, 'title' | 'url' | 'page'>;
  basis?: string;
}

/** The small label beside every number and line: có nguồn (links to the page), suy ra (with its basis), chủ nói, chưa có. */
export function StatusTag({ status, source, basis }: StatusTagProps) {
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
      {status === 'inferred' && basis ? `${text}: ${basis}` : text}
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
