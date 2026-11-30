import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { computeWeeklyProgress } from 'librechat-data-provider';
import { ArrowLeft, CalendarDays, FileSpreadsheet, MessageSquare, Pin, Search } from 'lucide-react';
import type {
  CeoDoc,
  CeoFile,
  CeoDocKind,
  CeoDocStatus,
  CeoOverview,
} from 'librechat-data-provider';
import { useCeoDocsQuery, useCeoFilesQuery } from '~/data-provider';
import { STATUS_LABEL, formatDate, formatNumber } from '../format';
import { chatPath, libraryDocPath, PLAN_PATHS } from '../paths';
import { EXT_CLASS, extLabel } from '../chat/FilePill';
import DocView from '../plan/DocView';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

type StatusFilter = 'all' | Exclude<CeoDocStatus, 'old'>;
type KindFilter = 'all' | CeoDocKind | 'files';

/** One card per plan series or per week: versions of the same thing never repeat in the list. */
interface DocGroup {
  key: string;
  doc: CeoDoc;
  older: CeoDoc[];
}

function groupKey(doc: CeoDoc): string {
  return doc.kind === 'annual_plan' ? `plan:${doc.seriesId}` : `week:${doc.content.weekOf}`;
}

/** Docs arrive newest first; the newest of each group leads, the rest become its earlier versions. */
export function groupDocs(docs: CeoDoc[]): DocGroup[] {
  const groups = new Map<string, DocGroup>();
  for (const doc of docs) {
    const key = groupKey(doc);
    const group = groups.get(key);
    if (group) {
      group.older.push(doc);
    } else {
      groups.set(key, { key, doc, older: [] });
    }
  }
  return [...groups.values()];
}

