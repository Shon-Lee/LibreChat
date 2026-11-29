import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  StrategyGoal,
  StrategyOverview,
  StrategyPart,
  StrategyRecord,
  StrategyText,
} from 'librechat-data-provider';
import type { CSSProperties, ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks';
import type { SourceInfo } from '../format';
import type { Block } from '../blocks';
import type { Tone } from '../ui';
import {
  Btn,
  Callout,
  PageHead,
  Q,
  Sources,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import { useStrategyOverviewQuery, useStrategyPageDecideMutation } from '~/data-provider/Strategy';
import { Figure, Winds, BlockCard, slotBlocks, provenancesIn, EvidencePanel } from '../blocks';
import { capitalize, formatDay, formatShortDay, industryEmoji, initials } from '../format';
import { useAuthContext, useLocalize } from '~/hooks';
import { STRATEGY_BASE } from '../shared';
import { useAdvisor } from '../Advisor';
import { Ico } from '../icons';
import { cn } from '~/utils';

type Page = StrategyRecord<'page'>;
type CorePart = 'bottleneck' | 'direction' | 'notDoing';
type Entry = Page[CorePart];
type Content = StrategyText | StrategyText[];
type Sourced = Record<string, SourceInfo>;
type Market = StrategyRecord<'market'>;

const TONES = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];

const goalView: Record<StrategyGoal['status'], { tone: Tone; key: TranslationKeys }> = {
  on_track: { tone: 'green', key: 'com_ceo_onepage_status_on_track' },
  off_track: { tone: 'amber', key: 'com_ceo_onepage_status_off_track' },
  needs_decision: { tone: 'amber', key: 'com_ceo_onepage_status_needs_decision' },
  unknown: { tone: 'neutral', key: 'com_ceo_onepage_status_unknown' },
};

const ruleView: Record<StrategyRecord<'rule'>['status'], { tone: Tone; key: TranslationKeys }> = {
  triggered: { tone: 'red', key: 'com_ceo_ifthen_status_triggered' },
  watching: { tone: 'neutral', key: 'com_ceo_ifthen_status_watching' },
  retired: { tone: 'neutral', key: 'com_ceo_ifthen_status_retired' },
};

const tierRows: { key: keyof Market['tiers']; label: TranslationKeys; tone: string }[] = [
  { key: 'total', label: 'com_ceo_market_tier_total', tone: 't0' },
  { key: 'reachable', label: 'com_ceo_market_tier_reachable', tone: 't1' },
  { key: 'winnable_this_year', label: 'com_ceo_market_tier_winnable', tone: 't2' },
];

function contentProvenances(content?: Content) {
  if (!content) return [];
  return Array.isArray(content)
    ? content.flatMap((item) => provenancesOf(item))
    : provenancesOf(content);
}

function entryOf(page: Page | null, part: CorePart): Entry {
  return page?.[part] ?? {};
}

/** What the core block shows for one part: the decided text, else the advisor's proposal. */
function shown(entry: Entry): { content?: Content; proposed: boolean } {
  if (entry.decided) return { content: entry.decided.content, proposed: false };
  if (entry.proposal) return { content: entry.proposal.content, proposed: true };
  return { proposed: false };
}

/** Bars of the market funnel: to scale when every tier shares one unit, else order only. */
function funnelWidths(market: Market): number[] {
  const tiers = tierRows.map(({ key }) => market.tiers[key]);
  const present = tiers.filter((tier): tier is NonNullable<typeof tier> => tier != null);
  const same = present.every(
    (tier) => tier.unit === present[0]?.unit && tier.currency === present[0]?.currency,
  );
  const max = Math.max(0, ...present.map((tier) => tier.value));
  return tiers.map((tier, index) => {
    if (!tier) return 0;
    if (!same || max <= 0) return [100, 49, 12][index];
    return Math.min(100, Math.max(2, (tier.value / max) * 100));
  });
}

function CoreCell({
  label,
  icon,
  entry,
  sources,
  busy,
  onDecide,
}: {
  label: string;
  icon: string;
  entry: Entry;
  sources: Sourced;
  busy: boolean;
  onDecide: () => void;
}) {
  const localize = useLocalize();
  const { content, proposed } = shown(entry);
  return (
    <div className={cn('kc', proposed && 'prop')}>
      <div className="h">
        <Ico n={icon} size="xs" />
        {label}
        {proposed && <span className="lb blue push">{localize('com_strategy_proposed')}</span>}
      </div>
      {Array.isArray(content) ? (
        <div className="chips">
          {content.map((item, index) => (
            <span key={index} className="pc">
              <Txt value={item} sources={sources} />
            </span>
          ))}
        </div>
      ) : (
        <div className="x">
          {content ? (
            <Txt value={content} sources={sources} />
          ) : (
            <span className="muted">{localize('com_ceo_onepage_part_empty')}</span>
          )}
        </div>
      )}
      {content && !Array.isArray(content) && (
        <div className="chips">
          <Sources provenances={contentProvenances(content)} sources={sources} />
        </div>
      )}
      {entry.proposal && (
        <div>
          <Btn primary small disabled={busy} onClick={onDecide}>
            {localize('com_ceo_onepage_decide')}
          </Btn>
        </div>
      )}
    </div>
  );
}

function NumbersBlock({ overview, sources }: { overview: StrategyOverview; sources: Sourced }) {
  const localize = useLocalize();
  const numbers = overview.today?.keyNumbers ?? [];
  if (!numbers.length) return null;
  const [first, ...rest] = numbers;
  return (
    <div className="bk">
      <div className="bh">
        <Ico n="money" size="sm" />
        {localize('com_ceo_onepage_numbers')}
        <span className="grow" />
        {overview.today && (
          <span className="sc">
            <span className="st done" />
            {localize('com_ceo_onepage_updated', { 0: formatShortDay(overview.today.date) })}
          </span>
        )}
      </div>
      <div className="cc">{first.label}</div>
      <div className="big">
        <Q quantity={first.quantity} sources={sources} />
      </div>
      {rest.length > 0 && (
        <div className="prow nums">
          {rest.map((entry, index) => (
            <Fragment key={index}>
              <div className="l">{entry.label}</div>
              <div className="b">
                <Q quantity={entry.quantity} sources={sources} />
              </div>
            </Fragment>
          ))}
        </div>
      )}
      <div className="bft">
        <Sources
          provenances={numbers.map((entry) => entry.quantity.provenance)}
          sources={sources}
        />
      </div>
    </div>
  );
}

function GoalsBlock({
  goals,
  conclusion,
  page,
  sources,
  busy,
  onDecide,
}: {
  goals: StrategyGoal[];
  conclusion?: StrategyText;
  page: Page | null;
  sources: Sourced;
  busy: boolean;
  onDecide: () => void;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const counts = (['off_track', 'needs_decision', 'on_track'] as const)
    .map((status) => ({ status, n: goals.filter((goal) => goal.status === status).length }))
    .filter((entry) => entry.n > 0);
  const entry = page?.goals;
  const rings = goals.some((goal) => goal.progress);
  let summary: ReactNode = localize('com_ceo_onepage_goals_empty');
  if (conclusion) summary = <Txt value={conclusion} sources={sources} />;
  else if (counts.length)
    summary = counts
      .map((c) => `${c.n} ${localize(goalView[c.status].key).toLowerCase()}`)
      .join(' · ');
  return (
    <div className="bk s2">
      <div className="bh">
        <Ico n="module" size="sm" />
        {localize('com_ceo_onepage_goals_count', { 0: goals.length })}
        <span className="grow" />
        {entry?.decided && !entry.proposal && (
          <span className="sc">
            <span className="st prog" />
            {localize('com_ceo_onepage_goals_running')}
          </span>
        )}
        {entry?.proposal && (
          <span className="sc">
            <span className="st prog" />
            {localize('com_strategy_proposed')}
          </span>
        )}
      </div>
      <div className="cc">{summary}</div>
      <div>
        {goals.map((goal, index) => {
          const view = goalView[goal.status] ?? goalView.unknown;
          const progress = goal.progress;
          const percent = progress ? Math.round((progress.done / progress.total) * 100) : 0;
          return (
            <div key={goal.id} className="mrow">
              {progress ? (
                <span
                  className={cn('gring', goal.status === 'off_track' && 'late')}
                  style={{ '--p': percent } as CSSProperties}
                  title={localize('com_ceo_onepage_ring_note')}
                >
                  <span>
                    {progress.done}/{progress.total}
                  </span>
                </span>
              ) : (
                <span className="gnum">{index + 1}</span>
              )}
              <div className="grow">
                <div className="b">
                  {localize('com_ceo_onepage_goal_n', { 0: index + 1 })} ·{' '}
                  <Txt value={goal.title} sources={sources} />
                </div>
                <div className="muted sm2">
                  {goal.condition || goal.note ? (
                    <>
                      {goal.condition && (
                        <>
                          {localize('com_ceo_onepage_goal_condition')}{' '}
                          <Txt value={goal.condition} sources={sources} />
                        </>
                      )}
                      {goal.condition && goal.note && ' · '}
                      {goal.note && <Txt value={goal.note} sources={sources} />}
                    </>
                  ) : (
                    <>
                      {goal.metric} · <Q quantity={goal.target} sources={sources} /> ·{' '}
                      {localize('com_ceo_onepage_goal_deadline')} {formatDay(goal.deadline)}
                    </>
                  )}
                </div>
              </div>
              <span className={cn('av', TONES[index % TONES.length])} title={goal.ownerName}>
                {initials(goal.ownerName)}
              </span>
              <span className={cn('pc', view.tone !== 'neutral' && view.tone)}>
                {localize(view.key)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="bft">
        <Sources
          provenances={goals.flatMap((goal) => [
            ...provenancesOf(goal.title),
            goal.target.provenance,
            ...provenancesOf(goal.condition),
          ])}
          sources={sources}
        />
        <span className="sp" />
        {rings && <span className="muted">{localize('com_ceo_onepage_ring_note')}</span>}
        {entry?.proposal && (
          <Btn primary small disabled={busy} onClick={onDecide}>
            {localize('com_ceo_onepage_decide')}
          </Btn>
        )}
        <button type="button" className="lk" onClick={() => navigate(`${STRATEGY_BASE}/check-ins`)}>
          {localize('com_ceo_onepage_goals_weekly')}
        </button>
      </div>
    </div>
  );
}

/** "Thị trường năm …": three counted tiers, the market's conclusion, and the winds. */
function MarketFunnel({ market, sources }: { market: Market; sources: Sourced }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const advisor = useAdvisor();
  const widths = funnelWidths(market);
  const year = market.tiers.winnable_this_year?.year ?? '';
  const provenances = [
    ...tierRows.flatMap(({ key }) => {
      const tier = market.tiers[key];
      return tier
        ? [tier.provenance, ...provenancesIn(tier.note), ...provenancesIn(tier.scope)]
        : [];
    }),
    ...provenancesIn(market.winds),
  ];
  return (
    <div className="bk s2">
      <div className="bh">
        <Ico n="globe" size="sm" />
        {localize('com_ceo_market_tiers_title', { 0: year })}
        <span className="grow" />
        <span className="sc">
          <Ico n="clock" size="xs" />
          {market.countedOn && market.reviewOn
            ? localize('com_ceo_market_counted', {
                0: formatShortDay(market.countedOn),
                1: formatShortDay(market.reviewOn),
              })
            : localize('com_ceo_market_updated', { 0: formatShortDay(market.updatedAt) })}
        </span>
      </div>
      {market.conclusion && (
        <div className="cc">
          <Txt value={market.conclusion} sources={sources} />
        </div>
      )}
      <div className="fun">
        {tierRows.map(({ key, label, tone }, index) => {
          const tier = market.tiers[key];
          const scope = tier?.scope ? (
            <Txt value={tier.scope} sources={sources} />
          ) : (
            tier && localize('com_ceo_market_year', { 0: tier.year })
          );
          return (
            <div key={key} className="fr">
              <span className="fl">
                {key === 'winnable_this_year' && tier
                  ? localize('com_ceo_market_tier_winnable_year', { 0: tier.year })
                  : localize(label)}
                {tier && <small>{scope}</small>}
              </span>
              <span className="fb">
                <i className={tone} style={{ width: `${widths[index]}%` }} />
              </span>
              <span className="fv">
                {tier ? <Figure quantity={tier} sources={sources} /> : '—'}
              </span>
              {tier && (
                <span className="fm">
                  <Txt value={tier.note} sources={sources} />{' '}
                  <Sources
                    provenances={[tier.provenance, ...provenancesIn(tier.note)]}
                    sources={sources}
                  />
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="callout blue" role="note">
        <Ico n="info" size="sm" className="mt2" />
        <span>
          <b>{localize('com_ceo_market_method_lead')}</b> {localize('com_ceo_market_method')}
        </span>
      </div>
      {market.winds && <Winds winds={market.winds} sources={sources} />}
      <div className="bft">
        <Sources provenances={provenances} sources={sources} />
        <span className="sp" />
        <button
          type="button"
          className="lk"
          disabled={!advisor.ready}
          onClick={() => advisor.open(localize('com_ceo_market_ask'))}
        >
          {localize('com_ceo_ask_assistant')}
        </button>
        <button type="button" className="lk" onClick={() => navigate(`${STRATEGY_BASE}/market`)}>
          {localize('com_ceo_market_see_counting')}
        </button>
      </div>
    </div>
  );
}

function OptionsBlock({ overview, sources }: { overview: StrategyOverview; sources: Sourced }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const set = [...overview.options.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!set) return null;
  const decided = set.status === 'decided';
  return (
    <div className="bk">
      <div className="bh">
        <Ico n="scale" size="sm" />
        {localize('com_strategy_nav_options')}
        <span className="grow" />
        <span className="sc">
          <span className={cn('st', decided ? 'done' : 'prog')} />
          {decided
            ? localize('com_ceo_options_decided', {
                0: set.decidedLabel ?? '',
                1: formatShortDay(set.decidedAt ?? set.updatedAt),
              })
            : localize('com_strategy_proposed')}
        </span>
      </div>
      <div className="cc">
        <Txt value={set.question} sources={sources} />
      </div>
      {set.options.map((option) => (
        <div key={option.label} className="ck">
          <span
            className={cn(
              'st',
              option.label === (decided ? set.decidedLabel : set.recommended) ? 'done' : 'todo',
            )}
          />
          <span>
            <b>{option.label}:</b> <Txt value={option.summary} sources={sources} />
          </span>
        </div>
      ))}
      <div className="bft">
        <span className="sp" />
        <button type="button" className="lk" onClick={() => navigate(`${STRATEGY_BASE}/options`)}>
          {localize('com_ceo_onepage_open_options')}
        </button>
      </div>
    </div>
  );
}

function MarketBlocks({ market, sources }: { market: Market; sources: Sourced }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const widths = funnelWidths(market);
  const customers = market.targetCustomers;
  const losses = [...market.lossLog].sort((a, b) => b.lostAt.localeCompare(a.lostAt));
  const tierProvs = tierRows.flatMap(({ key }) => {
    const tier = market.tiers[key];
    return tier ? [tier.provenance, ...provenancesOf(tier.note)] : [];
  });
  return (
    <>
      <div className="bk s2">
        <div className="bh">
          <Ico n="globe" size="sm" />
          {localize('com_ceo_market_tiers_title', {
            0: market.tiers.winnable_this_year?.year ?? '',
          })}
          <span className="grow" />
          <span className="sc">
            <Ico n="clock" size="xs" />
            {localize('com_ceo_market_updated', { 0: formatShortDay(market.updatedAt) })}
          </span>
        </div>
        <div className="fun">
          {tierRows.map(({ key, label, tone }, index) => {
            const tier = market.tiers[key];
            return (
              <div key={key} className="fr">
                <span className="fl">
                  {localize(label)}
                  {tier && <small>{localize('com_ceo_market_year', { 0: tier.year })}</small>}
                </span>
                <span className="fb">
                  <i className={tone} style={{ width: `${widths[index]}%` }} />
                </span>
                <span className="fv">{tier ? <Q quantity={tier} sources={sources} /> : '—'}</span>
                {tier && (
                  <span className="fm">
                    <Txt value={tier.note} sources={sources} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="bft">
          <Sources provenances={tierProvs} sources={sources} />
          <span className="sp" />
          <button type="button" className="lk" onClick={() => navigate(`${STRATEGY_BASE}/market`)}>
            {localize('com_ceo_onepage_open_market')}
          </button>
        </div>
      </div>
      <div className="bk">
        <div className="bh">
          <Ico n="flag" size="sm" />
          {localize('com_ceo_market_targets_title')}
          <span className="grow" />
          <span className="sc">{customers.length}</span>
        </div>
        {customers.slice(0, 5).map((customer) => (
          <div key={customer.id} className="ck">
            <span className={cn('st', customer.status === 'won' ? 'done' : 'todo')} />
            <span>
              <b>{customer.name}</b> · <Txt value={customer.why} sources={sources} />
            </span>
          </div>
        ))}
        <div className="bft">
          <Sources
            provenances={customers.flatMap((customer) => provenancesOf(customer.why))}
            sources={sources}
          />
        </div>
      </div>
      {losses.length > 0 && (
        <div className="bk sf">
          <div className="bh">
            <Ico n="scale" size="sm" />
            {localize('com_ceo_market_losses_title')}
            <span className="grow" />
            <span className="sc">
              {localize('com_ceo_market_losses_meta', { 0: losses.length })}
            </span>
          </div>
          <div className="tbl">
            {losses.map((loss) => (
              <div key={loss.id} className="tr">
                <span className="lb red w92">{loss.customer}</span>
                <span className="pl8 grow">
                  <Txt value={loss.reason} sources={sources} />
                </span>
                <span className="tnum muted">{formatDay(loss.lostAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function RiskBlocks({ overview, sources }: { overview: StrategyOverview; sources: Sourced }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const rules = overview.ifThens.items.filter((rule) => rule.status !== 'retired');
  const claims = overview.claims.items.filter(
    (claim) => claim.verdict === 'unchecked' || claim.verdict === 'insufficient',
  );
  const hit = rules.filter((rule) => rule.status === 'triggered').length;
  return (
    <>
      <div className="bk s2">
        <div className="bh">
          <Ico n="shield" size="sm" />
          {localize('com_strategy_nav_if_then')}
          <span className="grow" />
          <span className="sc">{rules.length}</span>
        </div>
        <div className="cc">
          {hit
            ? localize('com_ceo_onepage_risks_hit', { 0: rules.length, 1: hit })
            : localize('com_ceo_onepage_risks_none', { 0: rules.length })}
        </div>
        <div className="tbl">
          {rules.slice(0, 5).map((rule) => {
            const view = ruleView[rule.status];
            return (
              <div key={rule.id} className={cn('tr risk', rule.status === 'triggered' && 'hitr')}>
                {rule.status === 'triggered' ? (
                  <span className="prio u">!</span>
                ) : (
                  <span className="bars m">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                <div className="grow">
                  <div className="fw5">
                    <Txt value={rule.ifText} sources={sources} />
                  </div>
                  <div className="muted sm2">
                    {localize('com_ceo_ifthen_signal')}:{' '}
                    <Txt value={rule.earlySignal} sources={sources} /> ·{' '}
                    {localize('com_ceo_ifthen_then')}:{' '}
                    <Txt value={rule.thenText} sources={sources} />
                  </div>
                </div>
                <span className={cn('pc', view.tone !== 'neutral' && view.tone)}>
                  {localize(view.key)}
                </span>
              </div>
            );
          })}
        </div>
        <div className="bft">
          <span className="sp" />
          <button type="button" className="lk" onClick={() => navigate(`${STRATEGY_BASE}/if-then`)}>
            {localize('com_ceo_onepage_open_if_then')}
          </button>
        </div>
      </div>
      <div className="bk">
        <div className="bh">
          <Ico n="flag" size="sm" />
          {localize('com_ceo_tile_claims')}
          <span className="grow" />
          <span className="pc amber">{claims.length}</span>
        </div>
        <div className="cc">{localize('com_ceo_tile_claims_note')}</div>
        {claims.slice(0, 4).map((claim) => (
          <div key={claim.id} className="ck">
            <span className="st todo" />
            <span>“{claim.text.text}”</span>
          </div>
        ))}
        <div className="bft">
          <span className="sp" />
          <button type="button" className="lk" onClick={() => navigate(`${STRATEGY_BASE}/claims`)}>
            {localize('com_ceo_onepage_open_claims')}
          </button>
        </div>
      </div>
    </>
  );
}

export default function OnePagePage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const { user } = useAuthContext();
  const query = useStrategyOverviewQuery(companyId);
  const decide = useStrategyPageDecideMutation(companyId ?? '');
  const [peek, setPeek] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const overview = query.data;
  const page = overview?.strategy ?? null;
  const goals = overview?.goals.items ?? [];
  const market = overview?.market ?? null;
  const blocks: Block[] = overview?.blocks?.items ?? [];
  const allProvenances = [
    ...(['bottleneck', 'direction', 'notDoing'] as const).flatMap((part) => {
      const entry = entryOf(page, part);
      return [
        ...contentProvenances(entry.decided?.content),
        ...contentProvenances(entry.proposal?.content),
      ];
    }),
    ...goals.flatMap((goal) => [...provenancesOf(goal.title), goal.target.provenance]),
    ...(overview?.today?.keyNumbers ?? []).map((entry) => entry.quantity.provenance),
    ...provenancesIn(market),
    ...provenancesIn(blocks),
  ];
  const sources = useSources(companyId, webSourceIds(allProvenances));
  const year = strategyYear(overview);
  const lastDecided = (['bottleneck', 'direction', 'notDoing', 'goals'] as const)
    .map((part) => page?.[part]?.decided?.decidedAt)
    .filter((at): at is string => Boolean(at))
    .sort()
    .pop();
  const copyText = () => {
    const text = document.querySelector('.ceo .ovb')?.textContent ?? '';
    navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  const header = (
    <PageHead
      title={localize('com_strategy_nav_one_page')}
      group={localize('com_ceo_strategy_year', { 0: year })}
      actions={
        companyId && (
          <>
            {lastDecided && (
              <span className="btn sm static">
                <Ico n="clock" size="xs" />
                {localize('com_ceo_onepage_version', { 0: formatDay(lastDecided) })}
              </span>
            )}
            <Btn small onClick={() => window.print()}>
              <Ico n="printer" size="xs" />
              {localize('com_ceo_onepage_print')}
            </Btn>
            <Btn small onClick={copyText}>
              <Ico n="copy" size="xs" />
              {localize(copied ? 'com_ceo_copied' : 'com_ceo_onepage_copy')}
            </Btn>
            <Btn small onClick={() => window.print()}>
              <Ico n="download" size="xs" />
              {localize('com_ceo_onepage_pdf')}
            </Btn>
          </>
        )
      }
    />
  );
  if (query.isLoading || !companyId || !overview)
    return (
      <>
        {header}
        <div className="scr">
          <div className="pg">
            {query.isError ? (
              <StateBox kind="error" onRetry={() => query.refetch()} />
            ) : (
              <StateBox kind="loading" />
            )}
          </div>
        </div>
      </>
    );

  const run = (parts: StrategyPart[]) => decide.mutate(parts, { onError: () => query.refetch() });
  const coreParts: { part: CorePart; label: TranslationKeys; icon: string }[] = [
    { part: 'bottleneck', label: 'com_ceo_onepage_bottleneck', icon: 'alert' },
    { part: 'direction', label: 'com_ceo_onepage_direction', icon: 'compass' },
    { part: 'notDoing', label: 'com_ceo_onepage_not_doing', icon: 'x' },
  ];
  const stepParts: { part: StrategyPart; label: TranslationKeys }[] = [
    ...coreParts,
    { part: 'goals', label: 'com_ceo_onepage_sec_goals' },
  ];
  const decidedSteps = stepParts.map(({ part, label }) => ({
    label,
    at: page?.[part]?.decided?.decidedAt,
    pending: Boolean(page?.[part]?.proposal),
  }));
  const direction = shown(entryOf(page, 'direction'));
  const bottleneck = shown(entryOf(page, 'bottleneck'));
  const corePending = coreParts.filter(({ part }) => entryOf(page, part).proposal).length;
  const company = overview.company;
  const lede = slotBlocks(blocks, 'lede')[0];
  const headline = slotBlocks(blocks, 'headline')[0];
  const coreBlocks = slotBlocks(blocks, 'core');
  const numberBlocks = slotBlocks(blocks, 'numbers');
  const marketBlocks = slotBlocks(blocks, 'market');
  const riskBlocks = slotBlocks(blocks, 'risks');
  const hasBlocks = blocks.length > 0;
  const owner = user?.name?.trim();
  const peeked = blocks.find((block) => block.id === peek && block.evidence);
  const card = (block: Block) => (
    <BlockCard
      key={block.id}
      block={block}
      sources={sources}
      picked={block.id === peek}
      narrow={Boolean(peek)}
      onEvidence={() => setPeek(block.id === peek ? null : block.id)}
    />
  );
  const goalsBlock = goals.length > 0 && (
    <GoalsBlock
      goals={goals}
      conclusion={overview.goals.conclusion}
      page={page}
      sources={sources}
      busy={decide.isLoading}
      onDecide={() => run(['goals'])}
    />
  );
  const coreSources =
    headline?.sources ??
    coreParts.flatMap(({ part }) => contentProvenances(shown(entryOf(page, part)).content));

  return (
    <>
      {header}
      <div className={cn('split', peeked && 'peek')}>
        <div className="scr">
          <div className="cover" aria-hidden="true" />
          <div className="ovb">
            <div className="ovt" aria-hidden="true">
              {industryEmoji(company.industry)}
            </div>
            <h1 className="t">{localize('com_ceo_strategy_year', { 0: year })}</h1>
            {lede ? (
              <p className="lede">
                <Txt value={lede.title} sources={sources} />
              </p>
            ) : (
              direction.content &&
              !Array.isArray(direction.content) && (
                <p className="lede">
                  <Txt value={direction.content} sources={sources} />
                </p>
              )
            )}
            <div className="row meta">
              <span className="pc">
                <Ico n="cal" size="xs" />
                {localize('com_ceo_onepage_period', { 0: year })}
              </span>
              {lastDecided && !corePending && owner && (
                <span className="pc">
                  <span className="av ceo xs" aria-hidden="true">
                    {initials(owner)}
                  </span>
                  {localize('com_ceo_onepage_owner_decided', { 0: capitalize(owner) })}
                </span>
              )}
              {lastDecided && (corePending > 0 || !owner) && (
                <span className="pc">
                  <Ico n="check" size="xs" />
                  {localize('com_ceo_onepage_meta_decided', { 0: formatDay(lastDecided) })}
                </span>
              )}
              {lede?.pills?.map((pill, index) => (
                <span key={index} className="pc">
                  <Ico n={pill.icon} size="xs" />
                  <Txt value={pill.text} sources={sources} />
                </span>
              ))}
              {!lede?.pills && market && (
                <span className="pc">
                  <Ico n="globe" size="xs" />
                  {localize('com_ceo_onepage_meta_market', { 0: formatShortDay(market.updatedAt) })}
                </span>
              )}
            </div>
            <div className="steps">
              <span className="faint">
                {lede?.steps
                  ? localize('com_ceo_onepage_steps_done', {
                      0: lede.steps.filter((step) => step.done).length,
                    })
                  : localize('com_ceo_onepage_steps')}
              </span>
              {lede?.steps
                ? lede.steps.map((step, index) => (
                    <Fragment key={index}>
                      {index > 0 && <Ico n="cr" size="xs" />}
                      <span className={cn('s', step.done && 'ok')}>
                        {step.done && <Ico n="check" size="xs" />}
                        <Txt value={step.text} sources={sources} />
                      </span>
                    </Fragment>
                  ))
                : decidedSteps.map((step, index) => (
                    <Fragment key={step.label}>
                      {index > 0 && <Ico n="cr" size="xs" />}
                      <span className={cn('s', step.at && !step.pending && 'ok')}>
                        {step.at && !step.pending && <Ico n="check" size="xs" />}
                        {localize(step.label)}
                        {step.at && ` · ${formatShortDay(step.at)}`}
                        {step.pending && ` · ${localize('com_strategy_proposed').toLowerCase()}`}
                      </span>
                    </Fragment>
                  ))}
            </div>
            <nav className="toc" aria-label={localize('com_ceo_onepage_toc')}>
              {(
                [
                  ['com_ceo_onepage_sec_core', 1],
                  ['com_ceo_onepage_sec_numbers', 2],
                  ['com_ceo_onepage_sec_market', 3],
                  ['com_ceo_onepage_sec_risks', 4],
                ] as const
              ).map(([key, number]) => (
                <a key={key} href={`#ceo-sec-${number}`} className={cn(number === 1 && 'on')}>
                  {localize('com_ceo_onepage_toc_item', { 0: number, 1: localize(key) })}
                </a>
              ))}
            </nav>
            {decide.isError && (
              <Callout tone="red">{localize('com_ceo_onepage_decide_error')}</Callout>
            )}

            <h2 className="sec" id="ceo-sec-1">
              <span className="k">1</span>
              {localize('com_ceo_onepage_sec_core')}
              <span className="n">{localize('com_ceo_onepage_sec_core_sub')}</span>
            </h2>
            <div className="g3">
              <div className="bk lead s2">
                <div className="bh">
                  <Ico n="target" size="sm" />
                  {localize('com_ceo_onepage_core_title')}
                  <span className="grow" />
                  <span className="sc">
                    <span className={cn('st', corePending ? 'prog' : 'done')} />
                    {corePending
                      ? localize('com_ceo_onepage_core_pending', { 0: corePending })
                      : localize('com_ceo_onepage_decided_on', {
                          0: lastDecided ? formatShortDay(lastDecided) : '',
                        })}
                  </span>
                </div>
                {headline ? (
                  <div className="cc">
                    <Txt value={headline.title} sources={sources} />
                  </div>
                ) : (
                  bottleneck.content &&
                  !Array.isArray(bottleneck.content) && (
                    <div className="cc">
                      <Txt value={bottleneck.content} sources={sources} />
                    </div>
                  )
                )}
                <div className="kern">
                  {coreParts.map(({ part, label, icon }, index) => (
                    <Fragment key={part}>
                      {index > 0 && (
                        <div className="ar" aria-hidden="true">
                          <Ico n="right" size="sm" />
                        </div>
                      )}
                      <CoreCell
                        label={localize(label)}
                        icon={icon}
                        entry={entryOf(page, part)}
                        sources={sources}
                        busy={decide.isLoading}
                        onDecide={() => run([part])}
                      />
                    </Fragment>
                  ))}
                </div>
                <div className="bft">
                  <Sources provenances={coreSources} sources={sources} />
                  <span className="sp" />
                  <button
                    type="button"
                    className="lk"
                    disabled={!advisor.ready}
                    onClick={() => advisor.open(localize('com_strategy_starter_one_page'))}
                  >
                    {localize('com_ceo_ask_assistant')}
                  </button>
                </div>
              </div>
              {hasBlocks ? (
                <>
                  {coreBlocks.filter((block) => block.order < 2).map(card)}
                  {goalsBlock}
                  {coreBlocks.filter((block) => block.order >= 2).map(card)}
                </>
              ) : (
                <>
                  <NumbersBlock overview={overview} sources={sources} />
                  {goalsBlock}
                  <OptionsBlock overview={overview} sources={sources} />
                </>
              )}
            </div>

            {(numberBlocks.length > 0 || goals.length > 0) && (
              <>
                <h2 className="sec" id="ceo-sec-2">
                  <span className="k">2</span>
                  {localize('com_ceo_onepage_sec_numbers')}
                  <span className="n">{localize('com_ceo_onepage_sec_numbers_sub')}</span>
                </h2>
                <div className="g3">
                  {numberBlocks.length > 0 ? (
                    numberBlocks.map(card)
                  ) : (
                    <div className="bk sf">
                      <div className="bh">
                        <Ico n="branch" size="sm" />
                        {localize('com_ceo_onepage_targets')}
                      </div>
                      <div className="tiles">
                        {goals.map((goal, index) => (
                          <div key={goal.id} className="tile">
                            <span className="l">
                              {localize('com_ceo_onepage_goal_n', { 0: index + 1 })} · {goal.metric}
                            </span>
                            <span className="v">
                              <Q quantity={goal.target} sources={sources} />
                            </span>
                            <span className="muted sm2">
                              {localize('com_ceo_onepage_goal_deadline')} {formatDay(goal.deadline)}{' '}
                              · {goal.ownerName}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="bft">
                        <Sources
                          provenances={goals.map((goal) => goal.target.provenance)}
                          sources={sources}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {(market || marketBlocks.length > 0) && (
              <>
                <h2 className="sec" id="ceo-sec-3">
                  <span className="k">3</span>
                  {localize('com_ceo_onepage_sec_market')}
                  <span className="n">{localize('com_ceo_onepage_sec_market_sub')}</span>
                </h2>
                <div className="g3">
                  {market &&
                    (marketBlocks.length > 0 ? (
                      <MarketFunnel market={market} sources={sources} />
                    ) : (
                      <MarketBlocks market={market} sources={sources} />
                    ))}
                  {marketBlocks.map(card)}
                </div>
              </>
            )}

            <h2 className="sec" id="ceo-sec-4">
              <span className="k">4</span>
              {localize('com_ceo_onepage_sec_risks')}
            </h2>
            <div className="g3">
              {riskBlocks.length > 0 ? (
                riskBlocks.map(card)
              ) : (
                <RiskBlocks overview={overview} sources={sources} />
              )}
            </div>
            {!page && goals.length === 0 && (
              <StateBox kind="empty">{localize('com_strategy_empty_one_page')}</StateBox>
            )}
          </div>
        </div>
        {peeked?.evidence && (
          <EvidencePanel
            crumb={peeked.title}
            evidence={peeked.evidence}
            sources={sources}
            onClose={() => setPeek(null)}
          />
        )}
      </div>
    </>
  );
}
