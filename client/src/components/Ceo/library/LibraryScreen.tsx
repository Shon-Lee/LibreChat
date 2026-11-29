import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { computeWeeklyProgress } from 'librechat-data-provider';
import { ArrowLeft, CalendarDays, MessageSquare, Pin, Search } from 'lucide-react';
import type { CeoDoc, CeoDocKind, CeoDocStatus, CeoOverview } from 'librechat-data-provider';
import { chatPath, libraryDocPath, PLAN_PATHS } from '../paths';
import { STATUS_LABEL, formatDate } from '../format';
import { useCeoDocsQuery } from '~/data-provider';
import DocView from '../plan/DocView';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

type StatusFilter = 'all' | Exclude<CeoDocStatus, 'old'>;
type KindFilter = 'all' | CeoDocKind;

function DocCard({ doc, pinned = false }: { doc: CeoDoc; pinned?: boolean }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const preview =
    doc.kind === 'annual_plan'
      ? doc.content.headline
      : (() => {
          const progress = computeWeeklyProgress(doc.content);
          return localize('com_cos_lib_weekly_preview', {
            n: doc.content.items.length,
            done: progress.done,
          });
        })();
  const titleId = `cos-doc-${doc.id}`;
  return (
    <article
      className="cos-doc"
      data-status={doc.status}
      data-pinned={pinned || undefined}
      aria-labelledby={titleId}
    >
      <header>
        <span className="cos-badge" data-status={doc.status}>
          {localize(STATUS_LABEL[doc.status])}
        </span>
        <span className="cos-doc-kind">
          {localize(doc.kind === 'annual_plan' ? 'com_cos_kind_plan' : 'com_cos_kind_weekly')}
        </span>
      </header>
      <h3 id={titleId}>
        <button
          type="button"
          className="cos-doc-open"
          onClick={() => navigate(libraryDocPath(doc.id))}
        >
          {doc.title}
        </button>
      </h3>
      <p>{preview}</p>
      <dl className="cos-kv cos-kv-row">
        <div>
          <dt>{localize('com_cos_lib_version')}</dt>
          <dd className="num">{doc.version}</dd>
        </div>
        <div>
          <dt>{localize('com_cos_lib_updated')}</dt>
          <dd className="num">{formatDate(doc.updatedAt)}</dd>
        </div>
        {doc.mode === 'demo' && (
          <div>
            <dt>{localize('com_cos_lib_source')}</dt>
            <dd>{localize('com_cos_demo_doc')}</dd>
          </div>
        )}
      </dl>
      <footer>
        <button
          type="button"
          className="cos-btn cos-btn-xs"
          onClick={() => navigate(libraryDocPath(doc.id))}
        >
          {localize('com_cos_lib_open')}
        </button>
        {doc.threadId && (
          <button
            type="button"
            className="cos-btn cos-btn-xs cos-btn-ghost"
            onClick={() => navigate(chatPath(doc.threadId, doc.id))}
            aria-label={localize('com_cos_lib_chat_aria', { title: doc.title })}
          >
            <MessageSquare size={14} aria-hidden="true" />
            {localize('com_cos_lib_chat')}
          </button>
        )}
      </footer>
    </article>
  );
}

function Reader({ docId, overview }: { docId: string; overview?: CeoOverview }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { company } = useCeo();
  const docs = useCeoDocsQuery(company.id, {});
  const doc = docs.data?.items.find((item) => item.id === docId);
  return (
    <div className="cos-reader">
      <div className="cos-reader-top">
        <button
          type="button"
          className="cos-btn cos-btn-sm cos-btn-ghost"
          onClick={() => navigate(PLAN_PATHS.library)}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {localize('com_cos_lib_back')}
        </button>
        <span className="cos-grow" />
        {doc?.threadId && (
          <button
            type="button"
            className="cos-btn cos-btn-sm"
            onClick={() => navigate(chatPath(doc.threadId, doc.id))}
          >
            <MessageSquare size={16} aria-hidden="true" />
            {localize('com_cos_lib_reopen')}
          </button>
        )}
      </div>
      <section className="cos-board-frame">
        <DocView
          docId={docId}
          overview={overview}
          onOpenDoc={(id) => navigate(libraryDocPath(id))}
        />
      </section>
    </div>
  );
}

