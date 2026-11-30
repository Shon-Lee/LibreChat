import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FolderOpen, History, LogOut, MessageSquare, Plus, Settings, X } from 'lucide-react';
import type { CeoCompany, CeoOverview } from 'librechat-data-provider';
import type { MouseEvent } from 'react';
import type { TranslationKeys } from '~/hooks/useLocalize';
import type { CeoRoute, PlanViewKey } from './paths';
import type { PendingAsk } from './chat/ChatScreen';
import {
  useCeoStatusQuery,
  useCeoOverviewQuery,
  useCeoCompaniesQuery,
  useCeoPatchCompanyMutation,
  useCeoCreateCompanyMutation,
  useCeoDocsQuery,
} from '~/data-provider';
import { ARTIFACT_PARAM, chatPath, libraryDocPath, parseRoute, PLAN_PATHS } from './paths';
import { useAuthContext, useLocalize } from '~/hooks';
import LibraryScreen from './library/LibraryScreen';
import CompanyForm from './company/CompanyForm';
import { CeoProvider, useCeo } from './context';
import VoiceSetting from './voice/Setting';
import ChatScreen from './chat/ChatScreen';
import WeekView from './plan/Week';
import OrgView from './plan/Org';
import Board from './plan/Board';
import './ceo-v1.css';

const LAST_THREAD_KEY = 'cos-last-thread';

function readLastThread(): string | null {
  try {
    return localStorage.getItem(LAST_THREAD_KEY);
  } catch {
    return null;
  }
}

function SettingsDialog({ company, onClose }: { company: CeoCompany; onClose: () => void }) {
  const localize = useLocalize();
  const { logout } = useAuthContext();
  const patch = useCeoPatchCompanyMutation(company.id);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
    }
  }, []);

  const close = () => {
    ref.current?.close();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className="cos-dialog"
      aria-labelledby="cos-settings-title"
      style={{ width: 'min(560px, calc(100vw - 32px))' }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="cos-dialog-head">
        <h2 id="cos-settings-title">{localize('com_cos_settings')}</h2>
        <button
          type="button"
          className="cos-icon-btn"
          onClick={close}
          aria-label={localize('com_cos_close')}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="cos-dialog-body cos-onboard">
        <h3 className="cos-onboard-h">{localize('com_cos_company_info')}</h3>
        <CompanyForm
          initial={company}
          submitLabel={localize('com_cos_save')}
          busy={patch.isLoading}
          error={patch.isError}
          onCancel={close}
          onSubmit={(input) => patch.mutate(input, { onSuccess: close })}
        />
        <VoiceSetting />
      </div>
      <div className="cos-dialog-foot cos-dialog-foot-split">
        <span className="cos-muted cos-small">{localize('com_cos_settings_note')}</span>
        <button type="button" className="cos-btn" onClick={() => logout()}>
          <LogOut size={16} aria-hidden="true" />
          {localize('com_cos_logout')}
        </button>
      </div>
    </dialog>
  );
}

function Onboarding() {
  const localize = useLocalize();
  const create = useCeoCreateCompanyMutation();
  return (
    <div className="cos">
      <main className="cos-onboard">
        <h1 className="cos-onboard-title">{localize('com_cos_onboard_title')}</h1>
        <p className="cos-muted cos-onboard-sub">{localize('com_cos_onboard_body')}</p>
        <CompanyForm
          submitLabel={localize('com_cos_onboard_submit')}
          busy={create.isLoading}
          error={create.isError}
          onSubmit={(input) => create.mutate(input)}
        />
      </main>
    </div>
  );
}

function rememberThread(threadId?: string) {
  if (!threadId) {
    return;
  }
  try {
    localStorage.setItem(LAST_THREAD_KEY, threadId);
  } catch {
    /* not remembered: the rail opens a new chat */
  }
}

const VIEW_TABS: { key: PlanViewKey; label: TranslationKeys; short: TranslationKeys }[] = [
  { key: 'plan', label: 'com_cos_view_plan', short: 'com_cos_view_plan_short' },
  { key: 'week', label: 'com_cos_view_week', short: 'com_cos_view_week_short' },
  { key: 'org', label: 'com_cos_view_org', short: 'com_cos_view_org_short' },
  { key: 'library', label: 'com_cos_view_library', short: 'com_cos_view_library_short' },
];

function PlanEmpty() {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  const year = new Date().getMonth() >= 8 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  return (
    <div className="cos-view">
      <section className="cos-card cos-empty-card">
        <h2>{localize('com_cos_plan_empty_title')}</h2>
        <p>{localize('com_cos_plan_empty_body')}</p>
        <button
          type="button"
          className="cos-btn cos-btn-pri"
          onClick={() => askAdvisor(localize('com_cos_starter_plan_text', { year }))}
        >
          {localize('com_cos_lib_ask_plan')}
        </button>
      </section>
    </div>
  );
}

