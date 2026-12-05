import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  FolderOpen,
  History,
  LogOut,
  MessageSquare,
  Plus,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CeoCompany, CeoFunctionKey, CeoOverview } from 'librechat-data-provider';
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
import {
  ARTIFACT_PARAM,
  CEO_PRODUCT_NAME,
  chatPath,
  libraryDocPath,
  parseRoute,
  PLAN_PATHS,
} from './paths';
import McpInspectorModal from './chat/McpInspectorModal';
import { useAuthContext, useLocalize } from '~/hooks';
import LibraryScreen from './library/LibraryScreen';
import CompanyForm from './company/CompanyForm';
import { CeoProvider, useCeo } from './context';
import LiquidSidebar from './LiquidSidebar';
import VoiceSetting from './voice/Setting';
import ChatScreen from './chat/ChatScreen';
import WeekView from './plan/Week';
import OrgView from './plan/Org';
import Board from './plan/Board';
import './ceo-v1.css';

const LAST_THREAD_KEY = 'cos-last-thread';
const LARGE_FONT_KEY = 'cos-font-large';
const ACTIVE_COMPANY_KEY = 'cos-active-company';
const DEMO_STRIP_DISMISSED_KEY = 'cos-demo-strip-hide';
const DEMO_COMPANY_NAME = 'Bao Bì Phú An';

function readStoredString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readLastThread(): string | null {
  return readStoredString(LAST_THREAD_KEY);
}

function readLargeFont(): boolean {
  return readStoredString(LARGE_FONT_KEY) === '1';
}

function NewCompanyDialog({
  onCreated,
  onClose,
}: {
  onCreated: (company: CeoCompany) => void;
  onClose: () => void;
}) {
  const localize = useLocalize();
  const create = useCeoCreateCompanyMutation();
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
      className="cos-dialog cos-settings-dialog"
      aria-labelledby="cos-new-company-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="cos-dialog-head">
        <h2 id="cos-new-company-title">{localize('com_cos_new_company_title')}</h2>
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
        <p className="cos-muted cos-small">{localize('com_cos_new_company_sub')}</p>
        <CompanyForm
          submitLabel={localize('com_cos_onboard_submit')}
          busy={create.isLoading}
          error={create.isError}
          onCancel={close}
          onSubmit={(input) =>
            create.mutate(input, {
              onSuccess: (created) => {
                ref.current?.close();
                onCreated(created);
              },
            })
          }
        />
      </div>
    </dialog>
  );
}

