import { useState } from 'react';
import { MessageCircle, Users } from 'lucide-react';
import { CEO_LOAD_NEAR, CEO_HOURS_PER_PERSON_WEEK } from 'librechat-data-provider';
import type { CeoPlanMetrics, CeoRoleLoad, CeoLeanSuggestion } from 'librechat-data-provider';
import { FUNCTION_LABEL, formatMoney, formatNumber, roleName } from '../format';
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
  return `${formatNumber(value)}g`;
}

function RoleRow({ role, wide }: { role: CeoRoleLoad; wide: boolean }) {
  const localize = useLocalize();
  const band = loadBand(role);
  const vacantPct = role.loadHours > 0 ? 100 : 0;
  const pct = role.loadRatio == null ? vacantPct : Math.round(role.loadRatio * 100);
  const fns = role.functions.map((fn) => localize(FUNCTION_LABEL[fn])).join(', ');
  const each = role.headcount > 1;
  const half = (value: number) => Math.round(value * 2) / 2;
  const load = each ? half(role.loadHours / role.headcount) : role.loadHours;
  const cap = each ? half(role.capacityHours / role.headcount) : role.capacityHours;
  return (
    <li className="cos-load" data-band={band}>
      <div className="cos-load-who">
        <div className="cos-load-name">
          <b>{role.name}</b>
          <span className="cos-load-band">{localize(BAND_KEY[band])}</span>
        </div>
        <span>
          {wide
            ? localize('com_cos_people', { n: role.headcount })
            : fns || localize('com_cos_load_no_fn')}
        </span>
      </div>
      {wide && <span className="cos-load-fns">{fns || localize('com_cos_load_no_fn')}</span>}
      <div
        className="cos-load-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={150}
        aria-valuenow={Math.min(pct, 150)}
        aria-label={localize('com_cos_load_aria', { name: role.name, pct })}
      >
        <i style={{ width: `${Math.min(pct, 150) / 1.5}%` }} />
        <s aria-hidden="true" />
      </div>
      <span className="cos-load-num">
        <b className="num">
          {hoursShort(load)} / {hoursShort(cap)}
        </b>
        {each && <small>{localize('com_cos_load_each')}</small>}
      </span>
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

export function Overlaps({ metrics, roles }: { metrics: CeoPlanMetrics; roles: Roles }) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  if (metrics.overlaps.length === 0) {
    return <p className="cos-muted cos-m0">{localize('com_cos_lean_no_overlaps')}</p>;
  }
  return (
    <ol className="cos-overlaps">
      {metrics.overlaps.map((overlap, i) => {
        const names = overlap.roleKeys.map((key) => roleName(roles, key));
        return (
          <li className="cos-overlap" key={`${overlap.function}-${overlap.title}`}>
            <div>
              <b>
                {i + 1}. {overlap.title}
              </b>
              <span>
                {localize('com_cos_lean_overlap_roles', {
                  roles: names.join(` ${localize('com_cos_and')} `),
                  hours: hoursShort(overlap.wastedHoursPerWeek),
                })}
              </span>
            </div>
            <button
              type="button"
              className="cos-btn cos-btn-xs cos-btn-soft"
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
          </li>
        );
      })}
    </ol>
  );
}

function Idea({
  idea,
  roles,
  onSkip,
}: {
  idea: CeoLeanSuggestion;
  roles: Roles;
  onSkip: () => void;
}) {
  const localize = useLocalize();
  const { askAdvisor } = useCeo();
  const saves: string[] = [];
  if (idea.moneySavedPerMonth > 0) {
    saves.push(
      localize('com_cos_lean_save_money', { money: formatMoney(idea.moneySavedPerMonth) }),
    );
  }
  if (idea.hoursSavedPerWeek > 0) {
    saves.push(localize('com_cos_lean_save_hours', { hours: hoursShort(idea.hoursSavedPerWeek) }));
  }
  return (
    <article className="cos-idea" data-kind={idea.kind}>
      <header>
        <span className="cos-idea-kind">{localize(KIND_KEY[idea.kind])}</span>
        {saves.length > 0 && <b className="num">{saves.join(', ')}</b>}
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
          className="cos-btn cos-btn-xs cos-btn-pri"
          onClick={() => askAdvisor(localize('com_cos_lean_apply_prefill', { title: idea.title }))}
        >
          {localize('com_cos_lean_apply')}
        </button>
        <button
          type="button"
          className="cos-btn cos-btn-xs"
          onClick={() => askAdvisor(localize('com_cos_lean_more_prefill', { title: idea.title }))}
        >
          {localize('com_cos_lean_more')}
        </button>
        <button type="button" className="cos-link cos-link-muted" onClick={onSkip}>
          {localize('com_cos_lean_skip')}
        </button>
      </footer>
    </article>
  );
}

export function Ideas({ metrics, roles }: { metrics: CeoPlanMetrics; roles: Roles }) {
  const localize = useLocalize();
  const [skipped, setSkipped] = useState<string[]>([]);
  const ideas = metrics.suggestions.filter((idea) => !skipped.includes(idea.title));
  return (
    <div className="cos-ideas">
      {ideas.length === 0 && (
        <p className="cos-muted cos-m0">{localize('com_cos_lean_no_ideas')}</p>
      )}
      {ideas.map((idea) => (
        <Idea
          key={idea.title}
          idea={idea}
          roles={roles}
          onSkip={() => setSkipped((list) => [...list, idea.title])}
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
export default function Lean({ metrics, roles }: { metrics: CeoPlanMetrics; roles: Roles }) {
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
        <Ideas metrics={metrics} roles={roles} />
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
