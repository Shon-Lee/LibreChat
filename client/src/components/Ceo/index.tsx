import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Sun,
  Moon,
  X,
  Plus,
  LogOut,
  History,
  Settings,
  Building2,
  FolderOpen,
  ShieldCheck,
  MessageSquare,
  Upload,
} from 'lucide-react';
import { aop, CEO_SBSC_LAYERS, dataService, QueryKeys } from 'librechat-data-provider';
import type {
  CeoCompany,
  CeoCompanyInput,
  CeoCompanyPatch,
  CeoOverview,
  CeoSkillMode,
  CeoFunctionKey,
  CeoSbscLayerKey,
} from 'librechat-data-provider';
import type { MouseEvent } from 'react';
import type { TranslationKeys } from '~/hooks/useLocalize';
import type { CeoRoute, PlanViewKey } from './paths';
import type { PendingAsk } from './chat/ChatScreen';
import type { UnifiedPlanSpace } from './aop';
import {
  useCeoStatusQuery,
  useCeoOverviewQuery,
  useCeoCompaniesQuery,
  useCeoPatchCompanyMutation,
  useCeoCreateCompanyMutation,
} from '~/data-provider';
import {
  ARTIFACT_PARAM,
  CEO_PRODUCT_NAME,
  chatPath,
  libraryDocPath,
  parseRoute,
  PLAN_PATHS,
} from './paths';
import {
  AopGraphProvider,
  AopWorkspaceShell,
  PlanBoundary,
  PlanCheckpoint,
  useAopGraph,
} from './aop';
import StrategyDossierView from './dossier/StrategyDossierView';
import FlowsView, { countOpenGaps } from './plan/FlowsView';
import McpInspectorModal from './chat/McpInspectorModal';
import { useAuthContext, useLocalize } from '~/hooks';
import LibraryScreen from './library/LibraryScreen';
import { useWorkspaceTheme } from './archify/theme';
import CompanyForm from './company/CompanyForm';
import { CeoProvider, useCeo } from './context';
import { CeoChatIntakeStudio } from './intake';
import LiquidSidebar from './LiquidSidebar';
import VoiceSetting from './voice/Setting';
import ChatScreen from './chat/ChatScreen';
import { PhoneTabs } from './intake/Phone';
import IntakeModalHost from './ModalHost';
import WeekView from './plan/Week';
import PillTabs from './PillTabs';
import OrgView from './plan/Org';
import Board from './plan/Board';
import './ceo-v1.css';
import './claude-chatgpt-ds.css';

const LAST_THREAD_KEY = 'cos-last-thread';
const LARGE_FONT_KEY = 'cos-font-large';
const ACTIVE_COMPANY_KEY = 'cos-active-company';
const DEMO_COMPANY_NAME = aop.buildPreset('phu-an').name;

