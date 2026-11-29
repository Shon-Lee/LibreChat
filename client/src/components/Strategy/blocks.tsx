import { Fragment } from 'react';
import { X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type {
  StrategyProvenance,
  StrategyQuantity,
  StrategyRecord,
  StrategyText,
} from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import type { SourceInfo } from './format';
import { describeProvenance, formatNumber, plainText } from './format';
import { Btn, ProvenanceLabel, Q, Sources, Txt } from './ui';
import { STRATEGY_BASE } from './shared';
import { useAdvisor } from './Advisor';
import { useLocalize } from '~/hooks';
import { Ico } from './icons';
import { cn } from '~/utils';

export type Block = StrategyRecord<'block'>;
export type Evidence = NonNullable<Block['evidence']>;
type Sourced = Record<string, SourceInfo>;
type Tag = { tone: string; text: StrategyText };

/** `lb`/`pc` tone classes; neutral has none. */
function tone(value?: string): string | undefined {
  return value && value !== 'neutral' ? value : undefined;
}

function collect(value: unknown, out: StrategyProvenance[]) {
  if (Array.isArray(value)) {
    value.forEach((item) => collect(item, out));
    return;
  }
  if (!value || typeof value !== 'object') return;
  const item = value as Record<string, unknown>;
  if (item.provenance && typeof item.provenance === 'object') {
    out.push(item.provenance as StrategyProvenance);
  }
  Object.entries(item).forEach(([key, child]) => {
    if (key !== 'provenance') collect(child, out);
  });
}

/** Every source behind a record's words and numbers, found wherever they sit in it. */
export function provenancesIn(value: unknown): StrategyProvenance[] {
  const out: StrategyProvenance[] = [];
  collect(value, out);
  return out;
}

/** The chips under a block: the sources it names, else every source inside it. */
export function blockSources(block: Block): StrategyProvenance[] {
  return block.sources?.length ? block.sources : provenancesIn(block);
}

/** Blocks of one slot in reading order. */
export function slotBlocks(blocks: Block[], slot: Block['slot']): Block[] {
  return blocks.filter((block) => block.slot === slot).sort((a, b) => a.order - b.order);
}

/** A big figure as the mockup prints it: the number, then its unit in small type. */
export function Figure({ quantity, sources }: { quantity: StrategyQuantity; sources?: Sourced }) {
  const localize = useLocalize();
  const p = quantity.provenance;
  const title = describeProvenance(
    p,
    localize,
    p.kind === 'web' ? sources?.[p.sourceId] : undefined,
  );
  return (
    <span title={title}>
      {formatNumber(quantity.value)}
      <small>{quantity.unit}</small>
    </span>
  );
}

function TagChip({ tag, sources, pill }: { tag: Tag; sources: Sourced; pill?: boolean }) {
  return (
    <span className={cn(pill ? 'pc' : 'lb', tone(tag.tone))}>
      <Txt value={tag.text} sources={sources} />
    </span>
  );
}

function State({ state, sources }: { state: NonNullable<Block['state']>; sources: Sourced }) {
  if (state.tone)
    return (
      <span className={cn('pc', tone(state.tone))}>
        <Ico n="clock" size="xs" />
        <Txt value={state.text} sources={sources} />
      </span>
    );
  return (
    <span className="sc">
      {state.mark !== 'none' && <span className={cn('st', state.mark)} />}
      <Txt value={state.text} sources={sources} />
    </span>
  );
}

const gridKeys: Record<'push' | 'hold' | 'low', TranslationKeys> = {
  push: 'com_ceo_block_push',
  hold: 'com_ceo_block_hold',
  low: 'com_ceo_block_low',
};

const seriesKeys: Record<'good' | 'base' | 'bad' | 'actual', TranslationKeys> = {
  good: 'com_ceo_chart_good',
  base: 'com_ceo_chart_base',
  bad: 'com_ceo_chart_bad',
  actual: 'com_ceo_chart_actual',
};

/** Cash at month end under three scenarios, against the safety floor (mockup "Tiền 12 tháng"). */
export function CashChart({
  chart,
  sources,
  narrow,
}: {
  chart: NonNullable<Block['chart']>;
  sources: Sourced;
  /** The half-width drawing of the mockup, for a column next to an open evidence panel. */
  narrow?: boolean;
}) {
  const localize = useLocalize();
  const months = Math.max(...chart.series.map((series) => series.from + series.values.length));
  const values = chart.series.flatMap((series) => series.values).concat(chart.floor.value);
  const top = Math.max(5, Math.ceil(Math.max(...values) / 5) * 5);
  const width = narrow ? 640 : 1260;
  const height = narrow ? 170 : 184;
  const base = narrow ? 150 : 160;
  const left = narrow ? 34 : 60;
  const right = width - (narrow ? 10 : 20);
  const step = months > 1 ? (right - left) / (months - 1) : 0;
  const x = (index: number) => left + index * step;
  const y = (value: number) => base - (value / top) * (base - 10);
  const startMonth = Number(chart.start.slice(5, 7));
  const unit = chart.floor.unit;
  const today = Math.max(0, chart.today - 0.4);
  const order: (typeof chart.series)[number]['kind'][] = ['good', 'base', 'bad'];
  const lines = [...chart.series].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return (
    <>
      <div className="chart-cap">
        <b className="ink">{localize('com_ceo_chart_title')}</b>
        {(['good', 'base', 'bad', 'actual'] as const).map((kind) => (
          <span key={kind} className="row g5">
            <i className={cn('lgd', kind)} />
            {localize(seriesKeys[kind])}
          </span>
        ))}
        <span className="row g5">
          <i className="lgd floor" />
          {localize('com_ceo_chart_floor', { 0: `${formatNumber(chart.floor.value)} ${unit}` })}
        </span>
        <span className="grow" />
        {chart.alert && <TagChip tag={chart.alert} sources={sources} />}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        className="cash"
        role="img"
        aria-label={localize('com_ceo_chart_title')}
      >
        <line x1={left} y1={base} x2={right} y2={base} className="ax" />
        <line x1={left} y1={y(top / 2)} x2={right} y2={y(top / 2)} className="gl" />
        <line x1={left} y1={y(top)} x2={right} y2={y(top)} className="gl" />
        <text x={left - 8} y={base + 3} textAnchor="end" className="tk">
          0
        </text>
        <text x={left - 8} y={y(top / 2) + 3} textAnchor="end" className="tk">
          {formatNumber(top / 2)}
          {narrow ? '' : ` ${unit}`}
        </text>
        <text x={left - 8} y={y(top) + 3} textAnchor="end" className="tk">
          {formatNumber(top)}
          {narrow ? '' : ` ${unit}`}
        </text>
        <rect
          x={x(chart.today)}
          y="6"
          width={right - x(chart.today)}
          height={base - 6}
          className="ahead"
        />
        <line
          x1={left}
          y1={y(chart.floor.value)}
          x2={right}
          y2={y(chart.floor.value)}
          className="floor"
        />
        {lines
          .filter((series) => series.kind !== 'actual')
          .map((series) => (
            <polyline
              key={series.kind}
              className={cn('ln', series.kind)}
              points={series.values
                .map((value, index) => `${x(series.from + index)},${y(value)}`)
                .join(' ')}
            />
          ))}
        {chart.series
          .filter((series) => series.kind === 'actual')
          .flatMap((series) =>
            series.values.map((value, index) => (
              <circle
                key={`${series.kind}-${index}`}
                cx={x(series.from + index)}
                cy={y(value)}
                r="4.5"
                className="dot"
              />
            )),
          )}
        <line x1={x(today)} y1="6" x2={x(today)} y2={base} className="now" />
        <text x={x(today) + 4} y="18" className="nowt">
          {localize('com_ceo_chart_today')}
        </text>
        {Array.from({ length: months }, (_, index) => (
          <text key={index} x={x(index)} y={height - 4} textAnchor="middle" className="mo">
            {localize('com_ceo_chart_month', { 0: ((startMonth - 1 + index) % 12) + 1 })}
          </text>
        ))}
      </svg>
    </>
  );
}

function Winds({ winds, sources }: { winds: NonNullable<Block['winds']>; sources: Sourced }) {
  const localize = useLocalize();
  return (
    <div className="twoc">
      <div>
        <div className="mini">{localize('com_ceo_winds_up')}</div>
        <ul className="ul">
          {winds.up.map((text, index) => (
            <li key={index}>
              <span className="st done" />
              <Txt value={text} sources={sources} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mini">{localize('com_ceo_winds_down')}</div>
        <ul className="ul">
          {winds.down.map((item, index) => (
            <li key={index}>
              <span className={cn('bars', item.level === 'high' ? 'h' : 'm')}>
                <i />
                <i />
                <i />
              </span>
              <Txt value={item.text} sources={sources} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export { Winds };

/** One strategy-page block exactly as the mockup lays it out. */
export function BlockCard({
  block,
  sources,
  picked,
  compact,
  narrow,
  onEvidence,
}: {
  block: Block;
  sources: Sourced;
  picked?: boolean;
  /** Laid out in one narrow column (an evidence panel is open beside it). */
  narrow?: boolean;
  /** Only the header and conclusion, for a block next to an open evidence panel. */
  compact?: boolean;
  onEvidence?: () => void;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const advisor = useAdvisor();
  const ask = () => advisor.open(localize('com_ceo_block_ask', { 0: plainText(block.title) }));
  return (
    <section
      className={cn(
        'bk',
        block.size === 'two' && 's2',
        block.size === 'full' && 'sf',
        picked && 'pick',
      )}
      aria-label={plainText(block.title)}
    >
      <div className="bh">
        {block.icon && <Ico n={block.icon} size="sm" />}
        <Txt value={block.title} sources={sources} />
        <span className="grow" />
        {block.state && <State state={block.state} sources={sources} />}
      </div>
      {block.conclusion && (
        <div className="cc">
          <Txt value={block.conclusion} sources={sources} />
        </div>
      )}
      {!compact && (
        <>
          {block.big && (
            <div className="row g10">
              <div className="big">
                <Figure quantity={block.big.quantity} sources={sources} />
              </div>
              {block.big.tag && (
                <span className={cn('lb', tone(block.big.tag.tone))}>
                  <span className="dot" />
                  <Txt value={block.big.tag.text} sources={sources} />
                </span>
              )}
            </div>
          )}
          {block.chain && (
            <>
              <div className="aorlbl">
                {block.chain.map((node, index) => (
                  <Fragment key={index}>
                    {index > 0 && <span />}
                    <span>
                      <Txt value={node.stage} sources={sources} />
                    </span>
                  </Fragment>
                ))}
              </div>
              <div className="aor">
                {block.chain.map((node, index) => (
                  <Fragment key={index}>
                    {index > 0 && (
                      <div className="ar" aria-hidden="true">
                        <Ico n="left" size="sm" />
                      </div>
                    )}
                    <div
                      className={cn(
                        'nd',
                        node.mode === 'short' && 'off',
                        node.mode === 'act' && 'act',
                      )}
                    >
                      <span className="h">
                        <Txt value={node.label} sources={sources} />
                      </span>
                      <span className="v">
                        <Figure quantity={node.quantity} sources={sources} />
                      </span>
                      <span className="q muted">
                        <Txt value={node.note} sources={sources} />
                      </span>
                      <span className="q">
                        {node.tag ? (
                          <TagChip tag={node.tag} sources={sources} />
                        ) : (
                          <ProvenanceLabel
                            provenance={node.quantity.provenance}
                            sources={sources}
                          />
                        )}
                      </span>
                    </div>
                  </Fragment>
                ))}
              </div>
            </>
          )}
          {block.tiles && (
            <div className="tiles">
              {block.tiles.map((tile, index) => (
                <div key={index} className="tile">
                  <span className="l">
                    <Txt value={tile.label} sources={sources} />
                    <span className="grow" />
                    <ProvenanceLabel provenance={tile.quantity.provenance} sources={sources} />
                  </span>
                  <span className="v">
                    <Figure quantity={tile.quantity} sources={sources} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {block.chart && <CashChart chart={block.chart} sources={sources} narrow={narrow} />}
          {block.grid && (
            <div className="nine">
              {block.grid.map((cell, index) => (
                <div key={index} className={cell.mode}>
                  <Txt value={cell.label} sources={sources} />
                  <span>{localize(gridKeys[cell.mode])}</span>
                </div>
              ))}
            </div>
          )}
          {block.checks?.map((check, index) => (
            <div key={index} className="ck">
              <span className="st done" />
              <span>
                <b>
                  <Txt value={check.label} sources={sources} />
                </b>{' '}
                <Txt value={check.text} sources={sources} />
              </span>
            </div>
          ))}
          {block.rows && (
            <div className="prow">
              {block.rows.map((row, index) => (
                <Fragment key={index}>
                  <div className="l">
                    <Txt value={row.label} sources={sources} />
                  </div>
                  <div>
                    <Txt value={row.text} sources={sources} />
                  </div>
                </Fragment>
              ))}
            </div>
          )}
          {block.table && (
            <div className="tbl grid6" role="table">
              <div className="th" role="row">
                {block.table.columns.map((column, index) => (
                  <span
                    key={index}
                    role="columnheader"
                    className={cn(block.table?.right?.includes(index) && 'r')}
                  >
                    <Txt value={column} sources={sources} />
                  </span>
                ))}
              </div>
              {block.table.rows.map((row, rowIndex) => (
                <div key={rowIndex} className={cn('tr', row.self && 'self')} role="row">
                  {row.cells.map((cell, index) => (
                    <span
                      key={index}
                      role="cell"
                      className={cn(
                        block.table?.right?.includes(index) && 'r tnum',
                        row.strong && index <= 1 && 'b',
                        row.self && index >= 4 && 'muted',
                      )}
                    >
                      <Txt value={cell} sources={sources} />
                      {index === 0 && row.tag && (
                        <>
                          {' '}
                          <TagChip tag={row.tag} sources={sources} />
                        </>
                      )}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
          {block.ranked && (
            <div className="tbl">
              {block.ranked.map((item, index) => (
                <div key={index} className="tr rk">
                  <span className={cn('lb w96', tone(item.tag.tone))}>
                    <Txt value={item.tag.text} sources={sources} />
                  </span>
                  <span className="pl8 grow">
                    <Txt value={item.text} sources={sources} />
                  </span>
                  <span className={cn('tnum', index === 0 && 'b')}>
                    <Q quantity={item.share} sources={sources} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {block.risks && (
            <div className="tbl">
              {block.risks.map((risk, index) => (
                <div key={index} className={cn('tr risk', risk.level === 'now' && 'hitr')}>
                  {risk.level === 'now' ? (
                    <span className="prio u">!</span>
                  ) : (
                    <span className={cn('bars', risk.level === 'high' ? 'h' : 'm')}>
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                  <div className="grow">
                    <div className="fw5">
                      <Txt value={risk.title} sources={sources} />
                    </div>
                    <div className="muted sm2">
                      <Txt value={risk.detail} sources={sources} />
                    </div>
                  </div>
                  <TagChip tag={risk.tag} sources={sources} pill />
                </div>
              ))}
            </div>
          )}
          {block.winds && <Winds winds={block.winds} sources={sources} />}
          {block.callout && (
            <div className={cn('callout', block.callout.tone === 'blue' && 'blue')} role="note">
              <Ico n="info" size="sm" className="mt2" />
              <span>
                <b>
                  <Txt value={block.callout.lead} sources={sources} />
                </b>
                <Txt value={block.callout.text} sources={sources} />
              </span>
            </div>
          )}
        </>
      )}
      <div className="bft">
        <Sources provenances={blockSources(block)} sources={sources} />
        {block.footer && (
          <span className="muted">
            <Txt value={block.footer} sources={sources} />
          </span>
        )}
        <span className="sp" />
        <button type="button" className="lk" disabled={!advisor.ready} onClick={ask}>
          {localize('com_ceo_ask_assistant')}
        </button>
        {block.link && (
          <button
            type="button"
            className="lk"
            onClick={() => navigate(`${STRATEGY_BASE}/${block.link?.to}`)}
          >
            <Txt value={block.link.label} sources={sources} />
          </button>
        )}
        {block.evidence && onEvidence && (
          <button type="button" className={cn('lk', picked && 'on')} onClick={onEvidence}>
            {localize('com_ceo_see_evidence')}
          </button>
        )}
      </div>
    </section>
  );
}

const signPrefix: Record<'start' | 'minus' | 'total', string> = {
  start: '',
  minus: '− ',
  total: '= ',
};

/**
 * "Căn cứ": what a conclusion stands on — the cash waterfall, sourced facts, the arithmetic run by
 * the machine, what is still unknown and how it would change the answer, and the number's history.
 */
export function EvidencePanel({
  crumb,
  evidence,
  sources,
  market,
  onClose,
}: {
  crumb: StrategyText;
  evidence: Evidence;
  sources: Sourced;
  /** The market's counting panel names its sections a little differently. */
  market?: boolean;
  onClose?: () => void;
}) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const title = evidence.title ?? crumb;
  return (
    <aside className="pn aside wide ev" aria-label={localize('com_ceo_market_evidence')}>
      <div className="ptab">
        <span className="row muted sm2 g6">
          <Ico n="book" size="sm" />
          {localize('com_ceo_market_evidence')}
          <Ico n="cr" size="xs" />
          <span className="ink">
            <Txt value={crumb} sources={sources} />
          </span>
        </span>
        <span className="grow" />
        {onClose && (
          <Btn
            ghost
            small
            className="ic"
            icon={X}
            aria-label={localize('com_ceo_close')}
            onClick={onClose}
          />
        )}
      </div>
      <div className="pnbody">
        <div>
          <h2 className="evh">
            <Txt value={title} sources={sources} />
          </h2>
          {evidence.conclusion && (
            <p className="muted sm2">
              <Txt value={evidence.conclusion} sources={sources} />
            </p>
          )}
        </div>
        {evidence.waterfall && (
          <div className="evs">
            <h4>
              <Ico n="money" size="xs" />
              <Txt value={evidence.waterfall.title} sources={sources} />
              <span className="grow" />
              {evidence.waterfall.confirmed && (
                <span className="lb green">
                  <Txt value={evidence.waterfall.confirmed} sources={sources} />
                </span>
              )}
            </h4>
            <div className="wf">
              {evidence.waterfall.rows.map((row, index) => (
                <div
                  key={index}
                  className={cn('wr', row.sign === 'minus' && 'm', row.sign === 'total' && 't')}
                >
                  <span>
                    {signPrefix[row.sign]}
                    <Txt value={row.label} sources={sources} />
                  </span>
                  <span className="wv">
                    <Q quantity={row.quantity} sources={sources} />
                  </span>
                  {row.sign === 'total' ? (
                    <span className="muted sm2">
                      <Txt value={row.note} sources={sources} />
                    </span>
                  ) : (
                    <ProvenanceLabel provenance={row.quantity.provenance} sources={sources} />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {evidence.facts && (
          <div className="evs">
            <h4>
              <Ico n="sheet" size="xs" />
              {localize(
                evidence.waterfall ? 'com_ceo_evidence_more_facts' : 'com_ceo_market_facts',
              )}
            </h4>
            <div>
              {evidence.facts.map((fact, index) => (
                <div key={index} className="evr">
                  <span className="k2">
                    <Txt value={fact.label} sources={sources} />
                    {fact.detail && (
                      <small>
                        <Txt value={fact.detail} sources={sources} />
                      </small>
                    )}
                  </span>
                  <span className="v2">
                    <Q quantity={fact.quantity} sources={sources} />
                  </span>
                  <ProvenanceLabel provenance={fact.quantity.provenance} sources={sources} />
                </div>
              ))}
            </div>
          </div>
        )}
        {evidence.calc && (
          <div className="evs">
            <h4>
              <Ico n="chart" size="xs" />
              {localize('com_ceo_evidence_calc')}
            </h4>
            <div className="calc">
              {evidence.calc.map((line, index) => (
                <div key={index}>
                  <Txt value={line} sources={sources} />
                </div>
              ))}
              {evidence.calcNote && (
                <span className="cm">
                  <Txt value={evidence.calcNote} sources={sources} />
                </span>
              )}
            </div>
          </div>
        )}
        {evidence.unknowns && (
          <div className="evs">
            <h4>
              <Ico n="flag" size="xs" />
              {localize(market ? 'com_ceo_evidence_limits' : 'com_ceo_evidence_unknowns')}
            </h4>
            {evidence.unknowns.map((item, index) => (
              <div key={index} className="evr top">
                <span className="k2">
                  <Txt value={item.label} sources={sources} />
                  {item.detail && (
                    <small>
                      <Txt value={item.detail} sources={sources} />
                    </small>
                  )}
                </span>
                <span className="src none">
                  {localize(
                    item.state === 'none' ? 'com_ceo_market_no_number' : 'com_ceo_evidence_partial',
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
        {evidence.history &&
          (market ? (
            <History history={evidence.history} sources={sources} />
          ) : (
            <div className="evs">
              <h4>
                <Ico n="history" size="xs" />
                {localize('com_ceo_evidence_history')}
              </h4>
              <History history={evidence.history} sources={sources} />
            </div>
          ))}
        <div className="row g6">
          <Btn
            small
            disabled={!advisor.ready}
            onClick={() => advisor.open(localize('com_ceo_block_ask', { 0: plainText(title) }))}
          >
            <Ico n="ai" size="xs" />
            {localize('com_ceo_ask_assistant')}
          </Btn>
        </div>
      </div>
    </aside>
  );
}

function History({
  history,
  sources,
}: {
  history: NonNullable<Evidence['history']>;
  sources: Sourced;
}) {
  return (
    <div className="hist">
      {history.map((item, index) => (
        <span key={index}>
          {item.lead && (
            <b className="fw5">
              <Txt value={item.lead} sources={sources} />
            </b>
          )}{' '}
          <Txt value={item.text} sources={sources} />
        </span>
      ))}
    </div>
  );
}
