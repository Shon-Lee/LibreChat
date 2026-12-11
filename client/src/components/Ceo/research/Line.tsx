import { Fragment, useState } from 'react';
import { aop } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { ShownStatus } from './Status';
import type { ResearchView } from './hooks';
import {
  StatusTag,
  SuggestTag,
  hostOf,
  basisText,
  figureText,
  figureLabel,
  sourceTitle,
  headlineFigure,
} from './Status';
import { KindAnswer, Recompute, isWaiting } from './Awaiting';
import { PAUSED_LINE, isPauseFailure } from './state';
import { ELEMENT_NAMES } from './elements';

const LEVEL: Record<aop.Level, string> = { low: 'thấp', medium: 'vừa', high: 'cao' };

function EntryText({ entry }: { entry: aop.DossierEntry }) {
  switch (entry.kind) {
    case 'competitor':
      return (
        <>
          <strong>{entry.name}</strong>
          {[entry.revenue && `doanh thu ${entry.revenue}`, entry.share && `thị phần ${entry.share}`]
            .filter(Boolean)
            .map((t) => ` · ${t}`)}
          {entry.difference ? `. ${entry.difference}` : ''}
        </>
      );
    case 'regulation':
      return (
        <>
          <strong>
            {entry.number} ({entry.year})
          </strong>
          {`: ${entry.effect}`}
        </>
      );
    case 'risk':
      return (
        <>
          <strong>
            {entry.polarity === 'opportunity' ? 'Cơ hội' : 'Rủi ro'}: {entry.title}
          </strong>
          {`. ${entry.why} Khả năng ${LEVEL[entry.likelihood]}, tác động ${LEVEL[entry.impact]}.`}
          {entry.mitigation && (
            <span className="rs-entry-sub">
              Cách giảm (gợi ý): {entry.mitigation} Người giữ: anh/chị chọn.
            </span>
          )}
        </>
      );
    case 'segment':
      return (
        <>
          <strong>{entry.name}</strong>
          {[entry.revenue, entry.share].filter(Boolean).map((t) => ` · ${t}`)}
        </>
      );
    default:
      return null;
  }
}

const ID_TAIL = /\s*\(([A-G]\d{1,2}(?:\s*[,;]\s*[A-G]\d{1,2})*)\)(\s*[.;:]?)\s*$/;

/**
 * Drops a closing "(A7, B12, D1)" that holds only element ids: the chips under the line already name
 * them. A bracket with anything else in it stays.
 */
export function stripIds(text: string): string {
  const m = text.match(ID_TAIL);
  if (!m || !m[1].split(/[,;]/).every((id) => aop.isElementId(id.trim()))) {
    return text;
  }
  return `${text.slice(0, m.index).trimEnd()}${m[2].trim()}`;
}

const MAX_CHIPS = 3;

interface BasisChipProps {
  basis: string;
  sources?: readonly aop.DossierSource[];
  /** Inside a line head a link would compete with the fold, so a site shows as text there. */
  plain?: boolean;
}

function BasisChip({ basis, sources, plain }: BasisChipProps) {
  if (aop.isElementId(basis)) {
    return (
      <span className="rs-tag rs-chip">
        {basis} {ELEMENT_NAMES[basis]}
      </span>
    );
  }
  const host = hostOf(basis);
  if (!host) {
    return <span className="rs-tag rs-chip">{basis}</span>;
  }
  const page = sources?.find((s) => s.url === basis);
  const title = page ? sourceTitle(page) : host;
  if (plain) {
    return (
      <span className="rs-tag rs-chip" title={title}>
        {host}
      </span>
    );
  }
  return (
    <a className="rs-tag rs-chip" href={basis} target="_blank" rel="noreferrer" title={title}>
      {host}
    </a>
  );
}

interface BasisChipsProps {
  ids?: readonly string[];
  label?: string;
  /** Show this many, then "và N mục khác" that opens the rest; all when absent. */
  limit?: number;
  sources?: readonly aop.DossierSource[];
}

/** The elements (or pages) a line rests on, one chip each; a link shows as its site, never the URL. */
export function BasisChips({ ids, label = 'Dựa vào:', limit, sources }: BasisChipsProps) {
  const [all, setAll] = useState(false);
  if (!ids || ids.length === 0) {
    return null;
  }
  const cut = limit != null && !all && ids.length > limit;
  const shown = cut ? ids.slice(0, limit) : ids;
  return (
    <span className="rs-chips">
      <span className="rs-muted">{label}</span>{' '}
      {shown.map((id) => (
        <Fragment key={id}>
          <BasisChip basis={id} sources={sources} />{' '}
        </Fragment>
      ))}
      {cut && (
        <button
          type="button"
          className="ci-link-btn rs-more"
          aria-expanded={false}
          onClick={() => setAll(true)}
        >
          và {ids.length - shown.length} mục khác
        </button>
      )}
    </span>
  );
}

