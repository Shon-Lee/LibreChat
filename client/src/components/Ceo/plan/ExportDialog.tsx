import { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { createPortal } from 'react-dom';
import { CEO_FUNCTIONS } from 'librechat-data-provider';
import { Copy, Download, Printer, X } from 'lucide-react';
import type { CeoPlanDoc, CeoWeeklyDoc, CeoTarget, CeoFunctionKey } from 'librechat-data-provider';
import { FUNCTION_LABEL, formatDate, formatMoney, roleName, targetRange } from '../format';
import { useCeoFileQuery } from '~/data-provider';
import { CEO_PRODUCT_NAME } from '../paths';
import { weekDeadline } from './Tasks';
import { useLocalize } from '~/hooks';
import { weekParts } from './state';
import { hoursShort } from './Lean';
import { useCeo } from '../context';

interface Line {
  fn: CeoFunctionKey;
  target: CeoTarget;
}

const ALL = '__all__';

function SourceName({ fileId }: { fileId: string }) {
  const { company } = useCeo();
  const { data } = useCeoFileQuery(company.id, fileId);
  if (!data) {
    return null;
  }
  return (
    <li>
      {data.name}: {formatDate(data.uploadedAt)}
    </li>
  );
}

export default function ExportDialog({
  doc,
  weekly,
  mode = 'plan',
  initialScope,
  onClose,
}: {
  doc: CeoPlanDoc;
  weekly: CeoWeeklyDoc | null;
  /** 'weekly' shows this week's task list as the primary document (P1-1). */
  mode?: 'plan' | 'weekly';
  /** A role key: open the dialog on just that person's part. */
  initialScope?: string;
  onClose: () => void;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const [scope, setScope] = useState<string>(
    initialScope && doc.content.roles.some((role) => role.key === initialScope)
      ? initialScope
      : ALL,
  );
  const [busy, setBusy] = useState(false);
  const [exportProblem, setExportProblem] = useState<'copy' | 'image' | null>(null);
  const plan = doc.content;
  const isWeeklyMode = mode === 'weekly' && weekly != null;
  const isDraft = isWeeklyMode ? weekly.status !== 'locked' : doc.status !== 'locked';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const lines: Line[] = useMemo(() => {
    const all = CEO_FUNCTIONS.flatMap((fn) =>
      (plan.functions.find((item) => item.key === fn)?.targets ?? []).map((target) => ({
        fn,
        target,
      })),
    );
    return scope === ALL ? all : all.filter((line) => line.target.ownerRole === scope);
  }, [plan.functions, scope]);

  const allWeekTasks = useMemo(() => {
    if (!weekly || weekly.content.planId !== doc.id) {
      return [];
    }
    return weekly.content.items.filter((item) => item.status !== 'skipped');
  }, [weekly, doc.id]);

  const tasks = useMemo(
    () => (scope === ALL ? allWeekTasks : allWeekTasks.filter((item) => item.ownerRole === scope)),
    [allWeekTasks, scope],
  );

  const weekRange = weekly ? weekParts(weekly.content.weekOf) : { from: '', to: '' };
  const dueFriday = weekly ? weekDeadline(weekly.content.weekOf) : '';

  const dialogTitle = isWeeklyMode
    ? localize('com_cos_export_week_title', weekRange)
    : localize('com_cos_export_title');

  let heading = '';
  if (isWeeklyMode) {
    heading =
      scope === ALL
        ? localize('com_cos_export_week_card_all', weekRange)
        : localize('com_cos_export_week_card_role', {
            role: roleName(plan.roles, scope),
            ...weekRange,
          });
  } else {
    heading =
      scope === ALL
        ? localize('com_cos_export_card_title', { year: plan.year })
        : localize('com_cos_export_card_role', {
            role: roleName(plan.roles, scope),
            year: plan.year,
          });
  }

  let statusLine = '';
  if (isWeeklyMode && weekly) {
    statusLine =
      weekly.status === 'locked'
        ? localize('com_cos_locked_on', { date: formatDate(weekly.lockedAt) })
        : localize('com_cos_export_week_draft');
  } else {
    statusLine = isDraft
      ? localize('com_cos_export_draft_line', { v: doc.version })
      : localize('com_cos_locked_on', { date: formatDate(doc.lockedAt) });
  }

  const cardLines = lines.slice(0, 6);
  const cardTasks = tasks.slice(0, 6);

  const zaloText = useMemo(() => {
    if (isWeeklyMode) {
      const out = [
        `${company.name}: ${heading}`,
        localize('com_cos_task_due_friday', { date: dueFriday }),
        '',
      ];
      for (const item of tasks) {
        const who = scope === ALL ? ` — ${roleName(plan.roles, item.ownerRole)}` : '';
        const cap =
          item.moneyLimit > 0
            ? `, ${localize('com_cos_task_money_max', { money: formatMoney(item.moneyLimit) })}`
            : '';
        out.push(
          `- ${item.title}${who} (${localize('com_cos_task_hours_week', { hours: hoursShort(item.hoursLimit) })}${cap})`,
          `  ${localize('com_cos_task_result_short')} ${item.expectedResult}`,
        );
      }
      return out.join('\n');
    }

    const out = [`${company.name}: ${heading}`, statusLine, ''];
    if (scope === ALL) {
      out.push(plan.headline, '');
    }
    for (const line of lines) {
      out.push(
        `- ${localize(FUNCTION_LABEL[line.fn])}: ${line.target.title} (${targetRange(line.target)}), ${roleName(plan.roles, line.target.ownerRole)}`,
      );
    }
    if (tasks.length > 0) {
      out.push('', localize('com_cos_export_week_tasks'));
      for (const item of tasks) {
        out.push(`- ${item.title}: ${roleName(plan.roles, item.ownerRole)}`);
      }
    }
    return out.join('\n');
  }, [
    isWeeklyMode,
    company.name,
    heading,
    dueFriday,
    statusLine,
    scope,
    plan.headline,
    plan.roles,
    lines,
    tasks,
    localize,
  ]);

  /** Closing the native dialog fires `close`, which unmounts it through `onClose` exactly once. */
  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
      return;
    }
    onClose();
  };

  const copy = async () => {
    setExportProblem(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(zaloText);
      toast(localize('com_cos_export_copied'));
    } catch {
      setExportProblem('copy');
      requestAnimationFrame(() => {
        fallbackRef.current?.scrollIntoView({ block: 'nearest' });
        fallbackRef.current?.select();
      });
    }
  };

  const download = async () => {
    if (!cardRef.current) {
      return;
    }
    setExportProblem(null);
    setBusy(true);
    try {
      const url = await toPng(cardRef.current, {
        width: 360,
        height: 640,
        pixelRatio: 3,
        style: { transform: 'none' },
      });
      const link = document.createElement('a');
      link.href = url;
      const prefix = isWeeklyMode && weekly ? `viec-tuan-${weekly.content.weekOf}` : `${plan.year}`;
      link.download = `${company.name}-${prefix}${scope === ALL ? '' : `-${scope}`}.png`;
      link.click();
      toast(localize('com_cos_export_downloaded'));
    } catch {
      setExportProblem('image');
    } finally {
      setBusy(false);
    }
  };

  const isEmptySelection = isWeeklyMode ? tasks.length === 0 : lines.length === 0;

  return (
    <dialog
      ref={dialogRef}
      className="cos-dialog"
      aria-labelledby="cos-export-title"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
    >
      <div className="cos-dialog-head">
        <h2 id="cos-export-title">{dialogTitle}</h2>
        <button
          type="button"
          className="cos-icon-btn"
          onClick={close}
          aria-label={localize('com_cos_close')}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="cos-dialog-body">
        {isDraft && (
          <div className="cos-banner">
            {localize(
              isWeeklyMode ? 'com_cos_export_week_draft_warn' : 'com_cos_export_draft_warn',
            )}
          </div>
        )}
        {exportProblem && (
          <div className="cos-banner cos-banner-error" role="alert">
            {localize(
              exportProblem === 'copy'
                ? 'com_cos_export_copy_failed'
                : 'com_cos_export_image_failed',
            )}
          </div>
        )}
        <div className="cos-export">
          <div
            className="cos-card916-wrap"
            aria-label={localize('com_cos_export_preview')}
            role="img"
          >
            <div className="cos-card916" ref={cardRef}>
              <header>
                <small>{company.name}</small>
                <h3>{heading}</h3>
              </header>
              {isWeeklyMode ? (
                <>
                  <p className="cos-card916-lead">
                    {localize('com_cos_export_week_lead', {
                      n: tasks.length,
                      date: dueFriday,
                    })}
                  </p>
                  <ul>
                    {cardTasks.map((item) => (
                      <li key={item.id}>
                        <b>{item.title}</b>
                        <span>
                          {localize('com_cos_task_result_short')} {item.expectedResult}
                        </span>
                        <span className="cos-card916-owner">
                          {scope === ALL ? `${roleName(plan.roles, item.ownerRole)} · ` : ''}
                          {localize('com_cos_task_hours_week', {
                            hours: hoursShort(item.hoursLimit),
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {tasks.length > cardTasks.length && (
                    <small className="cos-card916-more">
                      {localize('com_cos_export_more', { n: tasks.length - cardTasks.length })}
                    </small>
                  )}
                </>
              ) : (
                <>
                  {scope === ALL && <p className="cos-card916-lead">{plan.headline}</p>}
                  <ul>
                    {cardLines.map((line) => (
                      <li key={line.target.id}>
                        <b>{line.target.title}</b>
                        <span className="num">{targetRange(line.target)}</span>
                        {scope === ALL && (
                          <span className="cos-card916-owner">
                            {roleName(plan.roles, line.target.ownerRole)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {lines.length > cardLines.length && (
                    <small className="cos-card916-more">
                      {localize('com_cos_export_more', { n: lines.length - cardLines.length })}
                    </small>
                  )}
                </>
              )}
              <footer>{statusLine}</footer>
            </div>
          </div>
          <div className="cos-export-side">
            <label className="cos-field">
              {localize(isWeeklyMode ? 'com_cos_export_week_who' : 'com_cos_export_scope')}
              <select
                className="cos-select"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
              >
                <option value={ALL}>
                  {isWeeklyMode
                    ? localize('com_cos_export_week_opt_all', { n: allWeekTasks.length })
                    : localize('com_cos_export_scope_all')}
                </option>
                {plan.roles.map((role) => {
                  const roleTaskCount = allWeekTasks.filter((t) => t.ownerRole === role.key).length;
                  if (isWeeklyMode && roleTaskCount === 0 && scope !== role.key) {
                    return null;
                  }
                  return (
                    <option key={role.key} value={role.key}>
                      {isWeeklyMode
                        ? localize('com_cos_export_week_opt_role', {
                            role: role.name,
                            n: roleTaskCount,
                          })
                        : localize('com_cos_export_scope_role', { role: role.name })}
                    </option>
                  );
                })}
              </select>
            </label>
            <p className="cos-muted cos-m0 cos-small">{localize('com_cos_export_hint')}</p>
            {isEmptySelection && (
              <p className="cos-muted cos-m0">{localize('com_cos_export_empty_role')}</p>
            )}
            {exportProblem === 'copy' && (
              <label className="cos-field">
                {localize('com_cos_export_manual_label')}
                <textarea
                  ref={fallbackRef}
                  className="cos-input"
                  rows={5}
                  readOnly
                  value={zaloText}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
            )}
          </div>
        </div>
      </div>
      <div className="cos-dialog-foot">
        <button type="button" className="cos-btn" onClick={close}>
          {localize('com_cos_close')}
        </button>
        <span className="cos-grow" />
        <button type="button" className="cos-btn" onClick={() => window.print()}>
          <Printer size={16} aria-hidden="true" />
          {localize('com_cos_export_print')}
        </button>
        <button type="button" className="cos-btn" onClick={download} disabled={busy}>
          <Download size={16} aria-hidden="true" />
          {localize('com_cos_export_image')}
        </button>
        <button type="button" className="cos-btn cos-btn-pri" onClick={copy}>
          <Copy size={16} aria-hidden="true" />
          {localize('com_cos_export_copy')}
        </button>
      </div>
      {createPortal(
        <div className="cos-print">
          <h1>
            {company.name}: {heading}
          </h1>
          <p>{statusLine}</p>
          {!isWeeklyMode && scope === ALL && <p className="cos-print-lead">{plan.headline}</p>}
          {!isWeeklyMode &&
            CEO_FUNCTIONS.map((fn) => {
              const items = lines.filter((line) => line.fn === fn);
              if (items.length === 0) {
                return null;
              }
              return (
                <section key={fn}>
                  <h2>{localize(FUNCTION_LABEL[fn])}</h2>
                  <ul>
                    {items.map(({ target }) => (
                      <li key={target.id}>
                        {target.title}: {targetRange(target)};{' '}
                        {roleName(plan.roles, target.ownerRole)};{' '}
                        {localize('com_cos_target_budget')} {formatMoney(target.budget)}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          {(isWeeklyMode || tasks.length > 0) && (
            <section>
              <h2>{localize('com_cos_export_week_tasks')}</h2>
              <ul>
                {tasks.map((item) => (
                  <li key={item.id}>
                    {item.title}: {roleName(plan.roles, item.ownerRole)} —{' '}
                    {localize('com_cos_task_result_short')} {item.expectedResult}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!isWeeklyMode && doc.sourceFileIds.length > 0 && (
            <section className="cos-print-foot">
              <h2>{localize('com_cos_export_sources')}</h2>
              <ul>
                {doc.sourceFileIds.map((id) => (
                  <SourceName key={id} fileId={id} />
                ))}
              </ul>
            </section>
          )}
          <p className="cos-print-foot">
            {localize('com_cos_export_print_foot', {
              brand: CEO_PRODUCT_NAME,
              date: formatDate(new Date().toISOString()),
            })}
          </p>
        </div>,
        document.body,
      )}
    </dialog>
  );
}
