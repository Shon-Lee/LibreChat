import { Fragment } from 'react';
import { aop } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { SOURCE_ORDER, SRC_LONG, SRC_SHORT } from './labels';

type SourceTag = aop.plan2.SourceTag;
type RowState = aop.plan2.RowState;

export function Tag({ src, long = false }: { src: SourceTag | 'NA'; long?: boolean }) {
  if (src === 'NA') {
    return <span className="p2-tag t-NA">không áp dụng</span>;
  }
  return (
    <span className={`p2-tag t-${src}`} title={long ? undefined : SRC_LONG[src]}>
      {long ? SRC_LONG[src] : SRC_SHORT[src]}
    </span>
  );
}

const INLINE: Record<string, SourceTag> = {
  Web: 'Web',
  Chủ: 'Chu',
  Tính: 'Tinh',
  Ước: 'Uoc',
  Chọn: 'Chon',
};

/** Text with inline source marks like "[Web]" turned into source tags. */
export function SrcText({ text }: { text: string }) {
  const parts = text.split(/\[(Web|Chủ|Tính|Ước|Chọn)\]/g);
  if (parts.length === 1) {
    return <>{text}</>;
  }
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <Tag key={i} src={INLINE[p]} /> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

export function Bullets({ items, className = 'p2-bul' }: { items: string[]; className?: string }) {
  return (
    <ul className={className}>
      {items.map((t, i) => (
        <li key={i}>
          <SrcText text={t} />
        </li>
      ))}
    </ul>
  );
}

const STATE_LABEL: Record<RowState, string> = {
  ok: 'An toàn',
  wait: 'Sát ngưỡng',
  bad: 'Vượt ngưỡng',
};

export function PillState({
  state,
  children,
  tick = false,
}: {
  state: RowState | 'na';
  children?: ReactNode;
  tick?: boolean;
}) {
  return (
    <span className={`p2-pill-st ${state}`}>
      {tick && <TickIcon />}
      {children ?? (state === 'na' ? '' : STATE_LABEL[state])}
    </span>
  );
}

export function TickIcon() {
  return (
    <svg className="p2-i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

/** A plain table: the first column is a label, the rest are figures unless `numIdx` says which. */
export function Table({
  head,
  rows,
  total,
  numIdx,
}: {
  head: string[];
  rows: string[][];
  total?: string[] | null;
  numIdx?: number[];
}) {
  const isN = (i: number) => (numIdx ? numIdx.includes(i) : i > 0);
  return (
    <div className="p2-tw">
      <table className="p2-t">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} className={isN(i) ? 'n' : undefined} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, i) => (
                <td key={i} className={isN(i) ? 'n' : undefined}>
                  <SrcText text={c} />
                </td>
              ))}
            </tr>
          ))}
          {total && (
            <tr className="tot">
              {total.map((c, i) => (
                <td key={i} className={isN(i) ? 'n' : undefined}>
                  {c}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Card({
  title,
  sub,
  aside,
  children,
  className = '',
}: {
  title: ReactNode;
  sub?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`p2-card ${className}`.trim()}>
      <div className="p2-card-h">
        <h2>{title}</h2>
        {sub != null && <span className="sub">{sub}</span>}
        {aside}
      </div>
      {children}
    </section>
  );
}

export function LegendSrc() {
  return (
    <div className="p2-legend-src">
      <span>Nhãn nguồn:</span>
      {SOURCE_ORDER.map((k) => (
        <Tag key={k} src={k} long />
      ))}
    </div>
  );
}

export function AdvisorLabel({ text = 'Quân sư' }: { text?: string }) {
  return (
    <div className="p2-lbl">
      <span className="p2-dot" aria-hidden="true" />
      {text}
    </div>
  );
}
