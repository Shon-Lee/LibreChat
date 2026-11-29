import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { dataService, QueryKeys } from 'librechat-data-provider';
import {
  Archive,
  ArchiveRestore,
  CircleCheck,
  CircleQuestionMark,
  Handshake,
  Heart,
  MessageSquare,
  MessageSquareQuote,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { StrategyProvenance, StrategyRecord } from 'librechat-data-provider';
import type { LucideIcon } from 'lucide-react';
import type { TranslationKeys } from '~/hooks';
import type { SourceInfo } from '../format';
import {
  useStrategyNotebookDeleteMutation,
  useStrategyNotebookPatchMutation,
  useStrategyOverviewQuery,
} from '~/data-provider/Strategy';
import {
  Btn,
  Page,
  PageHead,
  Sources,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import { formatDay, plainText } from '../format';
import { useAdvisor } from '../Advisor';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';
import './notebook.css';

type Entry = StrategyRecord<'notebook'>;
type EntryType = Entry['type'];
type Status = Entry['status'];

/** Group order and names, as the owner reads the notebook. */
const groups: ReadonlyArray<{
  type: EntryType;
  key: TranslationKeys;
  icon: LucideIcon;
  tone: string;
}> = [
  { type: 'decision', key: 'com_ceo_notebook_group_decision', icon: CircleCheck, tone: 'green' },
  { type: 'fact', key: 'com_ceo_notebook_group_fact', icon: ShieldCheck, tone: 'blue' },
  {
    type: 'owner_claim',
    key: 'com_ceo_notebook_group_owner_claim',
    icon: MessageSquareQuote,
    tone: 'amber',
  },
  { type: 'promise', key: 'com_ceo_notebook_group_promise', icon: Handshake, tone: '' },
  {
    type: 'open_question',
    key: 'com_ceo_notebook_group_open_question',
    icon: CircleQuestionMark,
    tone: 'red',
  },
  {
    type: 'owner_preference',
    key: 'com_ceo_notebook_group_owner_preference',
    icon: Heart,
    tone: 'muted',
  },
];

/** Lowercase without Vietnamese accents, so "no khach" finds "Nợ khách". */
function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

function entryProvenances(entry: Entry): StrategyProvenance[] {
  return [...(entry.provenance ? [entry.provenance] : []), ...provenancesOf(entry.text)];
}

/** The overview carries active entries; the notebook list adds archived ones. Keep the newest copy. */
function mergeEntries(...lists: (Entry[] | undefined)[]): Entry[] {
  const byId = new Map<string, Entry>();
  lists.forEach((list) =>
    (list ?? []).forEach((entry) => {
      const known = byId.get(entry.id);
      if (!known || entry.updatedAt > known.updatedAt) byId.set(entry.id, entry);
    }),
  );
  return Array.from(byId.values());
}

/** Promises read by due date (soonest first); everything else newest first. */
function byDate(type: EntryType) {
  return (a: Entry, b: Entry) =>
    type === 'promise' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
}

/** The API's stable error code (`{ error: { code } }`) from a failed request. */
function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined;
  const { response } = error as { response?: { data?: { error?: { code?: unknown } } } };
  const code = response?.data?.error?.code;
  return typeof code === 'string' ? code : undefined;
}

function EntryRow({
  entry,
  companyId,
  sources,
}: {
  entry: Entry;
  companyId: string;
  sources: Record<string, SourceInfo>;
}) {
  const localize = useLocalize();
  const patch = useStrategyNotebookPatchMutation(companyId);
  const remove = useStrategyNotebookDeleteMutation(companyId);
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) editorRef.current?.focus();
  }, [editing]);
  if (remove.isSuccess) return null;
  const text = plainText(entry.text);
  const quote = entry.quote?.trim();
  const provenances = entryProvenances(entry);
  const busy = patch.isLoading || remove.isLoading;
  const archived = entry.status === 'archived';
  const save = () => {
    const value = draft?.trim();
    if (!value) return;
    if (value === text) {
      setDraft(null);
      return;
    }
    patch.mutate(
      { itemId: entry.id, payload: { text: value, quote: quote ? entry.quote : value } },
      { onSuccess: () => setDraft(null) },
    );
  };
  const deleteError =
    errorCode(remove.error) === 'REFERENCED'
      ? 'com_strategy_notebook_referenced'
      : 'com_ceo_notebook_action_error';
  return (
    <li className={cn('ceo-nb-rw', editing && 'edit')}>
      <div className="rowb">
        {editing ? (
          <div className="ceo-col">
            <textarea
              ref={editorRef}
              className="ceo-in"
              value={draft}
              maxLength={4000}
              aria-label={localize('com_ceo_notebook_edit_label')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDraft(null);
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) save();
              }}
            />
            <p className="mut xs2">{localize('com_ceo_notebook_edit_hint')}</p>
            <div className="ceo-row">
              <Btn primary small onClick={save} disabled={busy || !draft.trim()}>
                {localize('com_ceo_save')}
              </Btn>
              <Btn small onClick={() => setDraft(null)}>
                {localize('com_ceo_cancel')}
              </Btn>
            </div>
          </div>
        ) : (
          <p className={cn('tx', !('numbers' in entry.text) && 'own')}>
            <Txt value={entry.text} sources={sources} />
          </p>
        )}
        {quote && quote !== text && (
          <p className="ceo-nb-quote">{localize('com_ceo_notebook_quote', { 0: quote })}</p>
        )}
        {provenances.length > 0 ? (
          <Sources provenances={provenances} sources={sources} />
        ) : (
          <div className="ceo-src">
            {localize('com_ceo_sources')} {localize('com_ceo_notebook_by_advisor')}
          </div>
        )}
        {patch.isError && (
          <p role="alert" className="ceo-err">
            {localize('com_ceo_notebook_action_error')}
          </p>
        )}
        {remove.isError && (
          <p role="alert" className="ceo-err">
            {localize(deleteError)}
          </p>
        )}
        {confirming && (
          <div className="ceo-nb-confirm" role="group" aria-label={localize('com_strategy_delete')}>
            <span>{localize('com_ceo_notebook_delete_confirm')}</span>
            <Btn
              small
              className="danger"
              disabled={busy}
              onClick={() => remove.mutate(entry.id, { onSettled: () => setConfirming(false) })}
            >
              {localize('com_strategy_delete')}
            </Btn>
            <Btn small onClick={() => setConfirming(false)}>
              {localize('com_ceo_cancel')}
            </Btn>
          </div>
        )}
      </div>
      <time className="ndt" dateTime={entry.date}>
        {entry.type === 'promise'
          ? localize('com_ceo_notebook_due', { 0: formatDay(entry.date) })
          : formatDay(entry.date)}
      </time>
      <div className="acts">
        <Btn
          ghost
          className="ic"
          icon={Pencil}
          title={localize('com_strategy_edit')}
          aria-label={localize('com_strategy_edit')}
          disabled={busy || editing}
          onClick={() => {
            setConfirming(false);
            setDraft(text);
          }}
        />
        <Btn
          ghost
          className="ic"
          icon={archived ? ArchiveRestore : Archive}
          title={localize(archived ? 'com_ceo_notebook_restore' : 'com_ceo_notebook_archive')}
          aria-label={localize(archived ? 'com_ceo_notebook_restore' : 'com_ceo_notebook_archive')}
          disabled={busy}
          onClick={() =>
            patch.mutate({
              itemId: entry.id,
              payload: { status: archived ? 'active' : 'archived' },
            })
          }
        />
        <Btn
          ghost
          className="ic"
          icon={Trash2}
          title={localize('com_strategy_delete')}
          aria-label={localize('com_strategy_delete')}
          disabled={busy}
          onClick={() => {
            setDraft(null);
            setConfirming(true);
          }}
        />
      </div>
    </li>
  );
}

