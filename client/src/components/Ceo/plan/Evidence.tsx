import { useEffect, useRef } from 'react';
import { ArrowLeft, Globe, Paperclip, X } from 'lucide-react';
import { resolveCeoCompanyFinancials } from 'librechat-data-provider';
import type { CeoPlanDoc, CeoFileNumber, CeoPlanMetrics } from 'librechat-data-provider';
import { formatDate, formatMoney, formatNumber, formatValue, roleName } from '../format';
import { useCeoFileQuery } from '~/data-provider';
import { extLabel } from '../chat/FilePill';
import { useLocalize } from '~/hooks';
import { usePhone } from '../hooks';
import { useCeo } from '../context';
import { hoursShort } from './Lean';

const MONTH_LABEL = /^tháng\s*\d+/i;
/** "Doanh thu (triệu đồng)" repeats the unit the value already carries. */
const UNIT_SUFFIX = /\s*\((triệu|tỷ|nghìn)[^)]*\)/i;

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

/** "Xem căn cứ": the files and owner statements used, the formulas computed in code, outside
 * sources, and what is still estimated or missing. */
export default function Evidence({
  doc,
  metrics,
  onClose,
}: {
  doc: CeoPlanDoc;
  metrics: CeoPlanMetrics;
  onClose: () => void;
}) {
  const localize = useLocalize();
  const phone = usePhone();
  const { company, mode, askAdvisor } = useCeo();
  const closeRef = useRef<HTMLButtonElement>(null);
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

  return (
    <aside className="cos-drawer" role="dialog" aria-modal="false" aria-labelledby="cos-ev-title">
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
        <h2 id="cos-ev-title">{localize('com_cos_ev_title')}</h2>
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
      <div className="cos-drawer-body">
        <p className="cos-muted cos-m0">{localize('com_cos_ev_intro')}</p>

        <section aria-labelledby="cos-ev-1">
          <h3 id="cos-ev-1">
            <span className="num">1.</span> {localize('com_cos_ev_files')}
          </h3>
          <div className="cos-src-list">
            {/* revisions append the newest files last; show the latest evidence first */}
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
                    {company.headcount > 0 ? company.headcount : localize('com_cos_ev_not_entered')}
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
          {mode === 'demo' && <div className="cos-gap">{localize('com_cos_ev_gap_demo')}</div>}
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
      </div>
      <div className="cos-drawer-foot">
        <button
          type="button"
          className="cos-btn"
          style={{ width: '100%' }}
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
  );
}
