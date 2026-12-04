import { useState } from 'react';
import { CEO_LOAD_NEAR, CEO_HOURS_PER_PERSON_WEEK } from 'librechat-data-provider';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  MessageCircle,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import type {
  CeoPlanDoc,
  CeoRoleLoad,
  CeoPlanMetrics,
  CeoLeanSuggestion,
} from 'librechat-data-provider';
import { FUNCTION_LABEL, formatMoney, formatNumber, roleName } from '../format';
import { useCeoPatchLeanMutation } from '~/data-provider';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import { cn } from '~/utils';

export type LoadBand = 'over' | 'near' | 'ok' | 'vacant';
type Roles = { key: string; name: string }[];

/** Neutral up to 80% of capacity, amber to 100%, red above (and a role with work but no people). */
export function loadBand(role: CeoRoleLoad): LoadBand {
  if (role.loadRatio == null) {
    return role.loadHours > 0 ? 'vacant' : 'ok';
  }
  if (role.loadRatio > 1) {
    return 'over';
  }
  return role.loadRatio > CEO_LOAD_NEAR ? 'near' : 'ok';
}

export function isOverloaded(role: CeoRoleLoad): boolean {
  const band = loadBand(role);
  return band === 'over' || band === 'vacant';
}

const BAND_KEY = {
  over: 'com_cos_load_over',
  near: 'com_cos_load_near',
  ok: 'com_cos_load_ok',
  vacant: 'com_cos_load_vacant',
} as const;

const KIND_KEY = {
  merge: 'com_cos_lean_merge',
  automate: 'com_cos_lean_automate',
  no_hire: 'com_cos_lean_no_hire',
} as const;

export function hoursShort(value: number): string {
  return `${formatNumber(value)} giờ`;
}

