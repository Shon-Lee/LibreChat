import { MessageCircle } from 'lucide-react';
import { CEO_HOURS_PER_PERSON_WEEK } from 'librechat-data-provider';
import type { CeoPlanDoc, CeoOverview } from 'librechat-data-provider';
import { Ideas, Overlaps, RoleList, hoursShort, isOverloaded } from './Lean';
import { formatMoney } from '../format';
import { usePlanState } from './state';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

/** View 3 of the plan screen: headcount, workload per role, overlaps and the lean moves. */
export default function OrgView({ doc, overview }: { doc: CeoPlanDoc; overview?: CeoOverview }) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  const { metrics } = usePlanState(doc, overview);
  const roles = doc.content.roles;
  const over = metrics.roles.filter(isOverloaded);
  const busiest = [...metrics.roles].sort((a, b) => (b.loadRatio ?? 0) - (a.loadRatio ?? 0))[0];

  return (
    <div className="cos-view">
      <div className="cos-view-bar">
        <span className="cos-badge" data-status={doc.status}>
          {localize('com_cos_org_from_plan', { year: doc.content.year, v: doc.version })}
        </span>
        <span className="cos-grow" />
        <button
          type="button"
          className="cos-btn cos-btn-sm"
          onClick={() => askAdvisor(localize('com_cos_ask_org_text'))}
        >
          <MessageCircle size={15} aria-hidden="true" />
          {localize('com_cos_org_ask')}
        </button>
      </div>
      <div className="cos-org-kpis">
        <div className="cos-org-kpi">
          <h3>{localize('com_cos_org_k_size')}</h3>
          <b className="num">{localize('com_cos_people', { n: metrics.headcount })}</b>
          <span>
            {localize('com_cos_ls_payroll', { money: formatMoney(metrics.payrollMonthly) })}
          </span>
        </div>
        <div className="cos-org-kpi" data-tone={over.length > 0 ? 'red' : undefined}>
          <h3>{localize('com_cos_org_k_over')}</h3>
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
        <div className="cos-org-kpi" data-tone={metrics.overlaps.length > 0 ? 'amber' : undefined}>
          <h3>{localize('com_cos_org_k_overlap')}</h3>
          <b className="num">{localize('com_cos_org_overlap_n', { n: metrics.overlaps.length })}</b>
          <span>
            {localize('com_cos_org_overlap_hours', {
              hours: hoursShort(metrics.overlapHoursPerWeek),
            })}
          </span>
        </div>
        <div className="cos-org-kpi" data-tone="green">
          <h3>{localize('com_cos_ls_ideas', { n: metrics.suggestions.length })}</h3>
          <b className="num">
            {metrics.moneySavedPerMonth > 0
              ? localize('com_cos_ls_save_money', {
                  money: formatMoney(metrics.moneySavedPerMonth),
                })
              : localize('com_cos_ls_save_hours', { hours: hoursShort(metrics.hoursSavedPerWeek) })}
          </b>
          <span>
            {metrics.moneySavedPerMonth > 0 && metrics.hoursSavedPerWeek > 0
              ? localize('com_cos_ls_and_hours', { hours: hoursShort(metrics.hoursSavedPerWeek) })
              : localize('com_cos_ls_if_applied')}
          </span>
        </div>
      </div>
      <div className="cos-org-cols">
        <div className="cos-org-left">
          <section className="cos-card" aria-labelledby="cos-org-roles">
            <header className="cos-block-head">
              <h3 id="cos-org-roles">{localize('com_cos_org_roles')}</h3>
              <span className="cos-muted">
                {localize('com_cos_lean_cap', { hours: CEO_HOURS_PER_PERSON_WEEK })}
              </span>
            </header>
            <RoleList metrics={metrics} wide />
          </section>
          <section className="cos-card cos-card-amber" aria-labelledby="cos-org-overlaps">
            <header className="cos-block-head">
              <h3 id="cos-org-overlaps">
                {localize('com_cos_org_overlaps', { n: metrics.overlaps.length })}
              </h3>
              {metrics.overlapHoursPerWeek > 0 && (
                <b className="num">
                  {localize('com_cos_org_lost', { hours: hoursShort(metrics.overlapHoursPerWeek) })}
                </b>
              )}
            </header>
            <Overlaps metrics={metrics} roles={roles} />
          </section>
        </div>
        <section className="cos-card" aria-labelledby="cos-org-ideas">
          <header className="cos-block-head">
            <h3 id="cos-org-ideas">
              {localize('com_cos_lean_ideas', { n: metrics.suggestions.length })}
            </h3>
            <span className="cos-badge" data-status="draft">
              {localize('com_cos_org_owner_decides')}
            </span>
          </header>
          <Ideas metrics={metrics} roles={roles} />
        </section>
      </div>
    </div>
  );
}