/** The folded form for a line head, where a button cannot sit: the first chips and how many more. */
function BasisPeek({
  ids,
  sources,
}: {
  ids: readonly string[];
  sources?: readonly aop.DossierSource[];
}) {
  const shown = ids.slice(0, MAX_CHIPS);
  return (
    <span className="rs-chips rs-line-basis">
      <span className="rs-muted">Suy ra từ:</span>{' '}
      {shown.map((id) => (
        <Fragment key={id}>
          <BasisChip basis={id} sources={sources} plain />{' '}
        </Fragment>
      ))}
      {shown.length < ids.length && (
        <span className="rs-muted">và {ids.length - shown.length} mục khác</span>
      )}
    </span>
  );
}

const VERDICT: Record<aop.OptionEntry['constraintChecks'][number]['verdict'], string> = {
  ok: 'vừa',
  exceeds: 'vượt',
  unknown: 'chưa biết',
};

const optionName = (option: aop.OptionEntry['option']): string =>
  option === '0' ? 'Phương án 0: giữ nguyên' : `Phương án ${option}`;

/**
 * One option as the owner decides on it: what it is, what it rests on, what it gains and gives up, how
 * it scores against goal number 1, and every constraint check with its verdict and note in full.
 */
function OptionCard({
  entry,
  inKind,
  tag,
}: {
  entry: aop.OptionEntry;
  inKind?: boolean;
  tag: ReactNode;
}) {
  const kind =
    entry.directionKind && !inKind
      ? `Loại hướng đi: ${aop.DIRECTION_KIND_LABELS[entry.directionKind]}`
      : null;
  const gains = entry.gains ?? [];
  const giveUps = entry.giveUps ?? [];
  const checks = entry.constraintChecks ?? [];
  return (
    <>
      <p className="rs-option-head">
        <strong>
          {inKind ? '' : `${entry.direction}, `}
          {optionName(entry.option)}
        </strong>
        {`: ${stripIds(entry.summary)} `}
        {tag}
      </p>
      {kind && <span className="rs-entry-sub">{kind}</span>}
      <BasisChips ids={entry.basis} limit={MAX_CHIPS} />
      <dl className="rs-option-facts">
        {gains.length > 0 && (
          <div>
            <dt>Được</dt>
            <dd>
              <ul>
                {gains.map((g, i) => (
                  <li key={i}>{stripIds(g)}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {giveUps.length > 0 && (
          <div>
            <dt>Mất</dt>
            <dd>
              <ul>
                {giveUps.map((g, i) => (
                  <li key={i}>{stripIds(g)}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {entry.scoreAgainstD1 && (
          <div>
            <dt>So với mục tiêu số 1</dt>
            <dd>{stripIds(entry.scoreAgainstD1)}</dd>
          </div>
        )}
        {checks.length > 0 && (
          <div>
            <dt>Ràng buộc</dt>
            <dd>
              <ul className="rs-checks">
                {checks.map((c) => (
                  <li key={c.elementId} data-verdict={c.verdict}>
                    <span className="rs-check-name">
                      {c.elementId} {ELEMENT_NAMES[c.elementId]}
                    </span>{' '}
                    <span className="rs-tag rs-verdict" data-verdict={c.verdict}>
                      {VERDICT[c.verdict]}
                    </span>{' '}
                    <span className="rs-check-note">{c.note}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </>
  );
}

const entrySource = (entry: aop.DossierEntry): aop.DossierSource | undefined =>
  'sources' in entry ? entry.sources?.[0] : undefined;

interface EntryListProps {
  entries: readonly aop.DossierEntry[];
  status: ShownStatus;
  first?: aop.DossierSource;
  basis?: string;
  /** Under its own direction, an option card need not name the kind again. */
  inKind?: boolean;
  label?: string;
}

function EntryList({ entries, status, first, basis, inKind, label }: EntryListProps) {
  return (
    <ul className="rs-entries" aria-label={label}>
      {entries.map((entry, i) => {
        const src = entrySource(entry);
        const tag = src ? (
          <StatusTag status="sourced" source={src} />
        ) : (
          <StatusTag status={status} source={first} basis={basis} />
        );
        if (entry.kind === 'option') {
          return (
            <li key={`${entry.kind}-${i}`} className="rs-option" data-option={entry.option}>
              <OptionCard entry={entry} inKind={inKind} tag={tag} />
            </li>
          );
        }
        return (
          <li key={`${entry.kind}-${i}`}>
            <EntryText entry={entry} /> {tag}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * F4 with the kinds the research weighed: each kept direction with why it was chosen above its option
 * cards, then every dropped kind with its reason in full. The clipped summary is not repeated.
 */
/** Kept kinds in the server's order, except that handling the biggest risk always comes first. */
const keptFirst = (kinds: aop.KindReview[]): aop.KindReview[] => {
  const kept = kinds.filter((k) => k.kept);
  return [
    ...kept.filter((k) => k.directionKind === 'defend'),
    ...kept.filter((k) => k.directionKind !== 'defend'),
  ];
};

/** What synthesis writes for a kind the model did not name; such a kind was never weighed, so it is not "bỏ". */
const UNEXAMINED_PREFIX = 'Chưa xét lần này';
const isUnexamined = (k: aop.KindReview) => k.line.trimStart().startsWith(UNEXAMINED_PREFIX);

function Directions({
  item,
  status,
  first,
  view,
}: {
  item: aop.DossierItem;
  status: ShownStatus;
  first?: aop.DossierSource;
  view?: ResearchView;
}) {
  const kinds = item.kindsConsidered ?? [];
  const entries = item.entries ?? [];
  const kept = keptFirst(kinds);
  const waiting = kinds.filter(isWaiting);
  const notKept = kinds.filter((k) => !k.kept && !isWaiting(k));
  const unexamined = notKept.filter(isUnexamined);
  const dropped = notKept.filter((k) => !isUnexamined(k));
  const keptKinds = new Set<aop.DirectionKind>(kept.map((k) => k.directionKind));
  const ofKind = (kind: aop.DirectionKind) =>
    entries.filter((e) => e.kind === 'option' && e.directionKind === kind);
  const loose = entries.filter(
    (e) => e.kind !== 'option' || !e.directionKind || !keptKinds.has(e.directionKind),
  );
  return (
    <div className="rs-directions">
      {kept.map((k) => {
        const name = aop.DIRECTION_KIND_LABELS[k.directionKind];
        return (
          <section
            key={k.directionKind}
            className="rs-direction"
            data-kind={k.directionKind}
            aria-label={name}
          >
            <h4>{name}</h4>
            <p className="rs-why">
              <strong>Vì sao chọn:</strong> {stripIds(k.line)}{' '}
              <StatusTag status={status} source={first} />
            </p>
            <BasisChips ids={k.basis} limit={MAX_CHIPS} />
            <EntryList
              entries={ofKind(k.directionKind)}
              status={status}
              first={first}
              inKind
              label={`Phương án của ${name}`}
            />
          </section>
        );
      })}
      {loose.length > 0 && <EntryList entries={loose} status={status} first={first} />}
      {waiting.length > 0 && (
        <section className="rs-awaiting" aria-label="Chờ số từ anh/chị">
          <h4>Chờ số từ anh/chị ({waiting.length})</h4>
          <p className="rs-muted">
            Các hướng này chưa giữ cũng chưa bỏ: mỗi hướng chỉ thiếu một con số anh/chị biết.
          </p>
          <ul className="rs-entries">
            {waiting.map((k) => (
              <li key={k.directionKind} data-kind={k.directionKind} data-awaiting={k.directionKind}>
                <strong>{aop.DIRECTION_KIND_LABELS[k.directionKind]}</strong>
                {`: ${stripIds(k.line)} `}
                <StatusTag status={status} source={first} />
                <BasisChips ids={k.basis} limit={MAX_CHIPS} />
                <KindAnswer kind={k} view={view} />
              </li>
            ))}
          </ul>
          {view && <Recompute kinds={waiting} view={view} />}
        </section>
      )}
      {dropped.length > 0 && (
        <details className="rs-dropped" open>
          <summary>Đã xét và bỏ ({dropped.length})</summary>
          <ul className="rs-entries" aria-label="Đã xét và bỏ">
            {dropped.map((k) => (
              <li key={k.directionKind} data-kind={k.directionKind}>
                <strong>{aop.DIRECTION_KIND_LABELS[k.directionKind]}</strong>
                {`: ${stripIds(k.line)} `}
                <StatusTag status={status} source={first} />
                <BasisChips ids={k.basis} limit={MAX_CHIPS} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {unexamined.length > 0 && (
        <p className="rs-muted rs-unexamined" data-unexamined={unexamined.length}>
          {`${UNEXAMINED_PREFIX}: ${unexamined
            .map((k) => aop.DIRECTION_KIND_LABELS[k.directionKind])
            .join(', ')}.`}
        </p>
      )}
    </div>
  );
}

interface ElementLineProps {
  id: aop.ElementId;
  item?: aop.DossierItem;
  status: ShownStatus;
  /** The plain line of the failed read, for an unread element. */
  unreadText?: string;
  onRetry?: () => void;
  /** The research the line belongs to; F4 needs it to save the numbers its waiting kinds ask for. */
  view?: ResearchView;
  /** Open by default (the full source list keeps lines folded). */
  open?: boolean;
  /** The source list shows the first page title and number on the folded line itself. */
  withSource?: boolean;
}

/**
 * One element of the dossier: name and status, the summary, every figure with its own label (ranges stay
 * ranges), list entries, and the pages it came from.
 */
export default function ElementLine({
  id,
  item,
  status,
  unreadText,
  onRetry,
  view,
  open,
  withSource,
}: ElementLineProps) {
  const first = item?.sources?.[0];
  const figures = item?.figures ?? [];
  const sources = item?.sources ?? [];
  const entries = item?.entries ?? [];
  const basis = item?.basis ?? [];
  const head = headlineFigure(figures, item?.asOf);
  // F4 that names the kinds it weighed: the full lines replace the clipped summary.
  const weighed = (item?.kindsConsidered?.length ?? 0) > 0;
  return (
    <details className="rs-line" data-status={status} data-element={id} open={open}>
      <summary className="rs-line-head">
        <span className="rs-line-id">{id}</span>
        <span className="rs-line-name">{ELEMENT_NAMES[id]}</span>
        <span className="rs-line-tags">
          {item?.suggested && <SuggestTag />}
          <StatusTag status={status} source={first} basis={basisText(basis)} brief />
        </span>
        {head && (
          <span className="rs-line-figure">
            <span className="rs-figure-label">{figureLabel(head.figure, head.forecast)}:</span>{' '}
            <strong>{figureText(head.figure)}</strong>
          </span>
        )}
        {status === 'inferred' && basis.length > 0 && <BasisPeek ids={basis} sources={sources} />}
        {withSource && first && <span className="rs-line-source">{sourceTitle(first)}</span>}
        {withSource && status === 'unread' && unreadText && (
          <span className="rs-line-source">{unreadText}</span>
        )}
      </summary>
      <div className="rs-line-body">
        {status === 'unread' && (
          <p className="rs-unread">
            <span>{unreadText}</span>
            {onRetry && (
              <button type="button" className="ci-link-btn" onClick={onRetry}>
                Chạy lại phần này
              </button>
            )}
          </p>
        )}
        {status === 'missing' && !item && <p className="rs-muted">Hồ sơ chưa có dòng này.</p>}
        {status === 'pending' && <p className="rs-muted">Đang tìm mục này.</p>}
        {item?.summary && !weighed && status !== 'unread' && <p>{item.summary}</p>}
        {figures.length > 0 && (
          <ul className="rs-figures" aria-label={`Số liệu của ${ELEMENT_NAMES[id]}`}>
            {figures.map((f, i) => (
              <li key={`${f.label}-${f.period}-${i}`}>
                <span>
                  {f.label} ({f.period}
                  {f.consolidated ? ', hợp nhất' : ''})
                </span>
                <strong>{figureText(f)}</strong>
                <StatusTag status={status} source={first} />
              </li>
            ))}
          </ul>
        )}
        {item && weighed && <Directions item={item} status={status} first={first} view={view} />}
        {!weighed && entries.length > 0 && (
          <EntryList entries={entries} status={status} first={first} />
        )}
        {status === 'inferred' && basis.length > 0 && (
          <BasisChips ids={basis} label="Cơ sở:" limit={MAX_CHIPS} sources={sources} />
        )}
        {sources.length > 0 && (
          <ul className="rs-sources" aria-label={`Nguồn của ${ELEMENT_NAMES[id]}`}>
            {sources.map((s) => (
              <li key={`${s.url}-${s.page ?? ''}`}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {sourceTitle(s)}
                </a>
                {s.publishedAt ? <span className="rs-muted"> · {s.publishedAt}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** Several element lines from one view, each failed read with the retry of its own group. */
export function Lines({
  view,
  ids,
  open,
  withSource,
}: {
  view: ResearchView;
  ids: readonly aop.ElementId[];
  open?: boolean;
  withSource?: boolean;
}) {
  return (
    <div className="rs-lines">
      {ids.map((id) => {
        const failure = view.unread.get(id);
        const paused = failure != null && isPauseFailure(failure);
        return (
          <ElementLine
            key={id}
            id={id}
            item={view.items.get(id)}
            status={view.statusOf(id)}
            unreadText={paused ? PAUSED_LINE : failure?.message}
            onRetry={failure && !paused ? () => view.retry(failure.group) : undefined}
            view={view}
            open={open}
            withSource={withSource}
          />
        );
      })}
    </div>
  );
}
