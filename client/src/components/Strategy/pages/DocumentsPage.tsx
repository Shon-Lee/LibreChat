import { useMemo, useState } from 'react';
import { Book } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  dataService,
  EModelEndpoint,
  QueryKeys,
  getEndpointFileConfig,
  mergeFileConfig,
} from 'librechat-data-provider';
import type { StrategyProvenance, StrategyOverview, StrategyRecord } from 'librechat-data-provider';
import type { Localize, SourceInfo } from '../format';
import type { TranslationKeys } from '~/hooks';
import { formatDay, formatShortDay, initials, plainText } from '../format';
import { Label, Page, PageHead, StateBox, useSources } from '../ui';
import { useStrategyOverviewQuery } from '~/data-provider/Strategy';
import { useAuthContext, useLocalize } from '~/hooks';
import { useGetFileConfig } from '~/data-provider';
import { callName } from './AssistantPage';
import { STRATEGY_BASE } from '../shared';
import { Ico } from '../icons';
import { cn } from '~/utils';
import '../screens.css';

type Round = StrategyRecord<'round'>;
/** The current company's cited papers, outside sources, and decided versions. */
export type DocKind = 'book' | 'web' | 'decided';
export type DocTab = 'all' | DocKind;
type Use = { page: string; count: number };
type Who = { name: string; mark: string; tone: string; icon?: string };
export type DocRow = {
  id: string;
  kind: DocKind;
  icon: string;
  name: string;
  sub?: string;
  date?: string;
  who: Who;
  uses: Use[];
  /** An outside source opens in a new tab; a decided page opens in the app. */
  href?: string;
  to?: string;
};

/** Plan pages that cite outside sources, with the name the sidebar gives them. */
export const pageLabels: Record<string, TranslationKeys> = {
  today: 'com_strategy_nav_today',
  'one-page': 'com_strategy_nav_one_page',
  claims: 'com_strategy_nav_claims',
  market: 'com_strategy_nav_market',
  options: 'com_strategy_nav_options',
  'if-then': 'com_strategy_nav_if_then',
  'check-ins': 'com_strategy_nav_check_ins',
  money: 'com_strategy_nav_money',
  notebook: 'com_strategy_nav_notebook',
  'settings/general': 'com_ceo_docs_company_profile',
};

/** Tabs of the page and items of the Tài liệu sidebar (`short` where the full name would not fit). */
export const documentTabs: {
  tab: DocTab;
  path: string;
  icon: string;
  label: TranslationKeys;
  short?: TranslationKeys;
}[] = [
  { tab: 'all', path: 'documents', icon: 'file', label: 'com_ceo_docs_all' },
  { tab: 'book', path: 'documents/books', icon: 'sheet', label: 'com_ceo_docs_books' },
  {
    tab: 'web',
    path: 'documents/web',
    icon: 'globe',
    label: 'com_ceo_docs_web',
    short: 'com_ceo_docs_web_short',
  },
  { tab: 'decided', path: 'documents/decided', icon: 'check', label: 'com_ceo_docs_decided' },
];

const tabOfPath: Record<string, DocTab> = {
  books: 'book',
  web: 'web',
  decided: 'decided',
};

const kindLabel: Record<DocKind, { key: TranslationKeys; tone: 'neutral' | 'blue' | 'green' }> = {
  book: { key: 'com_ceo_docs_kind_book', tone: 'neutral' },
  web: { key: 'com_ceo_docs_kind_web', tone: 'blue' },
  decided: { key: 'com_ceo_docs_kind_decided', tone: 'green' },
};

