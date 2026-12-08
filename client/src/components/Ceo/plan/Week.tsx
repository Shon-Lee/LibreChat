import { useMemo, useState } from 'react';
import { CEO_FUNCTIONS, computeWeeklyProgress } from 'librechat-data-provider';
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Lock,
  MessageCircle,
  Pin,
  Plus,
  Send,
} from 'lucide-react';
import type {
  CeoPlanDoc,
  CeoOverview,
  CeoWeeklyDoc,
  CeoFunctionKey,
} from 'librechat-data-provider';
import type { ReactNode } from 'react';
import {
  useCeoDocsQuery,
  useCeoLockDocMutation,
  useCeoCreateItemMutation,
  useCeoCreateWeeklyMutation,
  useCeoAcceptAllItemsMutation,
} from '~/data-provider';
import { FUNCTION_LABEL, formatMoney } from '../format';
import { usePlanState, weekParts } from './state';
import ExportDialog from './ExportDialog';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import { hoursShort } from './Lean';
import Tasks from './Tasks';

function shiftWeekIso(weekOf: string, deltaWeeks: number): string {
  const [y, m, d] = weekOf.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaWeeks * 7);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/** Renders the week's tasks, or explains why there is no week yet and offers to create it. */
export function WeekGate({
  plan,
  weekly,
  children,
}: {
  plan: CeoPlanDoc;
  weekly: CeoWeeklyDoc | null;
  children: (weekly: CeoWeeklyDoc) => ReactNode;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const create = useCeoCreateWeeklyMutation(company.id);
  if (weekly) {
    return <>{children(weekly)}</>;
  }
  if (plan.status !== 'locked') {
    return <p className="cos-task-empty">{localize('com_cos_weekly_need_lock')}</p>;
  }
  return (
    <div className="cos-task-empty">
      <p className="cos-week-intro">{localize('com_cos_weekly_intro')}</p>
      {create.isError && (
        <p className="cos-banner cos-banner-error" role="alert">
          {localize('com_cos_error_generic')}
        </p>
      )}
      <button
        type="button"
        className="cos-btn cos-btn-sm cos-btn-pri"
        disabled={create.isLoading}
        onClick={() =>
          create.mutate(plan.id, { onSuccess: () => toast(localize('com_cos_toast_week_created')) })
        }
      >
        {create.isLoading && <span className="cos-spinner" aria-hidden="true" />}
        {localize('com_cos_weekly_create')}
      </button>
    </div>
  );
}

export function WeekLock({ weekly }: { weekly: CeoWeeklyDoc }) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const lock = useCeoLockDocMutation(company.id);
  if (weekly.status !== 'draft') {
    return null;
  }
  const open = computeWeeklyProgress(weekly.content).suggested;
  if (open > 0) {
    return (
      <span className="cos-lock-hint" id="cos-week-lock-hint">
        {localize('com_cos_weekly_lock_left', { n: open })}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="cos-btn cos-btn-sm cos-btn-pri"
      disabled={lock.isLoading}
      onClick={() =>
        lock.mutate(weekly.id, {
          onSuccess: () => toast(localize('com_cos_toast_week_locked')),
          onError: () => toast(localize('com_cos_error_generic')),
        })
      }
    >
      <Lock size={14} aria-hidden="true" />
      {localize('com_cos_weekly_lock')}
    </button>
  );
}

export function WeekLabel({ weekly }: { weekly: CeoWeeklyDoc }) {
  const localize = useLocalize();
  return <>{localize('com_cos_week_label', weekParts(weekly.content.weekOf))}</>;
}

/** SVG Execution Donut Ring + Weekly Workload & Spend Meters. */
function WeeklyCockpit({ weekly }: { weekly: CeoWeeklyDoc }) {
  const localize = useLocalize();
  const p = computeWeeklyProgress(weekly.content);
  const activeItems = weekly.content.items.filter((i) => i.status !== 'skipped');
  const totalActive = Math.max(1, p.done + p.accepted + p.suggested);
  const donePct = Math.round((p.done / totalActive) * 100);

  const totalHours = activeItems.reduce((s, i) => s + i.hoursLimit, 0);
  const totalMoney = activeItems.reduce((s, i) => s + i.moneyLimit, 0);

  const r = 24;
  const c = 2 * Math.PI * r;
  const doneLen = (p.done / totalActive) * c;
  const accLen = (p.accepted / totalActive) * c;
  const sugLen = (p.suggested / totalActive) * c;

  const cells = [
    { n: p.suggested, key: 'com_cos_sum_suggested', tone: 'amber' },
    { n: p.accepted, key: 'com_cos_sum_accepted', tone: 'blue' },
    { n: p.done, key: 'com_cos_sum_done', tone: 'green' },
    { n: p.skipped, key: 'com_cos_sum_skipped', tone: 'muted' },
  ] as const;

  return (
    <section className="cos-week-cockpit" aria-label={localize('com_cos_week_completion')}>
      <div className="cos-donut-box">
        <svg className="cos-donut-svg" viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r={r} fill="none" stroke="var(--line2)" strokeWidth="7" />
          {doneLen > 0 && (
            <circle
              cx="30"
              cy="30"
              r={r}
              fill="none"
              stroke="var(--green)"
              strokeWidth="7"
              strokeDasharray={`${doneLen} ${c}`}
              transform="rotate(-90 30 30)"
            />
          )}
          {accLen > 0 && (
            <circle
              cx="30"
              cy="30"
              r={r}
              fill="none"
              stroke="var(--pri)"
              strokeWidth="7"
              strokeDasharray={`${accLen} ${c}`}
              strokeDashoffset={-doneLen}
              transform="rotate(-90 30 30)"
            />
          )}
          {sugLen > 0 && (
            <circle
              cx="30"
              cy="30"
              r={r}
              fill="none"
              stroke="var(--amber)"
              strokeWidth="7"
              strokeDasharray={`${sugLen} ${c}`}
              strokeDashoffset={-(doneLen + accLen)}
              transform="rotate(-90 30 30)"
            />
          )}
          <text
            x="30"
            y="34"
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="currentColor"
          >
            {donePct}%
          </text>
        </svg>
        <div className="cos-donut-copy">
          <span className="cos-eyebrow">{localize('com_cos_week_completion')}</span>
          <ul className="cos-week-sum" aria-label={localize('com_cos_sum_label')}>
            {cells.map((cell) => (
              <li key={cell.key} data-tone={cell.tone}>
                <b className="num">{cell.n}</b> {localize(cell.key)}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="cos-week-caps num">
        <div className="cos-cap-meter">
          <div className="cos-cap-head">
            <span>{localize('com_cos_week_hours_cap')}</span>
            <b>{hoursShort(totalHours)}</b>
          </div>
          <div className="cos-cap-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, Math.round((totalHours / 160) * 100))}%` }} />
          </div>
        </div>
        <div className="cos-cap-meter">
          <div className="cos-cap-head">
            <span>{localize('com_cos_week_budget_cap')}</span>
            <b>{totalMoney > 0 ? formatMoney(totalMoney) : localize('com_cos_no_money')}</b>
          </div>
          <div className="cos-cap-bar cos-cap-bar-teal" aria-hidden="true">
            <i
              style={{
                width: `${totalMoney > 0 ? Math.min(100, Math.max(12, Math.round((totalMoney / 50_000_000) * 100))) : 6}%`,
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function QuickAddTask({
  plan,
  weekly,
  defaultFn,
  onDone,
}: {
  plan: CeoPlanDoc;
  weekly: CeoWeeklyDoc;
  defaultFn?: CeoFunctionKey;
  onDone: () => void;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const createItem = useCeoCreateItemMutation(company.id);
  const [fnKey, setFnKey] = useState<CeoFunctionKey>(defaultFn ?? 'sales');
  const fnTargets = plan.content.functions.find((f) => f.key === fnKey)?.targets ?? [];
  const [targetId, setTargetId] = useState(fnTargets[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [expectedResult, setExpectedResult] = useState('');
  const [ownerRole, setOwnerRole] = useState(plan.content.roles[0]?.key ?? 'owner');
  const [hours, setHours] = useState('4');

  const changeFn = (nextFn: CeoFunctionKey) => {
    setFnKey(nextFn);
    const nextTargets = plan.content.functions.find((f) => f.key === nextFn)?.targets ?? [];
    setTargetId(nextTargets[0]?.id ?? '');
  };

  const submit = () => {
    const hoursLimit = Number(hours.replace(',', '.'));
    if (!title.trim() || !expectedResult.trim() || !Number.isFinite(hoursLimit) || hoursLimit < 0) {
      return;
    }
    createItem.mutate(
      {
        docId: weekly.id,
        input: {
          function: fnKey,
          ...(targetId ? { targetId } : {}),
          title: title.trim(),
          expectedResult: expectedResult.trim(),
          ownerRole,
          hoursLimit,
          moneyLimit: 0,
        },
      },
      {
        onSuccess: () => {
          toast(localize('com_cos_toast_saved_edit'));
          onDone();
        },
        onError: () => toast(localize('com_cos_edit_error')),
      },
    );
  };

  return (
    <div className="cos-quick-add" role="group" aria-label={localize('com_cos_week_add_task')}>
      <label className="cos-field">
        {localize('com_cos_col_fn')}
        <select
          className="cos-select"
          value={fnKey}
          onChange={(e) => changeFn(e.target.value as CeoFunctionKey)}
        >
          {CEO_FUNCTIONS.map((k) => (
            <option key={k} value={k}>
              {localize(FUNCTION_LABEL[k])}
            </option>
          ))}
        </select>
      </label>
      {fnTargets.length > 0 && (
        <label className="cos-field cos-field-wide">
          {localize('com_cos_task_goal_label')}
          <select
            className="cos-select"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          >
            {fnTargets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="cos-field cos-field-wide">
        {localize('com_cos_task_title')}
        <input
          className="cos-input"
          value={title}
          placeholder={localize('com_cos_task_title_ph')}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="cos-field cos-field-wide">
        {localize('com_cos_task_result')}
        <input
          className="cos-input"
          value={expectedResult}
          placeholder={localize('com_cos_task_result_ph')}
          onChange={(e) => setExpectedResult(e.target.value)}
        />
      </label>
      <label className="cos-field">
        {localize('com_cos_task_owner')}
        <select
          className="cos-select"
          value={ownerRole}
          onChange={(e) => setOwnerRole(e.target.value)}
        >
          {plan.content.roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label className="cos-field">
        {localize('com_cos_task_hours_input')}
        <input
          className="cos-input"
          inputMode="decimal"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      <div className="cos-edit-actions">
        <button type="button" className="cos-btn cos-btn-sm" onClick={onDone}>
          {localize('com_cos_cancel')}
        </button>
        <button
          type="button"
          className="cos-btn cos-btn-sm cos-btn-pri"
          disabled={createItem.isLoading || !title.trim() || !expectedResult.trim()}
          onClick={submit}
        >
          {localize('com_cos_save')}
        </button>
      </div>
    </div>
  );
}

/** View 2 of the plan screen: Donut execution cockpit + 5-Department Visual Lanes / Compact Table. */
export default function WeekView({
  doc,
  overview,
  onOpenPlan,
}: {
  doc: CeoPlanDoc;
  overview?: CeoOverview;
  onOpenPlan: () => void;
}) {
  const localize = useLocalize();
  const { company, askAdvisor, toast } = useCeo();
  const weekDocs = useCeoDocsQuery(company.id, { kind: 'weekly_tasks' });
  const createWeek = useCeoCreateWeeklyMutation(company.id);
  const acceptAll = useCeoAcceptAllItemsMutation(company.id);

  const [browsedWeekOf, setBrowsedWeekOf] = useState<string | null>(null);
  const weeklyList = useMemo(
    () => (weekDocs.data?.items ?? []).filter((d): d is CeoWeeklyDoc => d.kind === 'weekly_tasks'),
    [weekDocs.data?.items],
  );

  const { weeklyPlan, weekly: defaultWeekly } = usePlanState(doc, overview);
  const baseWeekOf = defaultWeekly?.content.weekOf ?? null;
  const activeWeekOf = browsedWeekOf ?? baseWeekOf;
  const weekly = useMemo(() => {
    if (browsedWeekOf == null) {
      return defaultWeekly;
    }
    return (
      weeklyList.find(
        (w) => w.content.weekOf === browsedWeekOf && w.content.planId === weeklyPlan.id,
      ) ?? null
    );
  }, [browsedWeekOf, defaultWeekly, weeklyList, weeklyPlan.id]);
  const isBrowsingOtherWeek = browsedWeekOf != null && browsedWeekOf !== baseWeekOf;

  const [fn, setFn] = useState<CeoFunctionKey | 'all'>('all');
  const [layout, setLayout] = useState<'lanes' | 'table'>('lanes');
  const [adding, setAdding] = useState(false);
  const [exportScope, setExportScope] = useState<string | null>(null);

  const items = weekly?.content.items ?? [];
  const suggestedCount = weekly ? computeWeeklyProgress(weekly.content).suggested : 0;
  const count = (key: CeoFunctionKey) => items.filter((item) => item.function === key).length;

  const jumpWeek = (delta: -1 | 1) => {
    if (!activeWeekOf) {
      return;
    }
    const nextWeekOf = shiftWeekIso(activeWeekOf, delta);
    setBrowsedWeekOf(nextWeekOf === baseWeekOf ? null : nextWeekOf);
  };

  return (
    <div className="cos-view">
      <div className="cos-view-bar">
        {activeWeekOf ? (
          <div className="cos-week-nav">
            <button
              type="button"
              className="cos-icon-btn cos-btn-week-step"
              onClick={() => jumpWeek(-1)}
              disabled={createWeek.isLoading}
              aria-label={localize('com_cos_week_prev')}
              title={localize('com_cos_week_prev')}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <b className="cos-week-title">
              {localize('com_cos_week_label', weekParts(activeWeekOf))}
            </b>
            <button
              type="button"
              className="cos-icon-btn cos-btn-week-step"
              onClick={() => jumpWeek(1)}
              disabled={createWeek.isLoading}
              aria-label={localize('com_cos_week_next')}
              title={localize('com_cos_week_next')}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            {isBrowsingOtherWeek && (
              <button
                type="button"
                className="cos-btn cos-btn-sm"
                onClick={() => setBrowsedWeekOf(null)}
              >
                {localize('com_cos_week_back_current')}
              </button>
            )}
          </div>
        ) : (
          <b className="cos-week-title">{localize('com_cos_tab_weekly')}</b>
        )}

        <span className="cos-grow" />

        {weekly && <WeekLock weekly={weekly} />}

        {weekly && weekly.status === 'draft' && suggestedCount > 0 && (
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-pri"
            disabled={acceptAll.isLoading}
            onClick={() =>
              acceptAll.mutate(weekly.id, {
                onSuccess: () => toast(localize('com_cos_toast_saved_edit')),
              })
            }
          >
            <CheckCheck size={14} aria-hidden="true" />
            {localize('com_cos_week_accept_all', { n: suggestedCount })}
          </button>
        )}

        {weekly && weekly.status === 'locked' && (
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-pri"
            onClick={() => setExportScope('')}
          >
            <Send size={14} aria-hidden="true" />
            {localize('com_cos_week_export')}
          </button>
        )}

        {weekly && weekly.status === 'draft' && (
          <details className="cos-more-menu">
            <summary className="cos-btn cos-btn-sm">{localize('com_cos_week_more')}</summary>
            <div className="cos-more-pop">
              <button
                type="button"
                className="cos-more-item"
                onClick={(e) => {
                  (
                    e.currentTarget.closest('details') as HTMLDetailsElement | null
                  )?.removeAttribute('open');
                  setAdding(!adding);
                }}
              >
                <Plus size={14} aria-hidden="true" />
                {localize('com_cos_week_add_task')}
              </button>
              <button
                type="button"
                className="cos-more-item"
                onClick={(e) => {
                  (
                    e.currentTarget.closest('details') as HTMLDetailsElement | null
                  )?.removeAttribute('open');
                  setExportScope('');
                }}
              >
                <Send size={14} aria-hidden="true" />
                {localize('com_cos_week_export')}
              </button>
            </div>
          </details>
        )}
      </div>

      {weekly && <WeeklyCockpit weekly={weekly} />}

      {weekly && adding && (
        <QuickAddTask
          plan={weeklyPlan}
          weekly={weekly}
          defaultFn={fn === 'all' ? undefined : fn}
          onDone={() => setAdding(false)}
        />
      )}

      {weekly && (
        <div className="cos-week-toolbar">
          <div
            className="cos-pills cos-pills-scroll"
            role="group"
            aria-label={localize('com_cos_week_filter')}
          >
            <button
              type="button"
              className="cos-pill"
              aria-pressed={fn === 'all'}
              onClick={() => setFn('all')}
            >
              {localize('com_cos_week_all', { n: items.length })}
            </button>
            {CEO_FUNCTIONS.filter((key) => count(key) > 0).map((key) => (
              <button
                key={key}
                type="button"
                className="cos-pill"
                aria-pressed={fn === key}
                onClick={() => setFn(key)}
              >
                {localize(FUNCTION_LABEL[key])} <span className="num">({count(key)})</span>
              </button>
            ))}
          </div>

          <div className="cos-mode-switch" role="group" aria-label="Chế độ hiển thị việc tuần">
            <button
              type="button"
              className="cos-mode-btn"
              aria-pressed={layout === 'lanes'}
              onClick={() => setLayout('lanes')}
            >
              <LayoutGrid size={14} aria-hidden="true" />
              {localize('com_cos_week_view_lanes')}
            </button>
            <button
              type="button"
              className="cos-mode-btn"
              aria-pressed={layout === 'table'}
              onClick={() => setLayout('table')}
            >
              <List size={14} aria-hidden="true" />
              {localize('com_cos_week_view_table')}
            </button>
          </div>
        </div>
      )}

      <div className="cos-pinline">
        <Pin size={15} aria-hidden="true" />
        <span>
          <b>{localize('com_cos_week_follow', { year: weeklyPlan.content.year })}</b>{' '}
          {weeklyPlan.content.headline}
        </span>
        <button type="button" className="cos-link" onClick={onOpenPlan}>
          {localize('com_cos_week_open_plan')}
        </button>
      </div>

      <section
        className={layout === 'lanes' && weekly ? 'cos-week-lanes-wrap' : 'cos-card cos-week-card'}
        aria-label={localize('com_cos_tab_weekly')}
      >
        {layout === 'table' && weekly && (
          <div className="cos-task-head-row" aria-hidden="true">
            <span>{localize('com_cos_col_fn')}</span>
            <span>{localize('com_cos_col_task')}</span>
            <span>{localize('com_cos_col_owner')}</span>
            <span>{localize('com_cos_col_limit')}</span>
            <span>{localize('com_cos_col_decision')}</span>
          </div>
        )}
        {browsedWeekOf != null && weekly == null ? (
          <div className="cos-task-empty">
            <p className="cos-week-intro">
              {localize('com_cos_week_browsed_empty', weekParts(browsedWeekOf))}
            </p>
            {weeklyPlan.status === 'locked' ? (
              <button
                type="button"
                className="cos-btn cos-btn-sm cos-btn-pri"
                disabled={createWeek.isLoading}
                onClick={() =>
                  createWeek.mutate(
                    {
                      planId: weeklyPlan.id,
                      input: {
                        weekOf: browsedWeekOf,
                        carryOverFromDocId:
                          baseWeekOf && browsedWeekOf > baseWeekOf ? defaultWeekly?.id : undefined,
                      },
                    },
                    {
                      onSuccess: () => toast(localize('com_cos_toast_week_created')),
                    },
                  )
                }
              >
                {createWeek.isLoading && <span className="cos-spinner" aria-hidden="true" />}
                <Plus size={14} aria-hidden="true" />
                {localize('com_cos_week_create_browsed')}
              </button>
            ) : (
              <p className="cos-muted">{localize('com_cos_weekly_need_lock')}</p>
            )}
          </div>
        ) : (
          <WeekGate plan={weeklyPlan} weekly={weekly}>
            {(week) => (
              <Tasks
                plan={weeklyPlan}
                weekly={week}
                fn={fn === 'all' ? undefined : fn}
                showFunction={layout === 'table'}
                layout={layout}
                onZalo={setExportScope}
              />
            )}
          </WeekGate>
        )}
        <footer className="cos-card-foot cos-week-foot-standalone">
          <span>{localize('com_cos_week_foot')}</span>
          <button
            type="button"
            className="cos-link"
            onClick={() => askAdvisor(localize('com_cos_week_ask_prefill'))}
          >
            <MessageCircle size={14} aria-hidden="true" />
            {localize('com_cos_week_ask')}
          </button>
        </footer>
      </section>
      {exportScope != null && (
        <ExportDialog
          doc={weeklyPlan}
          weekly={weekly}
          mode="weekly"
          initialScope={exportScope || undefined}
          onClose={() => setExportScope(null)}
        />
      )}
    </div>
  );
}
