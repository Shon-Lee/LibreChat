import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { resolveCeoCompanyFinancials, computeStrategyBlockProgress } from 'librechat-data-provider';
import { AlertTriangle, Pencil, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  CeoPlanDoc,
  CeoSwotItem,
  CeoOverview,
  CeoSkillMode,
  CeoMarketBlock,
  CeoSwotBlock,
  CeoOptionsBlock,
  CeoSourceKind,
} from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';
import type { CanvasBlockKey } from './strategy';
import { formatMoney, formatNumber, isMoneyUnit, roleName, SOURCE_LABEL } from '../format';
import { BLOCK_META, CANVAS_BLOCKS } from './strategy';
import {
  BulletToleranceGauge,
  OptionStressTableCard,
  PairedMatrix2x2,
  StageGateTimeline,
} from '../viz';
import { useCeoPatchBlocksMutation } from '~/data-provider';
import { PLAN_PATHS } from '../paths';
import PillTabs from '../PillTabs';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import LockBar from './LockBar';

export type StrategyTab = 'overview' | CanvasBlockKey;

const TIER_LABEL: Record<'tam' | 'sam' | 'som', TranslationKeys> = {
  tam: 'com_cos_tier_tam',
  sam: 'com_cos_tier_sam',
  som: 'com_cos_tier_som',
};

function Src({ source }: { source: CeoSourceKind }) {
  const localize = useLocalize();
  return (
    <span className="cos-src" data-source={source}>
      {localize(SOURCE_LABEL[source])}
    </span>
  );
}

function revenueTarget(doc: CeoPlanDoc): { value: number; source: CeoSourceKind } | null {
  for (const fnKey of ['finance', 'sales'] as const) {
    const fn = doc.content.functions.find((f) => f.key === fnKey);
    const target = fn?.targets.find(
      (t) => isMoneyUnit(t.unit) && /doanh thu|revenue/i.test(`${t.title} ${t.metric}`),
    );
    if (target) {
      return { value: target.to, source: target.source };
    }
  }
  return null;
}

/** Honest fallback for plans saved before strategy blocks existed: never a blank screen. */
function fallbackMarket(
  doc: CeoPlanDoc,
  revenue: { value: number; estimated: boolean },
): CeoMarketBlock {
  const target = revenueTarget(doc);
  return {
    locked: false,
    tiers: [
      {
        key: 'som',
        label: '',
        valueVnd: target?.value ?? revenue.value,
        note: '',
        source: target?.source ?? (revenue.estimated ? 'estimate' : 'owner'),
      },
    ],
    goodSegments: [],
    badSegments: [],
    competitors: [],
    lossLog: [],
    takeawayRule: doc.content.headline,
  };
}

function fallbackSwot(doc: CeoPlanDoc): CeoSwotBlock {
  const weaknesses: CeoSwotItem[] = doc.content.bottleneck
    ? [
        {
          id: 'w1',
          code: 'W1',
          text: doc.content.bottleneck,
          evidenceNote: '',
          source: 'estimate',
        },
      ]
    : [];
  return {
    locked: false,
    strengths: [],
    weaknesses,
    opportunities: [],
    threats: [],
    towsMoves: [],
  };
}

