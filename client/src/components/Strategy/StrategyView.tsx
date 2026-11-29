import { Fragment, useEffect, useMemo, useState } from 'react';
import * as Menu from '@ariakit/react/menu';
import { useAtomValue, useSetAtom } from 'jotai';
import { Check, LogOut, Plus } from 'lucide-react';
import { GearIcon, DropdownMenuSeparator } from '@librechat/client';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { StrategyOverview } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import {
  useStrategyOverviewQuery,
  useStrategyCompaniesQuery,
  useStrategyActiveCompanyQuery,
  useSelectStrategyCompanyMutation,
} from '~/data-provider/Strategy';
import SettingsPage, { fontSizeAtom, fontSizeClass, settingsSections } from './pages/SettingsPage';
import DocumentsPage, { documentTabs, useDocumentRows } from './pages/DocumentsPage';
import AssistantPage, { chatTitle, useAdvisorChats } from './pages/AssistantPage';
import { useAuthContext, useDocumentTitle, useLocalize } from '~/hooks';
import { AdvisorPanel, AdvisorProvider, useAdvisor } from './Advisor';
import { settingsOpenAtom } from '~/components/Nav/Settings';
import CheckInsPage from './pages/CheckInsPage';
import NotebookPage from './pages/NotebookPage';
import OnePagePage from './pages/OnePagePage';
import OptionsPage from './pages/OptionsPage';
import ClaimsPage from './pages/ClaimsPage';
import MarketPage from './pages/MarketPage';
import IfThenPage from './pages/IfThenPage';
import MoneyPage from './pages/MoneyPage';
import TodayPage from './pages/TodayPage';
import StartPage from './pages/StartPage';
import { STRATEGY_BASE } from './shared';
import { initials } from './format';
import { strategyYear } from './ui';
import { Ico } from './icons';
import { cn } from '~/utils';
import './screens.css';

type NavItem = { page: string; label: TranslationKeys; icon: string };
export type Section = 'plan' | 'documents' | 'assistant' | 'settings';

const homeItem: NavItem = { page: 'today', label: 'com_strategy_nav_today', icon: 'home' };
/** The plan sidebar of mockup v5 (`SB()`); the company notebook lives under Tài liệu. */
const groupItems: NavItem[] = [
  { page: 'one-page', label: 'com_strategy_nav_one_page', icon: 'compass' },
  { page: 'claims', label: 'com_strategy_nav_claims', icon: 'flag' },
  { page: 'market', label: 'com_strategy_nav_market', icon: 'globe' },
  { page: 'options', label: 'com_strategy_nav_options', icon: 'scale' },
  { page: 'if-then', label: 'com_strategy_nav_if_then', icon: 'shield' },
  { page: 'check-ins', label: 'com_strategy_nav_check_ins', icon: 'chat' },
  { page: 'money', label: 'com_strategy_nav_money', icon: 'money' },
];

/** The four rail sections of mockup v4 screen 10, the separator before Cài đặt. */
const railItems: { section: Section; page: string; icon: string; label: TranslationKeys }[] = [
  { section: 'plan', page: 'today', icon: 'layers', label: 'com_ceo_rail_plan' },
  { section: 'documents', page: 'documents', icon: 'book', label: 'com_ceo_rail_documents' },
  { section: 'assistant', page: 'assistant', icon: 'ai', label: 'com_ceo_rail_chat' },
  { section: 'settings', page: 'settings', icon: 'settings', label: 'com_ceo_rail_settings' },
];

const sectionLabels: Record<Exclude<Section, 'plan'>, TranslationKeys> = {
  documents: 'com_ceo_rail_documents',
  assistant: 'com_ceo_rail_chat',
  settings: 'com_ceo_rail_settings',
};

/** The rail section a strategy path belongs to; the company notebook files under Tài liệu. */
export function sectionOf(pathname: string): Section {
  const part = pathname.slice(STRATEGY_BASE.length).split('/').filter(Boolean)[0] ?? '';
  if (part === 'documents' || part === 'notebook') return 'documents';
  if (part === 'assistant' || part === 'settings') return part;
  return 'plan';
}

