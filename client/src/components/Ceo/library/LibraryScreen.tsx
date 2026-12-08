import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CEO_FUNCTIONS, computeWeeklyProgress } from 'librechat-data-provider';
import {
  ArrowLeft,
  CalendarDays,
  Database,
  FileSpreadsheet,
  MessageSquare,
  Pin,
  Search,
  Upload,
} from 'lucide-react';
import type {
  CeoDoc,
  CeoFile,
  CeoDocKind,
  CeoDocStatus,
  CeoOverview,
} from 'librechat-data-provider';
import { useCeoDocsQuery, useCeoFilesQuery } from '~/data-provider';
import { SOURCE_LABEL, STATUS_LABEL, formatDate, formatNumber } from '../format';
import { chatPath, libraryDocPath, PLAN_PATHS } from '../paths';
import { EXT_CLASS, extLabel } from '../chat/FilePill';
import { FN_ACCENT } from '../LiquidSidebar';
import DocView from '../plan/DocView';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

type StatusFilter = 'all' | Exclude<CeoDocStatus, 'old'>;
type KindFilter = 'all' | CeoDocKind | 'files';

interface DocGroup {
  key: string;
  doc: CeoDoc;
  older: CeoDoc[];
}

function groupKey(doc: CeoDoc): string {
  return doc.kind === 'annual_plan' ? `plan:${doc.seriesId}` : `week:${doc.content.weekOf}`;
}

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

/** Mini SVG Blueprint Preview so annual plans vs weekly tasks are distinguishable in 0.2s. */
function DocMiniBlueprint({ doc }: { doc: CeoDoc }) {
  if (doc.kind === 'annual_plan') {
    const budgets = CEO_FUNCTIONS.map((k) => {
      const fn = doc.content.functions.find((f) => f.key === k);
      return fn ? fn.targets.reduce((s, t) => s + t.budget, 0) : 0;
    });
    const maxB = Math.max(...budgets, 1);
    return (
      <svg className="cos-doc-thumb" viewBox="0 0 68 36" aria-hidden="true">
        {CEO_FUNCTIONS.map((k, idx) => {
          const val = budgets[idx];
          const h = budgets.some((b) => b > 0)
            ? Math.max(7, Math.round((val / maxB) * 28))
            : 12 + ((idx * 5) % 16);
          return (
            <rect
              key={k}
              x={4 + idx * 12.5}
              y={33 - h}
              width="9"
              height={h}
              rx="2.5"
              fill={FN_ACCENT[k]}
              opacity="0.88"
            />
          );
        })}
      </svg>
    );
  }

  const p = computeWeeklyProgress(doc.content);
  const total = Math.max(1, p.done + p.accepted + p.suggested);
  const r = 13;
  const c = 2 * Math.PI * r;
  const doneLen = (p.done / total) * c;
  const accLen = (p.accepted / total) * c;

  return (
    <svg className="cos-doc-thumb" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r={r} fill="none" stroke="var(--line2)" strokeWidth="4.5" />
      {doneLen > 0 && (
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="var(--green)"
          strokeWidth="4.5"
          strokeDasharray={`${doneLen} ${c}`}
          transform="rotate(-90 20 20)"
        />
      )}
      {accLen > 0 && (
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="var(--pri)"
          strokeWidth="4.5"
          strokeDasharray={`${accLen} ${c}`}
          strokeDashoffset={-doneLen}
          transform="rotate(-90 20 20)"
        />
      )}
      <text x="20" y="23.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor">
        {p.done}/{total}
      </text>
    </svg>
  );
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
      data-kind={doc.kind}
      data-status={doc.status}
      data-pinned={pinned || undefined}
      aria-labelledby={titleId}
    >
      <div className="cos-doc-toprow">
        <div className="cos-doc-topmeta">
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
        </div>
        <DocMiniBlueprint doc={doc} />
      </div>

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
                  aria-label={localize('com_cos_version', { v: item.version })}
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
      {file.numbers.length > 0 && (
        <div className="cos-file-kpis num" aria-hidden="true">
          {file.numbers.slice(0, 3).map((item, idx) => (
            <span key={`${item.label}-${idx}`} className="cos-file-kpi">
              <small>{item.label}</small>
              <b>{formatNumber(item.value)}</b>
            </span>
          ))}
        </div>
      )}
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

/** View 4 of the plan screen: everything the advisor has produced, with visual blueprints. */
export default function LibraryScreen({
  docId,
  overview,
}: {
  docId?: string;
  overview?: CeoOverview;
}) {
  const localize = useLocalize();
  const { company, askAdvisor, attachFile } = useCeo();
  const year = new Date().getMonth() >= 8 ? new Date().getFullYear() + 1 : new Date().getFullYear();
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
      <section
        className="cos-card cos-vault"
        aria-labelledby="cos-vault-title"
        data-testid="cos-vault"
      >
        <div className="cos-vault-head">
          <Database size={20} strokeWidth={1.5} aria-hidden="true" />
          <div className="cos-grow">
            <h2 id="cos-vault-title">{localize('com_cos_vault_title')}</h2>
            <p className="cos-muted cos-small cos-m0">{localize('com_cos_vault_sub')}</p>
          </div>
          <button type="button" className="cos-btn cos-btn-pri" onClick={attachFile}>
            <Upload size={15} aria-hidden="true" />
            {localize('com_cos_vault_upload')}
          </button>
        </div>
        <ul className="cos-vault-tiers" aria-label={localize('com_cos_vault_tiers')}>
          {(['file', 'owner', 'estimate'] as const).map((tier) => (
            <li key={tier}>
              <span className="cos-src" data-source={tier}>
                {localize(SOURCE_LABEL[tier])}
              </span>
              <small className="cos-muted">{localize(`com_cos_vault_tier_${tier}`)}</small>
            </li>
          ))}
        </ul>
      </section>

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
        {(filtered || !loaded || total > 0) && (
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
        )}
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
            {filtered && (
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
            )}
            {!filtered && groups.length > 0 && <p>{localize('com_cos_lib_only_pinned')}</p>}
            {!filtered && groups.length === 0 && (
              <>
                <h3>{localize('com_cos_lib_empty_title')}</h3>
                <p>{localize('com_cos_lib_empty')}</p>
                <button
                  type="button"
                  className="cos-btn cos-btn-pri"
                  onClick={() => askAdvisor(localize('com_cos_starter_plan_text', { year }))}
                >
                  {localize('com_cos_lib_ask_plan')}
                </button>
              </>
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
