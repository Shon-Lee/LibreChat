import { useState } from 'react';
import { CEO_FUNCTIONS } from 'librechat-data-provider';
import { CalendarDays, Clock, UserRound, Wallet } from 'lucide-react';
import type {
  CeoPlanDoc,
  CeoWeeklyDoc,
  CeoWeeklyItem,
  CeoFunctionKey,
  CeoWeeklyStatus,
} from 'librechat-data-provider';
import { FUNCTION_LABEL, formatShortDate, formatMoney, roleName } from '../format';
import { useCeoPatchItemMutation } from '~/data-provider';
import { FN_ACCENT } from '../LiquidSidebar';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import { hoursShort } from './Lean';
import { cn } from '~/utils';

const STATUS_KEY = {
  suggested: 'com_cos_task_suggested',
  accepted: 'com_cos_task_accepted',
  skipped: 'com_cos_task_skipped',
  done: 'com_cos_task_done',
} as const;

/** Weekly tasks are due by Friday of their week; if that Friday has already passed, compute upcoming Friday from today. */
export function weekDeadline(weekOf: string, now: Date = new Date()): string {
  const [y, m, d] = weekOf.split('-').map(Number);
  const friday = new Date(y, m - 1, d + 4);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (friday < todayStart) {
    const daysToFriday = (5 - todayStart.getDay() + 7) % 7 || 7;
    const upcomingFriday = new Date(
      todayStart.getFullYear(),
      todayStart.getMonth(),
      todayStart.getDate() + daysToFriday,
    );
    return formatShortDate(upcomingFriday.toISOString());
  }
  return formatShortDate(friday.toISOString());
}