export default function NotebookPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const [params, setParams] = useSearchParams();
  const overview = useStrategyOverviewQuery(companyId);
  const list = useQuery({
    queryKey: [QueryKeys.strategyNotebook, companyId, 'all'],
    queryFn: () =>
      dataService.getStrategyResource(companyId ?? '', 'notebook', { limit: 100 }) as Promise<{
        items: Entry[];
      }>,
    enabled: Boolean(companyId),
    staleTime: 30_000,
  });
  const [type, setType] = useState<EntryType | 'all'>('all');
  const [status, setStatus] = useState<Status>('active');
  const q = params.get('q') ?? '';
  const needle = fold(q.trim());
  const entries = useMemo(
    () => mergeEntries(overview.data?.notebook.items, list.data?.items),
    [overview.data, list.data],
  );
  const visible = useMemo(
    () =>
      entries.filter(
        (entry) =>
          entry.status === status &&
          (type === 'all' || entry.type === type) &&
          (!needle || fold(`${plainText(entry.text)} ${entry.quote ?? ''}`).includes(needle)),
      ),
    [entries, status, type, needle],
  );
  const sources = useSources(companyId, webSourceIds(visible.flatMap(entryProvenances)));
  const filtered = type !== 'all' || status !== 'active' || Boolean(q);
  const setQuery = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  };
  const clearFilters = () => {
    setType('all');
    setStatus('active');
    setQuery('');
  };
  const askAdvisor = (
    <Btn
      small
      icon={MessageSquare}
      disabled={!advisor.ready}
      title={advisor.reason ? localize(advisor.reason) : undefined}
      onClick={() => advisor.open(localize('com_strategy_starter_notebook'))}
    >
      {localize('com_strategy_ask_advisor')}
    </Btn>
  );
  const head = (
    <PageHead
      group={localize('com_ceo_strategy_year', { 0: strategyYear(overview.data) })}
      title={localize('com_strategy_nav_notebook')}
      count={visible.length || undefined}
      actions={askAdvisor}
    />
  );
  if (!companyId || overview.isLoading || list.isLoading)
    return (
      <>
        {head}
        <Page>
          <StateBox kind="loading" />
        </Page>
      </>
    );
  if (overview.isError || list.isError)
    return (
      <>
        {head}
        <Page>
          <StateBox
            kind="error"
            onRetry={() => {
              if (overview.isError) overview.refetch();
              if (list.isError) list.refetch();
            }}
          />
        </Page>
      </>
    );
  const company: string = companyId;
  const shown = groups.filter((group) => type === 'all' || group.type === type);
  return (
    <>
      {head}
      <div className="ceo-nb-bar">
        <div
          className="ceo-nb-chips"
          role="group"
          aria-label={localize('com_strategy_filter_type')}
        >
          <button
            type="button"
            className={cn('ceo-nb-chip', type === 'all' && 'on')}
            aria-pressed={type === 'all'}
            onClick={() => setType('all')}
          >
            {localize('com_strategy_filter_all')}
          </button>
          {groups.map((group) => (
            <button
              key={group.type}
              type="button"
              className={cn('ceo-nb-chip', type === group.type && 'on')}
              aria-pressed={type === group.type}
              onClick={() => setType(group.type)}
            >
              {localize(group.key)}
            </button>
          ))}
        </div>
        <div
          className="ceo-nb-seg"
          role="group"
          aria-label={localize('com_strategy_filter_status')}
        >
          {(['active', 'archived'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={cn(status === value && 'on')}
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
            >
              {localize(value === 'active' ? 'com_strategy_active' : 'com_ceo_notebook_archived')}
            </button>
          ))}
        </div>
        <label className="ceo-nb-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={localize('com_ceo_search_placeholder')}
            aria-label={localize('com_ceo_search_placeholder')}
          />
        </label>
      </div>
      <div className="ceo-scroll">
        {entries.length === 0 && (
          <div className="ceo-pg">
            <div className="ceo-state" role="status">
              <p>{localize('com_ceo_notebook_empty')}</p>
              {askAdvisor}
            </div>
          </div>
        )}
        {entries.length > 0 && visible.length === 0 && (
          <div className="ceo-pg">
            <div className="ceo-state" role="status">
              <p>{localize('com_ceo_notebook_no_match')}</p>
              {filtered && <Btn onClick={clearFilters}>{localize('com_ceo_notebook_clear')}</Btn>}
            </div>
          </div>
        )}
        {shown.map((group) => {
          const rows = visible
            .filter((entry) => entry.type === group.type)
            .sort(byDate(group.type));
          if (!rows.length) return null;
          const Icon = group.icon;
          const headingId = `ceo-nb-${group.type}`;
          return (
            <section key={group.type} className="ceo-nb-group" aria-labelledby={headingId}>
              <h2 id={headingId} className="ceo-nb-gh">
                <Icon aria-hidden="true" className={group.tone || undefined} />
                {localize(group.key)}
                <span className="c">{rows.length}</span>
              </h2>
              <ul className="ceo-nb-rows">
                {rows.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} companyId={company} sources={sources} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
