import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Globe,
  MessageCircle,
  Paperclip,
  Pencil,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { computeTargetRollups, resolveCeoCompanyFinancials } from 'librechat-data-provider';
import type {
  CeoFileNumber,
  CeoFunctionKey,
  CeoPlanDoc,
  CeoPlanMetrics,
  CeoTarget,
  CeoTargetHealth,
  CeoWeeklyDoc,
  CeoWeeklyStatus,
} from 'librechat-data-provider';
import {
  useCeoCreateItemMutation,
  useCeoCreateWeeklyMutation,
  useCeoFileQuery,
  useCeoPatchItemMutation,
  useCeoPatchTargetMutation,
} from '~/data-provider';
import {
  SOURCE_LABEL,
  formatDate,
  formatMoney,
  formatNumber,
  formatValue,
  roleName,
  targetRange,
} from '../format';
import { extLabel } from '../chat/FilePill';
import { parseInput } from './Detail';
import { useLocalize } from '~/hooks';
import { usePhone } from '../hooks';
import { useCeo } from '../context';
import { hoursShort } from './Lean';

export type GoalHubSelection =
  | { kind: 'target'; targetId: string; fnKey: CeoFunctionKey }
  | { kind: 'guardrail'; key: 'runway' | 'revenue' | 'spend' | 'people'; month?: number };

const MONTH_LABEL = /^tháng\s*\d+/i;
/** "Doanh thu (triệu đồng)" repeats the unit the value already carries. */
const UNIT_SUFFIX = /\s*\((triệu|tỷ|nghìn)[^)]*\)/i;

export function healthMeta(
  health: CeoTargetHealth,
  localize: ReturnType<typeof useLocalize>,
): { label: string; tone: 'green' | 'amber' | 'red' | 'neutral' } {
  switch (health) {
    case 'on_track':
      return { label: localize('com_cos_health_on_track'), tone: 'green' };
    case 'watch':
      return { label: localize('com_cos_health_watch'), tone: 'amber' };
    case 'behind':
      return { label: localize('com_cos_health_behind'), tone: 'red' };
    default:
      return { label: localize('com_cos_health_not_started'), tone: 'neutral' };
  }
}

function NumberRow({ number }: { number: CeoFileNumber }) {
  return (
    <li>
      <span>
        {number.label.replace(UNIT_SUFFIX, '')}
        {number.where ? <small>{number.where}</small> : null}
      </span>
      <b className="num">{formatValue(number.value, number.unit)}</b>
    </li>
  );
}

const READ_KEY = {
  read: 'com_cos_ev_read',
  partial: 'com_cos_ev_partial',
  unread: 'com_cos_ev_unread',
} as const;

function FileSource({ fileId }: { fileId: string }) {
  const localize = useLocalize();
  const { company } = useCeo();
  const { data: file, isLoading, isError } = useCeoFileQuery(company.id, fileId);
  if (isLoading) {
    return <div className="cos-src-card cos-skeleton" style={{ height: 72 }} aria-hidden="true" />;
  }
  if (isError || !file) {
    return (
      <article className="cos-src-card" data-state="removed">
        <header>
          <span className="cos-src-badge">{localize('com_cos_ev_file_badge')}</span>
          <s>{localize('com_cos_ev_file_removed_name')}</s>
        </header>
        <p>{localize('com_cos_ev_file_removed')}</p>
      </article>
    );
  }
  const unclear = file.kind === 'image' && file.readStatus !== 'read';
  const state = unclear ? 'unclear' : file.readStatus;
  const readKey = unclear ? 'com_cos_ev_photo_unclear' : READ_KEY[file.readStatus];
  const months = file.numbers.filter((number) => MONTH_LABEL.test(number.label));
  const facts = months.length > 2 ? file.numbers.filter((n) => !months.includes(n)) : file.numbers;
  const monthTotal = months.reduce((sum, number) => sum + number.value, 0);
  return (
    <article className="cos-src-card" data-state={state}>
      <header>
        <span className="cos-src-badge">{extLabel(file.name)}</span>
        <b title={file.name}>{file.name}</b>
        <span className="cos-src-state">{localize(readKey)}</span>
      </header>
      <span className="cos-src-when">
        {localize('com_cos_ev_uploaded', { date: formatDate(file.uploadedAt) })}
      </span>
      {file.summary && <p>{file.summary}</p>}
      {facts.length > 0 && (
        <ul className="cos-src-nums">
          {facts.map((number) => (
            <NumberRow key={`${number.label}-${number.where}`} number={number} />
          ))}
        </ul>
      )}
      {months.length > 2 && (
        <details className="cos-src-months">
          <summary>
            <span>{localize('com_cos_ev_months', { n: months.length })}</span>
            <b className="num">{formatValue(monthTotal, months[0].unit)}</b>
          </summary>
          <ul className="cos-src-nums">
            {months.map((number) => (
              <NumberRow key={`${number.label}-${number.where}`} number={number} />
            ))}
          </ul>
        </details>
      )}
      {file.note && <p className="cos-src-note">{file.note}</p>}
    </article>
  );
}

