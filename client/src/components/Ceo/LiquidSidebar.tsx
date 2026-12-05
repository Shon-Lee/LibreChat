import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CEO_FUNCTIONS, computePlanMetrics, foldVietnamese } from 'librechat-data-provider';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronRight,
  Compass,
  FolderKanban,
  FolderOpen,
  MessageSquare,
  Network,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Type,
} from 'lucide-react';
import type { CeoCompany, CeoFunctionKey, CeoOverview } from 'librechat-data-provider';
import type { MouseEvent } from 'react';
import type { CeoRoute, PlanViewKey } from './paths';
import { useCeoDocsQuery, useCeoThreadsQuery } from '~/data-provider';
import { CEO_PRODUCT_NAME, chatPath, PLAN_PATHS } from './paths';
import { FUNCTION_LABEL, formatShortDate } from './format';
import { isOverloaded } from './plan/Lean';
import { useLocalize } from '~/hooks';

const PIN_KEY = 'cos-lg-pinned';

function readPinned(): boolean {
  try {
    return localStorage.getItem(PIN_KEY) === '1';
  } catch {
    return false;
  }
}

export const FN_ACCENT: Record<CeoFunctionKey, string> = {
  sales: '#0F4C75',
  marketing: '#B45309',
  ops: '#0F766E',
  finance: '#15803D',
  people: '#9A3412',
};