function ItemEditor({
  plan,
  weekly,
  item,
  roles,
  onDone,
}: {
  plan: CeoPlanDoc;
  weekly: CeoWeeklyDoc;
  item: CeoWeeklyItem;
  roles: { key: string; name: string }[];
  onDone: () => void;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const mutation = useCeoPatchItemMutation(company.id);
  const fnTargets = plan.content.functions.find((f) => f.key === item.function)?.targets ?? [];
  const [title, setTitle] = useState(item.title);
  const [ownerRole, setOwnerRole] = useState(item.ownerRole);
  const [targetId, setTargetId] = useState(item.targetId ?? fnTargets[0]?.id ?? '');
  const [expectedResult, setExpected] = useState(item.expectedResult);
  const [hours, setHours] = useState(String(item.hoursLimit));
  const [money, setMoney] = useState(String(item.moneyLimit / 1e6).replace('.', ','));
  const [error, setError] = useState(false);
  const id = `cos-edit-${item.id}`;

  const save = () => {
    const hoursLimit = Number(hours.replace(',', '.'));
    const moneyLimit = Math.round(Number(money.trim().replace(',', '.')) * 1e6);
    if (
      !title.trim() ||
      !expectedResult.trim() ||
      !Number.isFinite(hoursLimit) ||
      hoursLimit < 0 ||
      !Number.isFinite(moneyLimit) ||
      moneyLimit < 0
    ) {
      setError(true);
      return;
    }
    mutation.mutate(
      {
        docId: weekly.id,
        itemId: item.id,
        patch: {
          title,
          ownerRole,
          expectedResult,
          hoursLimit,
          moneyLimit,
          ...(targetId ? { targetId } : {}),
        },
      },
      {
        onSuccess: () => {
          toast(localize('com_cos_toast_saved_edit'));
          onDone();
        },
        onError: () => setError(true),
      },
    );
  };

  return (
    <div className="cos-edit" role="group" aria-label={localize('com_cos_task_edit_label')}>
      <label className="cos-field cos-field-wide" htmlFor={`${id}-title`}>
        {localize('com_cos_task_title')}
        <input
          id={`${id}-title`}
          className="cos-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="cos-field cos-field-wide" htmlFor={`${id}-result`}>
        {localize('com_cos_task_result')}
        <input
          id={`${id}-result`}
          className="cos-input"
          value={expectedResult}
          onChange={(e) => setExpected(e.target.value)}
        />
      </label>
      {fnTargets.length > 0 && (
        <label className="cos-field cos-field-wide" htmlFor={`${id}-target`}>
          {localize('com_cos_task_goal_label')}
          <select
            id={`${id}-target`}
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
      <label className="cos-field" htmlFor={`${id}-owner`}>
        {localize('com_cos_task_owner')}
        <select
          id={`${id}-owner`}
          className="cos-select"
          value={ownerRole}
          onChange={(e) => setOwnerRole(e.target.value)}
        >
          {roles.map((role) => (
            <option key={role.key} value={role.key}>
              {role.name}
            </option>
          ))}
        </select>
      </label>
      <label className="cos-field" htmlFor={`${id}-hours`}>
        {localize('com_cos_task_hours_input')}
        <input
          id={`${id}-hours`}
          className="cos-input"
          inputMode="decimal"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      <label className="cos-field" htmlFor={`${id}-money`}>
        {localize('com_cos_task_money_input')}
        <input
          id={`${id}-money`}
          className="cos-input"
          inputMode="decimal"
          value={money}
          onChange={(e) => setMoney(e.target.value)}
        />
      </label>
      {error && (
        <p className="cos-banner cos-banner-error cos-field-wide cos-m0" role="alert">
          {localize('com_cos_edit_error')}
        </p>
      )}
      <div className="cos-edit-actions">
        <button type="button" className="cos-btn cos-btn-sm" onClick={onDone}>
          {localize('com_cos_cancel')}
        </button>
        <button
          type="button"
          className="cos-btn cos-btn-sm cos-btn-pri"
          onClick={save}
          disabled={mutation.isLoading}
        >
          {localize('com_cos_save')}
        </button>
      </div>
    </div>
  );
}

function TaskRow({
  index,
  plan,
  weekly,
  item,
  roles,
  onZalo,
  showFunction,
  cardMode = false,
}: {
  showFunction: boolean;
  cardMode?: boolean;
  index: number;
  plan: CeoPlanDoc;
  weekly: CeoWeeklyDoc;
  item: CeoWeeklyItem;
  roles: { key: string; name: string }[];
  onZalo: (roleKey: string) => void;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const mutation = useCeoPatchItemMutation(company.id);
  const [editing, setEditing] = useState(false);
  const canEdit = weekly.status === 'draft' && item.status !== 'skipped' && item.status !== 'done';
  const owner = roleName(roles, item.ownerRole);
  const parentTarget =
    plan.content.functions.flatMap((f) => f.targets).find((t) => t.id === item.targetId) ??
    plan.content.functions.find((f) => f.key === item.function)?.targets[0];

  const setStatus = (status: CeoWeeklyStatus, message?: string) => {
    const prevStatus = item.status;
    let msg = message;
    if (!msg) {
      if (status === 'done') {
        msg = localize('com_cos_toast_task_done');
      } else if (status === 'accepted' && prevStatus === 'suggested') {
        msg = localize('com_cos_toast_task_accepted');
      } else if (status === 'accepted') {
        msg = localize('com_cos_toast_task_reopened');
      }
    }
    mutation.mutate(
      { docId: weekly.id, itemId: item.id, patch: { status } },
      {
        onSuccess: () =>
          msg &&
          toast(msg, {
            detail: item.title,
            undoLabel: localize('com_cos_undo'),
            onUndo: () =>
              mutation.mutate({ docId: weekly.id, itemId: item.id, patch: { status: prevStatus } }),
          }),
        onError: () => toast(localize('com_cos_error_generic')),
      },
    );
  };

  return (
    <li
      className={cn(
        'cos-task',
        showFunction && !cardMode && 'cos-task-fn',
        cardMode && 'cos-task-card',
      )}
      data-status={item.status}
    >
      {showFunction && !cardMode && (
        <span className="cos-fn-tag" data-fn={item.function}>
          {localize(FUNCTION_LABEL[item.function])}
        </span>
      )}
      <div className="cos-task-main">
        <h5>
          <span className="num">{index}.</span> {item.title}
        </h5>
        <p>
          <b>{localize('com_cos_task_result_short')}</b> {item.expectedResult}
        </p>
        {parentTarget && (
          <small className="cos-task-goal-link">
            {localize('com_cos_task_parent_goal', { title: parentTarget.title })}
          </small>
        )}
      </div>
      <div className="cos-task-who" title={owner}>
        <UserRound size={14} aria-hidden="true" />
        <span>
          <span className="sr-only">{localize('com_cos_task_owner')}: </span>
          {owner}
        </span>
      </div>
      <dl className="cos-task-figs num">
        <div title={localize('com_cos_task_hours')}>
          <dt>
            <Clock size={13} aria-hidden="true" />
            <span className="sr-only">{localize('com_cos_task_hours')}</span>
          </dt>
          <dd>{localize('com_cos_task_hours_week', { hours: hoursShort(item.hoursLimit) })}</dd>
        </div>
        <div title={localize('com_cos_task_deadline')}>
          <dt>
            <CalendarDays size={13} aria-hidden="true" />
            <span className="sr-only">{localize('com_cos_task_deadline')}</span>
          </dt>
          <dd>
            {localize('com_cos_task_due_friday', { date: weekDeadline(weekly.content.weekOf) })}
          </dd>
        </div>
        {item.moneyLimit > 0 && (
          <div title={localize('com_cos_task_money')}>
            <dt>
              <Wallet size={13} aria-hidden="true" />
              <span className="sr-only">{localize('com_cos_task_money')}</span>
            </dt>
            <dd>{localize('com_cos_task_money_max', { money: formatMoney(item.moneyLimit) })}</dd>
          </div>
        )}
      </dl>
      <div className="cos-task-act">
        {item.status !== 'suggested' && (
          <span className="cos-task-state" data-status={item.status}>
            {localize(STATUS_KEY[item.status])}
          </span>
        )}
        {item.status === 'suggested' && (
          <>
            <button
              type="button"
              className="cos-btn cos-btn-xs cos-btn-soft"
              onClick={() => setStatus('accepted')}
              disabled={mutation.isLoading}
            >
              {localize('com_cos_task_accept')}
            </button>
            {canEdit && (
              <button type="button" className="cos-link" onClick={() => setEditing(!editing)}>
                {localize('com_cos_edit')}
              </button>
            )}
            <button
              type="button"
              className="cos-link cos-link-muted"
              onClick={() => setStatus('skipped', localize('com_cos_toast_skipped'))}
              disabled={mutation.isLoading}
            >
              {localize('com_cos_task_skip')}
            </button>
          </>
        )}
        {item.status === 'accepted' && (
          <>
            <button
              type="button"
              className="cos-btn cos-btn-xs cos-btn-soft"
              onClick={() => setStatus('done')}
              disabled={mutation.isLoading}
            >
              {localize('com_cos_task_mark_done')}
            </button>
            {canEdit && (
              <button type="button" className="cos-link" onClick={() => setEditing(!editing)}>
                {localize('com_cos_edit')}
              </button>
            )}
            <button type="button" className="cos-link" onClick={() => onZalo(item.ownerRole)}>
              {localize('com_cos_task_zalo')}
            </button>
          </>
        )}
        {(item.status === 'done' || item.status === 'skipped') && (
          <button
            type="button"
            className="cos-link cos-link-muted"
            onClick={() => setStatus(item.status === 'done' ? 'accepted' : 'suggested')}
            disabled={mutation.isLoading}
          >
            {localize(item.status === 'done' ? 'com_cos_task_reopen' : 'com_cos_task_undo')}
          </button>
        )}
      </div>
      {editing && (
        <div className="cos-task-edit">
          <ItemEditor
            plan={plan}
            weekly={weekly}
            item={item}
            roles={roles}
            onDone={() => setEditing(false)}
          />
        </div>
      )}
    </li>
  );
}

/** "Đầu việc gợi ý tuần này": supports both compact table rows and 5-department visual lane cards! */
export default function Tasks({
  plan,
  weekly,
  fn,
  onZalo,
  showFunction = !fn,
  layout = 'table',
}: {
  showFunction?: boolean;
  layout?: 'table' | 'lanes';
  plan: CeoPlanDoc;
  weekly: CeoWeeklyDoc;
  fn?: CeoFunctionKey;
  onZalo: (roleKey: string) => void;
}) {
  const localize = useLocalize();
  const items = fn
    ? weekly.content.items.filter((item) => item.function === fn)
    : weekly.content.items;
  if (items.length === 0) {
    return <p className="cos-task-empty">{localize('com_cos_weekly_none_fn')}</p>;
  }

  if (layout === 'lanes') {
    const fns = fn ? [fn] : CEO_FUNCTIONS.filter((k) => items.some((it) => it.function === k));
    return (
      <div className="cos-lanes-grid">
        {fns.map((fnKey) => {
          const fnItems = items.filter((it) => it.function === fnKey);
          const fnHours = fnItems
            .filter((it) => it.status !== 'skipped')
            .reduce((sum, it) => sum + it.hoursLimit, 0);
          const fnDone = fnItems.filter((it) => it.status === 'done').length;
          return (
            <section
              key={fnKey}
              className="cos-lane-col"
              style={{ '--fn-accent': FN_ACCENT[fnKey] } as React.CSSProperties}
              aria-label={localize(FUNCTION_LABEL[fnKey])}
            >
              <header className="cos-lane-head">
                <span className="cos-lane-dot" data-fn={fnKey} aria-hidden="true" />
                <h4>{localize(FUNCTION_LABEL[fnKey])}</h4>
                <span className="cos-lane-stat num">
                  {fnDone}/{fnItems.length} · {hoursShort(fnHours)}
                </span>
              </header>
              <ol className="cos-tasks cos-lane-tasks">
                {fnItems.map((item, idx) => (
                  <TaskRow
                    key={item.id}
                    index={idx + 1}
                    plan={plan}
                    weekly={weekly}
                    item={item}
                    roles={plan.content.roles}
                    onZalo={onZalo}
                    showFunction={false}
                    cardMode
                  />
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <ol className={cn('cos-tasks', showFunction && 'cos-tasks-all')}>
      {items.map((item, i) => (
        <TaskRow
          key={item.id}
          index={i + 1}
          plan={plan}
          weekly={weekly}
          item={item}
          roles={plan.content.roles}
          onZalo={onZalo}
          showFunction={showFunction}
        />
      ))}
    </ol>
  );
}
