import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, GitBranch, MessageCircle } from 'lucide-react';
import type { CeoPlanDoc, CeoFlowsPatch } from 'librechat-data-provider';
import type { VizOperationalFlow, VizDutyConflict, VizIncidentDraft } from '../viz';
import FlowsGovernancePanel from '../archify/FlowsGovernancePanel';
import { useCeoFlowsPatchMutation } from '~/data-provider';
import { formatVnd, RoleSwimlaneFlow } from '../viz';
import { PLAN_PATHS } from '../paths';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

export const FLOW_PARAM = 'flow';

/** Flow gaps that have no approved or in-habit patch yet: the badge count on the sidebar entry. */
export function countOpenGaps(doc?: CeoPlanDoc | null): number {
  const flows = doc?.content.flows ?? [];
  return flows.reduce(
    (sum, flow) =>
      sum +
      flow.gaps.filter(
        (gap) =>
          !flow.patches.some((patch) => patch.gapId === gap.id && patch.status !== 'proposed'),
      ).length,
    0,
  );
}

/** /plan/flows: the current operational flows, their leaks, and the before → after patches. */
export default function FlowsView({ doc }: { doc: CeoPlanDoc }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { company, toast, askAdvisor, theme, setTheme } = useCeo();
  const patchFlows = useCeoFlowsPatchMutation(company.id);
  const [approvedPatch, setApprovedPatch] = useState<string | null>(null);
  const flows = useMemo(() => doc.content.flows ?? [], [doc.content.flows]);
  const wanted = new URLSearchParams(search).get(FLOW_PARAM);
  const flow = flows.find((item) => item.slug === wanted) ?? flows[0];
  const conflicts = useMemo(
    () => (doc.content.dutyConflicts ?? []).filter((item) => item.flowSlug === flow?.slug),
    [doc.content.dutyConflicts, flow?.slug],
  );

  if (!flow) {
    return (
      <div className="cos-view cos-view-flows">
        <section className="cos-card cos-empty-card" data-testid="cos-flows-empty">
          <h2>{localize('com_cos_flows_empty_title')}</h2>
          <p>{localize('com_cos_flows_empty_body')}</p>
          <button
            type="button"
            className="cos-btn cos-btn-pri"
            onClick={() => askAdvisor(localize('com_cos_flows_ask_text'))}
          >
            <MessageCircle size={15} aria-hidden="true" />
            {localize('com_cos_flows_ask')}
          </button>
        </section>
      </div>
    );
  }

  const send = (patch: CeoFlowsPatch, done?: () => void) =>
    patchFlows.mutate(
      { docId: doc.id, patch },
      {
        onSuccess: done,
        onError: () => toast(localize('com_cos_flows_save_failed')),
      },
    );

  const selectFlow = (slug: string) =>
    navigate(`${PLAN_PATHS.flows}?${FLOW_PARAM}=${encodeURIComponent(slug)}`, { replace: true });

  const approve = (patchId: string) =>
    send({ approvePatchId: patchId }, () => {
      setApprovedPatch(patchId);
      toast(localize('com_cos_flows_approved_toast'), {
        detail: localize('com_cos_flows_approved_detail'),
      });
    });

  const addIncident = (draft: VizIncidentDraft) =>
    send({ addIncident: draft }, () => toast(localize('com_cos_flows_incident_saved')));

  const vizFlow: VizOperationalFlow = flow;
  const vizConflicts: VizDutyConflict[] = conflicts;
  const openGaps = flow.gaps.length;
  const recorded = [...flow.incidents].reverse();

  return (
    <div className="cos-view cos-view-flows" data-testid="cos-flows">
      <div className="cos-flows-pills" role="tablist" aria-label={localize('com_cos_flows_pick')}>
        {flows.map((item) => (
          <button
            key={item.slug}
            type="button"
            role="tab"
            className="cos-flow-pill"
            aria-selected={item.slug === flow.slug}
            data-active={item.slug === flow.slug || undefined}
            onClick={() => selectFlow(item.slug)}
          >
            <GitBranch size={14} aria-hidden="true" />
            {item.title}
            <span className="num">{item.gaps.length}</span>
          </button>
        ))}
      </div>

      <p className="cos-muted cos-small">
        {flow.summary} · {localize('com_cos_flows_gaps_n', { n: openGaps })}
      </p>

      <RoleSwimlaneFlow
        key={flow.slug}
        flow={vizFlow}
        conflicts={vizConflicts}
        onApprovePatch={approve}
        onAdvanceHabit={(patchId) => send({ advanceHabitPatchId: patchId })}
        onAddIncident={addIncident}
        theme={theme}
        onThemeChange={setTheme}
      />

      <FlowsGovernancePanel key={`gov-${flow.slug}`} doc={doc} flow={vizFlow} />

      {approvedPatch && (
        <div className="cos-banner" role="status" data-testid="cos-flows-approved">
          <span>{localize('com_cos_flows_approved_toast')}</span>
          <a
            href={PLAN_PATHS.week}
            onClick={(event) => {
              event.preventDefault();
              navigate(PLAN_PATHS.week);
            }}
          >
            {localize('com_cos_flows_open_week')} <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
      )}

      {recorded.length > 0 && (
        <section className="cos-card" aria-labelledby="cos-flows-incidents">
          <header className="cos-block-head">
            <h3 id="cos-flows-incidents">
              {localize('com_cos_flows_incidents', { n: recorded.length })}
            </h3>
          </header>
          <ul className="cos-flows-incidents">
            {recorded.map((incident) => (
              <li key={incident.id}>
                <span className="num">
                  {localize('com_cos_flows_step_n', { n: incident.stepOrder })}
                </span>
                <span>{incident.note}</span>
                {incident.amountVnd > 0 && <b className="num">{formatVnd(incident.amountVnd)}</b>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