export default function LiquidSidebar({
  company,
  route,
  overview,
  lastThreadId,
  largeFont,
  onToggleLargeFont,
  onOpenSettings,
}: {
  company: CeoCompany;
  route: CeoRoute;
  overview?: CeoOverview;
  lastThreadId?: string | null;
  largeFont: boolean;
  onToggleLargeFont: () => void;
  onOpenSettings: () => void;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [pinned, setPinned] = useState(readPinned);
  const [hovered, setHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [deptsOpen, setDeptsOpen] = useState(true);
  const [query, setQuery] = useState('');
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();

  const threads = useCeoThreadsQuery(company.id);
  const docs = useCeoDocsQuery(company.id, {});

  const expanded = pinned || hovered || searchFocused;

  const clearLeave = useCallback(() => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = undefined;
    }
  }, []);

  const openProximity = useCallback(() => {
    clearLeave();
    setHovered(true);
  }, [clearLeave]);

  const scheduleClose = useCallback(() => {
    if (leaveTimer.current) {
      return;
    }
    leaveTimer.current = setTimeout(() => {
      leaveTimer.current = undefined;
      setHovered(false);
    }, 220);
  }, []);

  useEffect(() => () => clearLeave(), [clearLeave]);

  useEffect(() => {
    if (!hovered || pinned) {
      return;
    }
    const onMove = (event: MouseEvent | globalThis.MouseEvent) => {
      if (event.clientX > 286) {
        scheduleClose();
      } else {
        clearLeave();
      }
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [hovered, pinned, scheduleClose, clearLeave]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pinned && (hovered || searchFocused)) {
        setHovered(false);
        setSearchFocused(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinned, hovered, searchFocused]);

  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    try {
      localStorage.setItem(PIN_KEY, next ? '1' : '0');
    } catch {
      /* ignore storage errors */
    }
  };

  const plan = overview?.plan ?? overview?.pendingPlan ?? null;
  const metrics = useMemo(
    () => (plan ? computePlanMetrics(plan.content, company, overview?.weekly?.content) : null),
    [plan, company, overview?.weekly?.content],
  );
  const overRoles = useMemo(() => (metrics ? metrics.roles.filter(isOverloaded) : []), [metrics]);

  const q = foldVietnamese(query.trim());
  const match = useCallback((label: string) => !q || foldVietnamese(label).includes(q), [q]);

  const recentThreads = useMemo(() => {
    const all = threads.data?.items ?? [];
    const filtered = q
      ? all.filter((item) => foldVietnamese(`${item.title} ${item.lastText}`).includes(q))
      : all;
    return filtered.slice(0, 5);
  }, [threads.data?.items, q]);

  const activeFnParam = new URLSearchParams(search).get('fn') as CeoFunctionKey | null;
  const weekCount = overview?.weekly?.content.items.filter((i) => i.status !== 'skipped').length;
  const libCount = docs.data?.items.length;

  const go = (event: MouseEvent<HTMLAnchorElement>, to: string) => {
    event.preventDefault();
    navigate(to);
  };

  const jumpDept = (fn: CeoFunctionKey) => {
    navigate(`${PLAN_PATHS.plan}?fn=${fn}`);
  };

  const subViews: {
    key: PlanViewKey;
    label: string;
    icon: typeof FolderKanban;
    badge?: number | string;
    warn?: boolean;
  }[] = [
    {
      key: 'plan',
      label: localize('com_cos_view_plan'),
      icon: FolderKanban,
    },
    {
      key: 'week',
      label: localize('com_cos_view_week'),
      icon: CalendarCheck2,
      badge: weekCount,
    },
    {
      key: 'org',
      label: localize('com_cos_view_org'),
      icon: Network,
      badge:
        overRoles.length > 0 ? localize('com_cos_lg_over_n', { n: overRoles.length }) : undefined,
      warn: overRoles.length > 0,
    },
    {
      key: 'library',
      label: localize('com_cos_view_library'),
      icon: FolderOpen,
      badge: libCount,
    },
  ];

  const activeThreadId = route.screen === 'chat' ? route.threadId : undefined;

  return (
    <>
      {/* Left-edge proximity hover zone: glides open when pointer approaches within 20px */}
      <div
        className="cos-lg-edge"
        aria-hidden="true"
        onPointerEnter={openProximity}
        onPointerLeave={scheduleClose}
      />
      {/* Spacer reserves compact 68px rail width (or 276px when pinned) so floating expand causes zero layout reflow */}
      <div className="cos-lg-slot" data-pinned={pinned || undefined} aria-hidden="true" />

      <nav
        className="cos-rail cos-lg-sidebar"
        data-expanded={expanded ? 'true' : 'false'}
        data-pinned={pinned ? 'true' : 'false'}
        aria-label={localize('com_cos_nav_label')}
        onPointerEnter={openProximity}
        onPointerLeave={scheduleClose}
      >
        <div className="cos-lg-head">
          <span className="cos-logo cos-lg-brand" aria-hidden="true">
            <Compass size={19} strokeWidth={2.2} />
          </span>
          <div className="cos-lg-brand-copy">
            <strong>{localize('com_cos_brand', { brand: CEO_PRODUCT_NAME })}</strong>
            <small>{company.name}</small>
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
                <PinOff size={15} aria-hidden="true" />
              ) : (
                <Pin size={15} aria-hidden="true" />
              )}
            </button>
          ) : (
            <button
              type="button"
              className="cos-icon-btn cos-lg-expand-btn"
              onClick={() => setHovered(true)}
              aria-label={localize('com_cos_lg_expand')}
              title={localize('com_cos_lg_expand')}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        {expanded && (
          <label className="cos-lg-search">
            <Search size={14} aria-hidden="true" />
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

        <div className="cos-lg-scroll">
          <div className="cos-lg-sec">
            {expanded && (
              <span className="cos-lg-sec-label">{localize('com_cos_lg_workspace')}</span>
            )}

            {/* Primary Screen 1: Trò chuyện */}
            <div className="cos-lg-nav-row">
              <a
                href={chatPath()}
                className="cos-nav cos-lg-item"
                aria-current={route.screen === 'chat' ? 'page' : undefined}
                title={!expanded ? localize('com_cos_nav_chat') : undefined}
                onClick={(event) =>
                  go(
                    event,
                    route.screen === 'plan' ? chatPath(lastThreadId ?? undefined) : pathname,
                  )
                }
              >
                <MessageSquare size={19} aria-hidden="true" />
                {!expanded && (
                  <small className="cos-rail-cap" aria-hidden="true">
                    {localize('com_cos_nav_chat')}
                  </small>
                )}
                <span className="cos-lg-label">{localize('com_cos_nav_chat')}</span>
              </a>
              {expanded && (
                <button
                  type="button"
                  className="cos-icon-btn cos-lg-mini-act"
                  onClick={() => navigate(chatPath())}
                  aria-label={localize('com_cos_new_chat_sr')}
                  title={localize('com_cos_new_chat')}
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            {expanded && recentThreads.length > 0 && (
              <ul className="cos-lg-threads" aria-label={localize('com_cos_lg_recent_chats')}>
                {recentThreads.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="cos-lg-thread"
                      aria-current={item.id === activeThreadId ? 'true' : undefined}
                      onClick={() => navigate(chatPath(item.id))}
                    >
                      <span className="cos-lg-thread-dot" aria-hidden="true" />
                      <span className="cos-lg-thread-title">{item.title}</span>
                      <small className="num">{formatShortDate(item.updatedAt)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Primary Screen 2: Kế hoạch & Hồ sơ */}
            <a
              href={PLAN_PATHS.plan}
              className="cos-nav cos-lg-item"
              aria-current={route.screen === 'plan' ? 'page' : undefined}
              title={!expanded ? localize('com_cos_nav_plan') : undefined}
              onClick={(event) => go(event, PLAN_PATHS.plan)}
            >
              <FolderOpen size={19} aria-hidden="true" />
              {!expanded && (
                <small className="cos-rail-cap" aria-hidden="true">
                  {localize('com_cos_view_plan_short')}
                </small>
              )}
              <span className="cos-lg-label">{localize('com_cos_nav_plan')}</span>
              {!expanded && overRoles.length > 0 && (
                <span className="cos-lg-pip" aria-hidden="true" />
              )}
            </a>

            {expanded && (
              <ul className="cos-lg-subviews">
                {subViews
                  .filter((sv) => match(sv.label))
                  .map((sv) => {
                    const Icon = sv.icon;
                    const active = route.screen === 'plan' && route.view === sv.key;
                    return (
                      <li key={sv.key}>
                        <button
                          type="button"
                          className="cos-lg-subitem"
                          data-active={active || undefined}
                          data-warn={sv.warn || undefined}
                          onClick={() => navigate(PLAN_PATHS[sv.key])}
                        >
                          <Icon size={15} aria-hidden="true" />
                          <span>{sv.label}</span>
                          {sv.badge != null && (
                            <b className="cos-lg-badge num" data-warn={sv.warn || undefined}>
                              {sv.badge}
                            </b>
                          )}
                        </button>
                      </li>
                    );
                  })}
              </ul>
            )}
          </div>

          {/* Collapsible 5 Departments Quick Jump */}
          {expanded && plan && (
            <div className="cos-lg-sec">
              <button
                type="button"
                className="cos-lg-group-toggle"
                aria-expanded={deptsOpen}
                onClick={() => setDeptsOpen(!deptsOpen)}
              >
                <span>{localize('com_cos_lg_depts')}</span>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className="cos-lg-chev"
                  data-open={deptsOpen || undefined}
                />
              </button>
              {deptsOpen && (
                <ul className="cos-lg-depts">
                  {CEO_FUNCTIONS.map((fnKey) => {
                    const label = localize(FUNCTION_LABEL[fnKey]);
                    if (!match(label)) {
                      return null;
                    }
                    const fnPlan = plan.content.functions.find((f) => f.key === fnKey);
                    const leadOwner = fnPlan?.targets[0]?.ownerRole;
                    const overloaded =
                      leadOwner != null && overRoles.some((r) => r.key === leadOwner);
                    const isCurrent =
                      route.screen === 'plan' &&
                      route.view === 'plan' &&
                      (activeFnParam ?? 'sales') === fnKey;
                    return (
                      <li key={fnKey}>
                        <button
                          type="button"
                          className="cos-lg-dept"
                          data-active={isCurrent || undefined}
                          onClick={() => jumpDept(fnKey)}
                        >
                          <i className="cos-lg-dept-dot" data-fn={fnKey} aria-hidden="true" />
                          <span>{label}</span>
                          {overloaded && (
                            <em className="cos-lg-dept-warn" title={localize('com_cos_load_over')}>
                              !
                            </em>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        <span className="cos-rail-spacer" />

        <div className="cos-lg-foot">
          {expanded && (
            <button
              type="button"
              className="cos-lg-util"
              aria-pressed={largeFont}
              onClick={onToggleLargeFont}
            >
              <Type size={16} aria-hidden="true" />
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
            title={!expanded ? localize('com_cos_settings') : undefined}
          >
            <Settings size={19} aria-hidden="true" />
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