function TargetGoalHub({
  doc,
  target,
  fnKey,
  weekly,
  onClose,
}: {
  doc: CeoPlanDoc;
  target: CeoTarget;
  fnKey: CeoFunctionKey;
  weekly?: CeoWeeklyDoc | null;
  onClose: () => void;
}) {
  const localize = useLocalize();
  const { company, toast, askAdvisor } = useCeo();
  const patchTarget = useCeoPatchTargetMutation(company.id);
  const patchItem = useCeoPatchItemMutation(company.id);
  const createItem = useCeoCreateItemMutation(company.id);
  const createWeekly = useCeoCreateWeeklyMutation(company.id);

  const rollups = useMemo(
    () => computeTargetRollups(doc.content, weekly?.content),
    [doc.content, weekly?.content],
  );
  const rollup = rollups.find((r) => r.targetId === target.id);
  const hm = healthMeta(rollup?.health ?? 'not_started', localize);

  const [actualInput, setActualInput] = useState(
    target.current != null ? formatValue(target.current, target.unit) : '',
  );
  const [editingDef, setEditingDef] = useState(false);
  const [toInput, setToInput] = useState(formatValue(target.to, target.unit));
  const [budgetInput, setBudgetInput] = useState(formatMoney(target.budget));
  const [ownerInput, setOwnerInput] = useState(target.ownerRole);
  const [addingTask, setAddingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskResult, setTaskResult] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    setActualInput(target.current != null ? formatValue(target.current, target.unit) : '');
    setToInput(formatValue(target.to, target.unit));
    setBudgetInput(formatMoney(target.budget));
    setOwnerInput(target.ownerRole);
    setEditingDef(false);
    setAddingTask(false);
    setError(false);
  }, [target]);

  const applyPresetPct = (pct: number) => {
    const base = target.from ?? 0;
    const interpolated = base + ((target.to - base) * pct) / 100;
    const rounded = Math.round(interpolated * 100) / 100;
    setActualInput(formatValue(rounded, target.unit));
  };

  const saveActual = () => {
    const trimmed = actualInput.trim();
    const parsed = trimmed ? parseInput(trimmed, target.unit) : null;
    if (trimmed && parsed == null) {
      setError(true);
      return;
    }
    const prevCurrent = target.current ?? null;
    setError(false);
    patchTarget.mutate(
      { docId: doc.id, targetId: target.id, patch: { current: parsed } },
      {
        onSuccess: () =>
          toast(localize('com_cos_toast_saved_edit'), {
            detail: target.title,
            undoLabel: localize('com_cos_undo'),
            onUndo: () =>
              patchTarget.mutate({
                docId: doc.id,
                targetId: target.id,
                patch: { current: prevCurrent },
              }),
          }),
        onError: () => setError(true),
      },
    );
  };

  const saveDefinition = () => {
    const nextTo = parseInput(toInput, target.unit);
    const nextBudget = parseInput(budgetInput, 'đ');
    if (nextTo == null || nextBudget == null || nextBudget < 0) {
      setError(true);
      return;
    }
    setError(false);
    patchTarget.mutate(
      {
        docId: doc.id,
        targetId: target.id,
        patch: { to: nextTo, budget: nextBudget, ownerRole: ownerInput },
      },
      {
        onSuccess: () => {
          toast(localize('com_cos_toast_saved_edit'));
          setEditingDef(false);
        },
        onError: () => setError(true),
      },
    );
  };

  const toggleWeeklyStatus = (
    itemId: string,
    prevStatus: CeoWeeklyStatus,
    nextStatus: CeoWeeklyStatus,
    itemTitle: string,
  ) => {
    if (!weekly) {
      return;
    }
    const msgKey =
      nextStatus === 'done' ? 'com_cos_toast_task_done' : 'com_cos_toast_task_reopened';
    patchItem.mutate(
      { docId: weekly.id, itemId, patch: { status: nextStatus } },
      {
        onSuccess: () =>
          toast(localize(msgKey), {
            detail: itemTitle,
            undoLabel: localize('com_cos_undo'),
            onUndo: () =>
              patchItem.mutate({ docId: weekly.id, itemId, patch: { status: prevStatus } }),
          }),
      },
    );
  };

  const submitLinkedTask = () => {
    if (!weekly || !taskTitle.trim() || !taskResult.trim()) {
      return;
    }
    createItem.mutate(
      {
        docId: weekly.id,
        input: {
          function: fnKey,
          targetId: target.id,
          title: taskTitle.trim(),
          expectedResult: taskResult.trim(),
          ownerRole: target.ownerRole,
          hoursLimit: 4,
          moneyLimit: 0,
        },
      },
      {
        onSuccess: () => {
          setTaskTitle('');
          setTaskResult('');
          setAddingTask(false);
          toast(localize('com_cos_toast_saved_edit'));
        },
        onError: () => toast(localize('com_cos_error_generic')),
      },
    );
  };

  const askOnTarget = (promptText: string) => {
    onClose();
    askAdvisor(promptText);
  };

  const linkedItems = rollup?.linkedItems.filter((i) => i.status !== 'skipped') ?? [];

  return (
    <div className="cos-hub-sections">
      <div className="cos-hub-summary">
        <div className="cos-hub-summary-top">
          <b>{target.title}</b>
          <span className="cos-health-pill num" data-tone={hm.tone}>
            {`${hm.label}${rollup && rollup.health !== 'not_started' ? ` · ${rollup.progressPct}%` : ''}`}
          </span>
        </div>
        <div className="cos-hub-meta num">
          <span>{targetRange(target)}</span>
          <span>·</span>
          <span>{roleName(doc.content.roles, target.ownerRole)}</span>
          {target.budget > 0 && (
            <>
              <span>·</span>
              <span>{formatMoney(target.budget)}</span>
            </>
          )}
        </div>
      </div>

      {/* 1. Live KPI Check-in */}
      {doc.status !== 'old' && (
        <section className="cos-hub-card" aria-label={localize('com_cos_hub_kpi_heading')}>
          <div className="cos-hub-card-head">
            <h3>{localize('com_cos_hub_kpi_heading')}</h3>
            {doc.status === 'draft' && (
              <button type="button" className="cos-link" onClick={() => setEditingDef(!editingDef)}>
                <Pencil size={12} aria-hidden="true" />
                {localize('com_cos_edit_numbers')}
              </button>
            )}
          </div>
          <div className="cos-hub-kpi-row">
            <label className="cos-field cos-hub-kpi-field">
              {localize('com_cos_hub_kpi_input', { unit: target.unit })}
              <input
                className="cos-input"
                value={actualInput}
                placeholder={formatValue(target.to, target.unit)}
                onChange={(e) => setActualInput(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="cos-btn cos-btn-sm cos-btn-pri"
              disabled={patchTarget.isLoading}
              onClick={saveActual}
            >
              {localize('com_cos_hub_save_actual')}
            </button>
          </div>
          <div className="cos-hub-presets num">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                className="cos-chip-xs"
                onClick={() => applyPresetPct(pct)}
              >
                {`${pct}%`}
              </button>
            ))}
          </div>

          {editingDef && (
            <div className="cos-edit cos-hub-mt8">
              <label className="cos-field">
                {localize('com_cos_target_to')}
                <input
                  className="cos-input"
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                />
              </label>
              <label className="cos-field">
                {localize('com_cos_target_owner')}
                <select
                  className="cos-select"
                  value={ownerInput}
                  onChange={(e) => setOwnerInput(e.target.value)}
                >
                  {doc.content.roles.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="cos-field cos-field-wide">
                {localize('com_cos_target_budget')}
                <input
                  className="cos-input"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                />
              </label>
              <div className="cos-edit-actions">
                <button
                  type="button"
                  className="cos-btn cos-btn-sm"
                  onClick={() => setEditingDef(false)}
                >
                  {localize('com_cos_cancel')}
                </button>
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-pri"
                  disabled={patchTarget.isLoading}
                  onClick={saveDefinition}
                >
                  {localize('com_cos_save')}
                </button>
              </div>
            </div>
          )}
          {error && (
            <p className="cos-banner cos-banner-error cos-m0" role="alert">
              {localize('com_cos_edit_error')}
            </p>
          )}
        </section>
      )}

      {/* 2. Connected Weekly Tasks */}
      <section className="cos-hub-card" aria-label={localize('com_cos_hub_tasks_heading')}>
        <div className="cos-hub-card-head">
          <h3>{localize('com_cos_hub_tasks_heading')}</h3>
          {weekly && weekly.status !== 'old' && (
            <button type="button" className="cos-link" onClick={() => setAddingTask(!addingTask)}>
              <Plus size={13} aria-hidden="true" />
              {localize('com_cos_week_add_task')}
            </button>
          )}
        </div>
        {linkedItems.length > 0 && (
          <ul className="cos-hub-tasks">
            {linkedItems.map((item) => {
              const isDone = item.status === 'done';
              return (
                <li key={item.id} className="cos-hub-task-row">
                  <button
                    type="button"
                    className="cos-check-btn"
                    data-done={isDone || undefined}
                    aria-pressed={isDone}
                    onClick={() =>
                      toggleWeeklyStatus(
                        item.id,
                        item.status,
                        isDone ? 'accepted' : 'done',
                        item.title,
                      )
                    }
                  >
                    {isDone && <Check size={12} aria-hidden="true" />}
                  </button>
                  <div className="cos-hub-task-copy">
                    <span data-done={isDone || undefined}>{item.title}</span>
                    <small>{roleName(doc.content.roles, item.ownerRole)}</small>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {linkedItems.length === 0 && weekly != null && (
          <p className="cos-muted cos-small cos-m0">{localize('com_cos_weekly_none_fn')}</p>
        )}
        {linkedItems.length === 0 && weekly == null && doc.status === 'locked' && (
          <button
            type="button"
            className="cos-btn cos-btn-sm"
            disabled={createWeekly.isLoading}
            onClick={() => createWeekly.mutate(doc.id)}
          >
            {localize('com_cos_tree_create_week')}
          </button>
        )}
        {linkedItems.length === 0 && weekly == null && doc.status !== 'locked' && (
          <p className="cos-muted cos-small cos-m0">{localize('com_cos_weekly_need_lock')}</p>
        )}

        {addingTask && weekly && (
          <div className="cos-edit cos-hub-mt8">
            <label className="cos-field cos-field-wide">
              {localize('com_cos_task_title')}
              <input
                className="cos-input"
                value={taskTitle}
                placeholder={localize('com_cos_task_title_ph')}
                onChange={(e) => setTaskTitle(e.target.value)}
              />
            </label>
            <label className="cos-field cos-field-wide">
              {localize('com_cos_task_result')}
              <input
                className="cos-input"
                value={taskResult}
                placeholder={localize('com_cos_task_result_ph')}
                onChange={(e) => setTaskResult(e.target.value)}
              />
            </label>
            <div className="cos-edit-actions">
              <button
                type="button"
                className="cos-btn cos-btn-sm"
                onClick={() => setAddingTask(false)}
              >
                {localize('com_cos_cancel')}
              </button>
              <button
                type="button"
                className="cos-btn cos-btn-sm cos-btn-pri"
                disabled={createItem.isLoading || !taskTitle.trim() || !taskResult.trim()}
                onClick={submitLinkedTask}
              >
                {localize('com_cos_save')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Target Evidence & Milestones */}
      <section className="cos-hub-card">
        <div className="cos-hub-card-head">
          <h3>{localize('com_cos_ev_title')}</h3>
          <span className="cos-src" data-source={target.source}>
            {localize(
              target.source === 'owner' && target.sourceNote?.startsWith('Em tính')
                ? 'com_cos_source_computed_owner'
                : SOURCE_LABEL[target.source],
            )}
          </span>
        </div>
        {target.sourceNote && <p className="cos-small cos-m0">{target.sourceNote}</p>}
        {target.milestones.length > 0 && (
          <ul className="cos-hub-milestones num">
            {target.milestones.map((m) => (
              <li key={`${m.month}-${m.text}`}>
                <b>{localize('com_cos_month_n', { n: m.month })}</b>
                <span>{m.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Contextual Catalyst AI */}
      <section className="cos-hub-card" aria-label={localize('com_cos_hub_ai_heading')}>
        <div className="cos-hub-card-head">
          <h3>
            <Sparkles size={13} aria-hidden="true" /> {localize('com_cos_hub_ai_heading')}
          </h3>
        </div>
        <div className="cos-hub-ai-chips">
          <button
            type="button"
            className="cos-hub-ai-chip"
            onClick={() =>
              askOnTarget(localize('com_cos_hub_ai_chip_split', { title: target.title }))
            }
          >
            <span>{localize('com_cos_hub_ai_chip_split', { title: target.title })}</span>
            <span aria-hidden="true">→</span>
          </button>
          <button
            type="button"
            className="cos-hub-ai-chip"
            onClick={() =>
              askOnTarget(localize('com_cos_hub_ai_chip_risk', { title: target.title }))
            }
          >
            <span>{localize('com_cos_hub_ai_chip_risk', { title: target.title })}</span>
            <span aria-hidden="true">→</span>
          </button>
          <button
            type="button"
            className="cos-hub-ai-chip"
            onClick={() =>
              askOnTarget(localize('com_cos_hub_ai_chip_adjust', { title: target.title }))
            }
          >
            <span>{localize('com_cos_hub_ai_chip_adjust', { title: target.title })}</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <div className="cos-hub-ai-ask">
          <input
            className="cos-input"
            value={aiQuestion}
            placeholder={localize('com_cos_hub_ai_ph')}
            onChange={(e) => setAiQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && aiQuestion.trim()) {
                askOnTarget(`Về mục tiêu “${target.title}”: ${aiQuestion.trim()}`);
              }
            }}
          />
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-pri"
            disabled={!aiQuestion.trim()}
            onClick={() => askOnTarget(`Về mục tiêu “${target.title}”: ${aiQuestion.trim()}`)}
          >
            <MessageCircle size={13} aria-hidden="true" />
            {localize('com_cos_hub_ai_send')}
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Right-hand Drawer: serves both as the full 4-section "Vì sao có các số này" Evidence audit
 * AND as Cascade's contextual "Goal Hub" when the owner clicks an Objective or Guardrail row.
 */
export default function Evidence({
  doc,
  metrics,
  weekly,
  selection,
  onOpenPva,
  onClose,
}: {
  doc: CeoPlanDoc;
  metrics: CeoPlanMetrics;
  weekly?: CeoWeeklyDoc | null;
  selection?: GoalHubSelection | null;
  onOpenPva?: () => void;
  onClose: () => void;
}) {
  const localize = useLocalize();
  const phone = usePhone();
  const { company, mode, askAdvisor } = useCeo();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<'item' | 'all'>(selection ? 'item' : 'all');

  useEffect(() => {
    setTab(selection ? 'item' : 'all');
  }, [selection]);

  const plan = doc.content;
  const targets = plan.functions.flatMap((fn) => fn.targets);
  const ownerTargets = targets.filter((target) => target.source === 'owner');
  const estimateTargets = targets.filter((target) => target.source === 'estimate');
  const noBaseline = targets.filter((target) => target.from == null);
  const ownerNotes = plan.assumptions.filter((item) => item.source !== 'estimate');
  const estimateNotes = plan.assumptions.filter((item) => item.source === 'estimate');
  const busiest = [...metrics.roles]
    .filter((role) => role.loadRatio != null)
    .sort((a, b) => (b.loadRatio ?? 0) - (a.loadRatio ?? 0))[0];
  const resolved = resolveCeoCompanyFinancials(company, metrics.totalBudget);
  const fixedText = `${formatMoney(resolved.monthlyFixedCostVnd)}${resolved.fixedCostEstimated ? ` ${localize('com_cos_est_short')}` : ''}`;
  const burnText = `${formatMoney(resolved.totalMonthlySpendVnd)}${resolved.totalSpendEstimated ? ` ${localize('com_cos_est_short')}` : ''}`;
  const payrollText = `${formatMoney(metrics.payrollMonthly)}/tháng${!resolved.hasOwnerRoles ? ` ${localize('com_cos_est_short')}` : ''}`;

  const selectedTargetEntry = useMemo(() => {
    if (selection?.kind !== 'target') {
      return null;
    }
    for (const fn of plan.functions) {
      const found = fn.targets.find((t) => t.id === selection.targetId);
      if (found) {
        return { target: found, fnKey: fn.key };
      }
    }
    return null;
  }, [selection, plan.functions]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  const showItemTab = Boolean(selection) && tab === 'item';

  return (
    <>
      <div className="cos-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="cos-drawer" role="dialog" aria-modal="false" aria-labelledby="cos-ev-title">
        <div className="cos-sheet-grab" aria-hidden="true" />
        <div className="cos-drawer-head">
          {phone && (
            <button
              ref={closeRef}
              type="button"
              className="cos-btn cos-btn-sm cos-btn-ghost"
              onClick={onClose}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              {localize('com_cos_ev_back')}
            </button>
          )}
          <h2 id="cos-ev-title">
            {showItemTab ? localize('com_cos_hub_tab_item') : localize('com_cos_ev_title')}
          </h2>
          {!phone && (
            <button
              ref={closeRef}
              type="button"
              className="cos-icon-btn"
              onClick={onClose}
              aria-label={localize('com_cos_close')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        {selection && (
          <div className="cos-hub-tabs" role="tablist" aria-label={localize('com_cos_ev_title')}>
            <button
              type="button"
              role="tab"
              className="cos-hub-tab"
              aria-selected={tab === 'item'}
              onClick={() => setTab('item')}
            >
              {localize('com_cos_hub_tab_item')}
            </button>
            <button
              type="button"
              role="tab"
              className="cos-hub-tab"
              aria-selected={tab === 'all'}
              onClick={() => setTab('all')}
            >
              {localize('com_cos_hub_tab_all')}
            </button>
          </div>
        )}

        <div className="cos-drawer-body">
          {showItemTab && selectedTargetEntry != null && (
            <TargetGoalHub
              doc={doc}
              target={selectedTargetEntry.target}
              fnKey={selectedTargetEntry.fnKey}
              weekly={weekly}
              onClose={onClose}
            />
          )}
          {showItemTab && selectedTargetEntry == null && selection?.kind === 'guardrail' && (
            <div className="cos-hub-sections">
              <section className="cos-hub-card">
                <h3>{localize('com_cos_ev_formulas')}</h3>
                {selection.key === 'runway' && (
                  <div className="cos-formula">
                    {resolved.runwayMonths == null
                      ? localize('com_cos_ev_f_runway_none')
                      : localize('com_cos_ev_f_runway', {
                          cash: formatMoney(company.cashOnHand),
                          burn: burnText,
                          months: formatNumber(resolved.runwayMonths),
                        })}
                  </div>
                )}
                {(selection.key === 'spend' || selection.key === 'revenue') && (
                  <>
                    <div className="cos-formula">
                      {localize('com_cos_ev_f_burn', {
                        fixed: fixedText,
                        budget: formatMoney(metrics.totalBudget),
                        burn: burnText,
                      })}
                    </div>
                    <div className="cos-formula">
                      {localize('com_cos_ev_f_payroll', {
                        n: metrics.headcount,
                        money: payrollText,
                      })}
                    </div>
                    {onOpenPva && (
                      <button
                        type="button"
                        className="cos-btn cos-btn-sm cos-btn-pri"
                        onClick={() => {
                          onOpenPva();
                          onClose();
                        }}
                      >
                        {localize('com_cos_tab_pva_monthly')}
                      </button>
                    )}
                  </>
                )}
                {selection.key === 'people' && busiest && (
                  <div className="cos-formula">
                    {localize('com_cos_ev_f_load', {
                      name: busiest.name,
                      load: hoursShort(busiest.loadHours),
                      n: busiest.headcount,
                      cap: hoursShort(busiest.capacityHours),
                      pct: Math.round((busiest.loadRatio ?? 0) * 100),
                    })}
                  </div>
                )}
                <p className="cos-muted cos-small cos-m0">{localize('com_cos_ev_formula_note')}</p>
              </section>
            </div>
          )}
          {(!showItemTab || (selectedTargetEntry == null && selection?.kind !== 'guardrail')) && (
            <>
              <p className="cos-muted cos-m0">{localize('com_cos_ev_intro')}</p>

              <section aria-labelledby="cos-ev-1">
                <h3 id="cos-ev-1">
                  <span className="num">1.</span> {localize('com_cos_ev_files')}
                </h3>
                <div className="cos-src-list">
                  {[...doc.sourceFileIds].reverse().map((id) => (
                    <FileSource key={id} fileId={id} />
                  ))}
                  {doc.sourceFileIds.length === 0 && (
                    <p className="cos-muted cos-m0">{localize('com_cos_ev_no_files')}</p>
                  )}
                  <article className="cos-src-card" data-state="owner">
                    <header>
                      <span className="cos-src-badge">{localize('com_cos_ev_badge_owner')}</span>
                      <b>{localize('com_cos_ev_company_info', { name: company.name })}</b>
                    </header>
                    <ul className="cos-src-nums">
                      <li>
                        <span>{localize('com_cos_co_revenue')}</span>
                        <b className="num">
                          {company.revenueLastYear > 0
                            ? formatMoney(company.revenueLastYear)
                            : localize('com_cos_ev_not_entered')}
                        </b>
                      </li>
                      <li>
                        <span>{localize('com_cos_co_cash')}</span>
                        <b className="num">
                          {company.cashOnHand > 0
                            ? formatMoney(company.cashOnHand)
                            : localize('com_cos_ev_not_entered')}
                        </b>
                      </li>
                      <li>
                        <span>{localize('com_cos_co_fixed')}</span>
                        <b className="num">
                          {company.monthlyFixedCost > 0
                            ? formatMoney(company.monthlyFixedCost)
                            : localize('com_cos_ev_not_entered')}
                        </b>
                      </li>
                      <li>
                        <span>{localize('com_cos_co_headcount')}</span>
                        <b className="num">
                          {company.headcount > 0
                            ? company.headcount
                            : localize('com_cos_ev_not_entered')}
                        </b>
                      </li>
                    </ul>
                  </article>
                  {ownerTargets.map((target) => (
                    <article className="cos-src-card" data-state="owner" key={target.id}>
                      <header>
                        <span className="cos-src-badge">
                          {localize(
                            target.sourceNote?.startsWith('Em tính')
                              ? 'com_cos_ev_badge_computed'
                              : 'com_cos_ev_badge_owner',
                          )}
                        </span>
                        <b title={target.title}>{target.title}</b>
                      </header>
                      {target.sourceNote && <p>{target.sourceNote}</p>}
                    </article>
                  ))}
                  {ownerNotes.map((note) => (
                    <article className="cos-src-card" data-state="owner" key={note.text}>
                      <p>{note.text}</p>
                    </article>
                  ))}
                </div>
              </section>

              <section aria-labelledby="cos-ev-2">
                <h3 id="cos-ev-2">
                  <span className="num">2.</span> {localize('com_cos_ev_formulas')}
                </h3>
                <div className="cos-formula">
                  {localize('com_cos_ev_f_budget', { total: formatMoney(metrics.totalBudget) })}
                </div>
                <div className="cos-formula">
                  {localize('com_cos_ev_f_burn', {
                    fixed: fixedText,
                    budget: formatMoney(metrics.totalBudget),
                    burn: burnText,
                  })}
                </div>
                <div className="cos-formula">
                  {resolved.runwayMonths == null
                    ? localize('com_cos_ev_f_runway_none')
                    : localize('com_cos_ev_f_runway', {
                        cash: formatMoney(company.cashOnHand),
                        burn: burnText,
                        months: formatNumber(resolved.runwayMonths),
                      })}
                </div>
                {busiest && (
                  <div className="cos-formula">
                    {localize('com_cos_ev_f_load', {
                      name: busiest.name,
                      load: hoursShort(busiest.loadHours),
                      n: busiest.headcount,
                      cap: hoursShort(busiest.capacityHours),
                      pct: Math.round((busiest.loadRatio ?? 0) * 100),
                    })}
                  </div>
                )}
                <div className="cos-formula">
                  {localize('com_cos_ev_f_payroll', {
                    n: metrics.headcount,
                    money: payrollText,
                  })}
                </div>
                <p className="cos-muted cos-m0 cos-small">{localize('com_cos_ev_formula_note')}</p>
              </section>

              <section aria-labelledby="cos-ev-3">
                <h3 id="cos-ev-3">
                  <span className="num">3.</span> {localize('com_cos_ev_web')}
                </h3>
                <p className="cos-src-empty">
                  <Globe size={15} aria-hidden="true" />
                  {localize('com_cos_ev_web_none')}
                </p>
              </section>

              <section aria-labelledby="cos-ev-4">
                <h3 id="cos-ev-4">
                  <span className="num">4.</span> {localize('com_cos_ev_gaps')}
                </h3>
                {mode === 'demo' && (
                  <div className="cos-gap">{localize('com_cos_ev_gap_demo')}</div>
                )}
                {estimateTargets.map((target) => (
                  <div className="cos-gap" key={target.id}>
                    {localize('com_cos_ev_gap_estimate', { title: target.title })}
                    {target.sourceNote ? ` ${target.sourceNote}` : ''}
                  </div>
                ))}
                {estimateNotes.map((note) => (
                  <div className="cos-gap" key={note.text}>
                    {note.text}
                  </div>
                ))}
                {noBaseline.map((target) => (
                  <div className="cos-gap" key={target.id}>
                    {localize('com_cos_ev_gap_baseline', { title: target.title })}
                  </div>
                ))}
                {metrics.unknownOwners.map((key) => (
                  <div className="cos-gap" key={key}>
                    {localize('com_cos_ev_gap_owner', { role: roleName(plan.roles, key) })}
                  </div>
                ))}
                {mode !== 'demo' &&
                  estimateTargets.length === 0 &&
                  estimateNotes.length === 0 &&
                  noBaseline.length === 0 &&
                  metrics.unknownOwners.length === 0 && (
                    <p className="cos-muted cos-m0">{localize('com_cos_ev_no_gaps')}</p>
                  )}
              </section>
            </>
          )}
        </div>
        <div className="cos-drawer-foot">
          <button type="button" className="cos-btn" onClick={onClose}>
            {localize('com_cos_close')}
          </button>
          <button
            type="button"
            className="cos-btn cos-btn-pri cos-grow"
            onClick={() => {
              onClose();
              askAdvisor(localize('com_cos_ev_add_prefill'));
            }}
          >
            <Paperclip size={16} aria-hidden="true" />
            {localize('com_cos_ev_add')}
          </button>
        </div>
      </aside>
    </>
  );
}
