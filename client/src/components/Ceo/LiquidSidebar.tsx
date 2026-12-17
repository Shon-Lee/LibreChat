import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { useMediaQuery } from '@librechat/client';
import { useLocation, useNavigate } from 'react-router-dom';
import { foldVietnamese, resolveCeoCompanyFinancials, aop } from 'librechat-data-provider';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleAlert,
  CircleCheck,
  Compass,
  Database,
  Droplets,
  FileSpreadsheet,
  Filter,
  LayoutDashboard,
  MessageSquare,
  MessageSquareText,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  SquarePen,
  Table2,
  TrendingUp,
  Type,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CeoCompany, CeoFunctionKey, CeoOverview } from 'librechat-data-provider';
import type { MouseEvent, ReactNode } from 'react';
import type { AopGraphContextValue } from './aop';
import type { DocTone } from './intake/docGuide';
import type { CeoRoute } from './paths';
import { ESTIMATE_CHIP_LABEL, adviseDoc, countEstimatedFacts } from './intake/docGuide';
import { studioDocSheetAtom, studioNavCollapsedAtom } from './intake/layout';
import { useCeoDocsQuery, useCeoThreadsQuery } from '~/data-provider';
import { CEO_PRODUCT_NAME, chatPath, PLAN_PATHS } from './paths';
import { INDUSTRY_SHORT, formatDate } from './format';
import { useResetGuard } from './intake/ResetGuard';
import { finishedUi, realUi } from './plan2/state';
import { usePlan2Of } from './plan2/Real';
import { docState } from './plan2/model';
import { useOptionalAopGraph } from './aop';
import { useSheet } from './intake/Phone';
import { enter } from './intake/motion';
import { useLocalize } from '~/hooks';
import './intake/intake.css';

const PIN_KEY = 'cos-lg-pinned';
const LEAVE_GRACE_MS = 280;
/** Hover intent on the 64px rail before it peeks open (avoids accidental fly-through opens). */
export const PEEK_INTENT_MS = 140;
const MAX_THREADS = 40;

export type SidebarLabels = {
  newChat: string;
  workspaceTitle: string;
  today: string;
  todayCap: string;
  growth: string;
  growthCap: string;
  leaks: string;
  leaksCap: string;
  aop: string;
  aopCap: string;
  chatData: string;
  chatDataCap: string;
  legacyTitle: string;
  legacy: string;
  legacyCap: string;
  threadsTitle: string;
  threadsEmpty: string;
  searchEmpty: string;
};

export const SIDEBAR_LABELS: SidebarLabels = {
  newChat: 'Trò chuyện mới',
  workspaceTitle: 'Không gian làm việc',
  today: 'Hôm nay',
  todayCap: 'Hôm nay',
  growth: 'Thị trường và tăng trưởng',
  growthCap: 'Tăng trưởng',
  leaks: 'Rò rỉ lợi nhuận',
  leaksCap: 'Rò rỉ',
  aop: 'Kế hoạch năm',
  aopCap: 'Kế hoạch',
  chatData: 'Trò chuyện và dữ liệu',
  chatDataCap: 'Trò chuyện',
  legacyTitle: 'Lịch sử và chi tiết',
  legacy: 'Kho tài liệu và lịch sử',
  legacyCap: 'Tài liệu',
  threadsTitle: 'Các chủ đề đã lưu',
  threadsEmpty: 'Chưa có chủ đề nào. Bấm "Trò chuyện mới" để bắt đầu.',
  searchEmpty: 'Không tìm thấy chủ đề phù hợp.',
};