/** View 4 of the plan screen: everything the advisor has produced, current documents pinned first. */
export default function LibraryScreen({
  docId,
  overview,
}: {
  docId?: string;
  overview?: CeoOverview;
}) {
  const localize = useLocalize();
  const { company } = useCeo();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const docs = useCeoDocsQuery(company.id, {
    status: status === 'all' ? undefined : status,
    kind: kind === 'all' ? undefined : kind,
    q: q || undefined,
  });

  if (docId) {
    return <Reader docId={docId} overview={overview} />;
  }

  const pinned = [overview?.plan, overview?.weekly, overview?.pendingPlan]
    .filter((doc): doc is CeoDoc => doc != null)
    .slice(0, 4);
  const pinnedIds = new Set(pinned.map((doc) => doc.id));
  const items = docs.data?.items ?? [];
  const filtered = status !== 'all' || kind !== 'all' || q.length > 0;
  const rest = filtered ? items : items.filter((doc) => !pinnedIds.has(doc.id));

  const pill = <T extends string>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button
      key={value}
      type="button"
      className="cos-pill"
      aria-pressed={current === value}
      onClick={() => set(value)}
    >
      {label}
    </button>
  );

  return (
    <div className="cos-view cos-lib">
      {!filtered && pinned.length > 0 && (
        <section aria-labelledby="cos-lib-pinned">
          <h2 id="cos-lib-pinned" className="cos-section-h">
            <Pin size={15} aria-hidden="true" />
            {localize('com_cos_lib_current')}
          </h2>
          <div className="cos-docs cos-docs-pinned">
            {pinned.map((doc) => (
              <DocCard key={doc.id} doc={doc} pinned />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="cos-lib-title">
        <div className="cos-section-row">
          <h2 id="cos-lib-title" className="cos-section-h">
            <CalendarDays size={15} aria-hidden="true" />
            {localize(filtered ? 'com_cos_lib_results' : 'com_cos_lib_title')}
          </h2>
          {docs.data && (
            <span className="cos-muted cos-small">
              {localize('com_cos_lib_count', { n: items.length })}
            </span>
          )}
        </div>
        <div className="cos-filters" role="group" aria-label={localize('com_cos_lib_filters')}>
          <div className="cos-search">
            <Search size={16} aria-hidden="true" />
            <label htmlFor="cos-lib-search" className="sr-only">
              {localize('com_cos_lib_search')}
            </label>
            <input
              id="cos-lib-search"
              className="cos-input"
              type="search"
              value={search}
              placeholder={localize('com_cos_lib_search')}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="cos-pills">
            {pill<StatusFilter>('all', status, setStatus, localize('com_cos_lib_all'))}
            {pill<StatusFilter>('locked', status, setStatus, localize('com_cos_status_locked'))}
            {pill<StatusFilter>('draft', status, setStatus, localize('com_cos_status_draft'))}
          </div>
          <div className="cos-pills">
            {pill<KindFilter>('all', kind, setKind, localize('com_cos_lib_all_kinds'))}
            {pill<KindFilter>('annual_plan', kind, setKind, localize('com_cos_kind_plan'))}
            {pill<KindFilter>('weekly_tasks', kind, setKind, localize('com_cos_kind_weekly'))}
          </div>
        </div>
        {docs.isError && (
          <div className="cos-banner cos-banner-error" role="alert">
            <span className="cos-grow">{localize('com_cos_lib_error')}</span>
            <button type="button" className="cos-btn cos-btn-sm" onClick={() => docs.refetch()}>
              {localize('com_cos_retry')}
            </button>
          </div>
        )}
        {docs.isLoading && (
          <div className="cos-docs" aria-busy="true">
            <div className="cos-skeleton cos-skel-doc" />
            <div className="cos-skeleton cos-skel-doc" />
          </div>
        )}
        {docs.data && rest.length === 0 && (
          <div className="cos-card cos-empty-card">
            {filtered ? (
              <>
                <p>{localize('com_cos_lib_none_filtered')}</p>
                <button
                  type="button"
                  className="cos-btn cos-btn-sm"
                  onClick={() => {
                    setStatus('all');
                    setKind('all');
                    setSearch('');
                  }}
                >
                  {localize('com_cos_lib_clear')}
                </button>
              </>
            ) : (
              <p>{localize(items.length > 0 ? 'com_cos_lib_only_pinned' : 'com_cos_lib_empty')}</p>
            )}
          </div>
        )}
        {rest.length > 0 && (
          <div className="cos-docs" aria-busy={docs.isFetching}>
            {rest.map((doc) => (
              <DocCard key={doc.id} doc={doc} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
