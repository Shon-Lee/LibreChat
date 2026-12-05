import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CEO_FUNCTIONS,
  computeDepartmentRollups,
  resolveCeoCompanyFinancials,
} from 'librechat-data-provider';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  FileSearch,
  ListChecks,
  Lock,
  Send,
  ShieldBan,
  Sparkles,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CeoPlanDoc,
  CeoOverview,
  CeoWeeklyDoc,
  CeoFunctionKey,
} from 'librechat-data-provider';
import type { KeyboardEvent } from 'react';
import {
  FUNCTION_LABEL,
  formatDate,
  formatMoney,
  formatNumber,
  formatValue,
  roleName,
} from '../format';
import { useCeoLockDocMutation } from '~/data-provider';
import Lean, { hoursShort, isOverloaded } from './Lean';
import { FN_ACCENT } from '../LiquidSidebar';
import ExportDialog from './ExportDialog';
import { usePlanState } from './state';
import { PLAN_PATHS } from '../paths';
import { useLocalize } from '~/hooks';
import { usePhone } from '../hooks';
import { useCeo } from '../context';
import Evidence from './Evidence';
import Detail from './Detail';

/**
 * "Kế hoạch năm": status bar, Cash Runway Timeline Gauge, Band 1 (3-card Strategy Triad + Lean Pulse),
 * Band 2 (5-Dept Proportional Allocation Bar + Color-Accented Dept Tiles) and Band 3 (Trajectory + Lean).
 */