/** Lowercase without Vietnamese accents, so "bao cao" finds "Báo cáo". */
function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** A provenance by its own required fields, so other `kind` fields (refs, chart series) are skipped. */
function isProvenance(value: object): value is StrategyProvenance {
  const fields = value as Record<string, unknown>;
  switch (fields.kind) {
    case 'web':
      return typeof fields.sourceId === 'string';
    case 'estimate':
      return typeof fields.method === 'string';
    case 'owner':
      return typeof fields.saidAt === 'string';
    case 'company_data':
      return typeof fields.speakerName === 'string';
    case 'record':
      return typeof fields.title === 'string';
    default:
      return false;
  }
}

/** Every provenance inside a value however deep: texts, numbers, block rows, chips. */
export function provenancesIn(
  value: unknown,
  out: StrategyProvenance[] = [],
): StrategyProvenance[] {
  if (Array.isArray(value)) value.forEach((item) => provenancesIn(item, out));
  else if (value && typeof value === 'object') {
    if (isProvenance(value)) out.push(value);
    else Object.values(value).forEach((item) => provenancesIn(item, out));
  }
  return out;
}

/** A source the plan cites: a web page by id, or one of the company's papers by title. */
export type Cited = {
  key: string;
  kind: 'web' | 'record';
  sourceId?: string;
  title?: string;
  outside: boolean;
  /** Plan page → number of places on it that cite this source. */
  pages: Map<string, number>;
};

/** Every source the plan cites, with the pages that cite it. Estimates count the web pages
 *  they were worked out from; the owner's and team leads' own words are not documents. */
export function citations(overview: StrategyOverview): Map<string, Cited> {
  const out = new Map<string, Cited>();
  const add = (page: string, item: Omit<Cited, 'pages'>) => {
    const entry = out.get(item.key) ?? { ...item, pages: new Map<string, number>() };
    entry.outside = entry.outside || item.outside;
    entry.pages.set(page, (entry.pages.get(page) ?? 0) + 1);
    out.set(item.key, entry);
  };
  const web = (page: string, sourceId: string) =>
    add(page, { key: `web:${sourceId}`, kind: 'web', sourceId, outside: true });
  const cite = (page: string, value: unknown) =>
    provenancesIn(value).forEach((provenance) => {
      if (provenance.kind === 'web') web(page, provenance.sourceId);
      else if (provenance.kind === 'estimate')
        (provenance.inputSourceIds ?? []).forEach((id) => web(page, id));
      else if (provenance.kind === 'record' && provenance.title.trim()) {
        const title = provenance.title.trim();
        add(page, {
          key: `record:${title}`,
          kind: 'record',
          title,
          outside: provenance.outside === true,
        });
      }
    });
  const { company } = overview;
  if (company.websiteSourceId) web('settings/general', company.websiteSourceId);
  cite('settings/general', company.profileSummary);
  cite('today', overview.today);
  cite('one-page', [overview.strategy, overview.goals.items]);
  (overview.blocks?.items ?? []).forEach((block) => {
    cite('one-page', block);
    if (block.money) cite('money', block);
  });
  cite('claims', overview.claims.items);
  cite('market', overview.market);
  cite('options', overview.options.items);
  cite('if-then', overview.ifThens.items);
  cite('check-ins', [overview.round, overview.summary]);
  cite('notebook', overview.notebook.items);
  return out;
}

/** Versions the owner signed off: the one-page strategy, chosen directions, closed weekly
 *  rounds and the company notebook. */
