import { useState } from 'react';
import { Lock, MessageCircle, Pin, Send } from 'lucide-react';
import { CEO_FUNCTIONS, computeWeeklyProgress } from 'librechat-data-provider';
import type {
  CeoPlanDoc,
  CeoOverview,
  CeoWeeklyDoc,
  CeoFunctionKey,
} from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { useCeoLockDocMutation, useCeoCreateWeeklyMutation } from '~/data-provider';
import { usePlanState, weekParts } from './state';
import { FUNCTION_LABEL } from '../format';
import ExportDialog from './ExportDialog';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import Tasks from './Tasks';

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
  return (
    <>
      {open > 0 && (
        <span className="cos-lock-hint" id="cos-week-lock-hint">
          {localize('com_cos_weekly_lock_left', { n: open })}
        </span>
      )}
      <button
        type="button"
        className="cos-btn cos-btn-sm"
        disabled={lock.isLoading || open > 0}
        aria-describedby={open > 0 ? 'cos-week-lock-hint' : undefined}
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
    </>
  );
}

export function WeekLabel({ weekly }: { weekly: CeoWeeklyDoc }) {
  const localize = useLocalize();
  return <>{localize('com_cos_week_label', weekParts(weekly.content.weekOf))}</>;
}

function Summary({ weekly }: { weekly: CeoWeeklyDoc }) {
  const localize = useLocalize();
  const p = computeWeeklyProgress(weekly.content);
  const cells = [
    { n: p.suggested, key: 'com_cos_sum_suggested', tone: 'amber' },
    { n: p.accepted, key: 'com_cos_sum_accepted', tone: 'blue' },
    { n: p.done, key: 'com_cos_sum_done', tone: 'green' },
    { n: p.skipped, key: 'com_cos_sum_skipped', tone: 'muted' },
  ] as const;
  return (
    <ul className="cos-week-sum" aria-label={localize('com_cos_sum_label')}>
      {cells.map((cell) => (
        <li key={cell.key} data-tone={cell.tone}>
          <b className="num">{cell.n}</b> {localize(cell.key)}
        </li>
      ))}
    </ul>
  );
}

/** View 2 of the plan screen: every function's suggested tasks this week, filterable by function. */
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
  const { askAdvisor } = useCeo();
  const { weeklyPlan, weekly } = usePlanState(doc, overview);
  const [fn, setFn] = useState<CeoFunctionKey | 'all'>('all');
  const [exportScope, setExportScope] = useState<string | null>(null);
  const items = weekly?.content.items ?? [];
  const count = (key: CeoFunctionKey) => items.filter((item) => item.function === key).length;

  return (
    <div className="cos-view">
      <div className="cos-view-bar">
        {weekly ? (
          <b className="cos-week-title">
            <WeekLabel weekly={weekly} />
          </b>
        ) : (
          <b className="cos-week-title">{localize('com_cos_tab_weekly')}</b>
        )}
        {weekly && <Summary weekly={weekly} />}
        <span className="cos-grow" />
        {weekly && <WeekLock weekly={weekly} />}
        {weekly && (
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-pri"
            onClick={() => setExportScope('')}
          >
            <Send size={14} aria-hidden="true" />
            {localize('com_cos_week_export')}
          </button>
        )}
      </div>
      {weekly && (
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
      <section className="cos-card cos-week-card" aria-label={localize('com_cos_tab_weekly')}>
        <div className="cos-task-head-row" aria-hidden="true">
          <span>{localize('com_cos_col_fn')}</span>
          <span>{localize('com_cos_col_task')}</span>
          <span>{localize('com_cos_col_owner')}</span>
          <span>{localize('com_cos_col_limit')}</span>
          <span>{localize('com_cos_col_decision')}</span>
        </div>
        <WeekGate plan={weeklyPlan} weekly={weekly}>
          {(week) => (
            <Tasks
              plan={weeklyPlan}
              weekly={week}
              fn={fn === 'all' ? undefined : fn}
              showFunction
              onZalo={setExportScope}
            />
          )}
        </WeekGate>
        <footer className="cos-card-foot">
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
          initialScope={exportScope || undefined}
          onClose={() => setExportScope(null)}
        />
      )}
    </div>
  );
}