function MarketBlock({
  block,
  synthetic,
  busy,
  onSaveRule,
}: {
  block: CeoMarketBlock;
  synthetic: boolean;
  busy: boolean;
  onSaveRule: (rule: string) => void;
}) {
  const localize = useLocalize();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(block.takeawayRule);
  const inputRef = useRef<HTMLInputElement>(null);
  const max = Math.max(1, ...block.tiers.map((t) => t.valueVnd));
  const totalLeak = block.badSegments.reduce((sum, s) => sum + s.estLossVnd, 0);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
    }
  }, [editing]);

  const save = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== block.takeawayRule) {
      onSaveRule(next);
    }
  };

  return (
    <div className="cos-blk-body">
      <section className="cos-blk-sec" aria-label={localize('com_cos_mkt_funnel')}>
        <h4 className="cos-blk-sec-h">{localize('com_cos_mkt_funnel')}</h4>
        <ol className="cos-funnel">
          {block.tiers.map((tier) => (
            <li key={tier.key} className="cos-funnel-row" data-tier={tier.key}>
              <span className="cos-funnel-label">
                {tier.label || localize(TIER_LABEL[tier.key])}
              </span>
              <span className="cos-funnel-track">
                <i
                  className="cos-funnel-bar"
                  style={{ width: `${Math.max(18, Math.round((tier.valueVnd / max) * 100))}%` }}
                />
              </span>
              <strong className="cos-funnel-val num">{formatMoney(tier.valueVnd)}</strong>
              <Src source={tier.source} />
            </li>
          ))}
        </ol>
        {synthetic && <p className="cos-muted cos-small cos-m0">{localize('com_cos_mkt_synth')}</p>}
      </section>

      <div className="cos-seg-contrast">
        <section className="cos-contrast-col" data-tone="good">
          <h4 className="cos-blk-sec-h">{localize('com_cos_mkt_good')}</h4>
          {block.goodSegments.length === 0 && (
            <p className="cos-muted cos-small cos-m0">{localize('com_cos_blk_no_data')}</p>
          )}
          {block.goodSegments.map((seg) => (
            <div key={seg.name} className="cos-contrast-item">
              <strong>{seg.name}</strong>
              <span className="num">
                {localize('com_cos_mkt_good_line', {
                  share: formatNumber(seg.sharePct, 0),
                  margin: formatNumber(seg.marginPct, 0),
                  days: formatNumber(seg.payDays, 0),
                })}
              </span>
              <Src source={seg.source} />
            </div>
          ))}
        </section>
        <section className="cos-contrast-col" data-tone="bad">
          <h4 className="cos-blk-sec-h">
            {localize('com_cos_mkt_bad')}
            {totalLeak > 0 && (
              <b className="num cos-contrast-total">
                {localize('com_cos_mkt_leak_year', { money: formatMoney(totalLeak) })}
              </b>
            )}
          </h4>
          {block.badSegments.length === 0 && (
            <p className="cos-muted cos-small cos-m0">{localize('com_cos_blk_no_data')}</p>
          )}
          {block.badSegments.map((seg) => (
            <div key={seg.name} className="cos-contrast-item">
              <strong>{seg.name}</strong>
              <span>{seg.issue}</span>
              <span className="num cos-contrast-loss">
                {localize('com_cos_mkt_leak_year', { money: formatMoney(seg.estLossVnd) })}
              </span>
              <Src source={seg.source} />
            </div>
          ))}
        </section>
      </div>

      {block.competitors.length > 0 && (
        <section className="cos-blk-sec">
          <h4 className="cos-blk-sec-h">{localize('com_cos_mkt_competitors')}</h4>
          <div className="cos-comp-grid">
            {block.competitors.map((c) => (
              <article key={c.name} className="cos-comp-card">
                <header>
                  <strong>{c.name}</strong>
                  <Src source={c.source} />
                </header>
                <p>
                  <b>{localize('com_cos_mkt_edge')}</b> {c.edge}
                </p>
                <p>
                  <b>{localize('com_cos_mkt_weak')}</b> {c.weakness}
                </p>
                {c.pressureNote && <p className="cos-muted">{c.pressureNote}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {block.lossLog.length > 0 && (
        <section className="cos-blk-sec">
          <h4 className="cos-blk-sec-h">{localize('com_cos_mkt_losslog')}</h4>
          <ul className="cos-loss-log">
            {block.lossLog.map((entry, idx) => (
              <li key={`${entry.customer}-${idx}`}>
                <strong>{entry.customer}</strong>
                <span>{entry.reason}</span>
                <b className="num">{formatMoney(entry.amountVnd)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cos-takeaway">
        <span className="cos-takeaway-k">{localize('com_cos_mkt_rule')}</span>
        {editing ? (
          <input
            ref={inputRef}
            className="cos-input cos-takeaway-input"
            value={draft}
            maxLength={300}
            aria-label={localize('com_cos_mkt_rule')}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
              if (e.key === 'Escape') {
                setDraft(block.takeawayRule);
                setEditing(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="cos-takeaway-text"
            disabled={synthetic || busy || block.locked}
            onClick={() => {
              setDraft(block.takeawayRule);
              setEditing(true);
            }}
            aria-label={localize('com_cos_mkt_rule_edit')}
          >
            <span>{block.takeawayRule}</span>
            {!synthetic && !block.locked && <Pencil size={13} aria-hidden="true" />}
          </button>
        )}
      </section>
    </div>
  );
}

function SwotBlock({ block, doc }: { block: CeoSwotBlock; doc: CeoPlanDoc }) {
  const localize = useLocalize();
  return (
    <div className="cos-blk-body">
      <PairedMatrix2x2
        title={localize('com_cos_swot_matrix_title')}
        sub={localize('com_cos_swot_matrix_sub')}
        strengths={block.strengths}
        weaknesses={block.weaknesses}
        opportunities={block.opportunities}
        threats={block.threats}
        moves={block.towsMoves}
        titles={{
          strengths: localize('com_cos_swot_s'),
          weaknesses: localize('com_cos_swot_w'),
          opportunities: localize('com_cos_swot_o'),
          threats: localize('com_cos_swot_t'),
        }}
      />

      <section className="cos-constraint">
        <div>
          <span className="cos-takeaway-k">{localize('com_cos_pitch_bottleneck')}</span>
          <strong>{doc.content.bottleneck || localize('com_cos_blk_no_data')}</strong>
        </div>
        {doc.content.notDo.length > 0 && (
          <div>
            <span className="cos-takeaway-k">{localize('com_cos_swot_notdo')}</span>
            <ul>
              {doc.content.notDo.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

function OptionsBlock({
  block,
  doc,
  busy,
  onSelect,
  onToggleTrigger,
}: {
  block: CeoOptionsBlock;
  doc: CeoPlanDoc;
  busy: boolean;
  onSelect: (key: 'A' | 'B' | 'C') => void;
  onToggleTrigger: (id: string) => void;
}) {
  const localize = useLocalize();
  return (
    <div className="cos-blk-body">
      <p className="cos-options-q">{block.question}</p>
      <OptionStressTableCard
        block={{
          type: 'option_stress_table',
          title: localize('com_cos_opt_stress_title'),
          options: block.choices.map((choice) => ({
            key: choice.key,
            label: choice.title,
            upfrontCashVnd: choice.upfrontVnd,
            paybackMonths: choice.paybackMonths > 0 ? choice.paybackMonths : null,
            stressRunwayMonths: null,
            verdict: choice.riskNote,
            recommended: choice.recommended,
          })),
        }}
      />
      <div className="cos-options-grid">
        {block.choices.map((choice) => {
          const selected = block.selectedKey === choice.key;
          return (
            <article
              key={choice.key}
              className="cos-option-card"
              data-selected={selected || undefined}
              data-recommended={choice.recommended || undefined}
            >
              <header>
                <span className="cos-option-key">{choice.key}</span>
                <strong>{choice.title}</strong>
                {choice.recommended && (
                  <span className="cos-reco-badge">{localize('com_cos_recommended')}</span>
                )}
              </header>
              <p className="cos-muted cos-small">{choice.summary}</p>
              <dl className="cos-option-stats num">
                <div>
                  <dt>{localize('com_cos_opt_upfront')}</dt>
                  <dd>{formatMoney(choice.upfrontVnd)}</dd>
                </div>
                <div>
                  <dt>{localize('com_cos_opt_upside')}</dt>
                  <dd>{formatMoney(choice.upsideVnd)}</dd>
                </div>
                <div>
                  <dt>{localize('com_cos_opt_payback')}</dt>
                  <dd>
                    {localize('com_cos_months_unit', { n: formatNumber(choice.paybackMonths) })}
                  </dd>
                </div>
              </dl>
              <p className="cos-option-risk">
                <AlertTriangle size={13} aria-hidden="true" />
                <span>{choice.riskNote}</span>
              </p>
              <footer>
                <Src source={choice.source} />
                <button
                  type="button"
                  className={`cos-btn cos-btn-sm ${selected ? '' : 'cos-btn-pri'}`}
                  aria-pressed={selected}
                  disabled={busy || block.locked}
                  onClick={() => onSelect(choice.key)}
                >
                  {localize(selected ? 'com_cos_opt_selected' : 'com_cos_opt_select')}
                </button>
              </footer>
            </article>
          );
        })}
      </div>

      {block.ifThenRules.length > 0 && (
        <section className="cos-blk-sec">
          <h4 className="cos-blk-sec-h">{localize('com_cos_ifthen_title')}</h4>
          <ul className="cos-ifthen">
            {block.ifThenRules.map((rule) => {
              const hit = rule.status === 'triggered';
              return (
                <li key={rule.id} className="cos-ifthen-row" data-hit={hit || undefined}>
                  <div className="cos-ifthen-copy">
                    <span>
                      <b>{localize('com_cos_ifthen_if')}</b> {rule.trigger.replace(/^nếu\s+/i, '')}
                    </span>
                    <span>
                      <b>{localize('com_cos_ifthen_then')}</b> {rule.action}
                    </span>
                  </div>
                  <span className="cos-mini-pill" data-kind="owner">
                    {roleName(doc.content.roles, rule.ownerRole)}
                  </span>
                  <button
                    type="button"
                    className="cos-trigger-btn"
                    data-hit={hit || undefined}
                    aria-pressed={hit}
                    disabled={busy || block.locked}
                    onClick={() => onToggleTrigger(rule.id)}
                  >
                    {localize(hit ? 'com_cos_ifthen_hit' : 'com_cos_ifthen_watch')}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * Blocks 1–3 of the strategy canvas (market, SWOT/TOWS, options/if-then). Used on /plan/strategy
 * and as the live right-hand stage in the advisor chat.
 */
export default function StrategyBlocks({
  doc,
  overview,
  tab: controlledTab,
  onTabChange,
  variant = 'page',
}: {
  doc: CeoPlanDoc;
  overview?: CeoOverview;
  tab?: StrategyTab;
  onTabChange?: (tab: StrategyTab) => void;
  variant?: 'page' | 'stage';
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { company, toast, askAdvisor } = useCeo();
  const patchBlocks = useCeoPatchBlocksMutation(company.id);
  const [localTab, setLocalTab] = useState<StrategyTab>('overview');
  const [optimistic, setOptimistic] = useState<{
    selectedKey?: 'A' | 'B' | 'C';
    toggled: string[];
    locked: Partial<Record<CanvasBlockKey, boolean>>;
  }>({ toggled: [], locked: {} });
  const tab = controlledTab ?? localTab;
  const setTab = (next: StrategyTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    setOptimistic({ toggled: [], locked: {} });
  }, [doc.id, doc.updatedAt]);

  const sb = doc.content.strategyBlocks;
  const resolved = useMemo(() => resolveCeoCompanyFinancials(company), [company]);
  const progress = useMemo(
    () => computeStrategyBlockProgress(doc.content, overview?.weekly?.content, doc.status),
    [doc.content, overview?.weekly?.content, doc.status],
  );

  const lockedOf = (key: CanvasBlockKey): boolean => {
    if (optimistic.locked[key] != null) {
      return Boolean(optimistic.locked[key]);
    }
    return Boolean(sb?.[key]?.locked);
  };

  const baseMarket =
    sb?.market ??
    fallbackMarket(doc, { value: resolved.annualRevenueVnd, estimated: resolved.revenueEstimated });
  const market: CeoMarketBlock = { ...baseMarket, locked: lockedOf('market') };
  const swot: CeoSwotBlock = { ...(sb?.swot ?? fallbackSwot(doc)), locked: lockedOf('swot') };
  const options: CeoOptionsBlock | undefined = sb?.options
    ? {
        ...sb.options,
        locked: lockedOf('options'),
        selectedKey: optimistic.selectedKey ?? sb.options.selectedKey,
        ifThenRules: sb.options.ifThenRules.map((rule) =>
          optimistic.toggled.includes(rule.id)
            ? { ...rule, status: rule.status === 'triggered' ? 'watching' : 'triggered' }
            : rule,
        ),
      }
    : undefined;
  const hasAny = Boolean(sb?.market || sb?.swot || sb?.options);
  const lockedCount =
    progress.lockedCount +
    CANVAS_BLOCKS.reduce((sum, key) => {
      const override = optimistic.locked[key];
      if (override == null || override === Boolean(sb?.[key]?.locked)) {
        return sum;
      }
      return sum + (override ? 1 : -1);
    }, 0);

  const patch = (
    body: Parameters<typeof patchBlocks.mutate>[0]['patch'],
    onDone?: () => void,
    onFail?: () => void,
  ) =>
    patchBlocks.mutate(
      { docId: doc.id, patch: body },
      {
        onSuccess: () => onDone?.(),
        onError: () => {
          onFail?.();
          toast(localize('com_cos_error_generic'));
        },
      },
    );

  const toggleLock = (key: CanvasBlockKey, locked: boolean) => {
    setOptimistic((prev) => ({ ...prev, locked: { ...prev.locked, [key]: locked } }));
    patch(
      { blockKey: key, locked },
      () => toast(localize(locked ? 'com_cos_blk_toast_locked' : 'com_cos_blk_toast_unlocked')),
      () =>
        setOptimistic((prev) => {
          const next = { ...prev.locked };
          delete next[key];
          return { ...prev, locked: next };
        }),
    );
  };

  const challenge = (key: CanvasBlockKey) =>
    askAdvisor(
      localize('com_cos_blk_challenge_text', { block: localize(BLOCK_META[key].title) }),
      BLOCK_META[key].skill,
    );

  const refresh = (skill: CeoSkillMode) => askAdvisor(localize('com_cos_blk_refresh_text'), skill);

  const nextOf = (key: CanvasBlockKey) => () => {
    const idx = CANVAS_BLOCKS.indexOf(key);
    const next = CANVAS_BLOCKS[idx + 1];
    if (next) {
      setTab(next);
      return;
    }
    navigate(PLAN_PATHS.plan);
  };

  const visible = (key: CanvasBlockKey) => tab === 'overview' || tab === key;
  const redLines = doc.content.redLines ?? sb?.redLines ?? [];
  const bets = doc.content.strategicBets ?? sb?.strategicBets ?? [];
  const showDirection =
    variant === 'page' && tab === 'overview' && (redLines.length > 0 || bets.length > 0);

  return (
    <div className={`cos-strategy cos-strategy-${variant}`}>
      <PillTabs<StrategyTab>
        id={`strategy-${variant}`}
        label={localize('com_cos_dest_strategy')}
        active={tab}
        onChange={setTab}
        tabs={[
          ...(variant === 'page'
            ? [{ key: 'overview' as const, label: localize('com_cos_blk_tab_overview') }]
            : []),
          ...CANVAS_BLOCKS.map((key) => ({ key, label: localize(BLOCK_META[key].tab) })),
        ]}
        trailing={
          <span className="cos-progress-pill num" data-done={lockedCount === 5 || undefined}>
            <ShieldCheck size={13} aria-hidden="true" />
            {localize('com_cos_blk_progress', { n: lockedCount, total: 5 })}
          </span>
        }
      />

      {!hasAny && (
        <div className="cos-banner cos-banner-info" role="note">
          <span className="cos-grow">{localize('com_cos_blk_synth_banner')}</span>
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-pri"
            onClick={() => refresh('market-scan')}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {localize('com_cos_blk_refresh')}
          </button>
        </div>
      )}

      {showDirection && (
        <section className="cos-blk-card cos-direction" data-testid="cos-direction">
          {redLines.length > 0 && (
            <div className="cos-blk-body">
              <h3 className="cos-blk-sec-h">{localize('com_cos_redlines_title')}</h3>
              <p className="cos-muted cos-small cos-m0">{localize('com_cos_redlines_sub')}</p>
              <div className="cos-viz-stack">
                {redLines.map((line) => (
                  <BulletToleranceGauge
                    key={line.id}
                    line={line}
                    onTriggerAction={() => askAdvisor(line.autoRule)}
                  />
                ))}
              </div>
            </div>
          )}
          {bets.length > 0 && (
            <div className="cos-blk-body">
              <h3 className="cos-blk-sec-h">{localize('com_cos_bets_title')}</h3>
              <p className="cos-muted cos-small cos-m0">{localize('com_cos_bets_sub')}</p>
              <div className="cos-viz-stack">
                {bets.map((bet) => (
                  <StageGateTimeline key={bet.id} bet={bet} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {visible('market') && (
        <section
          className="cos-blk-card"
          data-block="market"
          data-locked={lockedOf('market') || undefined}
        >
          <LockBar
            blockKey="market"
            locked={lockedOf('market')}
            busy={patchBlocks.isLoading}
            canLock={Boolean(sb?.market)}
            onToggle={(locked) => toggleLock('market', locked)}
            onChallenge={() => challenge('market')}
            onNext={nextOf('market')}
          />
          <MarketBlock
            block={market}
            synthetic={!sb?.market}
            busy={patchBlocks.isLoading}
            onSaveRule={(takeawayRule) => patch({ blockKey: 'market', takeawayRule })}
          />
        </section>
      )}

      {visible('swot') && (
        <section
          className="cos-blk-card"
          data-block="swot"
          data-locked={lockedOf('swot') || undefined}
        >
          <LockBar
            blockKey="swot"
            locked={lockedOf('swot')}
            busy={patchBlocks.isLoading}
            canLock={Boolean(sb?.swot)}
            onToggle={(locked) => toggleLock('swot', locked)}
            onChallenge={() => challenge('swot')}
            onNext={nextOf('swot')}
          />
          <SwotBlock block={swot} doc={doc} />
        </section>
      )}

      {visible('options') && (
        <section
          className="cos-blk-card"
          data-block="options"
          data-locked={lockedOf('options') || undefined}
        >
          <LockBar
            blockKey="options"
            locked={lockedOf('options')}
            busy={patchBlocks.isLoading}
            canLock={Boolean(sb?.options)}
            onToggle={(locked) => toggleLock('options', locked)}
            onChallenge={() => challenge('options')}
            onNext={nextOf('options')}
          />
          {options ? (
            <OptionsBlock
              block={options}
              doc={doc}
              busy={patchBlocks.isLoading}
              onSelect={(key) => {
                const prev = optimistic.selectedKey;
                setOptimistic((o) => ({ ...o, selectedKey: key }));
                patch({ blockKey: 'options', selectedOptionKey: key }, undefined, () =>
                  setOptimistic((o) => ({ ...o, selectedKey: prev })),
                );
              }}
              onToggleTrigger={(id) => {
                const flip = (o: typeof optimistic) => ({
                  ...o,
                  toggled: o.toggled.includes(id)
                    ? o.toggled.filter((t) => t !== id)
                    : [...o.toggled, id],
                });
                setOptimistic(flip);
                patch({ blockKey: 'options', toggleTriggerId: id }, undefined, () =>
                  setOptimistic(flip),
                );
              }}
            />
          ) : (
            <div className="cos-blk-body cos-blk-empty">
              <p className="cos-muted">{localize('com_cos_opt_empty')}</p>
              <button
                type="button"
                className="cos-btn cos-btn-sm"
                onClick={() => refresh('options-gate')}
              >
                <RefreshCw size={14} aria-hidden="true" />
                {localize('com_cos_blk_refresh')}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