/** Sidebar badges, as in the mockup: what still needs the owner's attention. */
export function navCounts(overview?: StrategyOverview): Record<string, string | undefined> {
  if (!overview) return {};
  const claims = overview.claims.items.filter(
    (claim) => claim.verdict === 'unchecked' || claim.verdict === 'insufficient',
  ).length;
  const options = overview.options.items.filter((set) => set.status === 'proposed').length;
  const rules = overview.ifThens.items.filter((rule) => rule.status !== 'retired').length;
  const activeHeads = overview.heads.items.filter((head) => head.active).length;
  const answered = new Set(overview.answers.items.map((answer) => answer.headId)).size;
  return {
    claims: claims ? String(claims) : undefined,
    options: options ? String(options) : undefined,
    'if-then': rules ? String(rules) : undefined,
    'check-ins': activeHeads && overview.round ? `${answered}/${activeHeads}` : undefined,
  };
}

function SideLink({
  item,
  count,
  onNavigate,
}: {
  item: NavItem;
  count?: string;
  onNavigate: () => void;
}) {
  const localize = useLocalize();
  return (
    <NavLink
      to={`${STRATEGY_BASE}/${item.page}`}
      onClick={onNavigate}
      className={({ isActive }) => cn('ni', isActive && 'on')}
    >
      <Ico n={item.icon} />
      <span className="t">{localize(item.label)}</span>
      {count && <span className="c">{count}</span>}
    </NavLink>
  );
}