export function decidedRows(
  overview: StrategyOverview,
  rounds: Round[],
  owner: Who,
  localize: Localize,
): DocRow[] {
  const rows: DocRow[] = [];
  const page = overview.strategy;
  const parts = (['bottleneck', 'direction', 'notDoing', 'goals'] as const)
    .map((part) => page?.[part]?.decided?.decidedAt)
    .filter((value): value is string => Boolean(value));
  if (parts.length) {
    rows.push({
      id: 'one-page',
      kind: 'decided',
      icon: 'compass',
      name: localize('com_strategy_nav_one_page'),
      sub: localize('com_ceo_docs_onepage_parts', { 0: parts.length, 1: 4 }),
      date: parts.sort().pop(),
      who: owner,
      uses: [{ page: 'one-page', count: 1 }],
      to: 'one-page',
    });
  }
  overview.options.items
    .filter((set) => set.status === 'decided')
    .forEach((set) => {
      const chosen = set.options.find((option) => option.label === set.decidedLabel);
      rows.push({
        id: `options-${set.id}`,
        kind: 'decided',
        icon: 'scale',
        name: plainText(set.question),
        sub: chosen
          ? localize('com_ceo_docs_option_chosen', {
              0: chosen.label,
              1: plainText(chosen.summary),
            })
          : undefined,
        date: set.decidedAt ?? set.updatedAt,
        who: owner,
        uses: [{ page: 'options', count: 1 }],
        to: 'options',
      });
    });
  rounds
    .filter((round) => round.status === 'closed')
    .forEach((round) =>
      rows.push({
        id: `round-${round.id}`,
        kind: 'decided',
        icon: 'chat',
        name: localize('com_ceo_docs_round', { 0: formatShortDay(round.weekOf) }),
        sub: localize('com_ceo_docs_round_sub', { 0: round.questions.length }),
        date: round.closesAt,
        who: {
          name: localize('com_ceo_docs_heads', { 0: round.questions.length }),
          mark: '',
          tone: 'web',
          icon: 'users',
        },
        uses: [{ page: 'check-ins', count: 1 }],
        to: 'check-ins',
      }),
    );
  const notes = overview.notebook.items;
  if (notes.length) {
    rows.push({
      id: 'notebook',
      kind: 'decided',
      icon: 'book',
      name: localize('com_strategy_nav_notebook'),
      sub: localize('com_ceo_docs_notebook_sub', { 0: notes.length }),
      date: notes
        .map((entry) => entry.updatedAt)
        .sort()
        .pop(),
      who: { name: localize('com_ceo_docs_by_advisor'), mark: '', tone: 'ai', icon: 'ai' },
      uses: [{ page: 'notebook', count: 1 }],
      to: 'notebook',
    });
  }
  return rows;
}

/** Newest first; rows without a date go last. */
export function byDate(a: DocRow, b: DocRow): number {
  return (b.date ?? '').localeCompare(a.date ?? '');
}

/** Whether the chat composer takes files in this deployment (file upload can be switched off). */
export function useChatUploads(): boolean {
  const config = useGetFileConfig({ select: (data) => mergeFileConfig(data) });
  if (!config.data) return false;
  return (
    getEndpointFileConfig({ fileConfig: config.data, endpoint: EModelEndpoint.agents }).disabled !==
    true
  );
}

/** A cited paper of the company's own ("Sổ sách"), or an outside one known only by its title. */
export function recordRow(item: Cited, company: Who, localize: Localize): DocRow {
  const title = item.title ?? '';
  return {
    id: `record-${title}`,
    kind: item.outside ? 'web' : 'book',
    icon: item.outside ? 'globe' : 'sheet',
    name: title,
    sub: localize(item.outside ? 'com_ceo_docs_record_outside' : 'com_ceo_docs_record_own'),
    who: item.outside
      ? { name: localize('com_ceo_docs_outside_who'), mark: '', tone: 'web', icon: 'globe' }
      : company,
    uses: Array.from(item.pages, ([page, count]) => ({ page, count })),
  };
}

