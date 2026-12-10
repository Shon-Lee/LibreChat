import { aop } from 'librechat-data-provider';
import type { ShownStatus } from './Status';
import type { ResearchView } from './hooks';
import { StatusTag, SuggestTag, basisText, figureText, sourceTitle } from './Status';
import { ELEMENT_NAMES } from './elements';

const LEVEL: Record<aop.Level, string> = { low: 'thấp', medium: 'vừa', high: 'cao' };

function EntryText({ entry, inKind }: { entry: aop.DossierEntry; inKind?: boolean }) {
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
    case 'option': {
      const kind =
        entry.directionKind && !inKind
          ? `Loại hướng đi: ${aop.DIRECTION_KIND_LABELS[entry.directionKind]}`
          : null;
      const sub = [kind, basisLine(entry.basis)].filter(Boolean).join(' · ');
      return (
        <>
          <strong>
            {inKind ? '' : `${entry.direction}, `}phương án {entry.option}
          </strong>
          {`: ${entry.summary}`}
          {sub && <span className="rs-entry-sub">{sub}</span>}
        </>
      );
    }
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

const elementText = (ids: readonly aop.ElementId[]): string =>
  ids.map((id) => `${id} ${ELEMENT_NAMES[id]}`).join(', ');

const basisLine = (ids: readonly aop.ElementId[] | undefined): string | null =>
  ids && ids.length > 0 ? `Dựa vào: ${elementText(ids)}` : null;

/** The elements a line rests on, one chip each. */
function BasisChips({ ids }: { ids?: readonly aop.ElementId[] }) {
  if (!ids || ids.length === 0) {
    return null;
  }
  return (
    <span className="rs-chips">
      <span className="rs-muted">Dựa vào:</span>
      {ids.map((id) => (
        <span key={id} className="rs-tag rs-chip">
          {id} {ELEMENT_NAMES[id]}
        </span>
      ))}
    </span>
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
        return (
          <li key={`${entry.kind}-${i}`}>
            <EntryText entry={entry} inKind={inKind} />{' '}
            {src ? (
              <StatusTag status="sourced" source={src} />
            ) : (
              <StatusTag status={status} source={first} basis={basis} />
            )}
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
function Directions({
  item,
  status,
  first,
  basis,
}: {
  item: aop.DossierItem;
  status: ShownStatus;
  first?: aop.DossierSource;
  basis?: string;
}) {
  const kinds = item.kindsConsidered ?? [];
  const entries = item.entries ?? [];
  const kept = kinds.filter((k) => k.kept);
  const dropped = kinds.filter((k) => !k.kept);
  const keptKinds = new Set<aop.DirectionKind>(kept.map((k) => k.directionKind));
  const ofKind = (kind: aop.DirectionKind) =>
    entries.filter((e) => e.kind === 'option' && e.directionKind === kind);
  const loose = entries.filter(
    (e) => e.kind !== 'option' || !e.directionKind || !keptKinds.has(e.directionKind),
  );
  // The chips under each line name what it rests on, so its tag shows the status alone.
  const tagBasis = (ids?: readonly aop.ElementId[]) => (ids && ids.length > 0 ? undefined : basis);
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
              <strong>Vì sao chọn:</strong> {k.line}{' '}
              <StatusTag status={status} source={first} basis={tagBasis(k.basis)} />
            </p>
            <BasisChips ids={k.basis} />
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
      {loose.length > 0 && (
        <EntryList entries={loose} status={status} first={first} basis={basis} />
      )}
      {dropped.length > 0 && (
        <details className="rs-dropped" open>
          <summary>Đã xét và bỏ ({dropped.length})</summary>
          <ul className="rs-entries" aria-label="Đã xét và bỏ">
            {dropped.map((k) => (
              <li key={k.directionKind} data-kind={k.directionKind}>
                <strong>{aop.DIRECTION_KIND_LABELS[k.directionKind]}</strong>
                {`: ${k.line} `}
                <StatusTag status={status} source={first} basis={tagBasis(k.basis)} />
                <BasisChips ids={k.basis} />
              </li>
            ))}
          </ul>
        </details>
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
  open,
  withSource,
}: ElementLineProps) {
  const first = item?.sources?.[0];
  const figures = item?.figures ?? [];
  const sources = item?.sources ?? [];
  const entries = item?.entries ?? [];
  const basis = basisText(item?.basis);
  // F4 that names the kinds it weighed: the full lines replace the clipped summary.
  const weighed = (item?.kindsConsidered?.length ?? 0) > 0;
  return (
    <details className="rs-line" data-status={status} data-element={id} open={open}>
      <summary className="rs-line-head">
        <span className="rs-line-id">{id}</span>
        <span className="rs-line-name">{ELEMENT_NAMES[id]}</span>
        <span className="rs-line-tags">
          {item?.suggested && <SuggestTag />}
          <StatusTag status={status} source={first} basis={basis} />
        </span>
        {figures[0] && <span className="rs-line-figure">{figureText(figures[0])}</span>}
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
                Thử lại
              </button>
            )}
          </p>
        )}
        {status === 'missing' && !item && <p className="rs-muted">Hồ sơ chưa có dòng này.</p>}
        {status === 'pending' && <p className="rs-muted">Đang tìm mục này.</p>}
        {item?.summary && !weighed && <p>{item.summary}</p>}
        {figures.length > 0 && (
          <ul className="rs-figures" aria-label={`Số liệu của ${ELEMENT_NAMES[id]}`}>
            {figures.map((f, i) => (
              <li key={`${f.label}-${f.period}-${i}`}>
                <span>
                  {f.label} ({f.period}
                  {f.consolidated ? ', hợp nhất' : ''})
                </span>
                <strong>{figureText(f)}</strong>
                <StatusTag status={status} source={first} basis={basis} />
              </li>
            ))}
          </ul>
        )}
        {item && weighed && <Directions item={item} status={status} first={first} basis={basis} />}
        {!weighed && entries.length > 0 && (
          <EntryList entries={entries} status={status} first={first} basis={basis} />
        )}
        {status === 'inferred' && basis && <p className="rs-muted">Cơ sở: {basis}</p>}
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
        return (
          <ElementLine
            key={id}
            id={id}
            item={view.items.get(id)}
            status={view.statusOf(id)}
            unreadText={failure?.message}
            onRetry={failure ? () => view.retry(failure.group) : undefined}
            open={open}
            withSource={withSource}
          />
        );
      })}
    </div>
  );
}
