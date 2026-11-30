import { useMemo, useState } from 'react';
import { CEO_FUNCTIONS } from 'librechat-data-provider';
import { MessageCircle, Pencil, UserRound, Wallet } from 'lucide-react';
import type { CeoPlanDoc, CeoTarget, CeoWeeklyDoc, CeoFunctionPlan } from 'librechat-data-provider';
import {
  FUNCTION_LABEL,
  SOURCE_LABEL,
  formatMoney,
  formatValue,
  isMoneyUnit,
  roleName,
  targetRange,
} from '../format';
import { useCeoPatchTargetMutation } from '~/data-provider';
import { WeekGate, WeekLabel, WeekLock } from './Week';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import { hoursShort } from './Lean';
import Tasks from './Tasks';

/** Parses "25", "25,5", "25 tỷ", "600 triệu" back into a raw number in the target's unit. */
export function parseInput(raw: string, unit: string): number | null {
  const match = raw
    .replace(/\./g, '')
    .replace(',', '.')
    .match(/-?\d+(\.\d+)?/);
  if (!match) {
    return null;
  }
  let value = Number(match[0]);
  if (isMoneyUnit(unit)) {
    if (/t[ỷy]/i.test(raw)) {
      value *= 1e9;
    } else if (/tri[ệe]u|tr\b/i.test(raw)) {
      value *= 1e6;
    } else if (/ngh[ìi]n|ng[àa]n|\dk\b|\sk\b/i.test(raw)) {
      value *= 1e3;
    }
  }
  return Number.isFinite(value) ? value : null;
}

/** The month the owner is living in, inside the plan year (0 before the year, 13 after). */
function liveMonth(year: number): number {
  const now = new Date();
  if (now.getFullYear() < year) {
    return 0;
  }
  return now.getFullYear() > year ? 13 : now.getMonth() + 1;
}