/** Chat attachments are account-wide; only company-scoped sources and decisions belong here. */
export function useDocumentRows(companyId?: string | null) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const overview = useStrategyOverviewQuery(companyId);
  const rounds = useQuery({
    queryKey: [QueryKeys.strategyRounds, companyId, 'all'],
    queryFn: () =>
      dataService.getStrategyResource(companyId ?? '', 'rounds', { limit: 50 }) as Promise<{
        items: Round[];
      }>,
    enabled: Boolean(companyId),
    staleTime: 60_000,
  });
  const cited = useMemo(
    () => (overview.data ? citations(overview.data) : new Map<string, Cited>()),
    [overview.data],
  );
  const ids = useMemo(
    () => Array.from(cited.values()).flatMap((item) => (item.sourceId ? [item.sourceId] : [])),
    [cited],
  );
  const sources = useSources(companyId, ids);
  const ownerName = callName(user?.name || user?.username) || localize('com_ceo_docs_you');
  const companyName = overview.data?.company.name || localize('com_ceo_company_unnamed');
  const rows = useMemo(() => {
    const owner: Who = { name: ownerName, mark: initials(ownerName), tone: 'ceo' };
    const company: Who = {
      name: companyName,
      mark: companyName.charAt(0).toUpperCase(),
      tone: 'ceo',
    };
    const list: DocRow[] = [];
    cited.forEach((item) => {
      if (item.kind === 'record') {
        list.push(recordRow(item, company, localize));
        return;
      }
      const source: SourceInfo | undefined = item.sourceId ? sources[item.sourceId] : undefined;
      if (!source) return;
      const who = source.publisher || hostOf(source.url);
      list.push({
        id: `web-${item.sourceId}`,
        kind: 'web',
        icon: 'globe',
        name: source.title,
        sub: hostOf(source.url),
        date: source.publishedAt,
        who: { name: who, mark: who.charAt(0).toUpperCase(), tone: 'web' },
        uses: Array.from(item.pages, ([page, count]) => ({ page, count })),
        href: source.url,
      });
    });
    if (overview.data) {
      list.push(...decidedRows(overview.data, rounds.data?.items ?? [], owner, localize));
    }
    return list.sort(byDate);
  }, [cited, sources, overview.data, rounds.data, ownerName, companyName, localize]);
  const counts: Record<DocTab, number> = { all: rows.length, book: 0, web: 0, decided: 0 };
  rows.forEach((row) => (counts[row.kind] += 1));
  return { rows, counts, overview };
}

/** An outside source opens in a new tab; a decided page opens in the app. */
function DocName({ row }: { row: DocRow }) {
  if (row.href)
    return (
      <a className="dtl" href={row.href} target="_blank" rel="noopener noreferrer">
        {row.name}
      </a>
    );
  if (row.to)
    return (
      <Link className="dtl" to={`${STRATEGY_BASE}/${row.to}`}>
        {row.name}
      </Link>
    );
  return <span className="dtl">{row.name}</span>;
}

function Uses({ row }: { row: DocRow }) {
  const localize = useLocalize();
  const { shown, more, places } = usesSummary(row.uses);
  const all = row.uses
    .map(({ page, count }) =>
      localize('com_ceo_docs_page_places', {
        0: localize(pageLabels[page] ?? 'com_strategy_nav_today'),
        1: count,
      }),
    )
    .join(', ');
  return (
    <span className="duse" title={all}>
      {shown.map(({ page }, index) => (
        <span key={page}>
          {index > 0 && ', '}
          <Link className="lk" to={`${STRATEGY_BASE}/${page}`}>
            {localize(pageLabels[page] ?? 'com_strategy_nav_today')}
          </Link>
        </span>
      ))}
      {more > 0 && <span className="muted"> +{more}</span>}
      {places > 1 && (
        <span className="muted"> · {localize('com_ceo_docs_places', { 0: places })}</span>
      )}
    </span>
  );
}

/** The two pages that cite a source most, how many more, and all the places it is cited. */
export function usesSummary(uses: Use[], max = 2) {
  const sorted = [...uses].sort((a, b) => b.count - a.count);
  return {
    shown: sorted.slice(0, max),
    more: Math.max(0, sorted.length - max),
    places: uses.reduce((sum, use) => sum + use.count, 0),
  };
}

const emptyKey: Record<DocTab, TranslationKeys> = {
  all: 'com_ceo_docs_empty_all',
  book: 'com_ceo_docs_empty_books',
  web: 'com_ceo_docs_empty_web',
  decided: 'com_ceo_docs_empty_decided',
};

