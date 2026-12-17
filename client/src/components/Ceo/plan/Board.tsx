import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CEO_FUNCTIONS,
  ceoPlanMonth,
  computeTargetRollups,
  computeWeeklyProgress,
  inferMetricArchetype,
  computeSbscLayerRollups,
  computeDepartmentRollups,
  computeMonthlyPlanVsActual,
  resolveCeoCompanyFinancials,
  computeStrategyBlockProgress,
} from 'librechat-data-provider';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ArrowUp,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleDot,
  FileSearch,
  Lock,
  Plus,
  Send,
  UserRound,
  X,
} from 'lucide-react';
import type {
  CeoSbscLayerKey,
  CeoFunctionKey,
  CeoOverview,
  CeoPlanDoc,
  CeoTarget,
  CeoTargetRollup,
  CeoWeeklyDoc,
  CeoWeeklyStatus,
} from 'librechat-data-provider';
import {
  useCeoLockDocMutation,
  useCeoPatchItemMutation,
  useCeoPatchBlocksMutation,
  useCeoCreateWeeklyMutation,
  useCeoAcceptAllItemsMutation,
} from '~/data-provider';
import {
  FUNCTION_LABEL,
  SOURCE_LABEL,
  formatDate,
  formatMoney,
  formatNumber,
  formatValue,
  roleName,
  targetRange,
} from '../format';
import Evidence, { healthMeta } from './Evidence';
import type { GoalHubSelection } from './Evidence';
import Lean, { hoursShort, isOverloaded } from './Lean';
import ExportDialog from './ExportDialog';
import PlanVsActual from './PlanVsActual';
import { ARCHETYPE_LABEL, runwayDays, SBSC_LAYER_META } from './strategy';
import { PaceSparkbars12M } from '../viz';
import PillTabs from '../PillTabs';
import { weekDeadline } from './Tasks';
import LockBar from './LockBar';
import { usePlanState } from './state';
import { PLAN_PATHS } from '../paths';
import { useLocalize } from '~/hooks';
import { scrollBehavior, usePhone } from '../hooks';
import { useCeo } from '../context';

export type BoardSection = 'sbsc' | 'week' | 'pva';

const SWOT_VERB: Record<
  string,
  'com_cos_swot_ref_s' | 'com_cos_swot_ref_w' | 'com_cos_swot_ref_o' | 'com_cos_swot_ref_t'
> = {
  S: 'com_cos_swot_ref_s',
  W: 'com_cos_swot_ref_w',
  O: 'com_cos_swot_ref_o',
  T: 'com_cos_swot_ref_t',
};

/** Owners never see raw process numbers like "3.1.1": strip any leading numeric code. */
export function plainProcess(value?: string): string {
  return (value ?? '').replace(/^\s*\d+(?:\.\d+)*\s*[-–:·.]?\s*/, '').trim();
}

function TargetPills({ target }: { target: CeoTarget }) {
  const localize = useLocalize();
  const ref = target.swotRef?.trim();
  const verb = ref ? SWOT_VERB[ref.charAt(0).toUpperCase()] : undefined;
  const process = plainProcess(target.apqcProcess);
  return (
    <span className="cos-tree-pills">
      {ref && (
        <span className="cos-mini-pill" data-kind="swot" data-swot={ref.charAt(0).toUpperCase()}>
          {verb ? localize(verb, { code: ref }) : ref}
        </span>
      )}
      {process && (
        <span className="cos-mini-pill" data-kind="process" title={process}>
          {process}
        </span>
      )}
      <span className="cos-mini-pill" data-kind="metric">
        {localize(ARCHETYPE_LABEL[inferMetricArchetype(target)])}
      </span>
    </span>
  );
}