function SettingsDialog({
  company,
  companies,
  onSelectCompany,
  onOpenNewCompany,
  onOpenEngine,
  onClose,
}: {
  company: CeoCompany;
  companies: CeoCompany[];
  onSelectCompany: (companyId: string) => void;
  onOpenNewCompany: () => void;
  onOpenEngine: () => void;
  onClose: () => void;
}) {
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
      className="cos-dialog cos-settings-dialog"
      aria-labelledby="cos-settings-title"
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
        <div className="cos-company-switcher">
          <div className="cos-company-switcher-head">
            <h3 className="cos-onboard-h">{localize('com_cos_switch_company_label')}</h3>
            <button
              type="button"
              className="cos-btn cos-btn-sm"
              onClick={() => {
                close();
                onOpenNewCompany();
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>{localize('com_cos_add_company_btn')}</span>
            </button>
          </div>
          {companies.length > 1 && (
            <div className="cos-company-chips">
              {companies.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="cos-skill-pill"
                  data-active={item.id === company.id ? 'true' : undefined}
                  onClick={() => {
                    onSelectCompany(item.id);
                    close();
                  }}
                >
                  <Building2 size={13} aria-hidden="true" />
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <h3 className="cos-onboard-h">{localize('com_cos_company_info')}</h3>
        <CompanyForm
          initial={company}
          submitLabel={localize('com_cos_save')}
          busy={patch.isLoading}
          error={patch.isError}
          onCancel={close}
          onSubmit={(input) => patch.mutate(input, { onSuccess: close })}
        />
        <p className="cos-muted cos-small cos-settings-note">{localize('com_cos_settings_note')}</p>
        <VoiceSetting />
        <section className="cos-settings-engine">
          <div>
            <strong>{localize('com_cos_settings_engine_title')}</strong>
            <p className="cos-muted cos-small">{localize('com_cos_settings_engine_desc')}</p>
          </div>
          <button
            type="button"
            className="cos-btn cos-btn-sm"
            onClick={() => {
              close();
              onOpenEngine();
            }}
          >
            <ShieldCheck size={15} aria-hidden="true" />
            <span>{localize('com_cos_settings_engine_btn')}</span>
          </button>
        </section>
      </div>
      <div className="cos-dialog-foot">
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
        <span className="cos-eyebrow">
          {localize('com_cos_brand', { brand: CEO_PRODUCT_NAME })}
        </span>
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

const EMPTY_PLAN_COPY: Record<
  Exclude<PlanViewKey, 'library'>,
  { title: TranslationKeys; body: TranslationKeys }
> = {
  plan: { title: 'com_cos_plan_empty_title', body: 'com_cos_plan_empty_body' },
  week: { title: 'com_cos_week_empty_title', body: 'com_cos_week_empty_body' },
  org: { title: 'com_cos_org_empty_title', body: 'com_cos_org_empty_body' },
};

function PlanEmpty({ view = 'plan' }: { view?: Exclude<PlanViewKey, 'library'> }) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  const year = new Date().getMonth() >= 8 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  const copy = EMPTY_PLAN_COPY[view];
  return (
    <div className="cos-view">
      <section className="cos-card cos-empty-card">
        <h2>{localize(copy.title)}</h2>
        <p>{localize(copy.body)}</p>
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
  const { search } = useLocation();
  const fnQuery = new URLSearchParams(search).get('fn') as CeoFunctionKey | null;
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
    return <PlanEmpty view={route.view} />;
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
      initialFn={fnQuery ?? overview.weekly?.content.items[0]?.function}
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

function Shell({
  company,
  companies,
  onSelectCompany,
}: {
  company: CeoCompany;
  companies: CeoCompany[];
  onSelectCompany: (companyId: string) => void;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const route = parseRoute(pathname);
  const canvasOpen = route.screen === 'chat' && new URLSearchParams(search).has(ARTIFACT_PARAM);
  const status = useCeoStatusQuery();
  const overview = useCeoOverviewQuery(company.id);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [newCompanyOpen, setNewCompanyOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [demoStripHidden, setDemoStripHidden] = useState(
    () => readStoredString(DEMO_STRIP_DISMISSED_KEY) === '1',
  );
  const [largeFont, setLargeFont] = useState(readLargeFont);
  const pending = useRef<PendingAsk | null>(null);
  const threadId = route.screen === 'chat' ? route.threadId : undefined;
  const mode = status.data?.mode ?? 'demo';
  const showDemoStrip = company.name === DEMO_COMPANY_NAME && !demoStripHidden;

  useEffect(() => rememberThread(threadId), [threadId]);

  const toggleLargeFont = useCallback(() => {
    setLargeFont((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LARGE_FONT_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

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

  const phoneNav = (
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
      <div
        className="cos"
        data-screen={route.screen}
        data-canvas={canvasOpen ? 'open' : undefined}
        data-font={largeFont ? 'large' : undefined}
      >
        <a href="#cos-main-workspace" className="cos-skip-link">
          {localize('com_cos_skip_link')}
        </a>
        <LiquidSidebar
          company={company}
          route={route}
          overview={overview.data}
          lastThreadId={readLastThread()}
          largeFont={largeFont}
          onToggleLargeFont={toggleLargeFont}
          onOpenSettings={() => setSettings(true)}
        />
        <div className="cos-main" id="cos-main-workspace">
          {route.screen === 'plan' ? (
            <header className="cos-top cos-top-plan">
              <div className="cos-company">
                <h1>{localize('com_cos_nav_plan')}</h1>
                <small>{company.name}</small>
              </div>
              <PlanTabs view={route.view} overview={overview.data} />
              <div className="cos-top-actions">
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
          {showDemoStrip && (
            <div className="cos-demo-strip" role="region" aria-label={company.name}>
              <span className="cos-demo-strip-text">{localize('com_cos_demo_strip_msg')}</span>
              <div className="cos-demo-strip-act">
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-pri"
                  onClick={() => setNewCompanyOpen(true)}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{localize('com_cos_demo_strip_cta')}</span>
                </button>
                <button
                  type="button"
                  className="cos-icon-btn cos-icon-btn-sm"
                  onClick={() => {
                    setDemoStripHidden(true);
                    try {
                      localStorage.setItem(DEMO_STRIP_DISMISSED_KEY, '1');
                    } catch {
                      /* ignore */
                    }
                  }}
                  aria-label={localize('com_cos_close')}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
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
          {phoneNav}
        </nav>
        {settings && (
          <SettingsDialog
            company={company}
            companies={companies}
            onSelectCompany={onSelectCompany}
            onOpenNewCompany={() => setNewCompanyOpen(true)}
            onOpenEngine={() => setEngineOpen(true)}
            onClose={() => setSettings(false)}
          />
        )}
        {newCompanyOpen && (
          <NewCompanyDialog
            onCreated={(created) => {
              setNewCompanyOpen(false);
              onSelectCompany(created.id);
              navigate(chatPath());
            }}
            onClose={() => setNewCompanyOpen(false)}
          />
        )}
        <McpInspectorModal open={engineOpen} onClose={() => setEngineOpen(false)} />
      </div>
    </CeoProvider>
  );
}

export default function CeoApp() {
  const localize = useLocalize();
  const companies = useCeoCompaniesQuery();
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    readStoredString(ACTIVE_COMPANY_KEY),
  );

  const selectCompany = useCallback((companyId: string) => {
    setSelectedId(companyId);
    try {
      localStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      localStorage.removeItem(LAST_THREAD_KEY);
    } catch {
      /* ignore */
    }
  }, []);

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
          <h2>{localize('com_cos_load_error_title', { brand: CEO_PRODUCT_NAME })}</h2>
          <p>{localize('com_cos_load_error_body')}</p>
          <button type="button" className="cos-btn cos-btn-pri" onClick={() => companies.refetch()}>
            {localize('com_cos_retry')}
          </button>
        </div>
      </div>
    );
  }
  const list = companies.data?.items ?? [];
  const company = list.find((item) => item.id === selectedId) ?? list[0];
  if (!company) {
    return <Onboarding />;
  }
  return <Shell company={company} companies={list} onSelectCompany={selectCompany} />;
}