const ZERO_DRAFT_COMPANY: CeoCompany = {
  id: aop.ZERO_COMPANY_DRAFT_ID,
  name: aop.DEFAULT_COMPANY_NAME,
  industry: 'services',
  region: '',
  headcount: 0,
  revenueLastYear: 0,
  cashOnHand: 0,
  monthlyFixedCost: 0,
  description: '',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const UNIFIED_SPACE_TITLES: Record<UnifiedPlanSpace, string> = {
  today: 'Hôm nay',
  growth: 'Thị trường và tăng trưởng',
  leaks: 'Rò rỉ lợi nhuận',
  aop: 'Kế hoạch năm',
};

function isUnifiedAopView(view: PlanViewKey): view is UnifiedPlanSpace {
  return view === 'today' || view === 'growth' || view === 'leaks' || view === 'aop';
}

function ChatIntakeButton() {
  const { setIntakeOpen } = useAopGraph();
  return (
    <button type="button" className="cos-btn cos-btn-sm" onClick={() => setIntakeOpen(true)}>
      <Upload size={14} aria-hidden="true" />
      <span className="cos-hide-phone">Nạp dữ liệu (5 phút)</span>
    </button>
  );
}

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
  onSaved,
  onClose,
}: {
  company: CeoCompany;
  companies: CeoCompany[];
  onSelectCompany: (companyId: string) => void;
  onOpenNewCompany: () => void;
  onOpenEngine: () => void;
  onSaved: (updated: CeoCompany) => void;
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
          onSubmit={(input) =>
            patch.mutate(input, {
              onSuccess: (updated) => {
                onSaved(updated);
                close();
              },
            })
          }
        />
        <p className="cos-muted cos-small cos-settings-note">{localize('com_cos_settings_note')}</p>
        <VoiceSetting />
        <details className="cos-tech-details">
          <summary>{localize('com_cos_settings_tech_toggle')}</summary>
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
        </details>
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

/** Phone-only destination tabs (desktop navigates from the sidebar); week and library fold into their parents. */
/** The three lean workspace views; each owns a second-level pill bar for its pages. */
const VIEW_GROUPS: {
  key: 'plan' | 'flows' | 'library';
  to: string;
  views: PlanViewKey[];
  label: TranslationKeys;
  short: TranslationKeys;
}[] = [
  {
    key: 'plan',
    to: PLAN_PATHS.plan,
    views: ['plan', 'strategy'],
    label: 'com_cos_grp_plan',
    short: 'com_cos_grp_plan_short',
  },
  {
    key: 'flows',
    to: PLAN_PATHS.flows,
    views: ['flows', 'week'],
    label: 'com_cos_grp_flows',
    short: 'com_cos_grp_flows_short',
  },
  {
    key: 'library',
    to: PLAN_PATHS.library,
    views: ['library', 'org'],
    label: 'com_cos_grp_data',
    short: 'com_cos_grp_data_short',
  },
];

type LegacyPlanViewKey = Exclude<PlanViewKey, UnifiedPlanSpace>;

const VIEW_TITLE: Record<LegacyPlanViewKey, TranslationKeys> = {
  strategy: 'com_cos_grp_plan',
  plan: 'com_cos_grp_plan',
  flows: 'com_cos_grp_flows',
  week: 'com_cos_grp_flows',
  org: 'com_cos_grp_data',
  library: 'com_cos_grp_data',
};

const EMPTY_PLAN_COPY: Record<
  Exclude<LegacyPlanViewKey, 'library'>,
  { title: TranslationKeys; body: TranslationKeys }
> = {
  strategy: { title: 'com_cos_strategy_empty_title', body: 'com_cos_strategy_empty_body' },
  plan: { title: 'com_cos_plan_empty_title', body: 'com_cos_plan_empty_body' },
  flows: { title: 'com_cos_flows_empty_title', body: 'com_cos_flows_empty_body' },
  week: { title: 'com_cos_week_empty_title', body: 'com_cos_week_empty_body' },
  org: { title: 'com_cos_org_empty_title', body: 'com_cos_org_empty_body' },
};

function PlanEmpty({ view = 'plan' }: { view?: Exclude<LegacyPlanViewKey, 'library'> }) {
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

function isLayer(value: string | null): value is CeoSbscLayerKey {
  return CEO_SBSC_LAYERS.some((layer) => layer === value);
}

type GroupPage = 'plan' | 'strategy' | 'pva' | 'flows' | 'week' | 'library' | 'org';

const GROUP_PAGES: Record<
  'plan' | 'flows' | 'library',
  { key: GroupPage; label: TranslationKeys; to: string }[]
> = {
  plan: [
    { key: 'strategy', label: 'com_cos_grp_dossier', to: PLAN_PATHS.strategy },
    { key: 'plan', label: 'com_cos_grp_goals', to: PLAN_PATHS.plan },
    { key: 'pva', label: 'com_cos_grp_pva', to: `${PLAN_PATHS.plan}?section=pva` },
  ],
  flows: [
    { key: 'flows', label: 'com_cos_sub_flows', to: PLAN_PATHS.flows },
    { key: 'week', label: 'com_cos_sec_week', to: PLAN_PATHS.week },
  ],
  library: [
    { key: 'library', label: 'com_cos_sub_vault', to: PLAN_PATHS.library },
    { key: 'org', label: 'com_cos_sub_org', to: PLAN_PATHS.org },
  ],
};

/** One second-level bar per workspace view, so a page never shows two tab rows. */
function GroupTabs({ group, active }: { group: 'plan' | 'flows' | 'library'; active: GroupPage }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const pages = GROUP_PAGES[group];
  return (
    <div className="cos-view-bar">
      <PillTabs<GroupPage>
        id={`grp-${group}`}
        label={localize(VIEW_TITLE[group === 'library' ? 'library' : group])}
        active={active}
        onChange={(key) => {
          const page = pages.find((item) => item.key === key);
          if (page) {
            navigate(page.to);
          }
        }}
        tabs={pages.map((page) => ({ key: page.key, label: localize(page.label) }))}
      />
    </div>
  );
}

function PlanScreen({ route, overview }: { route: PlanRoute; overview?: CeoOverview }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  if (isUnifiedAopView(route.view)) {
    return <AopWorkspaceShell space={route.view} />;
  }
  const query = new URLSearchParams(search);
  const fnQuery = query.get('fn') as CeoFunctionKey | null;
  const layerQuery = query.get('sbsc');
  const sectionQuery = query.get('section');
  const plan = overview?.plan ?? overview?.pendingPlan ?? null;
  if (route.view === 'library') {
    return (
      <>
        <GroupTabs group="library" active="library" />
        <LibraryScreen docId={route.docId} overview={overview} />
      </>
    );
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
  if (route.view === 'strategy') {
    return (
      <div className="cos-view cos-view-strategy">
        <GroupTabs group="plan" active="strategy" />
        <StrategyDossierView key={plan.id} doc={plan} overview={overview} />
      </div>
    );
  }
  if (route.view === 'flows') {
    return (
      <>
        <GroupTabs group="flows" active="flows" />
        <FlowsView doc={plan} />
      </>
    );
  }
  if (route.view === 'week') {
    return (
      <>
        <GroupTabs group="flows" active="week" />
        <WeekView doc={plan} overview={overview} onOpenPlan={() => navigate(PLAN_PATHS.plan)} />
      </>
    );
  }
  if (route.view === 'org') {
    return (
      <>
        <GroupTabs group="library" active="org" />
        <OrgView doc={plan} overview={overview} />
      </>
    );
  }
  return (
    <>
      <GroupTabs group="plan" active={sectionQuery === 'pva' ? 'pva' : 'plan'} />
      <Board
        key={sectionQuery ?? 'sbsc'}
        hideSectionBar
        doc={plan}
        overview={overview}
        initialFn={fnQuery ?? undefined}
        initialLayer={isLayer(layerQuery) ? layerQuery : undefined}
        initialSection={sectionQuery === 'pva' ? 'pva' : 'sbsc'}
        onOpenWeek={() => navigate(PLAN_PATHS.week)}
        onOpenDoc={(id) => navigate(libraryDocPath(id))}
      />
    </>
  );
}

function PlanTabs({ view }: { view: PlanViewKey }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  return (
    <nav className="cos-seg" aria-label={localize('com_cos_views_label')}>
      {VIEW_GROUPS.map((group) => (
        <a
          key={group.key}
          href={group.to}
          className="cos-seg-item"
          aria-label={localize(group.label)}
          aria-current={group.views.includes(view) ? 'page' : undefined}
          onClick={(event) => {
            event.preventDefault();
            navigate(group.to);
          }}
        >
          <span className="cos-seg-long">{localize(group.label)}</span>
          <span className="cos-seg-short" aria-hidden="true">
            {localize(group.short)}
          </span>
        </a>
      ))}
    </nav>
  );
}

function Shell({
  company,
  companies,
  onSelectCompany,
  onCompanyUpserted,
}: {
  company: CeoCompany;
  companies: CeoCompany[];
  onSelectCompany: (companyId: string) => void;
  onCompanyUpserted: (company: CeoCompany, select?: boolean) => void;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createCompany = useCeoCreateCompanyMutation();
  const { pathname, search } = useLocation();
  const route = parseRoute(pathname);
  const isDraftCompany = aop.isZeroCompanyDraftId(company.id);
  const persistedCompanyId = isDraftCompany ? undefined : company.id;
  const canvasOpen = route.screen === 'chat' && new URLSearchParams(search).has(ARTIFACT_PARAM);
  const status = useCeoStatusQuery();
  const overview = useCeoOverviewQuery(persistedCompanyId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [newCompanyOpen, setNewCompanyOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [largeFont, setLargeFont] = useState(readLargeFont);
  const { theme, setTheme, toggleTheme } = useWorkspaceTheme();
  const pending = useRef<PendingAsk | null>(null);
  const mode = status.data?.mode ?? 'demo';
  const unresolvedGapCount = countOpenGaps(overview.data?.plan ?? overview.data?.pendingPlan);
  const demoCompany = companies.find((item) => item.name === DEMO_COMPANY_NAME);
  const ownCompany = companies.find((item) => item.name !== DEMO_COMPANY_NAME);
  const isDemoCompany = company.name === DEMO_COMPANY_NAME;
  const threadId = !isDraftCompany && route.screen === 'chat' ? route.threadId : undefined;

  useEffect(() => rememberThread(threadId), [threadId]);
  useEffect(() => {
    document.title = isDraftCompany ? CEO_PRODUCT_NAME : `${CEO_PRODUCT_NAME} - ${company.name}`;
  }, [company.name, isDraftCompany]);
  useEffect(() => {
    if (isDraftCompany && (route.screen !== 'chat' || Boolean(route.threadId))) {
      navigate(chatPath(), { replace: true });
    }
  }, [isDraftCompany, navigate, route]);

  const ensureHostCompany = useCallback(
    async (input: CeoCompanyInput): Promise<CeoCompany | null> => {
      try {
        const created = await createCompany.mutateAsync(input);
        queryClient.setQueryData<{ items: CeoCompany[] }>([QueryKeys.ceoCompanies], (prev) => {
          const cur = prev?.items ?? [];
          return {
            items: cur.some((c) => c.id === created.id)
              ? cur.map((c) => (c.id === created.id ? created : c))
              : [...cur, created],
          };
        });
        onCompanyUpserted(created, true);
        return created;
      } catch {
        return null;
      }
    },
    [createCompany, onCompanyUpserted, queryClient],
  );

  const syncHostCompany = useCallback(
    async (companyId: string, patch: CeoCompanyPatch): Promise<CeoCompany | null> => {
      try {
        const updated = await dataService.patchCeoCompany(companyId, patch);
        queryClient.setQueryData<{ items: CeoCompany[] }>([QueryKeys.ceoCompanies], (prev) => {
          if (!prev) {
            return { items: [updated] };
          }
          return {
            items: prev.items.some((c) => c.id === updated.id)
              ? prev.items.map((c) => (c.id === updated.id ? updated : c))
              : [...prev.items, updated],
          };
        });
        onCompanyUpserted(updated, false);
        void queryClient.invalidateQueries([QueryKeys.ceoOverview, companyId]);
        return updated;
      } catch {
        return null;
      }
    },
    [onCompanyUpserted, queryClient],
  );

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
    (text: string, skill?: CeoSkillMode) => {
      pending.current = { text, skill };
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
        href={PLAN_PATHS.today}
        className="cos-nav"
        aria-current={route.screen === 'plan' ? 'page' : undefined}
        onClick={(event) => go(event, PLAN_PATHS.today)}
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

  const companyModeSwitch = demoCompany ? (
    <div
      className="cos-mode-pill"
      role="group"
      aria-label={localize('com_cos_switch_company_label')}
    >
      <button
        type="button"
        className="cos-mode-pill-btn"
        data-active={isDemoCompany ? 'true' : undefined}
        onClick={() => {
          if (!isDemoCompany) {
            onSelectCompany(demoCompany.id);
          }
        }}
      >
        {localize('com_cos_demo_pill')}
      </button>
      <button
        type="button"
        className="cos-mode-pill-btn"
        data-active={!isDemoCompany ? 'true' : undefined}
        onClick={() => {
          if (ownCompany) {
            onSelectCompany(ownCompany.id);
          } else {
            setNewCompanyOpen(true);
          }
        }}
      >
        {ownCompany ? ownCompany.name : localize('com_cos_own_company_pill')}
      </button>
    </div>
  ) : null;

  const themeToggle = (
    <button
      type="button"
      className="cos-icon-btn cos-theme-toggle"
      onClick={toggleTheme}
      aria-pressed={theme === 'dark'}
      aria-label={localize(theme === 'dark' ? 'com_cos_theme_to_light' : 'com_cos_theme_to_dark')}
      title={localize(theme === 'dark' ? 'com_cos_theme_to_light' : 'com_cos_theme_to_dark')}
    >
      {theme === 'dark' ? (
        <Sun size={17} aria-hidden="true" />
      ) : (
        <Moon size={17} aria-hidden="true" />
      )}
    </button>
  );

  return (
    <CeoProvider
      company={company}
      mode={mode}
      askAdvisor={askAdvisor}
      attachFile={attachFile}
      theme={theme}
      setTheme={setTheme}
      toggleTheme={toggleTheme}
    >
      <PlanBoundary companyId={company.id} theme={theme}>
        <AopGraphProvider
          hostCompany={company}
          onEnsureHostCompany={ensureHostCompany}
          onSyncHostCompany={syncHostCompany}
        >
          {!isDraftCompany && <PlanCheckpoint companyId={company.id} />}
          <div
            className="cos"
            data-cos-theme={theme}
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
              onOpenMcp={() => setEngineOpen(true)}
              companies={companies}
              onSelectCompany={onSelectCompany}
              onOpenNewCompany={() => setNewCompanyOpen(true)}
              onNewChat={() => navigate(chatPath())}
              flowsHref={PLAN_PATHS.flows}
              flowsCount={unresolvedGapCount}
              flowsActive={
                route.screen === 'plan' && (route.view === 'flows' || route.view === 'week')
              }
            />
            <div className="cos-main" id="cos-main-workspace">
              {route.screen === 'plan' ? (
                <header className="cos-top cos-top-plan">
                  <div className="cos-company">
                    <h1>
                      {isUnifiedAopView(route.view)
                        ? UNIFIED_SPACE_TITLES[route.view]
                        : localize(VIEW_TITLE[route.view])}
                    </h1>
                    <small title={company.name}>{company.name}</small>
                  </div>
                  {!isUnifiedAopView(route.view) && <PlanTabs view={route.view} />}
                  <div className="cos-top-actions">
                    {companyModeSwitch}
                    {themeToggle}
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
              ) : route.threadId ? (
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
                    <h1 title={company.name}>{company.name}</h1>
                    <small>{localize('com_cos_top_chat_sub')}</small>
                  </div>
                  <div className="cos-top-actions">
                    <ChatIntakeButton />
                    {companyModeSwitch}
                    {themeToggle}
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
              ) : null}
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
              {isDraftCompany ? (
                <CeoChatIntakeStudio />
              ) : route.screen === 'chat' ? (
                route.threadId ? (
                  <ChatScreen
                    key={route.threadId}
                    threadId={route.threadId}
                    overview={overview.data}
                    historyOpen={historyOpen}
                    onHistoryOpen={setHistoryOpen}
                    takePending={takePending}
                  />
                ) : (
                  <CeoChatIntakeStudio />
                )
              ) : (
                <main className="cos-plan">
                  <PlanScreen route={route} overview={overview.data} />
                </main>
              )}
            </div>
            <nav className="cos-bottombar" aria-label={localize('com_cos_nav_label')}>
              <PhoneTabs
                studio={route.screen === 'chat' && !route.threadId}
                chatLabel={localize('com_cos_nav_chat')}
                planLabel={localize('com_cos_nav_plan')}
                fallback={phoneNav}
              />
            </nav>
            {settings &&
              (isDraftCompany ? (
                <NewCompanyDialog
                  onCreated={(created) => {
                    setSettings(false);
                    onCompanyUpserted(created, true);
                    navigate(chatPath());
                  }}
                  onClose={() => setSettings(false)}
                />
              ) : (
                <SettingsDialog
                  company={company}
                  companies={companies}
                  onSelectCompany={onSelectCompany}
                  onOpenNewCompany={() => setNewCompanyOpen(true)}
                  onOpenEngine={() => setEngineOpen(true)}
                  onSaved={(updated) => onCompanyUpserted(updated, false)}
                  onClose={() => setSettings(false)}
                />
              ))}
            {newCompanyOpen && (
              <NewCompanyDialog
                onCreated={(created) => {
                  setNewCompanyOpen(false);
                  onCompanyUpserted(created, true);
                  navigate(chatPath());
                }}
                onClose={() => setNewCompanyOpen(false)}
              />
            )}
            {(isDraftCompany || route.screen === 'chat') && <IntakeModalHost />}
            <McpInspectorModal
              open={engineOpen}
              onClose={() => setEngineOpen(false)}
              companies={companies}
              activeCompanyId={company.id}
            />
          </div>
        </AopGraphProvider>
      </PlanBoundary>
    </CeoProvider>
  );
}

export default function CeoApp() {
  const localize = useLocalize();
  const companies = useCeoCompaniesQuery();
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    readStoredString(ACTIVE_COMPANY_KEY),
  );
  const [localCompanies, setLocalCompanies] = useState<Record<string, CeoCompany>>({});

  const selectCompany = useCallback((companyId: string) => {
    setSelectedId(companyId);
    try {
      localStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      localStorage.removeItem(LAST_THREAD_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const upsertCompany = useCallback(
    (saved: CeoCompany, select = false) => {
      setLocalCompanies((prev) => ({ ...prev, [saved.id]: saved }));
      if (select) {
        selectCompany(saved.id);
      }
    },
    [selectCompany],
  );

  const list = useMemo(() => {
    const remote = companies.data?.items ?? [];
    const byId = new Map<string, CeoCompany>();
    for (const item of remote) {
      const local = localCompanies[item.id];
      if (!local) {
        byId.set(item.id, item);
        continue;
      }
      const remoteMs = Date.parse(item.updatedAt) || 0;
      const localMs = Date.parse(local.updatedAt) || 0;
      byId.set(item.id, remoteMs >= localMs ? item : local);
    }
    for (const item of Object.values(localCompanies)) {
      if (!byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }
    return [...byId.values()];
  }, [companies.data?.items, localCompanies]);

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
  const company = list.find((item) => item.id === selectedId) ?? list[0] ?? ZERO_DRAFT_COMPANY;
  return (
    <Shell
      company={company}
      companies={list}
      onSelectCompany={selectCompany}
      onCompanyUpserted={upsertCompany}
    />
  );
}
