import { useRef, useState } from 'react';
import { CEO_FUNCTIONS } from 'librechat-data-provider';
import { ArrowLeft, Check, FileSearch, ListChecks, Lock, Send, UserRound, X } from 'lucide-react';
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
import ExportDialog from './ExportDialog';
import { usePlanState } from './state';
import { useLocalize } from '~/hooks';
import { usePhone } from '../hooks';
import { useCeo } from '../context';
import { WeekLabel } from './Week';
import Evidence from './Evidence';
import Detail from './Detail';

/**
 * "Kế hoạch năm": status bar, then Band 1 (core strategy + lean summary), Band 2 (the five
 * functions) and Band 3 (the selected function's detail beside the lean panel). The same board
 * fills the chat canvas and the plan screen; container queries reflow it to the space it gets.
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
  /** A specific week's tasks (opened from Tủ hồ sơ) instead of the current week. */
  weeklyOverride?: CeoWeeklyDoc;
  initialFn?: CeoFunctionKey;
  onOpenDoc?: (docId: string) => void;
  onClose?: () => void;
  headingLevel?: 2 | 3;
}) {
  const localize = useLocalize();
  const phone = usePhone();
  const { company, toast, mode } = useCeo();
  const lock = useCeoLockDocMutation(company.id);
  const { lockedPlan, weeklyPlan, weekly, metrics, pending, isRevision } = usePlanState(
    doc,
    overview,
    weeklyOverride,
  );
  const [fnKey, setFnKey] = useState<CeoFunctionKey>(initialFn ?? 'sales');
  const [evidence, setEvidence] = useState(false);
  const [exportScope, setExportScope] = useState<string | null>(null);
  const tileRefs = useRef<Partial<Record<CeoFunctionKey, HTMLButtonElement | null>>>({});
  const plan = doc.content;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const fn = plan.functions.find((item) => item.key === fnKey) ?? plan.functions[0];

  const over = metrics.roles.filter(isOverloaded);
  const busiest = [...metrics.roles].sort((a, b) => (b.loadRatio ?? 0) - (a.loadRatio ?? 0))[0];
  const runwayWarn = metrics.runwayMonths != null && metrics.runwayMonths < 6;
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
        {weekly && (
          <span className="cos-badge cos-hide-narrow">
            <WeekLabel weekly={weekly} />
          </span>
        )}
        {/* in demo mode the header already says so; only flag demo docs once AI is connected */}
        {doc.mode === 'demo' && mode !== 'demo' && (
          <span className="cos-badge" data-status="demo">
            {localize('com_cos_demo_doc')}
          </span>
        )}
        <span className="cos-grow" />
        <button type="button" className="cos-btn cos-btn-sm" onClick={() => setEvidence(true)}>
          <FileSearch size={15} aria-hidden="true" />
          {localize('com_cos_ev_open')}
          <span className="cos-count num">{evidenceCount}</span>
        </button>
        <button
          type="button"
          className="cos-btn cos-btn-sm"
          onClick={() => setExportScope('')}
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
        {runwayWarn && (
          <div className="cos-banner cos-banner-error" role="note">
            {localize(doc.status === 'draft' ? 'com_cos_runway_warn' : 'com_cos_runway_watch', {
              months: formatNumber(metrics.runwayMonths ?? 0),
              burn: formatMoney(metrics.monthlyBurn),
            })}
          </div>
        )}

        <div className="cos-band1">
          <section className="cos-core" aria-label={localize('com_cos_core_label')}>
            <div className="cos-core-col" data-tone="amber">
              <h3 className="cos-eyebrow">
                {localize('com_cos_core_bottleneck', { year: plan.year })}
              </h3>
              <p>{plan.bottleneck ?? localize('com_cos_core_bottleneck_none')}</p>
            </div>
            <div className="cos-core-col" data-tone="blue">
              <h3 className="cos-eyebrow">{localize('com_cos_core_direction')}</h3>
              <p>{plan.headline}</p>
            </div>
            <div className="cos-core-col" data-tone="red">
              <h3 className="cos-eyebrow">{localize('com_cos_not_do')}</h3>
              {plan.notDo.length > 0 ? (
                <ul className="cos-notdo">
                  {plan.notDo.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="cos-muted">{localize('com_cos_not_do_none')}</p>
              )}
            </div>
          </section>
          <section className="cos-leansum" aria-label={localize('com_cos_lean_title')}>
            <div>
              <h3 className="cos-eyebrow">{localize('com_cos_ls_size')}</h3>
              <b className="num">{localize('com_cos_people', { n: metrics.headcount })}</b>
              <span>
                {localize('com_cos_ls_payroll', { money: formatMoney(metrics.payrollMonthly) })}
              </span>
            </div>
            <div data-tone={over.length > 0 ? 'red' : undefined}>
              <h3 className="cos-eyebrow">{localize('com_cos_ls_load')}</h3>
              <b className="num">
                {localize('com_cos_ls_over', { n: over.length, total: metrics.roles.length })}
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

        <div className="cos-tiles" role="tablist" aria-label={localize('com_cos_plan_tabs')}>
          {CEO_FUNCTIONS.map((key, i) => {
            const item = plan.functions.find((f) => f.key === key);
            const target = item?.targets[0];
            const owner = target
              ? metrics.roles.find((role) => role.key === target.ownerRole)
              : undefined;
            const overloaded = owner != null && isOverloaded(owner);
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
                onClick={() => setFnKey(key)}
                onKeyDown={onTileKey}
              >
                <span className="cos-tile-head">
                  <b>
                    <span className="cos-tile-n">{i + 1}. </span>
                    {localize(FUNCTION_LABEL[key])}
                  </b>
                  {overloaded && <span className="cos-flag">{localize('com_cos_load_over')}</span>}
                </span>
                {target && (
                  <span className="cos-tile-target">
                    {localize('com_cos_tile_target')}{' '}
                    <b className="num">{formatValue(target.to, target.unit)}</b>
                    <span className="cos-tile-noun">{target.title}</span>
                  </span>
                )}
                <span className="cos-tile-meta">
                  {target && (
                    <span>
                      <UserRound size={13} aria-hidden="true" />
                      {roleName(plan.roles, target.ownerRole)}
                    </span>
                  )}
                  {tasks != null && (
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
              onZalo={setExportScope}
            />
          )}
          <Lean metrics={metrics} roles={plan.roles} />
        </div>
        <p className="cos-muted cos-board-note">{localize('com_cos_versions_note')}</p>
      </div>
      {evidence && <Evidence doc={doc} metrics={metrics} onClose={() => setEvidence(false)} />}
      {exportScope != null && (
        <ExportDialog
          doc={doc}
          weekly={weekly}
          initialScope={exportScope || undefined}
          onClose={() => setExportScope(null)}
        />
      )}
    </div>
  );
}