export default function Board({
  doc,
  overview,
  weeklyOverride,
  initialFn,
  onOpenDoc,
  onClose,
  headingLevel = 2,
}: {
  doc: CeoPlanDoc;
  overview?: CeoOverview;
  weeklyOverride?: CeoWeeklyDoc;
  initialFn?: CeoFunctionKey;
  onOpenDoc?: (docId: string) => void;
  onClose?: () => void;
  headingLevel?: 2 | 3;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const phone = usePhone();
  const { company, toast } = useCeo();
  const lock = useCeoLockDocMutation(company.id);
  const { lockedPlan, weeklyPlan, weekly, metrics, pending, isRevision } = usePlanState(
    doc,
    overview,
    weeklyOverride,
  );
  const [fnKey, setFnKey] = useState<CeoFunctionKey>(initialFn ?? 'sales');
  const [evidence, setEvidence] = useState(false);
  const [exportState, setExportState] = useState<{
    scope: string;
    mode: 'plan' | 'weekly';
  } | null>(null);
  const tileRefs = useRef<Partial<Record<CeoFunctionKey, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (initialFn) {
      setFnKey(initialFn);
    }
  }, [initialFn]);

  const plan = doc.content;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const fn = plan.functions.find((item) => item.key === fnKey) ?? plan.functions[0];

  const rollups = useMemo(
    () => computeDepartmentRollups(plan, metrics, weekly?.content),
    [plan, metrics, weekly?.content],
  );

  const over = metrics.roles.filter(isOverloaded);
  const busiest = [...metrics.roles].sort((a, b) => (b.loadRatio ?? 0) - (a.loadRatio ?? 0))[0];
  const resolved = resolveCeoCompanyFinancials(company, metrics.totalBudget);
  const runwayMonths = resolved.runwayMonths;
  const runwayWarn = runwayMonths != null && runwayMonths < 6;
  let runwayTone: 'neutral' | 'red' | 'amber' | 'green' = 'neutral';
  if (runwayMonths != null) {
    if (runwayMonths < 4) {
      runwayTone = 'red';
    } else if (runwayMonths < 6) {
      runwayTone = 'amber';
    } else {
      runwayTone = 'green';
    }
  }
  const runwayPct =
    runwayMonths == null ? 0 : Math.min(100, Math.max(4, (runwayMonths / 12) * 100));

  const hasOwnerCash = resolved.hasOwnerCash;
  const hasOwnerFixed = resolved.hasOwnerFixed;
  const isOrgEstimated = !resolved.hasOwnerRoles;
  const fixedMonthly = resolved.monthlyFixedCostVnd;
  const planMonthly = resolved.planMonthlyBudgetVnd;
  const burnTotal = Math.max(1, resolved.totalMonthlySpendVnd);
  const fixedShare = Math.min(100, Math.round((fixedMonthly / burnTotal) * 100));
  const fixedOnlyMonths = resolved.fixedOnlyRunwayMonths;

  const totalAllocBudget = rollups.reduce((s, r) => s + r.budget, 0);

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

  const onTileKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = CEO_FUNCTIONS.indexOf(fnKey);
    const last = CEO_FUNCTIONS.length - 1;
    const step: Record<string, number> = {
      ArrowRight: (index + 1) % CEO_FUNCTIONS.length,
      ArrowDown: (index + 1) % CEO_FUNCTIONS.length,
      ArrowLeft: (index - 1 + CEO_FUNCTIONS.length) % CEO_FUNCTIONS.length,
      ArrowUp: (index - 1 + CEO_FUNCTIONS.length) % CEO_FUNCTIONS.length,
      Home: 0,
      End: last,
    };
    const next = step[event.key] ?? -1;
    if (next < 0) {
      return;
    }
    event.preventDefault();
    const key = CEO_FUNCTIONS[next];
    setFnKey(key);
    tileRefs.current[key]?.focus();
  };

  return (
    <div className="cos-board">
      <div className="cos-statusbar">
        <Heading className="sr-only">{localize('com_cos_plan_title', { year: plan.year })}</Heading>
        {onClose && phone && (
          <button type="button" className="cos-btn cos-btn-sm cos-btn-ghost" onClick={onClose}>
            <ArrowLeft size={16} aria-hidden="true" />
            {localize('com_cos_back_chat')}
          </button>
        )}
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
        <span className="cos-badge">{localize('com_cos_version', { v: doc.version })}</span>
        <span className="cos-grow" />
        <button type="button" className="cos-btn cos-btn-sm" onClick={() => setEvidence(true)}>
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

      <div className="cos-board-scroll">
        {doc.status === 'draft' && (
          <div className="cos-banner" role="note">
            <span>
              {localize(isRevision ? 'com_cos_draft_banner_revision' : 'com_cos_draft_banner')}
              {doc.changeNote ? (
                <>
                  <br />
                  <b>{localize('com_cos_change_note')}</b> {doc.changeNote}
                </>
              ) : null}
            </span>
          </div>
        )}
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
        {doc.status === 'locked' && pending && onOpenDoc && (
          <div className="cos-banner cos-banner-info" role="note">
            <span className="cos-grow">
              {localize('com_cos_pending_banner', { v: pending.version })}
            </span>
            <button
              type="button"
              className="cos-btn cos-btn-sm"
              onClick={() => onOpenDoc(pending.id)}
            >
              {localize('com_cos_open_pending')}
            </button>
          </div>
        )}

        {/* VISUAL ARCHETYPE 1: Cash Runway Timeline Gauge + Burn Split Meter */}
        {(runwayMonths != null || metrics.monthlyBurn > 0) && (
          <section
            className="cos-runway-card"
            data-tone={runwayTone}
            data-ai-target="runway"
            aria-label={localize('com_cos_runway_title')}
          >
            <div className="cos-runway-left">
              <div className="cos-runway-head">
                <span className="cos-eyebrow">
                  <Wallet size={13} aria-hidden="true" /> {localize('com_cos_runway_title')}
                </span>
                {hasOwnerCash && runwayMonths != null ? (
                  <strong className="cos-runway-val num">
                    {localize('com_cos_months_unit', { n: formatNumber(runwayMonths) })}
                  </strong>
                ) : (
                  <strong className="cos-runway-val">{localize('com_cos_runway_no_cash')}</strong>
                )}
              </div>
              {hasOwnerCash && runwayMonths != null ? (
                <div className="cos-runway-gauge-wrap">
                  <div
                    className="cos-runway-track"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={12}
                    aria-valuenow={Math.round(runwayMonths * 10) / 10}
                    aria-label={localize('com_cos_runway_title')}
                  >
                    <i className="cos-runway-fill" style={{ width: `${runwayPct}%` }} />
                    <s className="cos-runway-safe" style={{ left: '50%' }} aria-hidden="true" />
                  </div>
                  <div className="cos-runway-ticks num" aria-hidden="true">
                    <span>{localize('com_cos_month_0')}</span>
                    <span className="cos-runway-safe-lbl">
                      {localize('com_cos_runway_safe_mark')}
                    </span>
                    <span>{localize('com_cos_month_12_plus')}</span>
                  </div>
                  {fixedOnlyMonths != null && planMonthly > 0 && (
                    <p className="cos-muted cos-small cos-m0">
                      {localize('com_cos_runway_fixed_compare', {
                        fixed: formatMoney(fixedMonthly),
                        months: formatNumber(fixedOnlyMonths),
                      })}
                    </p>
                  )}
                  {runwayWarn && (
                    <p className="cos-runway-alert">
                      {localize(
                        doc.status === 'draft' ? 'com_cos_runway_warn' : 'com_cos_runway_watch',
                        {
                          months: formatNumber(runwayMonths),
                          burn: formatMoney(burnTotal),
                        },
                      )}
                    </p>
                  )}
                </div>
              ) : (
                <p className="cos-muted cos-small cos-m0">
                  {localize('com_cos_runway_no_cash_hint')}
                </p>
              )}
            </div>

            <div className="cos-burn-split">
              <div className="cos-burn-head">
                <span>{localize('com_cos_runway_total_burn')}</span>
                <b className="num">
                  {formatMoney(burnTotal)}
                  {!hasOwnerFixed ? ` ${localize('com_cos_est_short')}` : ''}
                </b>
              </div>
              <div className="cos-burn-bar" aria-hidden="true">
                <i className="cos-burn-fixed" style={{ width: `${fixedShare}%` }} />
                <i className="cos-burn-plan" style={{ width: `${100 - fixedShare}%` }} />
              </div>
              <div className="cos-burn-legend num">
                <span>
                  <i className="cos-dot-fixed" aria-hidden="true" />
                  {localize('com_cos_runway_fixed')}:{' '}
                  <b>
                    {formatMoney(fixedMonthly)}
                    {!hasOwnerFixed ? ` ${localize('com_cos_est_short')}` : ''}
                  </b>
                </span>
                <span>
                  <i className="cos-dot-plan" aria-hidden="true" />
                  {localize('com_cos_runway_plan_budget')}: <b>{formatMoney(planMonthly)}</b>
                </span>
              </div>
            </div>
          </section>
        )}

        {/* VISUAL ARCHETYPE 2: Strategic Bento Triad + Lean Pulse Cards */}
        <div className="cos-band1" data-ai-target="strategy">
          <section className="cos-core cos-triad" aria-label={localize('com_cos_core_label')}>
            <div className="cos-core-col" data-tone="amber">
              <h3 className="cos-eyebrow">
                <AlertTriangle size={13} aria-hidden="true" />
                {localize('com_cos_core_bottleneck', { year: plan.year })}
              </h3>
              <p>{plan.bottleneck ?? localize('com_cos_core_bottleneck_none')}</p>
            </div>
            <div className="cos-core-col" data-tone="blue">
              <h3 className="cos-eyebrow">
                <Compass size={13} aria-hidden="true" />
                {localize('com_cos_core_direction', { year: plan.year })}
              </h3>
              <p className="cos-core-lead">{plan.headline}</p>
            </div>
            <div className="cos-core-col" data-tone="red">
              <h3 className="cos-eyebrow">
                <ShieldBan size={13} aria-hidden="true" />
                {localize('com_cos_not_do')}
              </h3>
              {plan.notDo.length > 0 ? (
                <ul className="cos-notdo cos-notdo-pills">
                  {plan.notDo.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="cos-muted">{localize('com_cos_not_do_none')}</p>
              )}
            </div>
          </section>

          <section
            className="cos-leansum"
            data-ai-target="lean"
            aria-label={localize('com_cos_lean_title')}
          >
            <div>
              <h3 className="cos-eyebrow">
                <Users size={13} aria-hidden="true" /> {localize('com_cos_ls_size')}
              </h3>
              <b className="num">
                {localize('com_cos_people', { n: metrics.headcount })}
                {resolved.headcountEstimated ? ` ${localize('com_cos_est_short')}` : ''}
              </b>
              <span>
                {localize('com_cos_ls_payroll', { money: formatMoney(metrics.payrollMonthly) })}
                {!resolved.headcountEstimated && isOrgEstimated
                  ? ` ${localize('com_cos_est_edit_settings')}`
                  : ''}
              </span>
            </div>
            <div data-tone={over.length > 0 ? 'red' : undefined}>
              <h3 className="cos-eyebrow">{localize('com_cos_ls_load')}</h3>
              <b className="num">
                {localize('com_cos_ls_over', { n: over.length, total: metrics.roles.length })}
                {isOrgEstimated ? ` ${localize('com_cos_est_template')}` : ''}
              </b>
              {busiest && (
                <span>
                  {localize('com_cos_ls_busiest', {
                    name: busiest.name,
                    load: hoursShort(busiest.loadHours),
                    cap: hoursShort(busiest.capacityHours),
                  })}
                </span>
              )}
            </div>
            <div data-tone="green">
              <h3 className="cos-eyebrow">
                <Sparkles size={13} aria-hidden="true" />{' '}
                {localize('com_cos_ls_ideas', { n: metrics.suggestions.length })}
              </h3>
              <b className="num">
                {metrics.moneySavedPerMonth > 0
                  ? localize('com_cos_ls_save_money', {
                      money: formatMoney(metrics.moneySavedPerMonth),
                    })
                  : localize('com_cos_ls_save_hours', {
                      hours: hoursShort(metrics.hoursSavedPerWeek),
                    })}
                {isOrgEstimated ? ` ${localize('com_cos_est_short')}` : ''}
              </b>
              <span>
                {metrics.moneySavedPerMonth > 0 && metrics.hoursSavedPerWeek > 0
                  ? localize('com_cos_ls_and_hours', {
                      hours: hoursShort(metrics.hoursSavedPerWeek),
                    })
                  : localize('com_cos_ls_if_applied')}
              </span>
            </div>
          </section>
        </div>

        {/* VISUAL ARCHETYPE 3: Proportional 5-Department Budget Allocation Strip */}
        <section
          className="cos-alloc-card"
          data-ai-target="budget"
          aria-label={localize('com_cos_alloc_title')}
        >
          <div className="cos-alloc-head">
            <span className="cos-eyebrow">{localize('com_cos_alloc_title')}</span>
            <b className="num">
              {totalAllocBudget > 0
                ? `${formatMoney(totalAllocBudget)} / năm`
                : localize('com_cos_alloc_no_budget')}
            </b>
          </div>
          <div className="cos-alloc-bar" role="group" aria-label={localize('com_cos_alloc_title')}>
            {rollups.map((r) => {
              const rawPct =
                totalAllocBudget > 0 ? Math.round((r.budget / totalAllocBudget) * 100) : 20;
              const share = Math.max(6, rawPct);
              const selected = fnKey === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  className="cos-alloc-seg"
                  data-fn={r.key}
                  data-active={selected || undefined}
                  style={{ width: `${share}%` }}
                  onClick={() => setFnKey(r.key)}
                  aria-label={`${localize(FUNCTION_LABEL[r.key])}: ${formatMoney(r.budget)} (${rawPct}%)`}
                  title={`${localize(FUNCTION_LABEL[r.key])}: ${formatMoney(r.budget)} (${rawPct}%)`}
                >
                  <span className="num">{`${rawPct}%`}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Color-Coded 5-Department Bento Tiles */}
        <div className="cos-tiles" role="tablist" aria-label={localize('com_cos_plan_tabs')}>
          {CEO_FUNCTIONS.map((key, i) => {
            const item = plan.functions.find((f) => f.key === key);
            const rollup = rollups.find((r) => r.key === key);
            const target = item?.targets[0];
            const owner = target
              ? metrics.roles.find((role) => role.key === target.ownerRole)
              : undefined;
            const overloaded = owner != null && isOverloaded(owner);
            const loadPct =
              owner?.loadRatio != null ? Math.min(100, Math.round(owner.loadRatio * 100)) : 35;
            const tasks = weekly?.content.items.filter(
              (t) => t.function === key && t.status !== 'skipped',
            ).length;
            return (
              <button
                key={key}
                ref={(node) => {
                  tileRefs.current[key] = node;
                }}
                type="button"
                role="tab"
                id={`cos-fn-tab-${key}`}
                aria-selected={fnKey === key}
                aria-controls={`cos-fn-panel-${key}`}
                tabIndex={fnKey === key ? 0 : -1}
                className="cos-tile"
                data-fn={key}
                data-ai-target={`fn-${key}`}
                style={{ '--fn-accent': FN_ACCENT[key] } as React.CSSProperties}
                onClick={() => setFnKey(key)}
                onKeyDown={onTileKey}
              >
                <span className="cos-tile-head">
                  <b>
                    <span className="cos-tile-n">{i + 1}. </span>
                    {localize(FUNCTION_LABEL[key])}
                  </b>
                  {overloaded && owner && (
                    <span className="cos-flag">
                      {localize('com_cos_role_over', { role: owner.name })}
                    </span>
                  )}
                </span>
                {target && (
                  <span className="cos-tile-target">
                    {localize('com_cos_tile_target')}{' '}
                    <b className="num">
                      {formatValue(target.to, target.unit)}
                      {key === 'people' && target.source === 'estimate'
                        ? ` ${localize('com_cos_est_short')}`
                        : ''}
                    </b>
                    <span className="cos-tile-noun">{target.title}</span>
                  </span>
                )}
                <span className="cos-tile-mini-bar" aria-hidden="true">
                  <i data-over={overloaded || undefined} style={{ width: `${loadPct}%` }} />
                </span>
                <span className="cos-tile-meta">
                  {target && (
                    <span>
                      <UserRound size={13} aria-hidden="true" />
                      {roleName(plan.roles, target.ownerRole)}
                    </span>
                  )}
                  {rollup && rollup.budget > 0 && (
                    <span className="num">
                      {localize('com_cos_per_year', { money: formatMoney(rollup.budget) })}
                    </span>
                  )}
                  {(!rollup || rollup.budget <= 0) && tasks != null && (
                    <span>
                      <ListChecks size={13} aria-hidden="true" />
                      {localize('com_cos_tile_tasks', { n: tasks })}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cos-band3">
          {fn && (
            <Detail
              key={fn.key}
              doc={doc}
              fn={fn}
              weeklyPlan={weeklyPlan}
              weekly={weekly}
              onZalo={(scope) => setExportState({ scope, mode: 'weekly' })}
            />
          )}
          <Lean doc={doc} metrics={metrics} roles={plan.roles} />
        </div>
        <p className="cos-muted cos-board-note">{localize('com_cos_versions_note')}</p>
      </div>
      {evidence && <Evidence doc={doc} metrics={metrics} onClose={() => setEvidence(false)} />}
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