/** `.ws` of the mockup: the company mark and name, opening the company list. */
function CompanySwitcher({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const companies = useStrategyCompaniesQuery();
  const select = useSelectStrategyCompanyMutation();
  const items = companies.data?.items ?? [];
  const current = items.find((item) => item.id === companyId);
  const name = current?.name || localize('com_ceo_company_unnamed');
  return (
    <Menu.MenuProvider placement="bottom-start">
      <Menu.MenuButton className="wsb">
        <span className="wsav" aria-hidden="true">
          {name.trim().charAt(0).toUpperCase() || 'C'}
        </span>
        <span className="nm">{name}</span>
        <Ico n="cd" size="sm" />
      </Menu.MenuButton>
      <Menu.Menu portal gutter={6} className="popover-ui z-[125] w-[min(17rem,90vw)]">
        {items.map((item) => (
          <Menu.MenuItem
            key={item.id}
            className="select-item text-sm"
            onClick={() => {
              if (item.id !== companyId) select.mutate(item.id);
            }}
          >
            {item.id === companyId ? (
              <Check className="icon-md" aria-hidden="true" />
            ) : (
              <span className="icon-md" aria-hidden="true" />
            )}
            <span className="truncate">{item.name || localize('com_ceo_company_unnamed')}</span>
          </Menu.MenuItem>
        ))}
        {items.length > 0 && <DropdownMenuSeparator />}
        <Menu.MenuItem
          className="select-item text-sm"
          onClick={() => navigate(`${STRATEGY_BASE}/start`)}
        >
          <Plus className="icon-md" aria-hidden="true" />
          {localize('com_ceo_add_company')}
        </Menu.MenuItem>
      </Menu.Menu>
    </Menu.MenuProvider>
  );
}

/** `.me`: who is signed in, settings, sign out. */
function AccountMenu() {
  const localize = useLocalize();
  const { user, logout } = useAuthContext();
  const openSettings = useSetAtom(settingsOpenAtom);
  const name = user?.name || user?.username || '';
  return (
    <Menu.MenuProvider placement="bottom-end">
      <Menu.MenuButton
        className="me"
        aria-label={localize('com_nav_account_settings')}
        data-testid="nav-user"
      >
        {initials(name)}
      </Menu.MenuButton>
      <Menu.Menu portal gutter={6} className="popover-ui z-[125] w-[min(15.25rem,90vw)]">
        <div className="text-text-secondary ms-3 me-2 py-2 text-sm" role="note">
          {user?.email ?? name}
        </div>
        <DropdownMenuSeparator />
        <Menu.MenuItem className="select-item text-sm" onClick={() => openSettings(true)}>
          <GearIcon className="icon-md" aria-hidden="true" />
          {localize('com_nav_settings')}
        </Menu.MenuItem>
        <Menu.MenuItem className="select-item text-sm" onClick={() => logout()}>
          <LogOut className="icon-md" aria-hidden="true" />
          {localize('com_nav_log_out')}
        </Menu.MenuItem>
      </Menu.Menu>
    </Menu.MenuProvider>
  );
}

/** `.rl`: the labelled icon rail, one item per section. The top bar's "Trợ lý" opens the panel;
 *  the rail's goes to the full chat page. */
function Rail({ open, section }: { open: boolean; section: Section }) {
  const localize = useLocalize();
  return (
    <nav className={cn('rl', open && 'open')} aria-label={localize('com_ceo_rail')}>
      {railItems.map((item) => {
        const on = section === item.section;
        return (
          <Fragment key={item.section}>
            {item.section === 'settings' && <div className="sep" aria-hidden="true" />}
            <Link
              to={`${STRATEGY_BASE}/${item.page}`}
              className={cn('ri', on && 'on')}
              aria-current={on ? 'true' : undefined}
              title={item.section === 'assistant' ? localize('com_ceo_rail_chat_title') : undefined}
            >
              <span className="ic">
                <Ico n={item.icon} size="lg" />
              </span>
              {localize(item.label)}
            </Link>
          </Fragment>
        );
      })}
    </nav>
  );
}

function PlanNav({
  overview,
  onNavigate,
}: {
  overview?: StrategyOverview;
  onNavigate: () => void;
}) {
  const localize = useLocalize();
  const counts = useMemo(() => navCounts(overview), [overview]);
  const hasCash = overview?.blocks?.items.some((block) => block.money);
  return (
    <>
      <div className="sbh">
        <b>{localize('com_strategy_nav_title')}</b>
      </div>
      <SideLink item={homeItem} onNavigate={onNavigate} />
      <div className="sl">
        {localize('com_ceo_strategy_year', { 0: strategyYear(overview) })}
        <Ico n="cd" size="xs" />
      </div>
      {groupItems
        .filter((item) => item.page !== 'money' || hasCash)
        .map((item) => (
          <SideLink key={item.page} item={item} count={counts[item.page]} onNavigate={onNavigate} />
        ))}
    </>
  );
}

/** Tài liệu: the document tabs as sidebar items, then the company notebook. */
function DocumentsNav({
  companyId,
  overview,
  onNavigate,
}: {
  companyId?: string | null;
  overview?: StrategyOverview;
  onNavigate: () => void;
}) {
  const localize = useLocalize();
  const { counts } = useDocumentRows(companyId);
  const notes = overview?.notebook.items.length;
  return (
    <>
      <div className="sbh">
        <b>{localize('com_ceo_rail_documents')}</b>
      </div>
      {documentTabs.map((item) => (
        <NavLink
          key={item.tab}
          to={`${STRATEGY_BASE}/${item.path}`}
          end
          onClick={onNavigate}
          className={({ isActive }) => cn('ni', isActive && 'on')}
        >
          <Ico n={item.icon} />
          <span className="t" title={item.short ? localize(item.label) : undefined}>
            {localize(item.short ?? item.label)}
          </span>
          {counts[item.tab] > 0 && <span className="c">{counts[item.tab]}</span>}
        </NavLink>
      ))}
      <div className="sl">{localize('com_ceo_docs_notes_group')}</div>
      <SideLink
        item={{ page: 'notebook', label: 'com_strategy_nav_notebook', icon: 'book' }}
        count={notes ? String(notes) : undefined}
        onNavigate={onNavigate}
      />
    </>
  );
}

/** Trợ lý: a new chat, then the owner's Quân sư conversations, newest first (Plane AI). */
function AssistantNav({ activeId, onNavigate }: { activeId?: string; onNavigate: () => void }) {
  const localize = useLocalize();
  const { chats, query } = useAdvisorChats();
  return (
    <>
      <div className="sbh">
        <b>{localize('com_ceo_assistant')}</b>
      </div>
      <Link to={`${STRATEGY_BASE}/assistant`} className="nwi" onClick={onNavigate}>
        <Ico n="edit" size="sm" />
        {localize('com_ceo_chat_new')}
      </Link>
      <div className="sl">{localize('com_ceo_chat_recent')}</div>
      <div className="chats">
        {chats.map((chat) => {
          const on = chat.conversationId === activeId;
          return (
            <Link
              key={chat.conversationId}
              to={`${STRATEGY_BASE}/assistant/${encodeURIComponent(chat.conversationId ?? '')}`}
              className={cn('ni', on && 'on')}
              aria-current={on ? 'page' : undefined}
              onClick={onNavigate}
            >
              <span className="t">{chatTitle(chat.title, localize)}</span>
            </Link>
          );
        })}
        {query.isSuccess && !chats.length && (
          <p className="muted sm2 sbnote">{localize('com_ceo_chat_none')}</p>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            className="ni dim"
            disabled={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            <span className="t">{localize('com_ceo_chat_more')}</span>
          </button>
        )}
      </div>
    </>
  );
}

/** Cài đặt: the `.snav` of mockup v4 screen 19, plus the app's own settings dialog. */
function SettingsNav({
  overview,
  onNavigate,
}: {
  overview?: StrategyOverview;
  onNavigate: () => void;
}) {
  const localize = useLocalize();
  const openSettings = useSetAtom(settingsOpenAtom);
  const company = overview?.company;
  const name = company?.name || localize('com_ceo_company_unnamed');
  const where = company?.industry || company?.region;
  const groups = [
    { group: 'company', label: 'com_ceo_set_group_company' },
    { group: 'personal', label: 'com_ceo_set_group_personal' },
  ] as const;
  return (
    <>
      <div className="row snh">
        <span className="wsav" aria-hidden="true">
          {name.trim().charAt(0).toUpperCase() || 'C'}
        </span>
        <span className="grow">
          <b>{name}</b>
          {where && <span className="muted">{where}</span>}
        </span>
      </div>
      {groups.map(({ group, label }) => (
        <Fragment key={group}>
          <div className="h">{localize(label)}</div>
          {settingsSections
            .filter((item) => item.group === group)
            .map((item) => (
              <NavLink
                key={item.id}
                to={`${STRATEGY_BASE}/settings/${item.id}`}
                onClick={onNavigate}
                className={({ isActive }) => cn('i', isActive && 'on')}
              >
                <Ico n={item.icon} size="sm" />
                {localize(item.label)}
              </NavLink>
            ))}
        </Fragment>
      ))}
      <button type="button" className="i" onClick={() => openSettings(true)}>
        <Ico n="sliders" size="sm" />
        {localize('com_ceo_set_more')}
      </button>
    </>
  );
}

/** `.tb`: company, notebook search, advisor and account. */
function TopBar({
  companyId,
  conversationId,
  onAssistant,
  menuOpen,
  onMenu,
}: {
  companyId?: string | null;
  conversationId?: string;
  /** The full chat page is open, so the panel button only shows where the chat is. */
  onAssistant: boolean;
  menuOpen: boolean;
  onMenu: () => void;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const advisor = useAdvisor();
  const [query, setQuery] = useState('');
  const panelOn = advisor.panel.open || onAssistant;
  let panelTitle: string | undefined;
  if (onAssistant) panelTitle = localize('com_ceo_chat_here');
  else if (advisor.reason) panelTitle = localize(advisor.reason);
  return (
    <header className="tb">
      <div className="ws">
        <button
          type="button"
          className="btn gh ic mnav"
          aria-label={localize('com_ceo_open_menu')}
          aria-expanded={menuOpen}
          aria-controls="ceo-drawer"
          onClick={onMenu}
        >
          <Ico n="list" />
        </button>
        <CompanySwitcher companyId={companyId} />
      </div>
      <form
        role="search"
        className="tbs"
        onSubmit={(event) => {
          event.preventDefault();
          const q = query.trim();
          navigate(`${STRATEGY_BASE}/notebook${q ? `?q=${encodeURIComponent(q)}` : ''}`);
        }}
      >
        <Ico n="search" size="sm" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={localize('com_ceo_search_placeholder')}
          aria-label={localize('com_ceo_search_placeholder')}
        />
      </form>
      <div className="tbr">
        <button
          type="button"
          className={cn('aib', panelOn && 'on')}
          aria-pressed={panelOn}
          disabled={!advisor.ready || onAssistant}
          title={panelTitle}
          onClick={() => advisor.toggle(conversationId)}
        >
          <span className="sq" aria-hidden="true">
            <Ico n="ai" size="xs" />
          </span>
          {localize('com_ceo_assistant')}
        </button>
        <AccountMenu />
      </div>
    </header>
  );
}

function Shell({ companyId, hasCompany }: { companyId?: string | null; hasCompany: boolean }) {
  const localize = useLocalize();
  const location = useLocation();
  const overview = useStrategyOverviewQuery(companyId);
  const fontSize = useAtomValue(fontSizeAtom);
  const [menuOpen, setMenuOpen] = useState(false);
  const [planPath, setPlanPath] = useState(`${STRATEGY_BASE}/today`);
  const section = sectionOf(location.pathname);
  const conversationId = overview.data?.conversationId ?? undefined;
  const parts = location.pathname.split('/').filter(Boolean);
  const page = parts[1] ?? 'today';
  const current = [homeItem, ...groupItems].find((item) => item.page === page);
  let contextLabel = localize('com_strategy_nav_title');
  if (page === 'notebook') contextLabel = localize('com_strategy_nav_notebook');
  else if (section !== 'plan') contextLabel = localize(sectionLabels[section]);
  else if (current) contextLabel = localize(current.label);
  /** "Mở ở panel" on the chat page goes back to the plan page the owner came from. */
  useEffect(() => {
    if (section === 'plan' && page !== 'start') setPlanPath(location.pathname);
  }, [section, page, location.pathname]);
  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const close = () => setMenuOpen(false);
  const chatId = section === 'assistant' && parts[2] ? decodeURIComponent(parts[2]) : undefined;
  let sidebar = <PlanNav overview={overview.data} onNavigate={close} />;
  if (section === 'documents')
    sidebar = <DocumentsNav companyId={companyId} overview={overview.data} onNavigate={close} />;
  else if (section === 'assistant') sidebar = <AssistantNav activeId={chatId} onNavigate={close} />;
  else if (section === 'settings')
    sidebar = <SettingsNav overview={overview.data} onNavigate={close} />;
  return (
    <div className={cn('ceo app', fontSizeClass[fontSize])}>
      <TopBar
        companyId={companyId}
        conversationId={conversationId}
        onAssistant={section === 'assistant'}
        menuOpen={menuOpen}
        onMenu={() => setMenuOpen((value) => !value)}
      />
      <div className="bd">
        <Rail open={menuOpen} section={section} />
        {menuOpen && (
          <button
            type="button"
            className="scrim m"
            aria-label={localize('com_ceo_close_menu')}
            onClick={close}
          />
        )}
        <div className="shell">
          <aside
            id="ceo-drawer"
            aria-label={
              section === 'plan'
                ? localize('com_strategy_nav_aria')
                : localize(sectionLabels[section])
            }
            className={cn(section === 'settings' ? 'snav' : 'sb', menuOpen && 'open')}
          >
            {sidebar}
          </aside>
          <main className="mn">
            <Routes>
              <Route path="start" element={<StartPage hasCompany={hasCompany} />} />
              <Route index element={<Navigate to="today" replace />} />
              <Route path="today" element={<TodayPage companyId={companyId} />} />
              <Route path="one-page" element={<OnePagePage companyId={companyId} />} />
              <Route path="claims" element={<ClaimsPage companyId={companyId} />} />
              <Route path="market" element={<MarketPage companyId={companyId} />} />
              <Route path="options" element={<OptionsPage companyId={companyId} />} />
              <Route path="if-then" element={<IfThenPage companyId={companyId} />} />
              <Route path="check-ins" element={<CheckInsPage companyId={companyId} />} />
              <Route path="money" element={<MoneyPage companyId={companyId} />} />
              <Route path="notebook" element={<NotebookPage companyId={companyId} />} />
              <Route path="documents/:kind?" element={<DocumentsPage companyId={companyId} />} />
              <Route
                path="assistant/:conversationId?"
                element={<AssistantPage companyId={companyId} planPath={planPath} />}
              />
              <Route path="settings" element={<Navigate to="users" replace />} />
              <Route path="settings/:section" element={<SettingsPage companyId={companyId} />} />
              <Route path="*" element={<Navigate to="today" replace />} />
            </Routes>
          </main>
          {section !== 'assistant' && <AdvisorPanel context={contextLabel} />}
        </div>
      </div>
    </div>
  );
}

export default function StrategyView() {
  const localize = useLocalize();
  const location = useLocation();
  const companies = useStrategyCompaniesQuery();
  const active = useStrategyActiveCompanyQuery({
    enabled: companies.isSuccess && (companies.data?.items.length ?? 0) > 0,
  });
  useDocumentTitle(`${localize('com_strategy_nav_title')} | CEO OS`);
  const onStart = location.pathname.endsWith('/start');
  if (!onStart && companies.isSuccess && companies.data.items.length === 0)
    return <Navigate to="/strategy/start" replace />;
  return (
    <AdvisorProvider>
      <Shell
        companyId={active.data?.companyId}
        hasCompany={(companies.data?.items.length ?? 0) > 0}
      />
    </AdvisorProvider>
  );
}