type PlanRoute = Extract<CeoRoute, { screen: 'plan' }>;

function PlanScreen({ route, overview }: { route: PlanRoute; overview?: CeoOverview }) {
  const navigate = useNavigate();
  const plan = overview?.plan ?? overview?.pendingPlan ?? null;
  if (route.view === 'library') {
    return <LibraryScreen docId={route.docId} overview={overview} />;
  }
  if (overview == null) {
    return (
      <div className="cos-board-scroll" aria-busy="true">
        <div className="cos-skel-stack">
          <div className="cos-skeleton" style={{ height: 96 }} />
          <div className="cos-skeleton" style={{ height: 88 }} />
          <div className="cos-skeleton" style={{ height: 260 }} />
        </div>
      </div>
    );
  }
  if (!plan) {
    return <PlanEmpty />;
  }
  if (route.view === 'week') {
    return <WeekView doc={plan} overview={overview} onOpenPlan={() => navigate(PLAN_PATHS.plan)} />;
  }
  if (route.view === 'org') {
    return <OrgView doc={plan} overview={overview} />;
  }
  return (
    <Board
      doc={plan}
      overview={overview}
      initialFn={overview.weekly?.content.items[0]?.function}
      onOpenDoc={(id) => navigate(libraryDocPath(id))}
    />
  );
}

function PlanTabs({ view, overview }: { view: PlanViewKey; overview?: CeoOverview }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { company } = useCeo();
  const docs = useCeoDocsQuery(company.id, {});
  const count: Partial<Record<PlanViewKey, number>> = {
    week: overview?.weekly?.content.items.filter((item) => item.status !== 'skipped').length,
    library: docs.data?.items.length,
  };
  return (
    <nav className="cos-seg" aria-label={localize('com_cos_views_label')}>
      {VIEW_TABS.map((tab) => (
        <a
          key={tab.key}
          href={PLAN_PATHS[tab.key]}
          className="cos-seg-item"
          aria-label={localize(tab.label)}
          aria-current={view === tab.key ? 'page' : undefined}
          onClick={(event) => {
            event.preventDefault();
            navigate(PLAN_PATHS[tab.key]);
          }}
        >
          <span className="cos-seg-long">{localize(tab.label)}</span>
          <span className="cos-seg-short" aria-hidden="true">
            {localize(tab.short)}
          </span>
          {count[tab.key] != null && <span className="cos-count num">{count[tab.key]}</span>}
        </a>
      ))}
    </nav>
  );
}