function TargetEditor({
  doc,
  target,
  onDone,
}: {
  doc: CeoPlanDoc;
  target: CeoTarget;
  onDone: () => void;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const mutation = useCeoPatchTargetMutation(company.id);
  const [to, setTo] = useState(formatValue(target.to, target.unit));
  const [budget, setBudget] = useState(formatMoney(target.budget));
  const [ownerRole, setOwnerRole] = useState(target.ownerRole);
  const [error, setError] = useState(false);
  const id = `cos-target-${target.id}`;

  const save = () => {
    const nextTo = parseInput(to, target.unit);
    const nextBudget = parseInput(budget, 'đ');
    if (nextTo == null || nextBudget == null || nextBudget < 0) {
      setError(true);
      return;
    }
    mutation.mutate(
      { docId: doc.id, targetId: target.id, patch: { to: nextTo, budget: nextBudget, ownerRole } },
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
    <div className="cos-edit" role="group" aria-label={localize('com_cos_edit_numbers')}>
      <label className="cos-field" htmlFor={`${id}-to`}>
        {localize('com_cos_target_to')}
        <input
          id={`${id}-to`}
          className="cos-input"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <label className="cos-field" htmlFor={`${id}-owner`}>
        {localize('com_cos_target_owner')}
        <select
          id={`${id}-owner`}
          className="cos-select"
          value={ownerRole}
          onChange={(e) => setOwnerRole(e.target.value)}
        >
          {doc.content.roles.map((role) => (
            <option key={role.key} value={role.key}>
              {role.name}
            </option>
          ))}
        </select>
      </label>
      <label className="cos-field" htmlFor={`${id}-budget`}>
        {localize('com_cos_target_budget')}
        <input
          id={`${id}-budget`}
          className="cos-input"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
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

function TargetLine({ doc, target }: { doc: CeoPlanDoc; target: CeoTarget }) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  const [editing, setEditing] = useState(false);
  return (
    <li className="cos-target">
      <div className="cos-target-row">
        <div className="cos-target-what">
          <span className="cos-target-metric">{target.title}</span>
          <b className="num">{targetRange(target)}</b>
        </div>
        <span className="cos-src" data-source={target.source} title={target.sourceNote}>
          {localize(SOURCE_LABEL[target.source])}
        </span>
      </div>
      <ul className="cos-meta">
        <li>
          <UserRound size={14} aria-hidden="true" />
          <span className="sr-only">{localize('com_cos_target_owner')}: </span>
          {roleName(doc.content.roles, target.ownerRole)}
        </li>
        <li>
          <Wallet size={14} aria-hidden="true" />
          <span className="sr-only">{localize('com_cos_target_budget')}: </span>
          {target.budget > 0
            ? localize('com_cos_target_budget_value', { money: formatMoney(target.budget) })
            : localize('com_cos_no_money')}
        </li>
        <li className="cos-meta-actions">
          <button
            type="button"
            className="cos-link"
            onClick={() => askAdvisor(localize('com_cos_ask_fix_prefill', { title: target.title }))}
          >
            <MessageCircle size={14} aria-hidden="true" />
            {localize('com_cos_ask_fix')}
          </button>
          {doc.status === 'draft' && !editing && (
            <button type="button" className="cos-link" onClick={() => setEditing(true)}>
              <Pencil size={13} aria-hidden="true" />
              {localize('com_cos_edit_numbers')}
            </button>
          )}
        </li>
      </ul>
      {editing && <TargetEditor doc={doc} target={target} onDone={() => setEditing(false)} />}
    </li>
  );
}

interface MonthChip {
  id: string;
  label: string;
  months: number[];
  live: boolean;
}

/** Up to three single months from the live month on, then the rest of the year as one chip. */
function monthChips(
  fn: CeoFunctionPlan,
  year: number,
  all: boolean,
  localize: ReturnType<typeof useLocalize>,
): MonthChip[] {
  const months = [...new Set(fn.targets.flatMap((t) => t.milestones.map((m) => m.month)))].sort(
    (a, b) => a - b,
  );
  if (months.length === 0) {
    return [];
  }
  const live = liveMonth(year);
  const single = (m: number): MonthChip => ({
    id: `m${m}`,
    label: localize('com_cos_month_n', { n: m }),
    months: [m],
    live: m === live,
  });
  if (all) {
    return months.map(single);
  }
  const fromLive = months.filter((m) => m >= live);
  const pool = fromLive.length > 0 ? fromLive : months;
  const head = pool.slice(0, 3).map(single);
  const rest = pool.slice(3);
  if (rest.length === 1) {
    head.push(single(rest[0]));
  } else if (rest.length > 1) {
    head.push({
      id: 'rest',
      label: localize('com_cos_month_range', { from: rest[0], to: rest[rest.length - 1] }),
      months: rest,
      live: false,
    });
  }
  return head;
}

/** Band 3, left: the selected function's yearly target, its month milestones and this week's tasks. */
export default function Detail({
  doc,
  fn,
  weeklyPlan,
  weekly,
  onZalo,
}: {
  doc: CeoPlanDoc;
  fn: CeoFunctionPlan;
  weeklyPlan: CeoPlanDoc;
  weekly: CeoWeeklyDoc | null;
  onZalo: (roleKey: string) => void;
}) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  const [allMonths, setAllMonths] = useState(false);
  const year = doc.content.year;
  const chips = useMemo(
    () => monthChips(fn, year, allMonths, localize),
    [fn, year, allMonths, localize],
  );
  const [chipId, setChipId] = useState<string | null>(null);
  const selected = chips.find((chip) => chip.id === chipId) ?? chips[0];
  const index = CEO_FUNCTIONS.indexOf(fn.key) + 1;
  const fnLabel = localize(FUNCTION_LABEL[fn.key]);
  const items =
    weekly?.content.items.filter((item) => item.function === fn.key && item.status !== 'skipped') ??
    [];
  const hours = items.reduce((sum, item) => sum + item.hoursLimit, 0);
  /** The lead target's milestone at the chip's last month: "Tháng 4–12" reads the year-end total. */
  const chipText = (chip: MonthChip) => {
    for (const target of fn.targets) {
      const inChip = target.milestones.filter((m) => chip.months.includes(m.month));
      if (inChip.length) {
        return inChip.reduce((last, m) => (m.month > last.month ? m : last)).text;
      }
    }
    return '';
  };

  return (
    <div
      className="cos-detail"
      role="tabpanel"
      id={`cos-fn-panel-${fn.key}`}
      aria-labelledby={`cos-fn-tab-${fn.key}`}
    >
      <header className="cos-detail-head">
        <span className="cos-eyebrow cos-eyebrow-accent">
          {localize('com_cos_fd_eyebrow', { n: index, fn: fnLabel, year })}
        </span>
        <h3>{fn.focus}</h3>
        <ul className="cos-targets">
          {fn.targets.map((target) => (
            <TargetLine key={target.id} doc={doc} target={target} />
          ))}
        </ul>
      </header>

      {chips.length > 0 && selected && (
        <section className="cos-detail-sec" aria-labelledby={`cos-months-${fn.key}`}>
          <div className="cos-sec-head">
            <h4 id={`cos-months-${fn.key}`} className="cos-eyebrow">
              {localize('com_cos_fd_months')}
            </h4>
            <button
              type="button"
              className="cos-link"
              onClick={() => setAllMonths(!allMonths)}
              aria-expanded={allMonths}
            >
              {localize(allMonths ? 'com_cos_fd_months_less' : 'com_cos_fd_months_all')}
            </button>
          </div>
          <div className="cos-mchips" role="group" aria-label={localize('com_cos_fd_months')}>
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="cos-mchip"
                aria-pressed={chip.id === selected.id}
                onClick={() => setChipId(chip.id)}
              >
                <span className="cos-mchip-label">
                  {chip.label}
                  {chip.live && <em>{localize('com_cos_fd_live')}</em>}
                </span>
                <span className="cos-mchip-text">{chipText(chip)}</span>
              </button>
            ))}
          </div>
          <ul className="cos-mdetail" aria-live="polite">
            {fn.targets.flatMap((target) =>
              target.milestones
                .filter((m) => selected.months.includes(m.month))
                .sort((a, b) => a.month - b.month)
                .map((m) => (
                  <li key={`${target.id}-${m.month}`}>
                    <span className="cos-mdetail-m">
                      {localize('com_cos_month_n', { n: m.month })}
                    </span>
                    <span>{m.text}</span>
                    {m.value != null && <b className="num">{formatValue(m.value, target.unit)}</b>}
                  </li>
                )),
            )}
          </ul>
        </section>
      )}

      <section className="cos-detail-sec cos-detail-week" aria-labelledby={`cos-week-${fn.key}`}>
        <div className="cos-sec-head">
          <h4 id={`cos-week-${fn.key}`}>
            {localize('com_cos_fd_week')}
            {weekly && (
              <span className="cos-muted">
                {' '}
                (<WeekLabel weekly={weekly} />)
              </span>
            )}
          </h4>
          {weekly && (
            <span className="cos-tag num">
              {localize('com_cos_fd_week_count', { n: items.length })}
            </span>
          )}
          {weekly && items.length > 0 && (
            <span className="cos-tag num">
              {localize('com_cos_task_hours_week', { hours: hoursShort(hours) })}
            </span>
          )}
          <span className="cos-grow" />
          {weekly && <WeekLock weekly={weekly} />}
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-soft"
            onClick={() => askAdvisor(localize('com_cos_fd_week_ask_prefill', { fn: fnLabel }))}
          >
            <MessageCircle size={14} aria-hidden="true" />
            {localize('com_cos_fd_week_ask')}
          </button>
        </div>
        <WeekGate plan={weeklyPlan} weekly={weekly}>
          {(week) => <Tasks plan={weeklyPlan} weekly={week} fn={fn.key} onZalo={onZalo} />}
        </WeekGate>
        <p className="cos-detail-foot">{localize('com_cos_week_foot')}</p>
      </section>
    </div>
  );
}