function DocCard({
  doc,
  older = [],
  pinned = false,
}: {
  doc: CeoDoc;
  older?: CeoDoc[];
  pinned?: boolean;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { mode } = useCeo();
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
        {doc.sourceFileIds.length > 0 && (
          <div>
            <dt>{localize('com_cos_lib_sources')}</dt>
            <dd className="num">
              {localize('com_cos_lib_sources_n', { n: doc.sourceFileIds.length })}
            </dd>
          </div>
        )}
        {doc.mode === 'demo' && mode !== 'demo' && (
          <div>
            <dt>{localize('com_cos_lib_source')}</dt>
            <dd>{localize('com_cos_demo_doc')}</dd>
          </div>
        )}
      </dl>
      {older.length > 0 && (
        <details className="cos-doc-older">
          <summary>{localize('com_cos_lib_older', { n: older.length })}</summary>
          <ul>
            {older.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="cos-link"
                  onClick={() => navigate(libraryDocPath(item.id))}
                >
                  {localize('com_cos_version', { v: item.version })}
                </button>
                <span className="cos-muted">
                  {localize(STATUS_LABEL[item.status])}, {formatDate(item.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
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

function FileCard({ file, usedBy }: { file: CeoFile; usedBy: CeoDoc[] }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const titleId = `cos-file-${file.id}`;
  const latest = usedBy[0];
  return (
    <article className="cos-doc cos-doc-file" aria-labelledby={titleId}>
      <header>
        <span className={EXT_CLASS[file.kind]} aria-hidden="true">
          {extLabel(file.name)}
        </span>
        <span className="cos-doc-kind">{localize('com_cos_kind_files')}</span>
      </header>
      <h3 id={titleId} className="cos-doc-file-name">
        {file.name}
      </h3>
      <p>{file.summary}</p>
      <dl className="cos-kv cos-kv-row">
        <div>
          <dt>{localize('com_cos_lib_uploaded')}</dt>
          <dd className="num">{formatDate(file.uploadedAt)}</dd>
        </div>
        <div>
          <dt>{localize('com_cos_file_used_by')}</dt>
          <dd>
            {latest
              ? `${latest.title}, ${localize('com_cos_version', { v: latest.version }).toLowerCase()}`
              : localize('com_cos_file_unused')}
          </dd>
        </div>
      </dl>
      {file.numbers.length > 0 && (
        <details className="cos-doc-older">
          <summary>{localize('com_cos_file_numbers', { n: file.numbers.length })}</summary>
          <ul>
            {file.numbers.map((item, index) => (
              <li key={`${item.label}-${index}`}>
                <span>{item.label}</span>
                <b className="num">{formatNumber(item.value)}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {latest && (
        <footer>
          <button
            type="button"
            className="cos-btn cos-btn-xs"
            onClick={() => navigate(libraryDocPath(latest.id))}
          >
            {localize('com_cos_file_open_plan')}
          </button>
        </footer>
      )}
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

  const showFiles = kind === 'all' || kind === 'files';
  const docs = useCeoDocsQuery(company.id, {
    status: status === 'all' ? undefined : status,
    kind: kind === 'all' || kind === 'files' ? undefined : kind,
    q: q || undefined,
  });
  const allDocs = useCeoDocsQuery(company.id, {});
  const files = useCeoFilesQuery(company.id, { q: q || undefined });
  const groups = useMemo(() => groupDocs(docs.data?.items ?? []), [docs.data?.items]);
  const fileList = showFiles && status === 'all' ? (files.data?.items ?? []) : [];
  const usedBy = useMemo(() => {
    const map = new Map<string, CeoDoc[]>();
    for (const doc of allDocs.data?.items ?? []) {
      for (const fileId of doc.sourceFileIds) {
        map.set(fileId, [...(map.get(fileId) ?? []), doc]);
      }
    }
    return map;
  }, [allDocs.data?.items]);

  if (docId) {
    return <Reader docId={docId} overview={overview} />;
  }

  const pinned = [overview?.plan, overview?.weekly, overview?.pendingPlan]
    .filter((doc): doc is CeoDoc => doc != null)
    .slice(0, 4);
  const pinnedKeys = new Set(pinned.map(groupKey));
  const filtered = status !== 'all' || kind !== 'all' || q.length > 0;
  const unpinned = filtered ? groups : groups.filter((group) => !pinnedKeys.has(group.key));
  const rest = kind === 'files' ? [] : unpinned;
  const total = (kind === 'files' ? 0 : groups.length) + fileList.length;
  const loaded = docs.data != null && (!showFiles || files.data != null);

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
              <DocCard
                key={doc.id}
                doc={doc}
                pinned
                older={
                  groups
                    .find((group) => group.key === groupKey(doc))
                    ?.older.filter((item) => !pinned.some((p) => p.id === item.id)) ?? []
                }
              />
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
          {loaded && (
            <span className="cos-muted cos-small">
              {localize('com_cos_lib_count', { n: total })}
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
          <div className="cos-pills cos-pills-scroll">
            {pill<KindFilter>('all', kind, setKind, localize('com_cos_lib_all_kinds'))}
            {pill<KindFilter>('annual_plan', kind, setKind, localize('com_cos_kind_plan'))}
            {pill<KindFilter>('weekly_tasks', kind, setKind, localize('com_cos_kind_weekly'))}
            {pill<KindFilter>('files', kind, setKind, localize('com_cos_kind_files'))}
          </div>
          {kind !== 'files' && (
            <div className="cos-pills cos-pills-scroll cos-pills-group">
              {pill<StatusFilter>('all', status, setStatus, localize('com_cos_lib_all'))}
              {pill<StatusFilter>('locked', status, setStatus, localize('com_cos_status_locked'))}
              {pill<StatusFilter>('draft', status, setStatus, localize('com_cos_status_draft'))}
            </div>
          )}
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
        {loaded && rest.length === 0 && fileList.length === 0 && (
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
              <p>{localize(groups.length > 0 ? 'com_cos_lib_only_pinned' : 'com_cos_lib_empty')}</p>
            )}
          </div>
        )}
        {rest.length > 0 && (
          <div className="cos-docs" aria-busy={docs.isFetching}>
            {rest.map((group) => (
              <DocCard key={group.key} doc={group.doc} older={group.older} />
            ))}
          </div>
        )}
        {fileList.length > 0 && (
          <>
            <h3 className="cos-section-h cos-lib-files-h">
              <FileSpreadsheet size={15} aria-hidden="true" />
              {localize('com_cos_kind_files')}
            </h3>
            <div className="cos-docs" aria-busy={files.isFetching}>
              {fileList.map((file) => (
                <FileCard key={file.id} file={file} usedBy={usedBy.get(file.id) ?? []} />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