export default function DocumentsPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { kind } = useParams();
  const tab: DocTab = tabOfPath[kind ?? ''] ?? 'all';
  const { rows, counts, overview } = useDocumentRows(companyId);
  const [query, setQuery] = useState('');
  const needle = fold(query.trim());
  const shown = rows.filter(
    (row) =>
      (tab === 'all' || row.kind === tab) &&
      (!needle || fold(`${row.name} ${row.sub ?? ''} ${row.who.name}`).includes(needle)),
  );
  const open = (row: DocRow) => {
    if (row.href) window.open(row.href, '_blank', 'noopener,noreferrer');
    else if (row.to) navigate(`${STRATEGY_BASE}/${row.to}`);
  };
  const header = (
    <PageHead
      title={localize('com_ceo_rail_documents')}
      icon={Book}
      count={counts.all || undefined}
    />
  );
  const empty = needle ? 'com_ceo_docs_no_match' : emptyKey[tab];
  let body;
  if (!companyId || overview.isLoading) body = <StateBox kind="loading" />;
  else if (overview.isError) body = <StateBox kind="error" onRetry={() => overview.refetch()} />;
  else if (!shown.length) body = <StateBox kind="empty">{localize(empty)}</StateBox>;
  else
    body = (
      <div className="tbw">
        <table className="tb2 stack docs">
          <thead>
            <tr>
              <th>{localize('com_ceo_docs_col_name')}</th>
              <th>{localize('com_ceo_docs_col_kind')}</th>
              <th>{localize('com_ceo_docs_col_used')}</th>
              <th>{localize('com_ceo_docs_col_date')}</th>
              <th>{localize('com_ceo_docs_col_from')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr
                key={row.id}
                className={cn((row.href || row.to) && 'click')}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('a, button')) return;
                  open(row);
                }}
              >
                <td data-l={localize('com_ceo_docs_col_name')}>
                  <div className="dname">
                    <span className="dic" aria-hidden="true">
                      <Ico n={row.icon} size="sm" />
                    </span>
                    <div className="grow">
                      <DocName row={row} />
                      {row.sub && <div className="muted sm2 dsub">{row.sub}</div>}
                    </div>
                  </div>
                </td>
                <td data-l={localize('com_ceo_docs_col_kind')}>
                  <Label tone={kindLabel[row.kind].tone}>{localize(kindLabel[row.kind].key)}</Label>
                </td>
                <td data-l={localize('com_ceo_docs_col_used')}>
                  <Uses row={row} />
                </td>
                <td data-l={localize('com_ceo_docs_col_date')} className="nowrap">
                  {row.date ? formatDay(row.date) : <span className="muted">—</span>}
                </td>
                <td data-l={localize('com_ceo_docs_col_from')}>
                  <span className="row dwho">
                    <span className={cn('av', row.who.tone)} aria-hidden="true">
                      {row.who.icon ? <Ico n={row.who.icon} size="xs" /> : row.who.mark}
                    </span>
                    <span className="grow">{row.who.name}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <>
      {header}
      <Page>
        <div className="row dtools">
          <nav className="seg dtabs" aria-label={localize('com_ceo_docs_tabs')}>
            {documentTabs.map((item) => (
              <Link
                key={item.tab}
                to={`${STRATEGY_BASE}/${item.path}`}
                className={cn(tab === item.tab && 'on')}
                aria-current={tab === item.tab ? 'page' : undefined}
              >
                {localize(item.label)}
              </Link>
            ))}
          </nav>
          <span className="grow" />
          <label className="dsearch">
            <Ico n="search" size="sm" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={localize('com_ceo_docs_search')}
              aria-label={localize('com_ceo_docs_search')}
            />
          </label>
        </div>
        {body}
      </Page>
    </>
  );
}