function RoleRow({ role, wide }: { role: CeoRoleLoad; wide: boolean }) {
  const localize = useLocalize();
  const [open, setOpen] = useState(false);
  const band = loadBand(role);
  const vacantPct = role.loadHours > 0 ? 100 : 0;
  const pct = role.loadRatio == null ? vacantPct : Math.round(role.loadRatio * 100);
  const fns = role.functions.map((fn) => localize(FUNCTION_LABEL[fn])).join(', ');
  const each = role.headcount > 1;
  const half = (value: number) => Math.round(value * 2) / 2;
  const load = each ? half(role.loadHours / role.headcount) : role.loadHours;
  const cap = each ? half(role.capacityHours / role.headcount) : role.capacityHours;

  const scaleDenom = Math.max(role.capacityHours * 1.5, role.loadHours, 1);
  const routineWidth = Math.min(100, Math.round((role.routineHours / scaleDenom) * 100));
  const taskWidth = Math.min(100 - routineWidth, Math.round((role.weeklyHours / scaleDenom) * 100));
  const hasRoutines = role.routines && role.routines.length > 0;

  return (
    <li className="cos-load" data-band={band}>
      <div className="cos-load-who">
        <div className="cos-load-name">
          <b>{role.name}</b>
          <span className="cos-load-band">{localize(BAND_KEY[band])}</span>
          {hasRoutines && wide && (
            <button
              type="button"
              className="cos-load-expand"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              aria-label={role.name}
            >
              <ChevronDown
                size={13}
                aria-hidden="true"
                className="cos-load-chev"
                data-open={open || undefined}
              />
            </button>
          )}
        </div>
        <span>
          {wide
            ? localize('com_cos_people', { n: role.headcount })
            : fns || localize('com_cos_load_no_fn')}
        </span>
      </div>
      {wide && <span className="cos-load-fns">{fns || localize('com_cos_load_no_fn')}</span>}

      {/* Two-Tone Stacked Capacity Meter: Routine (Slate) + Weekly Tasks (Maritime/Red) */}
      <div
        className="cos-load-track cos-load-stacked"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={150}
        aria-valuenow={Math.min(pct, 150)}
        aria-label={localize('com_cos_load_aria', { name: role.name, pct })}
      >
        <i className="cos-load-seg-routine" style={{ width: `${routineWidth}%` }} />
        <i className="cos-load-seg-task" style={{ width: `${taskWidth}%` }} />
        <s aria-hidden="true" title={`100% (${hoursShort(cap)})`} />
      </div>

      <span className="cos-load-num">
        <b className="num">
          {hoursShort(load)} / {hoursShort(cap)}
        </b>
        {each && <small>{localize('com_cos_load_each')}</small>}
        {!each && wide && (
          <small className="num">
            {hoursShort(role.routineHours)} + {hoursShort(role.weeklyHours)}
          </small>
        )}
      </span>

      {open && hasRoutines && (
        <div className="cos-load-ledger">
          {role.routines.map((rt) => (
            <span key={`${rt.function}-${rt.title}`} className="cos-routine-chip">
              <i>{localize(FUNCTION_LABEL[rt.function])}:</i> {rt.title}{' '}
              <b className="num">{hoursShort(rt.hoursPerWeek)}</b>
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

export function RoleList({ metrics, wide = false }: { metrics: CeoPlanMetrics; wide?: boolean }) {
  const localize = useLocalize();
  const sorted = [...metrics.roles].sort((a, b) => (b.loadRatio ?? 9) - (a.loadRatio ?? 9));
  const healthy = wide ? sorted.filter((role) => loadBand(role) === 'ok') : [];
  const shown = healthy.length > 1 ? sorted.filter((role) => loadBand(role) !== 'ok') : sorted;
  return (
    <>
      {wide && (
        <div className="cos-load-legend" aria-hidden="true">
          <span>
            <i className="cos-lgd-routine" /> {localize('com_cos_load_routine')}
          </span>
          <span>
            <i className="cos-lgd-task" /> {localize('com_cos_load_weekly')}
          </span>
          <span>
            <i className="cos-lgd-cap" />{' '}
            {localize('com_cos_lean_cap', { hours: CEO_HOURS_PER_PERSON_WEEK })}
          </span>
        </div>
      )}
      <ul className={cn('cos-loads', wide && 'cos-loads-wide')}>
        {shown.map((role) => (
          <RoleRow key={role.key} role={role} wide={wide} />
        ))}
      </ul>
      {healthy.length > 1 && (
        <details className="cos-loads-ok">
          <summary>{localize('com_cos_load_ok_n', { n: healthy.length })}</summary>
          <ul className="cos-loads cos-loads-wide">
            {healthy.map((role) => (
              <RoleRow key={role.key} role={role} wide={wide} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function Overlaps({
  doc,
  metrics,
  roles,
}: {
  doc?: CeoPlanDoc;
  metrics: CeoPlanMetrics;
  roles: Roles;
}) {
  const localize = useLocalize();
  const { company, askAdvisor, toast } = useCeo();
  const patchLean = useCeoPatchLeanMutation(company.id);

  if (metrics.overlaps.length === 0) {
    return <p className="cos-muted cos-m0">{localize('com_cos_lean_no_overlaps')}</p>;
  }
  return (
    <ol className="cos-overlaps">
      {metrics.overlaps.map((overlap) => {
        const names = overlap.roleKeys.map((key) => roleName(roles, key));
        const leftRole = names[0] ?? '—';
        const rightRole = names.slice(1).join(', ') || names[0] || '—';
        return (
          <li
            className="cos-overlap cos-overlap-bridge"
            data-resolved={overlap.resolved || undefined}
            key={overlap.key}
          >
            <div className="cos-bridge-diagram">
              <span className="cos-bridge-node">{leftRole}</span>
              <span className="cos-bridge-link">
                <ArrowLeftRight size={13} aria-hidden="true" />
                <b className="num">
                  {localize('com_cos_per_week_neg', {
                    val: hoursShort(overlap.wastedHoursPerWeek),
                  })}
                </b>
              </span>
              <span className="cos-bridge-node">{rightRole}</span>
            </div>
            <div className="cos-bridge-body">
              <div className="cos-bridge-copy">
                <b>{overlap.title}</b>
                <small>{localize(FUNCTION_LABEL[overlap.function])}</small>
              </div>
              <div className="cos-bridge-acts">
                {doc && (
                  <button
                    type="button"
                    className={cn(
                      'cos-btn cos-btn-xs',
                      overlap.resolved ? 'cos-btn-ghost' : 'cos-btn-soft',
                    )}
                    disabled={patchLean.isLoading}
                    onClick={() =>
                      patchLean.mutate(
                        { docId: doc.id, patch: { toggleOverlapKey: overlap.key } },
                        { onSuccess: () => toast(localize('com_cos_toast_lean_updated')) },
                      )
                    }
                  >
                    {overlap.resolved ? (
                      <>
                        <Check size={13} aria-hidden="true" /> {localize('com_cos_lean_resolved')}
                      </>
                    ) : (
                      <>
                        <Zap size={13} aria-hidden="true" /> {localize('com_cos_lean_resolve_now')}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="cos-link"
                  onClick={() =>
                    askAdvisor(
                      localize('com_cos_lean_overlap_prefill', {
                        title: overlap.title,
                        roles: names.join(', '),
                      }),
                    )
                  }
                >
                  {localize('com_cos_lean_overlap_fix')}
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Idea({
  doc,
  idea,
  roles,
  onSkip,
}: {
  doc?: CeoPlanDoc;
  idea: CeoLeanSuggestion;
  roles: Roles;
  onSkip: () => void;
}) {
  const localize = useLocalize();
  const { company, askAdvisor, toast } = useCeo();
  const patchLean = useCeoPatchLeanMutation(company.id);
  const applied = idea.state === 'applied';

  const toggleApply = () => {
    if (!doc) {
      askAdvisor(localize('com_cos_lean_apply_prefill', { title: idea.title }));
      return;
    }
    patchLean.mutate(
      {
        docId: doc.id,
        patch: {
          ideaId: idea.id,
          ideaState: applied ? 'pending' : 'applied',
        },
      },
      { onSuccess: () => toast(localize('com_cos_toast_lean_updated')) },
    );
  };

  return (
    <article className="cos-idea" data-kind={idea.kind} data-state={idea.state}>
      <header>
        <span className="cos-idea-kind">{localize(KIND_KEY[idea.kind])}</span>
        <div className="cos-idea-pills num">
          {idea.moneySavedPerMonth > 0 && (
            <span className="cos-save-pill cos-save-money">
              {localize('com_cos_per_month_neg', { val: formatMoney(idea.moneySavedPerMonth) })}
            </span>
          )}
          {idea.hoursSavedPerWeek > 0 && (
            <span className="cos-save-pill cos-save-hours">
              {localize('com_cos_per_week_neg', { val: hoursShort(idea.hoursSavedPerWeek) })}
            </span>
          )}
        </div>
      </header>
      <h4>{idea.title}</h4>
      {idea.detail && <p>{idea.detail}</p>}
      <dl className="cos-kv">
        {idea.roleKeys.length > 0 && (
          <div>
            <dt>{localize('com_cos_lean_roles')}</dt>
            <dd>{idea.roleKeys.map((key) => roleName(roles, key)).join(', ')}</dd>
          </div>
        )}
        <div>
          <dt>{localize('com_cos_lean_origin')}</dt>
          <dd>
            {localize(
              idea.origin === 'computed'
                ? 'com_cos_lean_origin_computed'
                : 'com_cos_lean_origin_advisor',
            )}
          </dd>
        </div>
      </dl>
      <footer>
        <button
          type="button"
          className={cn('cos-btn cos-btn-xs', applied ? 'cos-btn-soft' : 'cos-btn-pri')}
          disabled={patchLean.isLoading}
          onClick={toggleApply}
        >
          {applied ? (
            <>
              <Check size={13} aria-hidden="true" /> {localize('com_cos_lean_applied')}
            </>
          ) : (
            <>
              <Sparkles size={13} aria-hidden="true" />{' '}
              {localize(doc ? 'com_cos_lean_apply_now' : 'com_cos_lean_apply')}
            </>
          )}
        </button>
        <button
          type="button"
          className="cos-btn cos-btn-xs"
          onClick={() => askAdvisor(localize('com_cos_lean_more_prefill', { title: idea.title }))}
        >
          {localize('com_cos_lean_more')}
        </button>
        {!applied && (
          <button type="button" className="cos-link cos-link-muted" onClick={onSkip}>
            {localize('com_cos_lean_skip')}
          </button>
        )}
      </footer>
    </article>
  );
}

export function Ideas({
  doc,
  metrics,
  roles,
}: {
  doc?: CeoPlanDoc;
  metrics: CeoPlanMetrics;
  roles: Roles;
}) {
  const localize = useLocalize();
  const [skipped, setSkipped] = useState<string[]>([]);
  const ideas = metrics.suggestions.filter((idea) => !skipped.includes(idea.id));
  return (
    <div className="cos-ideas">
      {ideas.length === 0 && (
        <p className="cos-muted cos-m0">{localize('com_cos_lean_no_ideas')}</p>
      )}
      {ideas.map((idea) => (
        <Idea
          key={idea.id}
          doc={doc}
          idea={idea}
          roles={roles}
          onSkip={() => setSkipped((list) => [...list, idea.id])}
        />
      ))}
      {skipped.length > 0 && (
        <button type="button" className="cos-link cos-link-muted" onClick={() => setSkipped([])}>
          {localize('com_cos_lean_unskip', { n: skipped.length })}
        </button>
      )}
    </div>
  );
}

/** Band 3, right on the board: who carries what this week, and the lean moves. */
export default function Lean({
  doc,
  metrics,
  roles,
}: {
  doc?: CeoPlanDoc;
  metrics: CeoPlanMetrics;
  roles: Roles;
}) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  return (
    <section className="cos-lean cos-card" aria-labelledby="cos-lean-title">
      <header className="cos-block-head">
        <h3 id="cos-lean-title">{localize('com_cos_lean_title')}</h3>
        <span className="cos-tag">
          <Users size={13} aria-hidden="true" />
          {localize('com_cos_lean_cap', { hours: CEO_HOURS_PER_PERSON_WEEK })}
        </span>
      </header>
      <RoleList metrics={metrics} />
      <div className="cos-lean-sec">
        <h4 className="cos-eyebrow">
          {localize('com_cos_lean_ideas', { n: metrics.suggestions.length })}
        </h4>
        <Ideas doc={doc} metrics={metrics} roles={roles} />
        <button
          type="button"
          className="cos-btn cos-btn-sm cos-btn-ghost"
          onClick={() => askAdvisor(localize('com_cos_ask_org_text'))}
        >
          <MessageCircle size={15} aria-hidden="true" />
          {localize('com_cos_lean_ask')}
        </button>
      </div>
    </section>
  );
}
