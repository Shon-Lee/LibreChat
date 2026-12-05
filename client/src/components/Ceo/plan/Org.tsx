import { CEO_HOURS_PER_PERSON_WEEK } from 'librechat-data-provider';
import { AlertTriangle, GitCompareArrows, MessageCircle, Sparkles, Users } from 'lucide-react';
import type { CeoPlanDoc, CeoOverview } from 'librechat-data-provider';
import { Ideas, Overlaps, RoleList, hoursShort, isOverloaded } from './Lean';
import { formatMoney } from '../format';
import { usePlanState } from './state';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

/** View 3 of the plan screen: headcount, two-tone stacked workload matrix, overlap bridges & lean impact. */
export default function OrgView({ doc, overview }: { doc: CeoPlanDoc; overview?: CeoOverview }) {
  const localize = useLocalize();
  const { company, askAdvisor } = useCeo();
  const { metrics } = usePlanState(doc, overview);
  const isOrgEstimated = company.roles.length === 0;
  const roles = doc.content.roles;
  const over = metrics.roles.filter(isOverloaded);
  const busiest = [...metrics.roles].sort((a, b) => (b.loadRatio ?? 0) - (a.loadRatio ?? 0))[0];
  const overPct =
    metrics.roles.length > 0 ? Math.round((over.length / metrics.roles.length) * 100) : 0;
  const weeklyAddedHours = metrics.roles.reduce((sum, role) => sum + role.weeklyHours, 0);

  return (
    <div className="cos-view">
      <div className="cos-view-bar">
        <span className="cos-badge" data-status={doc.status}>
          {localize('com_cos_org_from_plan', { year: doc.content.year, v: doc.version })}
        </span>
        {weeklyAddedHours > 0 && (
          <span className="cos-muted cos-small">
            {localize('com_cos_org_weekly_added', { hours: hoursShort(weeklyAddedHours) })}
          </span>
        )}
        {metrics.appliedLeanCount > 0 && (
          <span className="cos-badge" data-status="locked">
            <Sparkles size={12} aria-hidden="true" />{' '}
            {localize('com_cos_org_applied_n', { n: metrics.appliedLeanCount })}
          </span>
        )}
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

      {isOrgEstimated && (
        <div className="cos-banner" role="note">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{localize('com_cos_org_template_banner')}</span>
        </div>
      )}

      <div className="cos-org-kpis">
        <div className="cos-org-kpi">
          <div className="cos-org-kpi-top">
            <h3>{localize('com_cos_org_k_size')}</h3>
            <Users size={16} aria-hidden="true" />
          </div>
          <b className="num">
            {localize('com_cos_people', { n: metrics.headcount })}
            {isOrgEstimated || company.headcount <= 0 ? ` ${localize('com_cos_est_short')}` : ''}
          </b>
          <span>
            {localize('com_cos_ls_payroll', { money: formatMoney(metrics.payrollMonthly) })}
            {isOrgEstimated ? ` ${localize('com_cos_est_edit_settings')}` : ''}
          </span>
        </div>

        <div className="cos-org-kpi" data-tone={over.length > 0 ? 'red' : undefined}>
          <div className="cos-org-kpi-top">
            <h3>{localize('com_cos_org_k_over')}</h3>
            <AlertTriangle size={16} aria-hidden="true" />
          </div>
          <b className="num">
            {localize('com_cos_ls_over', { n: over.length, total: metrics.roles.length })}
            {isOrgEstimated ? ` ${localize('com_cos_est_template')}` : ''}
          </b>
          <div className="cos-kpi-microbar" aria-hidden="true">
            <i
              data-over={over.length > 0 || undefined}
              style={{
                width: `${Math.max(over.length > 0 ? 18 : 6, overPct)}%`,
              }}
            />
          </div>
          {busiest && (
            <span>
              {localize('com_cos_ls_busiest', {
                name: busiest.name,
                load: hoursShort(busiest.loadHours),
                cap: hoursShort(busiest.capacityHours),
              })}
              {isOrgEstimated ? ` ${localize('com_cos_est_short')}` : ''}
            </span>
          )}
        </div>

        <div
          className="cos-org-kpi"
          data-tone={metrics.overlapHoursPerWeek > 0 ? 'amber' : undefined}
        >
          <div className="cos-org-kpi-top">
            <h3>{localize('com_cos_org_k_overlap')}</h3>
            <GitCompareArrows size={16} aria-hidden="true" />
          </div>
          <b className="num">
            {localize('com_cos_org_overlap_n', { n: metrics.overlaps.length })}
            {isOrgEstimated ? ` ${localize('com_cos_est_short')}` : ''}
          </b>
          <span>
            {localize('com_cos_org_overlap_hours', {
              hours: hoursShort(metrics.overlapHoursPerWeek),
            })}
          </span>
        </div>

        <div className="cos-org-kpi" data-tone="green">
          <div className="cos-org-kpi-top">
            <h3>{localize('com_cos_ls_ideas', { n: metrics.suggestions.length })}</h3>
            <Sparkles size={16} aria-hidden="true" />
          </div>
          <b className="num">
            {metrics.moneySavedPerMonth > 0
              ? localize('com_cos_ls_save_money', {
                  money: formatMoney(metrics.moneySavedPerMonth),
                })
              : localize('com_cos_ls_save_hours', { hours: hoursShort(metrics.hoursSavedPerWeek) })}
            {isOrgEstimated ? ` ${localize('com_cos_est_short')}` : ''}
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
            <Overlaps doc={doc} metrics={metrics} roles={roles} />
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
          <Ideas doc={doc} metrics={metrics} roles={roles} />
        </section>
      </div>
    </div>
  );
}