function ObjectiveTreeNode({
  doc,
  fnKey,
  target,
  rollup,
  weekly,
  isSelected,
  isLeadOfFn,
  onSelectTarget,
  onToggleWeeklyStatus,
  onCreateWeekly,
  creatingWeekly,
}: {
  doc: CeoPlanDoc;
  fnKey: CeoFunctionKey;
  target: CeoTarget;
  rollup: CeoTargetRollup;
  weekly: CeoWeeklyDoc | null;
  isSelected: boolean;
  isLeadOfFn: boolean;
  onSelectTarget: (targetId: string, fn: CeoFunctionKey) => void;
  onToggleWeeklyStatus: (
    itemId: string,
    prevStatus: CeoWeeklyStatus,
    nextStatus: CeoWeeklyStatus,
    title: string,
  ) => void;
  onCreateWeekly: () => void;
  creatingWeekly: boolean;
}) {
  const localize = useLocalize();
  const hm = healthMeta(rollup.health, localize);
  const ownerLabel = roleName(doc.content.roles, target.ownerRole);
  const activeTasks = rollup.linkedItems.filter((item) => item.status !== 'skipped');
  const dueText = weekly ? weekDeadline(weekly.content.weekOf) : '';
  const peopleEstSuffix =
    fnKey === 'people' && target.source === 'estimate' ? ` ${localize('com_cos_est_short')}` : '';
  const navigate = useNavigate();
  const warning = target.earlyWarning;
  const paceMonths = useMemo(() => {
    const planned = target.milestones.filter((m) => m.value != null);
    if (planned.length === 0) {
      return [];
    }
    const nowMonth = new Date().getMonth() + 1;
    return target.milestones
      .filter((m) => m.value != null)
      .map((m) => ({
        month: m.month,
        planned: m.value ?? null,
        actual: m.month === nowMonth && target.current != null ? target.current : null,
      }));
  }, [target]);

  return (
    <div
      className="cos-tree-obj"
      data-ai-target={isLeadOfFn ? `fn-${fnKey}` : `target-${target.id}`}
    >
      <div
        className="cos-tree-obj-row"
        data-selected={isSelected || undefined}
        role="button"
        tabIndex={0}
        title={target.title}
        onClick={() => onSelectTarget(target.id, fnKey)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectTarget(target.id, fnKey);
          }
        }}
      >
        <div className="cos-tree-obj-main">
          <CircleDot size={15} className="cos-tree-obj-ic" aria-hidden="true" />
          <span className="cos-tree-obj-title" title={target.title}>
            {target.title}
          </span>
          <TargetPills target={target} />
          <span className="cos-src" data-source={target.source}>
            {localize(
              target.source === 'owner' && target.sourceNote?.startsWith('Em tính')
                ? 'com_cos_source_computed_owner'
                : SOURCE_LABEL[target.source],
            )}
          </span>
        </div>

        <span className="cos-tree-obj-owner" title={ownerLabel}>
          <UserRound size={13} aria-hidden="true" />
          {ownerLabel}
        </span>

        <div className="cos-tree-obj-prog num" aria-hidden="true">
          <span className="cos-tree-prog-track">
            <i
              className="cos-tree-prog-fill"
              data-tone={hm.tone}
              style={{ width: `${rollup.progressPct}%` }}
            />
          </span>
          <b className="cos-tree-prog-pct">{`${rollup.progressPct}%`}</b>
        </div>

        <div className="cos-tree-obj-health">
          <span className="cos-health-pill" data-tone={hm.tone}>
            {hm.label}
          </span>
          <ChevronRight size={15} className="cos-row-chev" aria-hidden="true" />
        </div>
      </div>

      {/* Borderless-first hairline sub-rows (Xưởng Gỗ DESIGN.md: zero card-in-card) */}
      <div className="cos-tree-children">
        <div
          className="cos-tree-subrow"
          role="button"
          tabIndex={0}
          onClick={() => onSelectTarget(target.id, fnKey)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectTarget(target.id, fnKey);
            }
          }}
        >
          <span className="cos-tree-tag" data-kind="kpi">
            {localize('com_cos_child_kpi')}
          </span>
          <span className="cos-tree-child-title" title={target.metric}>
            {target.metric}
          </span>
          <strong className="cos-tree-child-val num">
            {`${targetRange(target)}${peopleEstSuffix}`}
            {target.current != null
              ? ` · ${localize('com_cos_kpi_actual', { val: formatValue(target.current, target.unit) })}`
              : ''}
          </strong>
          <span className="cos-tree-child-cta">{`${localize('com_cos_kpi_update_btn')} ›`}</span>
        </div>

        {warning && (
          <div className="cos-tree-subrow cos-tree-ew" data-testid="cos-early-warning">
            <span className="cos-tree-tag" data-kind="ew">
              {localize('com_cos_ew_label')}
            </span>
            <span className="cos-tree-child-title" title={warning.precommittedAction}>
              {warning.indicator}
              {warning.currentReading ? ` · ${warning.currentReading}` : ''}
            </span>
            <span className="cos-tree-child-meta num">
              {localize('com_cos_ew_levels', {
                yellow: warning.yellowThreshold,
                red: warning.redThreshold,
              })}
            </span>
          </div>
        )}
        {target.blockingFlowSlug && (
          <div className="cos-tree-subrow">
            <button
              type="button"
              className="cos-flow-chip"
              data-testid="cos-flow-chip"
              onClick={() =>
                navigate(
                  `${PLAN_PATHS.flows}?flow=${encodeURIComponent(target.blockingFlowSlug ?? '')}`,
                )
              }
            >
              {localize('com_cos_flow_blocking')} <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        )}
        {paceMonths.length > 0 && (
          <div className="cos-tree-subrow cos-tree-pace">
            <PaceSparkbars12M
              title={localize('com_cos_pace_title')}
              unit={target.unit}
              months={paceMonths}
            />
          </div>
        )}

        {activeTasks.map((item) => {
          const isDone = item.status === 'done';
          const isSuggested = item.status === 'suggested';
          return (
            <div key={item.id} className="cos-tree-subrow" data-ai-target="weekly-table">
              {isSuggested ? (
                <button
                  type="button"
                  className="cos-btn cos-btn-xs cos-btn-soft"
                  onClick={() => onToggleWeeklyStatus(item.id, item.status, 'accepted', item.title)}
                >
                  {localize('com_cos_task_accept')}
                </button>
              ) : (
                <button
                  type="button"
                  className="cos-check-btn"
                  data-done={isDone || undefined}
                  aria-pressed={isDone}
                  aria-label={localize(isDone ? 'com_cos_task_reopen' : 'com_cos_task_mark_done')}
                  onClick={() =>
                    onToggleWeeklyStatus(
                      item.id,
                      item.status,
                      isDone ? 'accepted' : 'done',
                      item.title,
                    )
                  }
                >
                  {isDone && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
                </button>
              )}
              <button
                type="button"
                className="cos-tree-child-title"
                data-done={isDone || undefined}
                title={item.title}
                onClick={() => onSelectTarget(target.id, fnKey)}
              >
                {item.title}
              </button>
              <span className="cos-tree-tag">{localize('com_cos_child_task')}</span>
              <span className="cos-tree-child-meta num">
                {`${roleName(doc.content.roles, item.ownerRole)}${dueText ? ` · ${localize('com_cos_task_due_friday', { date: dueText })}` : ''}`}
              </span>
            </div>
          );
        })}

        {!weekly && doc.status === 'locked' && isLeadOfFn && (
          <div className="cos-tree-subrow cos-tree-subrow-add">
            <button
              type="button"
              className="cos-link"
              disabled={creatingWeekly}
              onClick={onCreateWeekly}
            >
              <Plus size={13} aria-hidden="true" />
              {localize('com_cos_tree_create_week')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Board({
  doc,
  overview,
  weeklyOverride,
  initialFn,
  initialLayer,
  initialSection = 'sbsc',
  onOpenWeek,
  onOpenDoc,
  onClose,
  hideSectionBar = false,
  headingLevel = 2,
}: {
  doc: CeoPlanDoc;
  overview?: CeoOverview;
  weeklyOverride?: CeoWeeklyDoc;
  initialFn?: CeoFunctionKey;
  initialLayer?: CeoSbscLayerKey;
  initialSection?: Exclude<BoardSection, 'week'>;
  /** When given, the section bar offers "Thực thi Tuần" and hands off to the week view. */
  onOpenWeek?: () => void;
  onOpenDoc?: (docId: string) => void;
  onClose?: () => void;
  /** The host already shows the section tabs (the workspace group bar), so only the filter remains. */
  hideSectionBar?: boolean;
  headingLevel?: 2 | 3;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const phone = usePhone();
  const { company, toast, dismissToast } = useCeo();

  const lock = useCeoLockDocMutation(company.id);
  const patchItem = useCeoPatchItemMutation(company.id);
  const acceptAll = useCeoAcceptAllItemsMutation(company.id);
  const createWeekly = useCeoCreateWeeklyMutation(company.id);
  const patchBlocks = useCeoPatchBlocksMutation(company.id);

  const { lockedPlan, weekly, metrics, pending, isRevision } = usePlanState(
    doc,
    overview,
    weeklyOverride,
  );

  const [viewMode, setViewMode] = useState<'tree' | 'pva'>(
    initialSection === 'pva' ? 'pva' : 'tree',
  );
  const [fnFilter, setFnFilter] = useState<CeoFunctionKey | 'all'>(initialFn ?? 'all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [hubOpen, setHubOpen] = useState(false);
  const [hubSelection, setHubSelection] = useState<GoalHubSelection | null>(null);
  const [pvaFocusMonth, setPvaFocusMonth] = useState<number | null>(null);
  const [exportState, setExportState] = useState<{
    scope: string;
    mode: 'plan' | 'weekly';
  } | null>(null);

  useEffect(() => {
    if (initialFn) {
      setViewMode('tree');
      setFnFilter(initialFn);
    }
  }, [initialFn]);

  useEffect(() => {
    setViewMode(initialSection === 'pva' ? 'pva' : 'tree');
  }, [initialSection]);

  useEffect(() => {
    if (!initialLayer) {
      return;
    }
    setViewMode('tree');
    setCollapsedGroups((prev) => ({ ...prev, [initialLayer]: false }));
    const node = document.getElementById(`cos-sbsc-${initialLayer}`);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    }
  }, [initialLayer]);

  const plan = doc.content;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  const deptRollups = useMemo(
    () => computeDepartmentRollups(plan, metrics, weekly?.content),
    [plan, metrics, weekly?.content],
  );
  const targetRollups = useMemo(
    () => computeTargetRollups(plan, weekly?.content),
    [plan, weekly?.content],
  );
  const sbscLayers = useMemo(
    () => computeSbscLayerRollups(plan, targetRollups),
    [plan, targetRollups],
  );
  const blockProgress = useMemo(
    () => computeStrategyBlockProgress(plan, weekly?.content, doc.status),
    [plan, weekly?.content, doc.status],
  );
  const lockedOf = (key: 'sbsc' | 'execution') =>
    blockProgress.blocks.find((b) => b.key === key)?.locked ?? false;
  const toggleBlock = (key: 'sbsc' | 'execution', locked: boolean) =>
    patchBlocks.mutate(
      { docId: doc.id, patch: { blockKey: key, locked } },
      {
        onSuccess: () =>
          toast(localize(locked ? 'com_cos_blk_toast_locked' : 'com_cos_blk_toast_unlocked')),
        onError: () => toast(localize('com_cos_error_generic')),
      },
    );

  const resolved = useMemo(
    () => resolveCeoCompanyFinancials(company, metrics.totalBudget),
    [company, metrics.totalBudget],
  );
  const monthlyRows = useMemo(() => computeMonthlyPlanVsActual(plan, resolved), [plan, resolved]);

  const currentMonth = ceoPlanMonth(plan.year, new Date());
  const currentMonthRow = monthlyRows[currentMonth - 1] ?? monthlyRows[0];

  const startedTargets = targetRollups.filter((r) => r.health !== 'not_started');
  const overallPct =
    startedTargets.length > 0
      ? Math.round(
          startedTargets.reduce((sum, r) => sum + r.progressPct, 0) / startedTargets.length,
        )
      : null;

  const over = metrics.roles.filter(isOverloaded);
  const busiest = [...metrics.roles].sort((a, b) => (b.loadRatio ?? 0) - (a.loadRatio ?? 0))[0];

  const runwayMonths = resolved.runwayMonths;
  let runwayDot: 'green' | 'amber' | 'red' = 'amber';
  if (runwayMonths != null) {
    if (runwayMonths < 4) {
      runwayDot = 'red';
    } else if (runwayMonths < 6) {
      runwayDot = 'amber';
    } else {
      runwayDot = 'green';
    }
  }
  const runwayBarPct =
    runwayMonths == null ? 10 : Math.min(100, Math.max(8, Math.round((runwayMonths / 12) * 100)));

  const hasOwnerCash = resolved.hasOwnerCash;
  const isOrgEstimated = !resolved.hasOwnerRoles;
  const fixedMonthly = resolved.monthlyFixedCostVnd;
  const planMonthly = resolved.planMonthlyBudgetVnd;
  const burnTotal = Math.max(1, resolved.totalMonthlySpendVnd);
  const runwayDaysCount = runwayDays(resolved.cashOnHandVnd, resolved.totalMonthlySpendVnd);
  const totalAllocBudget = deptRollups.reduce((s, r) => s + r.budget, 0);

  const suggestedWeekCount =
    weekly && weekly.status === 'draft' ? computeWeeklyProgress(weekly.content).suggested : 0;

  const evidenceCount =
    1 +
    doc.sourceFileIds.length +
    plan.functions.flatMap((item) => item.targets).filter((target) => target.source !== 'estimate')
      .length;

  const doLock = () =>
    lock.mutate(doc.id, {
      onSuccess: () => toast(localize('com_cos_toast_locked', { year: plan.year, v: doc.version })),
      onError: () => toast(localize('com_cos_error_generic')),
    });

  const openFullEvidence = () => {
    dismissToast?.();
    setHubSelection(null);
    setHubOpen(true);
  };

  const openGuardrailHub = (key: 'runway' | 'revenue' | 'spend' | 'people', month?: number) => {
    dismissToast?.();
    setHubSelection({ kind: 'guardrail', key, month });
    setHubOpen(true);
  };

  const openTargetHub = (targetId: string, fnKey: CeoFunctionKey) => {
    dismissToast?.();
    setHubSelection({ kind: 'target', targetId, fnKey });
    setHubOpen(true);
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleWeeklyStatus = (
    itemId: string,
    prevStatus: CeoWeeklyStatus,
    nextStatus: CeoWeeklyStatus,
    title: string,
  ) => {
    if (!weekly) {
      return;
    }
    let msgKey:
      | 'com_cos_toast_task_done'
      | 'com_cos_toast_task_accepted'
      | 'com_cos_toast_task_reopened' = 'com_cos_toast_task_reopened';
    if (nextStatus === 'done') {
      msgKey = 'com_cos_toast_task_done';
    } else if (nextStatus === 'accepted' && prevStatus === 'suggested') {
      msgKey = 'com_cos_toast_task_accepted';
    }
    patchItem.mutate(
      { docId: weekly.id, itemId, patch: { status: nextStatus } },
      {
        onSuccess: () =>
          toast(localize(msgKey), {
            detail: title,
            undoLabel: localize('com_cos_undo'),
            onUndo: () =>
              patchItem.mutate({ docId: weekly.id, itemId, patch: { status: prevStatus } }),
          }),
        onError: () => toast(localize('com_cos_error_generic')),
      },
    );
  };

  const handleCreateWeekly = () => {
    createWeekly.mutate(doc.id, {
      onSuccess: () => toast(localize('com_cos_toast_week_created')),
      onError: () => toast(localize('com_cos_error_generic')),
    });
  };

  const revActual = currentMonthRow?.revenueActual ?? null;
  const revPlanned = currentMonthRow?.revenuePlanned ?? 0;
  const revDot: 'green' | 'amber' =
    revActual != null && revActual >= revPlanned ? 'green' : 'amber';
  const revPct =
    revActual != null && revPlanned > 0
      ? Math.min(100, Math.max(8, Math.round((revActual / revPlanned) * 100)))
      : 16;

  const waitCount =
    (doc.status === 'draft' ? 1 : 0) +
    (doc.status === 'locked' && pending && onOpenDoc ? 1 : 0) +
    (suggestedWeekCount > 0 ? 1 : 0);

  const fnFilterControl = (
    <label className="cos-inline-filter">
      <span className="sr-only">{localize('com_cos_fn_filter_label')}</span>
      <select
        value={fnFilter}
        onChange={(e) => setFnFilter(e.target.value as CeoFunctionKey | 'all')}
      >
        <option value="all">{localize('com_cos_fn_filter_all')}</option>
        {CEO_FUNCTIONS.map((fnKey) => (
          <option key={fnKey} value={fnKey}>
            {localize(FUNCTION_LABEL[fnKey])}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="cos-board">
      <div className="cos-board-scroll">
        <div className="cos-board-inner">
          {/* Xưởng Gỗ Executive Header (.cos-page-hd): 1 clean focal row */}
          <header className="cos-page-hd">
            <div className="cos-page-hd-left">
              {onClose && phone && (
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-ghost"
                  onClick={onClose}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  {localize('com_cos_back_chat')}
                </button>
              )}
              <Heading className="cos-page-title">
                {localize('com_cos_plan_title', { year: plan.year })}
              </Heading>
              <div className="cos-page-sub num">
                {doc.status === 'locked' ? (
                  <span className="cos-badge" data-status="locked">
                    <Check size={13} aria-hidden="true" />
                    {localize('com_cos_locked_on', { date: formatDate(doc.lockedAt) })}
                  </span>
                ) : (
                  <span className="cos-badge" data-status={doc.status}>
                    {localize(doc.status === 'old' ? 'com_cos_status_old' : 'com_cos_status_draft')}
                  </span>
                )}
                <span>·</span>
                <span>{localize('com_cos_version', { v: doc.version })}</span>
                {overallPct != null && (
                  <>
                    <span>·</span>
                    <strong className="cos-page-pct">
                      {localize('com_cos_overall_progress', { pct: overallPct })}
                    </strong>
                  </>
                )}
              </div>
            </div>

            <div className="cos-page-hd-acts">
              <button type="button" className="cos-btn cos-btn-sm" onClick={openFullEvidence}>
                <FileSearch size={15} aria-hidden="true" />
                {localize('com_cos_ev_open')}
                <span className="cos-count num">{evidenceCount}</span>
              </button>
              <button
                type="button"
                className="cos-btn cos-btn-sm"
                onClick={() => setExportState({ scope: '', mode: 'plan' })}
                aria-label={localize('com_cos_export_open_sr')}
              >
                <Send size={15} aria-hidden="true" />
                {localize(phone ? 'com_cos_export_short' : 'com_cos_export_open')}
              </button>
              {doc.status === 'draft' && (
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-pri"
                  onClick={doLock}
                  disabled={lock.isLoading}
                >
                  {lock.isLoading ? (
                    <span className="cos-spinner" aria-hidden="true" />
                  ) : (
                    <Lock size={15} aria-hidden="true" />
                  )}
                  {localize('com_cos_lock')}
                </button>
              )}
              {doc.status === 'locked' && (
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-pri"
                  onClick={() => navigate(PLAN_PATHS.week)}
                >
                  <span>{localize('com_cos_tab_weekly')}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              )}
              {onClose && !phone && (
                <button
                  type="button"
                  className="cos-icon-btn"
                  onClick={onClose}
                  aria-label={localize('com_cos_close_panel')}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>
          </header>

          {doc.status === 'old' && (
            <div className="cos-banner cos-banner-info" role="note">
              <span className="cos-grow">{localize('com_cos_old_banner')}</span>
              {lockedPlan && onOpenDoc && (
                <button
                  type="button"
                  className="cos-btn cos-btn-sm"
                  onClick={() => onOpenDoc(lockedPlan.id)}
                >
                  {localize('com_cos_open_current')}
                </button>
              )}
            </div>
          )}

          {/* Xưởng Gỗ "Chờ anh/chị duyệt" Queue Block (warm amber header, 1 action per row) */}
          {waitCount > 0 && (
            <section className="cos-wait-blk" aria-label={localize('com_cos_wait_queue_title')}>
              <header className="cos-wait-hd">
                <h3>{localize('com_cos_wait_queue_title')}</h3>
                <span className="cos-wait-cnt num">{waitCount}</span>
              </header>
              <div className="cos-wait-rows">
                {doc.status === 'draft' && (
                  <div className="cos-wait-row">
                    <div className="cos-wait-copy">
                      <span>
                        {localize(
                          isRevision ? 'com_cos_draft_banner_revision' : 'com_cos_draft_banner',
                        )}
                      </span>
                      {doc.changeNote && (
                        <small>
                          <b>{localize('com_cos_change_note')}</b> {doc.changeNote}
                        </small>
                      )}
                    </div>
                    <button
                      type="button"
                      className="cos-btn cos-btn-sm cos-btn-pri"
                      onClick={doLock}
                      disabled={lock.isLoading}
                    >
                      {localize('com_cos_lock')}
                    </button>
                  </div>
                )}

                {doc.status === 'locked' && pending && onOpenDoc && (
                  <div className="cos-wait-row">
                    <div className="cos-wait-copy">
                      <span>{localize('com_cos_pending_banner', { v: pending.version })}</span>
                    </div>
                    <button
                      type="button"
                      className="cos-btn cos-btn-sm"
                      onClick={() => onOpenDoc(pending.id)}
                    >
                      {localize('com_cos_open_pending')}
                    </button>
                  </div>
                )}

                {weekly && suggestedWeekCount > 0 && (
                  <div className="cos-wait-row">
                    <div className="cos-wait-copy">
                      <span>{localize('com_cos_wait_week_tasks', { n: suggestedWeekCount })}</span>
                    </div>
                    <button
                      type="button"
                      className="cos-btn cos-btn-sm"
                      disabled={acceptAll.isLoading}
                      onClick={() =>
                        acceptAll.mutate(weekly.id, {
                          onSuccess: () => toast(localize('com_cos_toast_saved_edit')),
                        })
                      }
                    >
                      <CheckCheck size={14} aria-hidden="true" />
                      {localize('com_cos_week_accept_all', { n: suggestedWeekCount })}
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* BAND 1: LivePlan One-Page Pitch Strip */}
          <section
            className="cos-pitch-strip"
            data-ai-target="strategy"
            aria-label={localize('com_cos_core_label')}
          >
            <div className="cos-pitch-cell">
              <span className="cos-pitch-kicker">
                {localize('com_cos_pitch_direction', { year: plan.year })}
              </span>
              <strong className="cos-pitch-val">{plan.headline}</strong>
            </div>
            {plan.bottleneck && (
              <div className="cos-pitch-cell">
                <span className="cos-pitch-kicker">{localize('com_cos_pitch_bottleneck')}</span>
                <span className="cos-pitch-val">{plan.bottleneck}</span>
              </div>
            )}
            {plan.notDo.length > 0 && (
              <div className="cos-pitch-cell">
                <span className="cos-pitch-kicker">{localize('com_cos_pitch_notdo')}</span>
                <span className="cos-pitch-val">{plan.notDo.join(' · ')}</span>
              </div>
            )}
          </section>

          {/* BAND 2: 4 Operational Health Guardrails (quiet cards, rose tint only on problem) */}
          <section className="cos-guardrails" aria-label={localize('com_cos_runway_title')}>
            <button
              type="button"
              className="cos-guard-card"
              data-ai-target="runway"
              data-alert={runwayDot === 'red' ? 'true' : undefined}
              onClick={() => openGuardrailHub('runway')}
            >
              <span className="cos-guard-top">
                <span>{localize('com_cos_guard_cash')}</span>
                <i className="cos-status-dot" data-tone={runwayDot} aria-hidden="true" />
              </span>
              <strong className="cos-guard-val num">
                {hasOwnerCash && runwayMonths != null
                  ? localize('com_cos_months_unit', { n: formatNumber(runwayMonths) })
                  : localize('com_cos_runway_no_cash')}
              </strong>
              <span className="cos-guard-sub num">
                {hasOwnerCash && runwayMonths != null
                  ? `${
                      runwayDaysCount != null
                        ? `${localize('com_cos_guard_days_sub', { n: runwayDaysCount })} · `
                        : ''
                    }${localize('com_cos_runway_safe_mark')}`
                  : localize('com_cos_runway_no_cash_hint')}
              </span>
              <span className="cos-guard-bar" aria-hidden="true">
                <i data-tone={runwayDot} style={{ width: `${runwayBarPct}%` }} />
              </span>
            </button>

            <button
              type="button"
              className="cos-guard-card"
              onClick={() => {
                setPvaFocusMonth(currentMonth);
                setViewMode('pva');
              }}
            >
              <span className="cos-guard-top">
                <span>{localize('com_cos_guard_rev_month', { month: currentMonth })}</span>
                <i className="cos-status-dot" data-tone={revDot} aria-hidden="true" />
              </span>
              <strong className="cos-guard-val num">
                {revActual != null
                  ? `${formatMoney(revActual)} / ${formatMoney(revPlanned)}`
                  : localize('com_cos_guard_rev_empty')}
              </strong>
              <span className="cos-guard-sub num">
                {`${localize('com_cos_guard_rev_plan_sub', { money: formatMoney(revPlanned) })}${
                  currentMonthRow?.revenuePlannedEstimated
                    ? ` ${localize('com_cos_est_short')}`
                    : ''
                }`}
              </span>
              <span className="cos-guard-bar" aria-hidden="true">
                <i data-tone={revDot} style={{ width: `${revPct}%` }} />
              </span>
            </button>

            <button
              type="button"
              className="cos-guard-card"
              data-ai-target="budget"
              onClick={() => openGuardrailHub('spend')}
            >
              <span className="cos-guard-top">
                <span>{localize('com_cos_guard_spend')}</span>
                <i className="cos-status-dot" data-tone="green" aria-hidden="true" />
              </span>
              <strong className="cos-guard-val num">
                {`${formatMoney(burnTotal)}${resolved.totalSpendEstimated ? ` ${localize('com_cos_est_short')}` : ''}`}
              </strong>
              <span className="cos-guard-sub num">
                {`${localize('com_cos_runway_fixed')}: ${formatMoney(fixedMonthly)} · ${localize('com_cos_runway_plan_budget')}: ${formatMoney(planMonthly)}`}
              </span>
              <span className="cos-guard-sub num">
                {`${localize('com_cos_ls_payroll', { money: formatMoney(metrics.payrollMonthly) })}${
                  isOrgEstimated ? ` ${localize('com_cos_est_edit_settings')}` : ''
                }`}
              </span>
            </button>

            <button
              type="button"
              className="cos-guard-card"
              data-ai-target="kpi-over"
              data-alert={over.length > 0 ? 'true' : undefined}
              onClick={() => openGuardrailHub('people')}
            >
              <span className="cos-guard-top">
                <span>{localize('com_cos_guard_people')}</span>
                <i
                  className="cos-status-dot"
                  data-tone={over.length > 0 ? 'red' : 'green'}
                  aria-hidden="true"
                />
              </span>
              <strong className="cos-guard-val num">
                {`${localize('com_cos_ls_over', { n: over.length, total: metrics.roles.length })}${
                  isOrgEstimated ? ` ${localize('com_cos_est_template')}` : ''
                }`}
              </strong>
              {busiest && (
                <span className="cos-guard-sub num" data-ai-target="kpi-save">
                  {localize('com_cos_ls_busiest', {
                    name: busiest.name,
                    load: hoursShort(busiest.loadHours),
                    cap: hoursShort(busiest.capacityHours),
                  })}
                </span>
              )}
            </button>
          </section>

          {/* BAND 3: ONE compact sliding-pill section bar */}
          {hideSectionBar && viewMode === 'tree' && (
            <div className="cos-view-bar">{fnFilterControl}</div>
          )}
          {!hideSectionBar && (
            <PillTabs<BoardSection>
              id={`board-${doc.id}`}
              label={localize('com_cos_plan_title', { year: plan.year })}
              active={viewMode === 'pva' ? 'pva' : 'sbsc'}
              onChange={(key) => {
                if (key === 'week') {
                  onOpenWeek?.();
                  return;
                }
                setViewMode(key === 'pva' ? 'pva' : 'tree');
              }}
              tabs={[
                { key: 'sbsc', label: localize('com_cos_sec_sbsc') },
                ...(onOpenWeek
                  ? [
                      {
                        key: 'week' as const,
                        label: localize('com_cos_sec_week'),
                        badge: weekly?.content.items.filter((i) => i.status !== 'skipped').length,
                      },
                    ]
                  : []),
                { key: 'pva', label: localize('com_cos_sec_pva') },
              ]}
              trailing={viewMode === 'tree' ? fnFilterControl : undefined}
            />
          )}

          {/* SECTION 1: 5-layer causal SBSC map (Block 4) feeding process & weekly work (Block 5) */}
          <div role="tabpanel" hidden={viewMode !== 'tree'}>
            <div className="cos-tree-wrap">
              <p className="cos-muted cos-small cos-m0">{localize('com_cos_sbsc_hint')}</p>

              {sbscLayers.map((layer, layerIdx) => {
                const meta = SBSC_LAYER_META[layer.key];
                const entries =
                  fnFilter === 'all'
                    ? layer.entries
                    : layer.entries.filter((e) => e.functionKey === fnFilter);
                const collapsed = Boolean(collapsedGroups[layer.key]);
                const hm = healthMeta(layer.health, localize);
                return (
                  <div key={layer.key} className="cos-sbsc-step">
                    {layerIdx > 0 && (
                      <div className="cos-sbsc-link" aria-hidden="true">
                        <ArrowUp size={12} />
                        <span>{localize('com_cos_sbsc_link')}</span>
                      </div>
                    )}
                    <section
                      id={`cos-sbsc-${layer.key}`}
                      className="cos-focus-card cos-sbsc-card"
                      data-sbsc={layer.key}
                      data-active={initialLayer === layer.key || undefined}
                    >
                      <button
                        type="button"
                        className="cos-focus-head"
                        aria-expanded={!collapsed}
                        onClick={() => toggleGroup(layer.key)}
                      >
                        <i className="cos-sbsc-dot" data-sbsc={layer.key} aria-hidden="true" />
                        <span className="cos-sbsc-head-copy">
                          <strong className="cos-focus-title">{localize(meta.title)}</strong>
                          <small>{localize(meta.causal)}</small>
                        </span>
                        <span className="cos-blk-cnt num">{entries.length}</span>
                        <span className="cos-grow" />
                        {layer.totalBudget > 0 && (
                          <span className="cos-muted cos-small num cos-hide-phone">
                            {localize('com_cos_per_year', {
                              money: formatMoney(layer.totalBudget),
                            })}
                          </span>
                        )}
                        <b className="cos-sbsc-pct num">{`${layer.progressPct}%`}</b>
                        <span className="cos-health-pill" data-tone={hm.tone}>
                          {hm.label}
                        </span>
                        <ChevronDown
                          size={15}
                          className="cos-focus-chev"
                          data-collapsed={collapsed || undefined}
                          aria-hidden="true"
                        />
                      </button>

                      <div className="cos-collapse" data-open={!collapsed || undefined}>
                        <div className="cos-collapse-inner">
                          <div className="cos-focus-body">
                            {entries.length === 0 && (
                              <p className="cos-muted cos-small cos-sbsc-empty">
                                {localize('com_cos_sbsc_layer_empty')}
                              </p>
                            )}
                            {entries.map((entry, idx) => {
                              const isFirstOfFn =
                                entries.findIndex((e) => e.functionKey === entry.functionKey) ===
                                idx;
                              const isSel =
                                hubOpen &&
                                hubSelection?.kind === 'target' &&
                                hubSelection.targetId === entry.target.id;
                              return (
                                <ObjectiveTreeNode
                                  key={entry.target.id}
                                  doc={doc}
                                  fnKey={entry.functionKey}
                                  target={entry.target}
                                  rollup={entry.rollup}
                                  weekly={weekly}
                                  isSelected={isSel}
                                  isLeadOfFn={isFirstOfFn}
                                  onSelectTarget={openTargetHub}
                                  onToggleWeeklyStatus={handleToggleWeeklyStatus}
                                  onCreateWeekly={handleCreateWeekly}
                                  creatingWeekly={createWeekly.isLoading}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                );
              })}

              <section className="cos-blk-card cos-blk-card-flat">
                <LockBar
                  blockKey="sbsc"
                  locked={lockedOf('sbsc')}
                  busy={patchBlocks.isLoading}
                  onToggle={(locked) => toggleBlock('sbsc', locked)}
                />
                <LockBar
                  blockKey="execution"
                  locked={lockedOf('execution')}
                  busy={patchBlocks.isLoading}
                  onToggle={(locked) => toggleBlock('execution', locked)}
                  onNext={onOpenWeek}
                />
              </section>

              <details className="cos-lean-collapse" open={over.length > 0}>
                <summary className="cos-lean-summary">
                  <span>{localize('com_cos_lean_disclosure')}</span>
                  <b className="num">
                    {totalAllocBudget > 0
                      ? localize('com_cos_per_year', { money: formatMoney(totalAllocBudget) })
                      : localize('com_cos_alloc_no_budget')}
                  </b>
                </summary>
                <div className="cos-lean-collapse-body">
                  <section className="cos-alloc-card" aria-label={localize('com_cos_alloc_title')}>
                    <div className="cos-alloc-head">
                      <span className="cos-eyebrow">{localize('com_cos_alloc_title')}</span>
                      <b className="num">
                        {totalAllocBudget > 0
                          ? localize('com_cos_per_year', { money: formatMoney(totalAllocBudget) })
                          : localize('com_cos_alloc_no_budget')}
                      </b>
                    </div>
                    <table className="cos-alloc-table">
                      <caption className="sr-only">{localize('com_cos_alloc_title')}</caption>
                      <thead>
                        <tr>
                          <th scope="col">{localize('com_cos_alloc_col_fn')}</th>
                          <th scope="col">{localize('com_cos_alloc_col_share')}</th>
                          <th scope="col" className="cos-alloc-r">
                            {localize('com_cos_alloc_col_budget')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {deptRollups.map((r) => {
                          const rawPct =
                            totalAllocBudget > 0
                              ? Math.round((r.budget / totalAllocBudget) * 100)
                              : 0;
                          return (
                            <tr key={r.key}>
                              <td>
                                <button
                                  type="button"
                                  className="cos-alloc-fn"
                                  onClick={() => setFnFilter(r.key)}
                                >
                                  {localize(FUNCTION_LABEL[r.key])}
                                </button>
                              </td>
                              <td>
                                <span className="cos-alloc-meter">
                                  <span className="cos-alloc-track" aria-hidden="true">
                                    <i style={{ width: `${Math.max(2, rawPct)}%` }} />
                                  </span>
                                  <span className="num">{`${rawPct}%`}</span>
                                </span>
                              </td>
                              <td className="cos-alloc-r num">{formatMoney(r.budget)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </section>
                  <Lean doc={doc} metrics={metrics} roles={plan.roles} />
                </div>
              </details>
            </div>
          </div>

          {/* SECTION 3: LivePlan 12-Month Plan vs. Actuals */}
          <div role="tabpanel" hidden={viewMode !== 'pva'}>
            <PlanVsActual doc={doc} rows={monthlyRows} initialEditMonth={pvaFocusMonth} />
          </div>

          <p className="cos-muted cos-board-note">{localize('com_cos_versions_note')}</p>
        </div>
      </div>

      {hubOpen && (
        <Evidence
          doc={doc}
          metrics={metrics}
          weekly={weekly}
          selection={hubSelection}
          onOpenPva={() => setViewMode('pva')}
          onClose={() => setHubOpen(false)}
        />
      )}
      {exportState != null && (
        <ExportDialog
          doc={doc}
          weekly={weekly}
          mode={exportState.mode}
          initialScope={exportState.scope || undefined}
          onClose={() => setExportState(null)}
        />
      )}
    </div>
  );
}