function Shell({ company }: { company: CeoCompany }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const route = parseRoute(pathname);
  const canvasOpen = route.screen === 'chat' && new URLSearchParams(search).has(ARTIFACT_PARAM);
  const status = useCeoStatusQuery();
  const overview = useCeoOverviewQuery(company.id);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const pending = useRef<PendingAsk | null>(null);
  const threadId = route.screen === 'chat' ? route.threadId : undefined;
  const mode = status.data?.mode ?? 'demo';

  useEffect(() => rememberThread(threadId), [threadId]);

  const takePending = useCallback(() => {
    const value = pending.current;
    pending.current = null;
    return value;
  }, []);
  const askAdvisor = useCallback(
    (text: string) => {
      pending.current = { text };
      navigate(chatPath(readLastThread() ?? undefined));
    },
    [navigate],
  );
  const attachFile = useCallback(() => {
    pending.current = { attach: true };
    navigate(chatPath(readLastThread() ?? undefined));
  }, [navigate]);

  const go = (event: MouseEvent<HTMLAnchorElement>, to: string) => {
    event.preventDefault();
    navigate(to);
  };

  const nav = (
    <>
      <a
        href={chatPath()}
        className="cos-nav"
        aria-current={route.screen === 'chat' ? 'page' : undefined}
        onClick={(event) =>
          go(event, route.screen === 'plan' ? chatPath(readLastThread() ?? undefined) : pathname)
        }
      >
        <MessageSquare size={20} aria-hidden="true" />
        {localize('com_cos_nav_chat')}
      </a>
      <a
        href={PLAN_PATHS.plan}
        className="cos-nav"
        aria-current={route.screen === 'plan' ? 'page' : undefined}
        onClick={(event) => go(event, PLAN_PATHS.plan)}
      >
        <FolderOpen size={20} aria-hidden="true" />
        {localize('com_cos_nav_plan')}
      </a>
    </>
  );

  const demoChip =
    mode === 'demo' ? (
      <span className="cos-chip cos-chip-demo" title={localize('com_cos_demo_mode_hint')}>
        <span className="cos-hide-phone">{localize('com_cos_demo_mode')}</span>
        <span className="cos-only-phone">{localize('com_cos_demo_mode_short')}</span>
      </span>
    ) : null;

  const settingsPhone = (
    <button
      type="button"
      className="cos-icon-btn cos-settings-phone"
      onClick={() => setSettings(true)}
      aria-label={localize('com_cos_settings')}
    >
      <Settings size={18} aria-hidden="true" />
    </button>
  );

  return (
    <CeoProvider company={company} mode={mode} askAdvisor={askAdvisor} attachFile={attachFile}>
      <div className="cos" data-screen={route.screen} data-canvas={canvasOpen ? 'open' : undefined}>
        <nav className="cos-rail" aria-label={localize('com_cos_nav_label')}>
          <span className="cos-logo" aria-hidden="true">
            CEO
          </span>
          {nav}
          <span className="cos-rail-spacer" />
          <button type="button" className="cos-nav" onClick={() => setSettings(true)}>
            <Settings size={20} aria-hidden="true" />
            {localize('com_cos_settings')}
          </button>
        </nav>
        <div className="cos-main">
          {route.screen === 'plan' ? (
            <header className="cos-top cos-top-plan">
              <div className="cos-company">
                <h1>{localize('com_cos_nav_plan')}</h1>
                <small>{company.name}</small>
              </div>
              <PlanTabs view={route.view} overview={overview.data} />
              <div className="cos-top-actions">
                {demoChip}
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-pri"
                  onClick={() => askAdvisor('')}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span className="cos-phone-sr">{localize('com_cos_ask_advisor')}</span>
                </button>
                {settingsPhone}
              </div>
            </header>
          ) : (
            <header className="cos-top">
              <button
                type="button"
                className="cos-icon-btn cos-history-toggle"
                onClick={() => setHistoryOpen(!historyOpen)}
                aria-expanded={historyOpen}
                aria-label={localize('com_cos_history')}
              >
                <History size={18} aria-hidden="true" />
              </button>
              <div className="cos-company">
                <h1>{company.name}</h1>
                <small>{localize('com_cos_top_chat_sub')}</small>
              </div>
              <div className="cos-top-actions">
                {demoChip}
                <button
                  type="button"
                  className="cos-btn cos-btn-sm"
                  onClick={() => navigate(chatPath())}
                  aria-label={localize('com_cos_new_chat_sr')}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span className="cos-hide-phone">{localize('com_cos_new_chat')}</span>
                </button>
                {settingsPhone}
              </div>
            </header>
          )}
          {overview.isError && (
            <div className="cos-banner cos-banner-error cos-banner-top" role="alert">
              <span className="cos-grow">{localize('com_cos_overview_error')}</span>
              <button
                type="button"
                className="cos-btn cos-btn-sm"
                onClick={() => overview.refetch()}
              >
                {localize('com_cos_retry')}
              </button>
            </div>
          )}
          {route.screen === 'chat' ? (
            <ChatScreen
              key={route.threadId ?? 'new'}
              threadId={route.threadId}
              overview={overview.data}
              historyOpen={historyOpen}
              onHistoryOpen={setHistoryOpen}
              takePending={takePending}
            />
          ) : (
            <main className="cos-plan">
              <PlanScreen route={route} overview={overview.data} />
            </main>
          )}
        </div>
        <nav className="cos-bottombar" aria-label={localize('com_cos_nav_label')}>
          {nav}
        </nav>
        {settings && <SettingsDialog company={company} onClose={() => setSettings(false)} />}
      </div>
    </CeoProvider>
  );
}

export default function CeoApp() {
  const localize = useLocalize();
  const companies = useCeoCompaniesQuery();
  if (companies.isLoading) {
    return (
      <div className="cos" aria-busy="true">
        <div className="cos-empty">
          <span className="cos-spinner" aria-hidden="true" />
          <span className="sr-only">{localize('com_cos_loading')}</span>
        </div>
      </div>
    );
  }
  if (companies.isError) {
    return (
      <div className="cos">
        <div className="cos-empty" role="alert">
          <h2>{localize('com_cos_load_error_title')}</h2>
          <p>{localize('com_cos_load_error_body')}</p>
          <button type="button" className="cos-btn cos-btn-pri" onClick={() => companies.refetch()}>
            {localize('com_cos_retry')}
          </button>
        </div>
      </div>
    );
  }
  const company = companies.data?.items[0];
  if (!company) {
    return <Onboarding />;
  }
  return <Shell company={company} />;
}