/** Pinned open (260px, pushes the workspace) by default: only an explicit unpin ('0') collapses to the 64px rail. */
function readPinned(): boolean {
  try {
    return localStorage.getItem(PIN_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Keeps the most recent thread per folded title so the same topic never lists twice. */
export function dedupeThreadsByTitle<T extends { title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = foldVietnamese(item.title.trim().replace(/\s+/g, ' '));
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return out;
}

export const FN_ACCENT: Record<CeoFunctionKey, string> = {
  sales: '#0F4C75',
  marketing: '#B45309',
  ops: '#0F766E',
  finance: '#15803D',
  people: '#9A3412',
};

const ARTIFACT_ICONS: Record<aop.ArtifactId, LucideIcon> = {
  today: LayoutDashboard,
  growth: TrendingUp,
  leaks: Droplets,
  'data-chat': MessageSquareText,
  'sheet-1': Package,
  'sheet-2': BarChart3,
  'sheet-3': Sliders,
  'sheet-4': CalendarDays,
  'sheet-5': Users,
  'sheet-6': Wallet,
  'sheet-7': ShieldCheck,
};

function ArtifactProgressSidebar({
  aopCtx,
  onOpenSettings,
  onOpenMcp,
  activeCompanyId,
  companies,
  onSelectCompany,
  onOpenNewCompany,
}: {
  aopCtx: AopGraphContextValue;
  onOpenSettings: () => void;
  onOpenMcp?: () => void;
  activeCompanyId: string;
  companies?: CeoCompany[];
  onSelectCompany?: (companyId: string) => void;
  onOpenNewCompany?: () => void;
}) {
  const localize = useLocalize();
  const {
    company: aopCompany,
    result,
    adapter,
    impacts,
    scenarioId,
    intakeV2,
    selectStudioArtifact,
    openReturningHome,
    openIntakeEditorFromStudio,
    setIntakeOpen,
    startNewIntakeReset,
    previousVersion,
    isSamplePreview,
    exitSamplePreview,
    hostCompanyId,
  } = aopCtx;
  // Real companies use honest unconfirmed state (realUi); only finished sample previews use finishedUi.
  const plan2 = usePlan2Of(intakeV2, hostCompanyId);
  const plan2Ui = useMemo(
    () => (plan2 ? (isSamplePreview ? finishedUi(plan2) : realUi(plan2)) : null),
    [plan2, isSamplePreview],
  );
  const reset = useResetGuard({ companyName: aopCompany.name, intakeV2, previousVersion });
  const [collapsed, setCollapsed] = useAtom(studioNavCollapsedAtom);
  const [sheet, setSheet] = useAtom(studioDocSheetAtom);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  // Between phone and 960 px the list stays a rail so the chat and the document keep side by side.
  const tablet = useMediaQuery('(min-width: 769px) and (max-width: 960px)');
  const asideRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useSheet(asideRef, closeRef, sheet, () => setSheet(false));

  useEffect(() => {
    if (!switcherOpen) {
      return;
    }
    const onDown = (event: globalThis.MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [switcherOpen]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'b'
      ) {
        event.preventDefault();
        setCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [setCollapsed]);

  const savedCompanies = useMemo(
    () => (companies ?? []).filter((c) => !aop.isZeroCompanyDraftId(c.id)),
    [companies],
  );
  const navLabel = collapsed ? 'Mở rộng danh sách tài liệu' : 'Thu gọn danh sách tài liệu';
  const doneCount = aop.countConfirmedArtifacts(intakeV2.artifacts);
  const estimatedFacts = countEstimatedFacts(intakeV2.facts);

  const tones = useMemo(() => {
    const ctx = {
      company: aopCompany,
      result,
      adapter,
      scenarioId,
      impacts,
      facts: intakeV2.facts,
    };
    const out = {} as Record<aop.ArtifactId, DocTone>;
    for (const m of aop.ARTIFACT_CATALOG) {
      out[m.id] = adviseDoc(m.id, ctx).tone;
    }
    return out;
  }, [aopCompany, result, adapter, scenarioId, impacts, intakeV2.facts]);

  const renderGroup = (
    groupKey: 'decision' | 'sheets',
    groupLabel: string,
    GroupIcon: LucideIcon,
  ) => {
    const items = aop.ARTIFACT_CATALOG.filter((m) => m.group === groupKey);
    const confirmedInGroup = items.filter(
      (m) => intakeV2.artifacts[m.id].status === 'confirmed',
    ).length;
    return (
      <div className="ci-sb-group" role="group" aria-label={groupLabel}>
        <div className="ci-sb-group-hd">
          <span className="ci-sb-group-lbl">
            <GroupIcon size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>{groupLabel}</span>
          </span>
          <span className="ci-num">
            {confirmedInGroup}/{items.length}
          </span>
        </div>
        <div className="ci-sb-list">
          {items.map((m) => {
            const st = intakeV2.artifacts[m.id];
            const isSelected = intakeV2.stage === 'studio' && intakeV2.activeArtifactId === m.id;
            const confirmed = st.status === 'confirmed';
            const v2 =
              plan2 && plan2Ui ? docState(plan2, plan2Ui, aop.ARTIFACT_IDS.indexOf(m.id)) : null;
            const watch = v2 ? v2.ring === 'warn' : tones[m.id] === 'watch';
            const estimate = v2
              ? v2.chip?.text === 'số ước'
              : !confirmed &&
                (st.answeredQuestion == null || st.answeredQuestion === ESTIMATE_CHIP_LABEL);
            const DocIcon = ARTIFACT_ICONS[m.id];
            // Green check ONLY when genuinely confirmed by the owner (never fake-checked on untouched docs).
            const statusHint = confirmed
              ? `${m.fullTitle} — Đã chốt ${st.confirmedAt ?? intakeV2.savedAt}`
              : watch
                ? `${m.fullTitle} — Cần chú ý`
                : estimate
                  ? `${m.fullTitle} — Đang dùng số ước`
                  : m.fullTitle;
            return (
              <button
                key={m.id}
                type="button"
                className="ci-sb-item"
                data-select-artifact={m.id}
                data-selected={isSelected ? 'true' : 'false'}
                data-status={st.status}
                data-attention={watch ? 'true' : undefined}
                title={statusHint}
                onClick={() => {
                  selectStudioArtifact(m.id);
                  setSheet(false);
                }}
              >
                <span className="ci-sb-item-main">
                  <DocIcon
                    size={15}
                    strokeWidth={1.75}
                    className="ci-sb-ico ci-sb-doc-ico"
                    aria-hidden="true"
                  />
                  <span className="ci-sb-item-title">{m.shortTitle}</span>
                </span>
                {confirmed ? (
                  <span className="ci-sb-tags">
                    <CircleCheck
                      size={13}
                      strokeWidth={2}
                      className="ci-sb-ico ci-sb-ico-done"
                      aria-hidden="true"
                    />
                    <span className="ci-sb-date ci-num">
                      chốt {st.confirmedAt ?? intakeV2.savedAt}
                    </span>
                  </span>
                ) : watch ? (
                  <span className="ci-sb-tags" aria-hidden="true">
                    <CircleAlert size={13} strokeWidth={2} className="ci-sb-ico ci-sb-ico-work" />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <aside
      id="ci-art-sidebar"
      ref={asideRef}
      className="ci-art-sidebar"
      data-collapsed={collapsed || tablet ? 'true' : undefined}
      data-sheet={sheet ? 'open' : undefined}
      role={sheet ? 'dialog' : undefined}
      aria-modal={sheet ? true : undefined}
      aria-label={`Danh sách ${aop.TOTAL_ARTIFACTS} tài liệu, mở tài liệu nào cũng được`}
    >
      <div className="ci-sb-top">
        <div className="ci-sb-brand-row">
          <button
            type="button"
            className="ci-icon-btn ci-sb-collapse"
            data-nav-collapse=""
            aria-expanded={!collapsed}
            aria-controls="ci-art-sidebar"
            aria-label={navLabel}
            title={`${navLabel} (Ctrl+B)`}
            onClick={() => {
              setCollapsed(!collapsed);
              enter(asideRef.current, { y: 0, from: 0.35, duration: 180 });
            }}
          >
            {collapsed ? (
              <PanelLeftOpen size={15} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={15} aria-hidden="true" />
            )}
          </button>
          <button type="button" className="ci-brand-btn" onClick={() => openReturningHome(false)}>
            <span className="ci-brand-mark" aria-hidden="true">
              <BookMarked size={13} strokeWidth={2.1} />
            </span>
            <span>{CEO_PRODUCT_NAME}</span>
          </button>
          <button
            type="button"
            className="ci-icon-btn"
            aria-label="Cài đặt doanh nghiệp"
            title="Cài đặt doanh nghiệp"
            onClick={onOpenSettings}
          >
            <Settings size={15} aria-hidden="true" />
          </button>
          <button
            ref={closeRef}
            type="button"
            className="ci-icon-btn ci-sb-close"
            aria-label="Đóng danh sách tài liệu"
            title="Đóng danh sách tài liệu"
            onClick={() => setSheet(false)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="ci-sb-company-box" ref={switcherRef}>
          <button
            type="button"
            className="ci-sb-company-trigger"
            aria-haspopup="listbox"
            aria-expanded={switcherOpen}
            aria-label={`Đổi công ty, đang xem ${aopCompany.name}`}
            title={`${aopCompany.name} — Bấm để đổi công ty`}
            onClick={() => setSwitcherOpen((v) => !v)}
          >
            <span className="ci-co-avatar" aria-hidden="true">
              <Building2 size={15} strokeWidth={1.8} />
            </span>
            <span className="ci-co-meta">
              <span className="ci-sb-company-name" title={aopCompany.name}>
                {aopCompany.name}
              </span>
              <span className="ci-sb-company-sub">
                {isSamplePreview ? (
                  'Bộ mẫu minh họa'
                ) : doneCount > 0 ? (
                  <>
                    Đã chốt{' '}
                    <strong className="ci-num">
                      {doneCount}/{aop.TOTAL_ARTIFACTS}
                    </strong>
                  </>
                ) : estimatedFacts > 0 ? (
                  'Đang dùng một số mức ước ngành'
                ) : (
                  'Bấm để đổi công ty'
                )}
              </span>
            </span>
            <ChevronsUpDown
              size={14}
              strokeWidth={1.8}
              className="ci-co-chevron"
              aria-hidden="true"
            />
          </button>

          {isSamplePreview && (
            <button
              type="button"
              className="ci-text-link ci-co-exit-sample"
              onClick={exitSamplePreview}
            >
              Thoát bộ mẫu
            </button>
          )}

          {switcherOpen && (
            <div className="ci-co-menu" role="listbox" aria-label="Danh sách công ty">
              <div className="ci-co-menu-hd">
                <span>Công ty của anh/chị</span>
                <span className="ci-num">{Math.max(savedCompanies.length, 1)}</span>
              </div>
              <div className="ci-co-menu-list">
                {savedCompanies.length > 0 ? (
                  savedCompanies.map((item) => {
                    const isCurrent = item.id === activeCompanyId && !isSamplePreview;
                    const indLabel = localize(INDUSTRY_SHORT[item.industry]);
                    const sub = item.region ? `${indLabel} · ${item.region}` : indLabel;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isCurrent}
                        className="ci-co-option"
                        data-active={isCurrent ? 'true' : undefined}
                        onClick={() => {
                          setSwitcherOpen(false);
                          if (isSamplePreview) {
                            exitSamplePreview();
                          }
                          if (item.id !== activeCompanyId && onSelectCompany) {
                            onSelectCompany(item.id);
                          }
                        }}
                      >
                        <Building2
                          size={14}
                          strokeWidth={1.75}
                          className="ci-co-opt-ico"
                          aria-hidden="true"
                        />
                        <span className="ci-co-opt-copy">
                          <span className="ci-co-opt-name" title={item.name}>
                            {item.name}
                          </span>
                          <span className="ci-co-opt-sub">{sub}</span>
                        </span>
                        {isCurrent && (
                          <Check
                            size={14}
                            strokeWidth={2.2}
                            className="ci-co-opt-chk"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })
                ) : (
                  <div className="ci-co-option" data-active="true">
                    <Building2
                      size={14}
                      strokeWidth={1.75}
                      className="ci-co-opt-ico"
                      aria-hidden="true"
                    />
                    <span className="ci-co-opt-copy">
                      <span className="ci-co-opt-name" title={aopCompany.name}>
                        {aopCompany.name}
                      </span>
                      <span className="ci-co-opt-sub">Công ty đang mở</span>
                    </span>
                    <Check
                      size={14}
                      strokeWidth={2.2}
                      className="ci-co-opt-chk"
                      aria-hidden="true"
                    />
                  </div>
                )}
              </div>
              <div className="ci-co-menu-sep" />
              <div className="ci-co-menu-actions">
                <button
                  type="button"
                  className="ci-co-action"
                  onClick={() => {
                    setSwitcherOpen(false);
                    if (onOpenNewCompany) {
                      onOpenNewCompany();
                    } else {
                      reset.guard(startNewIntakeReset);
                    }
                  }}
                >
                  <Plus size={14} strokeWidth={1.9} aria-hidden="true" />
                  <span>Thêm công ty mới</span>
                </button>
                <button
                  type="button"
                  className="ci-co-action"
                  onClick={() => {
                    setSwitcherOpen(false);
                    onOpenSettings();
                  }}
                >
                  <Settings size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Cài đặt công ty đang xem</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="ci-sb-scroll">
        {renderGroup('decision', 'Góc nhìn điều hành', Compass)}
        {renderGroup('sheets', 'Kế hoạch năm (7 bảng)', BookOpen)}
      </div>

      <div className="ci-sb-foot">
        <button
          type="button"
          className="ci-sb-foot-btn"
          title="Thông tin gốc"
          aria-label="Thông tin gốc"
          onClick={openIntakeEditorFromStudio}
        >
          <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Thông tin gốc</span>
        </button>
        <button
          type="button"
          className="ci-sb-foot-btn"
          title="Sổ sách"
          aria-label="Sổ sách"
          onClick={() => setIntakeOpen(true)}
        >
          <FileSpreadsheet size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Sổ sách</span>
        </button>
        {onOpenMcp && (
          <button
            type="button"
            className="ci-sb-foot-btn"
            title="Cổng MCP"
            aria-label="Cổng MCP"
            onClick={onOpenMcp}
          >
            <Plug size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>Cổng MCP</span>
          </button>
        )}
        <button
          type="button"
          className="ci-sb-foot-btn"
          title="Tạo mới"
          aria-label="Tạo mới"
          onClick={() => reset.guard(startNewIntakeReset)}
        >
          <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Tạo mới</span>
        </button>
      </div>
      {reset.dialog}
    </aside>
  );
}

function NavItem({
  href,
  active,
  expanded,
  icon,
  label,
  cap,
  badge,
  onNavigate,
}: {
  href: string;
  active: boolean;
  expanded: boolean;
  icon: ReactNode;
  label: string;
  cap: string;
  badge?: string | number;
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <a
      href={href}
      className="cos-nav cos-lg-item"
      aria-current={active ? 'page' : undefined}
      title={!expanded ? label : undefined}
      onClick={onNavigate}
    >
      <span className="cos-lg-item-ic" aria-hidden="true">
        {icon}
      </span>
      {!expanded && (
        <small className="cos-rail-cap" aria-hidden="true">
          {cap}
        </small>
      )}
      <span className="cos-lg-label">{label}</span>
      {expanded && badge != null && badge !== '' && <b className="cos-lg-badge num">{badge}</b>}
    </a>
  );
}

export default function LiquidSidebar({
  company,
  route,
  largeFont,
  onToggleLargeFont,
  onOpenSettings,
  onOpenMcp,
  companies,
  onSelectCompany,
  onOpenNewCompany,
  onNewChat,
  flowsHref,
  flowsCount,
  flowsActive,
  labels,
}: {
  company: CeoCompany;
  route: CeoRoute;
  overview?: CeoOverview;
  lastThreadId?: string | null;
  largeFont: boolean;
  onToggleLargeFont: () => void;
  onOpenSettings: () => void;
  onOpenMcp?: () => void;
  companies?: CeoCompany[];
  onSelectCompany?: (companyId: string) => void;
  onOpenNewCompany?: () => void;
  onNewChat?: () => void;
  flowsHref?: string;
  flowsCount?: number;
  flowsActive?: boolean;
  labels?: Partial<SidebarLabels>;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const aopCtx = useOptionalAopGraph();
  const copy = useMemo(() => ({ ...SIDEBAR_LABELS, ...labels }), [labels]);
  const [pinned, setPinned] = useState(readPinned);
  const [hovered, setHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState('');
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const intentTimer = useRef<ReturnType<typeof setTimeout>>();
  const suppressHoverUntilLeaveRef = useRef(false);

  const persistedCompanyId = aop.isZeroCompanyDraftId(company.id) ? undefined : company.id;
  const threads = useCeoThreadsQuery(persistedCompanyId);
  const docs = useCeoDocsQuery(persistedCompanyId, {});

  const expanded = pinned || hovered || searchFocused;
  const peeking = expanded && !pinned;

  const clearLeave = useCallback(() => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = undefined;
    }
  }, []);

  const clearIntent = useCallback(() => {
    if (intentTimer.current) {
      clearTimeout(intentTimer.current);
      intentTimer.current = undefined;
    }
  }, []);

  const closePeek = useCallback(() => {
    clearIntent();
    clearLeave();
    setHovered(false);
    setSearchFocused(false);
  }, [clearIntent, clearLeave]);

  const onRailEnter = useCallback(() => {
    clearLeave();
    if (pinned || suppressHoverUntilLeaveRef.current || intentTimer.current) {
      return;
    }
    intentTimer.current = setTimeout(() => {
      intentTimer.current = undefined;
      setHovered(true);
    }, PEEK_INTENT_MS);
  }, [pinned, clearLeave]);

  const onRailLeave = useCallback(() => {
    suppressHoverUntilLeaveRef.current = false;
    clearIntent();
    if (leaveTimer.current) {
      return;
    }
    leaveTimer.current = setTimeout(() => {
      leaveTimer.current = undefined;
      setHovered(false);
    }, LEAVE_GRACE_MS);
  }, [clearIntent]);

  useEffect(
    () => () => {
      clearLeave();
      clearIntent();
    },
    [clearLeave, clearIntent],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pinned && (hovered || searchFocused)) {
        closePeek();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinned, hovered, searchFocused, closePeek]);

  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    if (!next) {
      suppressHoverUntilLeaveRef.current = true;
      closePeek();
    }
    try {
      localStorage.setItem(PIN_KEY, next ? '1' : '0');
    } catch {
      /* ignore storage errors */
    }
  };

  const retractPeek = () => {
    if (!pinned) {
      suppressHoverUntilLeaveRef.current = true;
      closePeek();
    }
  };

  const goTo = (to: string) => {
    retractPeek();
    navigate(to);
  };

  const go = (event: MouseEvent<HTMLAnchorElement>, to: string) => {
    event.preventDefault();
    goTo(to);
  };

  const startNewChat = () => {
    retractPeek();
    if (onNewChat) {
      onNewChat();
      return;
    }
    navigate(chatPath());
  };

  const resolved = useMemo(() => resolveCeoCompanyFinancials(company, 0), [company]);

  const q = foldVietnamese(query.trim());
  const match = useCallback((label: string) => !q || foldVietnamese(label).includes(q), [q]);

  const allThreads = threads.data?.items;
  const topicThreads = useMemo(() => {
    const all = allThreads ?? [];
    const filtered = q
      ? all.filter((item) => foldVietnamese(`${item.title} ${item.lastText}`).includes(q))
      : all;
    return dedupeThreadsByTitle(filtered).slice(0, MAX_THREADS);
  }, [allThreads, q]);
  const hasAnyThread = (allThreads?.length ?? 0) > 0;

  const view = route.screen === 'plan' ? route.view : null;
  const others = (companies ?? []).filter((item) => item.id !== company.id);
  const industry = localize(INDUSTRY_SHORT[company.industry]);
  const subtitle =
    resolved.headcount > 0
      ? `${industry} · ${localize('com_cos_lg_headcount', { n: resolved.headcount })}`
      : industry;
  const libCount = docs.data?.items.length;

  const workspaces: Array<{
    key: string;
    href: string;
    active: boolean;
    icon: ReactNode;
    label: string;
    cap: string;
    badge?: number;
  }> = [
    {
      key: 'today',
      href: PLAN_PATHS.today,
      active: view === 'today',
      icon: <LayoutDashboard size={18} strokeWidth={1.5} />,
      label: copy.today,
      cap: copy.todayCap,
    },
    {
      key: 'growth',
      href: PLAN_PATHS.growth,
      active: view === 'growth',
      icon: <TrendingUp size={18} strokeWidth={1.5} />,
      label: copy.growth,
      cap: copy.growthCap,
    },
    {
      key: 'leaks',
      href: PLAN_PATHS.leaks,
      active: view === 'leaks',
      icon: <Filter size={18} strokeWidth={1.5} />,
      label: copy.leaks,
      cap: copy.leaksCap,
    },
    {
      key: 'aop',
      href: PLAN_PATHS.aop,
      active: view === 'aop',
      icon: <Table2 size={18} strokeWidth={1.5} />,
      label: copy.aop,
      cap: copy.aopCap,
    },
    {
      key: 'chat-data',
      href: chatPath(),
      active: route.screen === 'chat',
      icon: <MessageSquare size={18} strokeWidth={1.5} />,
      label: copy.chatData,
      cap: copy.chatDataCap,
    },
  ];
  const visibleWorkspaces = workspaces.filter((w) => match(w.label));

  const legacyHref = flowsHref ?? PLAN_PATHS.library;
  const legacyBadge = flowsCount != null && flowsCount > 0 ? flowsCount : libCount;
  const legacyActive =
    flowsActive === true ||
    view === 'library' ||
    view === 'strategy' ||
    view === 'plan' ||
    view === 'flows' ||
    view === 'week' ||
    view === 'org';

  const newChatActive = route.screen === 'chat' && !route.threadId && pathname === chatPath();

  if (aopCtx && route.screen === 'chat' && !route.threadId) {
    if (aopCtx.intakeV2.stage === 'start' || aopCtx.intakeV2.stage === 'intake') {
      return null;
    }
    return (
      <ArtifactProgressSidebar
        aopCtx={aopCtx}
        onOpenSettings={onOpenSettings}
        onOpenMcp={onOpenMcp}
        activeCompanyId={company.id}
        companies={companies}
        onSelectCompany={onSelectCompany}
        onOpenNewCompany={onOpenNewCompany}
      />
    );
  }

  return (
    <>
      <div className="cos-lg-slot" data-pinned={pinned || undefined} aria-hidden="true" />
      {peeking && <div className="cos-lg-scrim" aria-hidden="true" onClick={closePeek} />}

      <nav
        className="cos-rail cos-lg-sidebar"
        data-expanded={expanded ? 'true' : 'false'}
        data-pinned={pinned ? 'true' : 'false'}
        data-peek={peeking ? 'true' : 'false'}
        aria-label={localize('com_cos_nav_label')}
        onPointerEnter={onRailEnter}
        onPointerLeave={onRailLeave}
      >
        <div className="cos-lg-head">
          <span className="cos-logo cos-lg-brand" aria-hidden="true">
            <Compass size={18} strokeWidth={1.75} />
          </span>
          <div className="cos-lg-brand-copy">
            <strong>{localize('com_cos_brand', { brand: CEO_PRODUCT_NAME })}</strong>
          </div>
          {expanded ? (
            <button
              type="button"
              className="cos-icon-btn cos-lg-pin"
              onClick={togglePin}
              aria-pressed={pinned}
              aria-label={localize(pinned ? 'com_cos_lg_unpin' : 'com_cos_lg_pin')}
              title={localize(pinned ? 'com_cos_lg_unpin' : 'com_cos_lg_pin')}
            >
              {pinned ? (
                <PanelLeftClose size={16} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <PanelLeftOpen size={16} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>
          ) : (
            <button
              type="button"
              className="cos-icon-btn cos-lg-expand-btn"
              onClick={() => {
                suppressHoverUntilLeaveRef.current = false;
                clearIntent();
                setHovered(true);
              }}
              aria-label={localize('com_cos_lg_expand')}
              title={localize('com_cos_lg_expand')}
            >
              <ChevronRight size={15} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>

        {expanded && (
          <section className="cos-lg-company" aria-label={localize('com_cos_lg_company_card')}>
            <div className="cos-lg-company-id">
              <strong className="cos-lg-company-name" title={company.name}>
                {company.name}
              </strong>
              <small className="num">{subtitle}</small>
            </div>
            {(others.length > 0 || onOpenNewCompany) && (
              <div className="cos-lg-company-pills">
                {others.slice(0, 1).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="cos-lg-pill"
                    title={item.name}
                    onClick={() => onSelectCompany?.(item.id)}
                  >
                    {item.name}
                  </button>
                ))}
                {onOpenNewCompany && (
                  <button type="button" className="cos-lg-pill" onClick={onOpenNewCompany}>
                    <Plus size={12} strokeWidth={1.5} aria-hidden="true" />
                    {localize('com_cos_lg_new_company')}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        <button
          type="button"
          className="cos-lg-newchat"
          data-active={newChatActive || undefined}
          onClick={startNewChat}
          aria-label={copy.newChat}
          title={!expanded ? copy.newChat : undefined}
        >
          <SquarePen size={16} strokeWidth={1.5} aria-hidden="true" />
          {expanded && <span aria-hidden="true">{copy.newChat}</span>}
        </button>

        {expanded && (
          <label className="cos-lg-search">
            <Search size={14} strokeWidth={1.5} aria-hidden="true" />
            <span className="sr-only">{localize('com_cos_lg_search')}</span>
            <input
              type="search"
              value={query}
              placeholder={localize('com_cos_lg_search')}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}

        <div className="cos-lg-sec cos-lg-workspaces" role="group" aria-label={copy.workspaceTitle}>
          {visibleWorkspaces.map((w) => (
            <div key={w.key} className="cos-lg-nav-row">
              <NavItem
                href={w.href}
                active={w.active}
                expanded={expanded}
                icon={w.icon}
                label={w.label}
                cap={w.cap}
                badge={w.badge}
                onNavigate={(event) => go(event, w.href)}
              />
            </div>
          ))}
        </div>

        {match(copy.legacy) && (
          <div className="cos-lg-sec" role="group" aria-label={copy.legacyTitle}>
            {expanded && <span className="cos-lg-sec-label">{copy.legacyTitle}</span>}
            <div className="cos-lg-nav-row">
              <NavItem
                href={legacyHref}
                active={legacyActive}
                expanded={expanded}
                icon={<Database size={18} strokeWidth={1.5} />}
                label={copy.legacy}
                cap={copy.legacyCap}
                badge={legacyBadge}
                onNavigate={(event) => go(event, legacyHref)}
              />
            </div>
          </div>
        )}

        <div className="cos-lg-scroll">
          {expanded && (
            <div className="cos-lg-sec">
              <span className="cos-lg-sec-label">{copy.threadsTitle}</span>
              {topicThreads.length > 0 ? (
                <ul className="cos-lg-threads" aria-label={copy.threadsTitle}>
                  {topicThreads.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="cos-lg-thread"
                        aria-current={
                          route.screen === 'chat' && item.id === route.threadId ? 'true' : undefined
                        }
                        title={item.title}
                        onClick={() => goTo(chatPath(item.id))}
                      >
                        <MessageSquare size={13} strokeWidth={1.5} aria-hidden="true" />
                        <span className="cos-lg-thread-title">{item.title}</span>
                        <small className="num">{formatDate(item.updatedAt)}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="cos-lg-empty">
                  {hasAnyThread ? copy.searchEmpty : copy.threadsEmpty}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="cos-lg-foot">
          {expanded && (
            <button
              type="button"
              className="cos-lg-util"
              aria-pressed={largeFont}
              onClick={onToggleLargeFont}
            >
              <Type size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>{localize('com_cos_lg_font_large')}</span>
              <b className="cos-lg-util-pill">
                {localize(largeFont ? 'com_cos_lg_font_on' : 'com_cos_lg_font_off')}
              </b>
            </button>
          )}
          <button
            type="button"
            className="cos-nav cos-lg-item cos-lg-settings"
            onClick={onOpenSettings}
            aria-label={localize('com_cos_settings')}
            title={!expanded ? localize('com_cos_settings') : undefined}
          >
            <span className="cos-lg-item-ic" aria-hidden="true">
              <Settings size={18} strokeWidth={1.5} />
            </span>
            {!expanded && (
              <small className="cos-rail-cap" aria-hidden="true">
                {localize('com_cos_settings')}
              </small>
            )}
            <span className="cos-lg-label">{localize('com_cos_settings')}</span>
          </button>
        </div>
      </nav>
    </>
  );
}
