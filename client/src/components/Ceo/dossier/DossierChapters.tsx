import { useCallback, useId } from 'react';
import type { CeoDossierTone, CeoStrategyDossier } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { useLocalize } from '~/hooks';
import { scrollBehavior } from '../hooks';

const SEGMENT_ROW: Record<string, 'win' | 'drop' | undefined> = { good: 'win', bad: 'drop' };
export type DossierChapterKey = 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6' | 'app';
export type DossierMode = 'chapter' | 'full' | 'ea';

export const DOSSIER_CHAPTERS: {
  key: DossierChapterKey;
  num: TranslationKeys;
  label: TranslationKeys;
  kicker: TranslationKeys;
}[] = [
  { key: 'c1', num: 'com_cos_dsr_num_1', label: 'com_cos_dsr_ch1', kicker: 'com_cos_dsr_kicker_1' },
  { key: 'c2', num: 'com_cos_dsr_num_2', label: 'com_cos_dsr_ch2', kicker: 'com_cos_dsr_kicker_2' },
  { key: 'c3', num: 'com_cos_dsr_num_3', label: 'com_cos_dsr_ch3', kicker: 'com_cos_dsr_kicker_3' },
  { key: 'c4', num: 'com_cos_dsr_num_4', label: 'com_cos_dsr_ch4', kicker: 'com_cos_dsr_kicker_4' },
  { key: 'c5', num: 'com_cos_dsr_num_5', label: 'com_cos_dsr_ch5', kicker: 'com_cos_dsr_kicker_5' },
  { key: 'c6', num: 'com_cos_dsr_num_6', label: 'com_cos_dsr_ch6', kicker: 'com_cos_dsr_kicker_6' },
  {
    key: 'app',
    num: 'com_cos_dsr_num_app',
    label: 'com_cos_dsr_app',
    kicker: 'com_cos_dsr_kicker_app',
  },
];

type JumpFn = (key: DossierChapterKey) => void;

const WORKLOAD_TONE: Record<'over' | 'near' | 'ok' | 'low', CeoDossierTone> = {
  over: 'bad',
  near: 'warn',
  ok: 'neutral',
  low: 'neutral',
};

const WORKLOAD_LABEL: Record<'over' | 'near' | 'ok' | 'low', TranslationKeys> = {
  over: 'com_cos_dsr_load_over',
  near: 'com_cos_dsr_load_near',
  ok: 'com_cos_dsr_load_ok',
  low: 'com_cos_dsr_load_low',
};

const PROBABILITY_TONE: Record<'Cao' | 'Trung bình' | 'Thấp', CeoDossierTone> = {
  Cao: 'bad',
  'Trung bình': 'warn',
  Thấp: 'neutral',
};

const TIER_TONE: Record<
  'Sổ sách gốc' | 'Chủ DN xác nhận' | 'Ước tính chuẩn ngành',
  CeoDossierTone
> = {
  'Sổ sách gốc': 'good',
  'Chủ DN xác nhận': 'neutral',
  'Ước tính chuẩn ngành': 'warn',
};

function Pill({ tone = 'neutral', children }: { tone?: CeoDossierTone; children: ReactNode }) {
  return (
    <span className="dsr-pill" data-tone={tone}>
      {children}
    </span>
  );
}

function Table({
  caption,
  head,
  children,
}: {
  caption: string;
  head: ReactNode[];
  children: ReactNode;
}) {
  return (
    <div className="dsr-table-wrap">
      <table className="dsr-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((cell, index) => (
              <th key={index} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Microbar({ pct, tone = 'neutral' }: { pct: number; tone?: CeoDossierTone }) {
  const width = Math.max(2, Math.min(100, pct));
  return (
    <span className="dsr-micro-track" aria-hidden="true">
      <span className="dsr-micro-fill" data-tone={tone} style={{ width: `${width}%` }} />
    </span>
  );
}

function Section({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  return (
    <section className="dsr-sec">
      <h3 className="dsr-sec-title">
        <span>{title}</span>
        {meta ? <span className="dsr-mono">{meta}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function Footer({
  takeaway,
  citation,
  jump,
  onJump,
}: {
  takeaway: string;
  citation?: string;
  jump?: { to: DossierChapterKey; label: TranslationKeys };
  onJump: JumpFn;
}) {
  const localize = useLocalize();
  return (
    <footer className="dsr-footer">
      <p className="dsr-takeaway">
        <strong>{localize('com_cos_dsr_takeaway')}:</strong> {takeaway}
      </p>
      <div className="dsr-footer-side">
        {citation ? (
          <span className="dsr-cite">{`${localize('com_cos_dsr_source')}: ${citation}`}</span>
        ) : null}
        {jump ? (
          <button type="button" className="dsr-jump dsr-noprint" onClick={() => onJump(jump.to)}>
            {`${localize(jump.label)} →`}
          </button>
        ) : null}
      </div>
    </footer>
  );
}

function ActionHeader({ chapter, title }: { chapter: DossierChapterKey; title: string }) {
  const localize = useLocalize();
  const meta = DOSSIER_CHAPTERS.find((item) => item.key === chapter);
  return (
    <header className="dsr-action">
      <p className="dsr-kicker">{meta ? localize(meta.kicker) : ''}</p>
      <h2 className="dsr-action-title">{title}</h2>
    </header>
  );
}

function ChapterExec({ data, onJump }: { data: CeoStrategyDossier['ch1Exec']; onJump: JumpFn }) {
  const localize = useLocalize();
  return (
    <>
      <ActionHeader chapter="c1" title={data.actionTitle} />
      <div className="dsr-grid-2">
        <div className="dsr-box">
          <p className="dsr-box-title">
            <span>{localize('com_cos_dsr_situation')}</span>
          </p>
          <p className="dsr-h">{data.situation.heading}</p>
          <p className="dsr-p">{data.situation.body}</p>
        </div>
        <div className="dsr-box">
          <p className="dsr-box-title">
            <span>{localize('com_cos_dsr_decision')}</span>
            <span>{localize('com_cos_dsr_red_lines')}</span>
          </p>
          <p className="dsr-h">{data.decisionFrame.question}</p>
          <ol className="dsr-list">
            {data.decisionFrame.redLinesSummary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </div>
      </div>
      <Section title={localize('com_cos_dsr_pillars')}>
        <div className="dsr-grid-3">
          {data.pillars.map((pillar, index) => (
            <article key={pillar.id} className="dsr-card">
              <p className="dsr-box-title">
                <span className="dsr-mono">
                  {localize('com_cos_dsr_pillar_n', { n: String(index + 1).padStart(2, '0') })}
                  {` · ${pillar.window}`}
                </span>
                <Pill tone="good">{pillar.tag}</Pill>
              </p>
              <p className="dsr-h">{pillar.title}</p>
              <p className="dsr-p">{pillar.summary}</p>
              <p className="dsr-impact">{pillar.financialImpact}</p>
            </article>
          ))}
        </div>
      </Section>
      <Section title={localize('com_cos_dsr_kpis')}>
        <div className="dsr-grid-4">
          {data.headlineKpis.map((kpi) => (
            <div key={kpi.label} className="dsr-kpi" data-tone={kpi.tone}>
              <p className="dsr-kpi-val">{kpi.value}</p>
              <div className="dsr-kpi-lbl">{kpi.label}</div>
              <div className="dsr-kpi-sub">{kpi.sub}</div>
            </div>
          ))}
        </div>
      </Section>
      <Footer
        takeaway={data.takeaway}
        citation={data.citation}
        jump={{ to: 'c3', label: 'com_cos_dsr_jump_funnel' }}
        onJump={onJump}
      />
    </>
  );
}

function ChapterDiagnosis({
  data,
  onJump,
}: {
  data: CeoStrategyDossier['ch2Diagnosis'];
  onJump: JumpFn;
}) {
  const localize = useLocalize();
  const matrix = data.realityMatrix;
  const quads: { key: string; label: TranslationKeys; items: typeof matrix.strengths }[] = [
    { key: 's', label: 'com_cos_dsr_strengths', items: matrix.strengths },
    { key: 'w', label: 'com_cos_dsr_weaknesses', items: matrix.weaknesses },
    { key: 'o', label: 'com_cos_dsr_opportunities', items: matrix.opportunities },
    { key: 't', label: 'com_cos_dsr_threats', items: matrix.threats },
  ];
  return (
    <>
      <ActionHeader chapter="c2" title={data.actionTitle} />
      <Section title={localize('com_cos_dsr_market')}>
        <Table
          caption={localize('com_cos_dsr_market')}
          head={[
            localize('com_cos_dsr_col_tier'),
            localize('com_cos_dsr_col_scope'),
            localize('com_cos_dsr_col_value'),
            localize('com_cos_dsr_col_method'),
          ]}
        >
          {data.marketTiers.map((tier) => (
            <tr key={tier.tier}>
              <td>
                <strong>{tier.tier}</strong>
              </td>
              <td>{tier.scope}</td>
              <td className="dsr-r">
                <strong>{tier.valueLabel}</strong>
              </td>
              <td>{tier.methodology}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_segments')}>
        <Table
          caption={localize('com_cos_dsr_segments')}
          head={[
            localize('com_cos_dsr_col_segment'),
            localize('com_cos_dsr_col_share'),
            localize('com_cos_dsr_col_revenue'),
            localize('com_cos_dsr_col_margin'),
            localize('com_cos_dsr_col_paydays'),
            localize('com_cos_dsr_col_cash'),
            localize('com_cos_dsr_col_posture'),
          ]}
        >
          {data.customerSegments.map((seg) => (
            <tr key={seg.segment} data-row={SEGMENT_ROW[seg.tone ?? '']}>
              <td>
                <strong>{seg.segment}</strong>
              </td>
              <td className="dsr-r">{`${seg.revenueSharePct.toLocaleString('vi-VN')}%`}</td>
              <td className="dsr-r">{seg.revenueLabel}</td>
              <td className="dsr-r">
                {seg.tone === 'bad' ? (
                  <Pill tone="bad">{`${seg.netMarginPct.toLocaleString('vi-VN')}%`}</Pill>
                ) : (
                  `${seg.netMarginPct.toLocaleString('vi-VN')}%`
                )}
              </td>
              <td className="dsr-r">
                {localize('com_cos_dsr_days', { n: seg.payDays.toLocaleString('vi-VN') })}
              </td>
              <td className="dsr-r">
                <strong>{seg.annualCashContribution}</strong>
              </td>
              <td>{seg.posture}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_competitors')}>
        <Table
          caption={localize('com_cos_dsr_competitors')}
          head={[
            localize('com_cos_dsr_col_player'),
            localize('com_cos_dsr_col_price'),
            localize('com_cos_dsr_col_delivery'),
            localize('com_cos_dsr_col_credit'),
            localize('com_cos_dsr_col_weak'),
            localize('com_cos_dsr_col_counter'),
          ]}
        >
          {data.competitors.map((row) => (
            <tr key={row.name} data-row={row.isSelf ? 'self' : undefined}>
              <td>
                <strong>{row.name}</strong>
                {row.isSelf ? (
                  <>
                    {' '}
                    <Pill>{localize('com_cos_dsr_self')}</Pill>
                  </>
                ) : null}
              </td>
              <td>{row.priceAndCost}</td>
              <td>{row.deliveryAndQuality}</td>
              <td>{row.creditPolicy}</td>
              <td>{row.vulnerability}</td>
              <td>{row.counterMove}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_leakage')}>
        <div className="dsr-grid-3">
          {data.leakageRoots.map((root, index) => (
            <article key={root.id} className="dsr-card">
              <p className="dsr-box-title">
                <span className="dsr-mono">
                  {localize('com_cos_dsr_branch_n', { n: index + 1 })}
                </span>
                <Pill tone="bad">{root.annualLossLabel}</Pill>
              </p>
              <p className="dsr-h">{root.title}</p>
              <p className="dsr-p">{root.rootCause}</p>
              <p className="dsr-impact">{`→ ${root.fixPointer}`}</p>
            </article>
          ))}
        </div>
      </Section>
      <Section title={localize('com_cos_dsr_matrix')}>
        <div className="dsr-matrix">
          {quads.map((quad) => (
            <div key={quad.key} className="dsr-quad">
              <p className="dsr-box-title">
                <span>{localize(quad.label)}</span>
              </p>
              <ul>
                {quad.items.map((item) => (
                  <li key={item.title}>
                    <b>{item.title}</b>
                    <span>{item.evidence}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="dsr-grid-4 dsr-sec">
          {matrix.combinedMoves.map((move) => (
            <article key={move.title} className="dsr-card">
              <p className="dsr-box-title">
                <span>{move.kind}</span>
              </p>
              <p className="dsr-h">{move.title}</p>
              <p className="dsr-p">{move.action}</p>
              <p className="dsr-impact">{move.impact}</p>
            </article>
          ))}
        </div>
      </Section>
      <Footer
        takeaway={data.takeaway}
        citation={data.citation}
        jump={{ to: 'c3', label: 'com_cos_dsr_jump_funnel' }}
        onJump={onJump}
      />
    </>
  );
}

function ChapterFunnel({
  data,
  onJump,
}: {
  data: CeoStrategyDossier['ch3Funnel'];
  onJump: JumpFn;
}) {
  const localize = useLocalize();
  return (
    <>
      <ActionHeader chapter="c3" title={data.actionTitle} />
      <Section title={localize('com_cos_dsr_criteria')}>
        <div className="dsr-criteria">
          {data.screeningCriteria.map((crit) => (
            <div key={crit.code} className="dsr-crit">
              <div className="dsr-crit-top">
                <span className="dsr-mono">{crit.code}</span>
                <span>{crit.label}</span>
              </div>
              <div className="dsr-crit-th">{crit.threshold}</div>
              <div className="dsr-crit-why">{crit.why}</div>
            </div>
          ))}
        </div>
      </Section>
      <Section
        title={localize('com_cos_dsr_options')}
        meta={localize('com_cos_dsr_options_meta', {
          total: data.options.length,
          selected: data.options.filter((o) => o.decision === 'selected').length,
        })}
      >
        <Table
          caption={localize('com_cos_dsr_options')}
          head={[
            localize('com_cos_dsr_col_option'),
            localize('com_cos_dsr_col_upfront'),
            localize('com_cos_dsr_col_margin'),
            localize('com_cos_dsr_col_payback'),
            localize('com_cos_dsr_col_storm'),
            localize('com_cos_dsr_col_cash_year'),
            localize('com_cos_dsr_col_ready'),
            localize('com_cos_dsr_col_verdict'),
          ]}
        >
          {data.options.map((option) => {
            const selected = option.decision === 'selected';
            return (
              <tr key={option.code} data-row={selected ? 'win' : 'drop'}>
                <td>
                  <strong>{`${option.code}. ${option.title}`}</strong>
                </td>
                <td className="dsr-r">{option.upfrontLabel}</td>
                <td className="dsr-r">{option.expectedMarginLabel}</td>
                <td className="dsr-r">{option.paybackLabel}</td>
                <td className="dsr-r">{option.doubleStormRunwayLabel}</td>
                <td className="dsr-r">{option.annualCashImpactLabel}</td>
                <td>{option.orgReadiness}</td>
                <td>
                  <Pill tone={selected ? 'good' : 'bad'}>
                    {selected && option.pillarRef
                      ? localize('com_cos_dsr_chosen_ref', { ref: option.pillarRef })
                      : null}
                    {selected && !option.pillarRef ? localize('com_cos_dsr_chosen') : null}
                    {!selected ? localize('com_cos_dsr_dropped') : null}
                  </Pill>{' '}
                  {option.verdictReason}
                </td>
              </tr>
            );
          })}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_traps', { n: data.eliminatedTraps.length })}>
        <div className="dsr-grid-3">
          {data.eliminatedTraps.map((trap) => (
            <article key={trap.code} className="dsr-trap">
              <div className="dsr-trap-head">
                <p className="dsr-h">{trap.title}</p>
                <Pill tone="bad">{trap.code}</Pill>
              </div>
              <div className="dsr-trap-body">
                <div>
                  <p className="dsr-field-label">{localize('com_cos_dsr_trap_why')}</p>
                  <p className="dsr-p">{trap.whySeductive}</p>
                </div>
                <div>
                  <p className="dsr-field-label">{localize('com_cos_dsr_trap_flaw')}</p>
                  <p className="dsr-p">{trap.fatalFlaw}</p>
                </div>
                <div>
                  <p className="dsr-field-label">{localize('com_cos_dsr_trap_revisit')}</p>
                  <p className="dsr-p">{trap.revisitCondition}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Section>
      <Footer
        takeaway={data.takeaway}
        citation={data.citation}
        jump={{ to: 'app', label: 'com_cos_dsr_jump_app' }}
        onJump={onJump}
      />
    </>
  );
}

function ChapterPillars({
  data,
  onJump,
}: {
  data: CeoStrategyDossier['ch4Pillars'];
  onJump: JumpFn;
}) {
  const localize = useLocalize();
  return (
    <>
      <ActionHeader chapter="c4" title={data.actionTitle} />
      {data.items.map((item) => (
        <article key={item.code} className="dsr-blueprint">
          <div className="dsr-blueprint-head">
            <div>
              <p className="dsr-kicker">{`${item.code} · ${item.window}`}</p>
              <p className="dsr-h">{item.title}</p>
            </div>
            <Pill>{item.tag}</Pill>
          </div>
          <div className="dsr-blueprint-body">
            <div className="dsr-blueprint-col">
              <p className="dsr-field-label">{localize('com_cos_dsr_thesis')}</p>
              <p className="dsr-p">{item.thesis}</p>
              <p className="dsr-field-label dsr-sec">{localize('com_cos_dsr_offer')}</p>
              <p className="dsr-p">{item.offerAndPricing}</p>
              <p className="dsr-field-label dsr-sec">{localize('com_cos_dsr_target_customers')}</p>
              <p className="dsr-p">{item.targetCustomers}</p>
              <div className="dsr-facts">
                <div className="dsr-fact">
                  <p className="dsr-field-label">{localize('com_cos_dsr_owner')}</p>
                  <b>{item.ownerRole}</b>
                </div>
                <div className="dsr-fact">
                  <p className="dsr-field-label">{localize('com_cos_dsr_budget')}</p>
                  <b className="dsr-num">{item.budgetLabel}</b>
                </div>
                <div className="dsr-fact">
                  <p className="dsr-field-label">{localize('com_cos_dsr_target12')}</p>
                  <b>{item.target12m}</b>
                </div>
              </div>
            </div>
            <div className="dsr-blueprint-col">
              <p className="dsr-field-label">
                {localize('com_cos_dsr_flow_surgery', { flow: item.workflowShift.flowTitle })}
              </p>
              <div className="dsr-flow">
                <div className="dsr-box">
                  <p className="dsr-field-label">{localize('com_cos_dsr_before')}</p>
                  <p className="dsr-p">{item.workflowShift.before}</p>
                </div>
                <span className="dsr-flow-arrow" aria-hidden="true">
                  →
                </span>
                <div className="dsr-box">
                  <p className="dsr-field-label">{localize('com_cos_dsr_after')}</p>
                  <p className="dsr-p">{item.workflowShift.after}</p>
                </div>
              </div>
              <p className="dsr-gate">
                <strong>{localize('com_cos_dsr_gate_rule')}:</strong> {item.workflowShift.gateRule}
              </p>
              <div className="dsr-warn-box">
                <p className="dsr-field-label">{localize('com_cos_dsr_early_warning')}</p>
                <p className="dsr-p">
                  <strong>{item.earlyWarning.indicator}</strong>
                  {` — ${item.earlyWarning.trigger}`}
                </p>
                <p className="dsr-p">
                  <strong>{localize('com_cos_dsr_response')}:</strong>{' '}
                  {item.earlyWarning.immediateResponse}
                </p>
              </div>
            </div>
          </div>
        </article>
      ))}
      <Footer
        takeaway={data.takeaway}
        citation={data.citation}
        jump={{ to: 'c5', label: 'com_cos_dsr_jump_roadmap' }}
        onJump={onJump}
      />
    </>
  );
}

function ChapterExecution({
  data,
  onJump,
}: {
  data: CeoStrategyDossier['ch5Execution'];
  onJump: JumpFn;
}) {
  const localize = useLocalize();
  const maxShare = Math.max(1, ...data.budgetTable.map((row) => row.sharePct));
  return (
    <>
      <ActionHeader chapter="c5" title={data.actionTitle} />
      <div className="dsr-grid-3">
        {data.stages.map((stage) => (
          <article key={stage.stage} className="dsr-box">
            <p className="dsr-box-title">
              <span>
                {stage.stage.includes(stage.window)
                  ? stage.stage
                  : `${stage.stage} · ${stage.window}`}
              </span>
              <Pill>{stage.trancheLabel.replace(/^Tranche\b/i, 'Đợt')}</Pill>
            </p>
            <p className="dsr-h">{stage.title}</p>
            <ul className="dsr-list">
              {stage.deliverables.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="dsr-stage-gate">
              <p className="dsr-p">
                <strong>{localize('com_cos_dsr_unlock')}:</strong> {stage.unlockGate}
              </p>
              <p className="dsr-p">
                <strong>{localize('com_cos_dsr_kill')}:</strong> {stage.killSwitch}
              </p>
            </div>
          </article>
        ))}
      </div>
      <Section title={localize('com_cos_dsr_budget_table')}>
        <Table
          caption={localize('com_cos_dsr_budget_table')}
          head={[
            localize('com_cos_dsr_col_function'),
            localize('com_cos_dsr_col_budget'),
            localize('com_cos_dsr_col_share'),
            localize('com_cos_dsr_col_focus'),
            localize('com_cos_dsr_col_outcome'),
          ]}
        >
          {data.budgetTable.map((row) => (
            <tr key={row.functionLabel}>
              <td>
                <strong>{row.functionLabel}</strong>
              </td>
              <td className="dsr-r">
                <strong>{row.annualBudgetLabel}</strong>
              </td>
              <td>
                <span className="dsr-micro">
                  <Microbar pct={(row.sharePct / maxShare) * 100} />
                  <span className="dsr-num">{`${row.sharePct.toLocaleString('vi-VN')}%`}</span>
                </span>
              </td>
              <td>{row.focusSpend}</td>
              <td>{row.requiredOutcome}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_workload')}>
        <Table
          caption={localize('com_cos_dsr_workload')}
          head={[
            localize('com_cos_dsr_col_role'),
            localize('com_cos_dsr_col_headcount'),
            localize('com_cos_dsr_col_hours'),
            localize('com_cos_dsr_col_load'),
            localize('com_cos_dsr_col_bottleneck'),
            localize('com_cos_dsr_col_fix'),
          ]}
        >
          {data.workloadTable.map((row) => {
            const tone = WORKLOAD_TONE[row.status];
            return (
              <tr key={row.roleName}>
                <td>
                  <strong>{row.roleName}</strong>
                  <div>
                    <span className="dsr-dot" data-tone={tone} aria-hidden="true" />
                    <span className="dsr-cite">{localize(WORKLOAD_LABEL[row.status])}</span>
                  </div>
                </td>
                <td className="dsr-r">{row.headcount.toLocaleString('vi-VN')}</td>
                <td className="dsr-r">{row.hoursLabel}</td>
                <td>
                  <span className="dsr-micro">
                    <Microbar pct={(row.loadPct / 150) * 100} tone={tone} />
                    <span className="dsr-num">{`${Math.round(row.loadPct)}%`}</span>
                  </span>
                </td>
                <td>{row.bottleneckWork}</td>
                <td>{row.dutySeparationAndFix}</td>
              </tr>
            );
          })}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_incentives')}>
        <Table
          caption={localize('com_cos_dsr_incentives')}
          head={[
            localize('com_cos_dsr_col_role'),
            localize('com_cos_dsr_col_old'),
            localize('com_cos_dsr_col_perverse'),
            localize('com_cos_dsr_col_new'),
            localize('com_cos_dsr_col_guard'),
          ]}
        >
          {data.incentiveShifts.map((row) => (
            <tr key={row.roleName}>
              <td>
                <strong>{row.roleName}</strong>
              </td>
              <td>{row.oldFormula}</td>
              <td>{row.perverseBehavior}</td>
              <td>
                <strong>{row.newFormula}</strong>
              </td>
              <td>{row.guardrail}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Footer
        takeaway={data.takeaway}
        citation={data.citation}
        jump={{ to: 'c6', label: 'com_cos_dsr_jump_finance' }}
        onJump={onJump}
      />
    </>
  );
}

function ChapterFinancials({
  data,
  onJump,
}: {
  data: CeoStrategyDossier['ch6Financials'];
  onJump: JumpFn;
}) {
  const localize = useLocalize();
  const maxAmount = Math.max(1, ...data.waterfall.map((row) => Math.abs(row.amountVnd)));
  return (
    <>
      <ActionHeader chapter="c6" title={data.actionTitle} />
      <div className="dsr-grid-2">
        <div className="dsr-card">
          <p className="dsr-box-title">
            <span>{localize('com_cos_dsr_waterfall')}</span>
          </p>
          {data.waterfall.map((row) => (
            <div key={row.label} className="dsr-wf-row">
              <span className="dsr-wf-label">
                {row.label}
                <small>{row.note}</small>
              </span>
              <span className="dsr-wf-track" aria-hidden="true">
                <span
                  className="dsr-wf-bar"
                  data-kind={row.kind}
                  style={{
                    width: `${Math.max(2, (Math.abs(row.amountVnd) / maxAmount) * 100)}%`,
                  }}
                />
              </span>
              <span className="dsr-wf-amt" data-kind={row.kind}>
                {row.amountLabel}
              </span>
            </div>
          ))}
        </div>
        <div className="dsr-box">
          <p className="dsr-box-title">
            <span>{localize('com_cos_dsr_floor')}</span>
          </p>
          <div className="dsr-floor">
            <div className="dsr-floor-row">
              <span>{localize('com_cos_dsr_floor_min')}</span>
              <b>{data.survivalFloor.minCashReserveLabel}</b>
            </div>
            <div className="dsr-floor-row">
              <span>{localize('com_cos_dsr_floor_worst')}</span>
              <b>{data.survivalFloor.worstMonthLabel}</b>
            </div>
            <div className="dsr-floor-row">
              <span>{localize('com_cos_dsr_floor_buffer')}</span>
              <b>{data.survivalFloor.bufferAboveRedLineLabel}</b>
            </div>
            <p className="dsr-p">{data.survivalFloor.stressNarrative}</p>
          </div>
        </div>
      </div>
      <Section title={localize('com_cos_dsr_risks')}>
        <Table
          caption={localize('com_cos_dsr_risks')}
          head={[
            localize('com_cos_dsr_col_risk'),
            localize('com_cos_dsr_col_level'),
            localize('com_cos_dsr_col_damage'),
            localize('com_cos_dsr_col_signal'),
            localize('com_cos_dsr_col_script'),
            localize('com_cos_dsr_col_keeper'),
          ]}
        >
          {data.riskMatrix.map((risk) => (
            <tr key={risk.id}>
              <td>
                <strong>{risk.risk}</strong>
              </td>
              <td>
                <Pill tone={PROBABILITY_TONE[risk.probability]}>{risk.probability}</Pill>
              </td>
              <td className="dsr-r">{risk.impactLabel}</td>
              <td>{risk.earlySignal}</td>
              <td>{risk.mitigationScript}</td>
              <td>{risk.ownerRole}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Footer
        takeaway={data.takeaway}
        citation={data.citation}
        jump={{ to: 'app', label: 'com_cos_dsr_jump_app' }}
        onJump={onJump}
      />
    </>
  );
}

function ChapterAppendices({ data }: { data: CeoStrategyDossier['appendices'] }) {
  const localize = useLocalize();
  return (
    <>
      <ActionHeader chapter="app" title={data.actionTitle} />
      <Section title={localize('com_cos_dsr_app_a')}>
        <Table
          caption={localize('com_cos_dsr_app_a')}
          head={[
            localize('com_cos_dsr_col_metric'),
            localize('com_cos_dsr_col_down'),
            localize('com_cos_dsr_col_base'),
            localize('com_cos_dsr_col_up'),
          ]}
        >
          {data.appendixASensitivity.map((row) => (
            <tr key={row.metric} data-row={row.highlight ? 'win' : undefined}>
              <td>
                <strong>{row.metric}</strong>
              </td>
              <td className="dsr-r">{row.downside}</td>
              <td className="dsr-r">
                <strong>{row.base}</strong>
              </td>
              <td className="dsr-r">{row.upside}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_app_b')}>
        <Table
          caption={localize('com_cos_dsr_app_b')}
          head={[
            localize('com_cos_dsr_col_item'),
            localize('com_cos_dsr_col_now'),
            localize('com_cos_dsr_col_goal'),
            localize('com_cos_dsr_col_formula'),
          ]}
        >
          {data.appendixBUnitEconomics.map((row) => (
            <tr key={row.item}>
              <td>
                <strong>{row.item}</strong>
              </td>
              <td className="dsr-r">{row.baseline}</td>
              <td className="dsr-r">
                <strong>{row.target}</strong>
              </td>
              <td>{row.formulaOrDriver}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title={localize('com_cos_dsr_app_c')}>
        <Table
          caption={localize('com_cos_dsr_app_c')}
          head={[
            localize('com_cos_dsr_col_code'),
            localize('com_cos_dsr_col_claim'),
            localize('com_cos_dsr_col_doc'),
            localize('com_cos_dsr_col_coord'),
            localize('com_cos_dsr_col_tier_conf'),
            localize('com_cos_dsr_col_verify'),
          ]}
        >
          {data.appendixCSourceLineage.map((row) => (
            <tr key={row.claimCode}>
              <td className="dsr-mono">{row.claimCode}</td>
              <td>
                <strong>{row.statement}</strong>
              </td>
              <td className="dsr-mono">{row.sourceDocument}</td>
              <td className="dsr-mono">{row.coordinate}</td>
              <td>
                <Pill tone={TIER_TONE[row.confidenceTier]}>{row.confidenceTier}</Pill>
              </td>
              <td>{row.verificationPlan}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}

export function DossierChapter({
  dossier,
  chapter,
  onJump,
}: {
  dossier: CeoStrategyDossier;
  chapter: DossierChapterKey;
  onJump: JumpFn;
}) {
  switch (chapter) {
    case 'c1':
      return <ChapterExec data={dossier.ch1Exec} onJump={onJump} />;
    case 'c2':
      return <ChapterDiagnosis data={dossier.ch2Diagnosis} onJump={onJump} />;
    case 'c3':
      return <ChapterFunnel data={dossier.ch3Funnel} onJump={onJump} />;
    case 'c4':
      return <ChapterPillars data={dossier.ch4Pillars} onJump={onJump} />;
    case 'c5':
      return <ChapterExecution data={dossier.ch5Execution} onJump={onJump} />;
    case 'c6':
      return <ChapterFinancials data={dossier.ch6Financials} onJump={onJump} />;
    default:
      return <ChapterAppendices data={dossier.appendices} />;
  }
}

export function DossierModeToggle({
  mode,
  onChange,
  chapterLabel = 'com_cos_dsr_mode_chapter',
  fullLabel = 'com_cos_dsr_mode_full',
  eaLabel,
}: {
  mode: DossierMode;
  onChange: (mode: DossierMode) => void;
  chapterLabel?: TranslationKeys;
  fullLabel?: TranslationKeys;
  /** Shows the architecture & decision map mode; the public share page leaves it out. */
  eaLabel?: TranslationKeys;
}) {
  const localize = useLocalize();
  return (
    <div className="dsr-seg dsr-noprint" role="group" aria-label={localize('com_cos_dsr_mode')}>
      <button type="button" aria-pressed={mode === 'chapter'} onClick={() => onChange('chapter')}>
        {localize(chapterLabel)}
      </button>
      <button type="button" aria-pressed={mode === 'full'} onClick={() => onChange('full')}>
        {localize(fullLabel)}
      </button>
      {eaLabel && (
        <button
          type="button"
          aria-pressed={mode === 'ea'}
          onClick={() => onChange('ea')}
          data-testid="dsr-mode-ea"
        >
          {localize(eaLabel)}
        </button>
      )}
    </div>
  );
}

/**
 * Reads a dossier either chapter by chapter (7-step storyline tracker) or as one continuous
 * report with a sticky jump outline. Shared by the workspace view and the public share page.
 */
export default function DossierReader({
  dossier,
  mode,
  active,
  onActiveChange,
}: {
  dossier: CeoStrategyDossier;
  mode: DossierMode;
  active: DossierChapterKey;
  onActiveChange: (key: DossierChapterKey) => void;
}) {
  const localize = useLocalize();
  const uid = useId().replace(/:/g, '');
  const sectionId = useCallback((key: DossierChapterKey) => `dsr-${uid}-${key}`, [uid]);

  const scrollTo = useCallback(
    (key: DossierChapterKey) => {
      const node = document.getElementById(sectionId(key));
      if (node && typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      }
    },
    [sectionId],
  );

  const jump = useCallback(
    (key: DossierChapterKey) => {
      onActiveChange(key);
      if (mode === 'full') {
        scrollTo(key);
      }
    },
    [mode, onActiveChange, scrollTo],
  );

  if (mode === 'full') {
    return (
      <div className="dsr-reader" data-mode="full">
        <nav className="dsr-outline dsr-noprint" aria-label={localize('com_cos_dsr_outline')}>
          {DOSSIER_CHAPTERS.map((chapter) => (
            <button key={chapter.key} type="button" onClick={() => jump(chapter.key)}>
              <span className="dsr-mono">{localize(chapter.num)}</span>
              {localize(chapter.label)}
            </button>
          ))}
        </nav>
        {DOSSIER_CHAPTERS.map((chapter) => (
          <section
            key={chapter.key}
            id={sectionId(chapter.key)}
            className="dsr-pane"
            aria-label={localize(chapter.label)}
            data-chapter={chapter.key}
          >
            <DossierChapter dossier={dossier} chapter={chapter.key} onJump={jump} />
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="dsr-reader" data-mode="chapter">
      <div
        className="dsr-tracker dsr-noprint"
        role="tablist"
        aria-label={localize('com_cos_dsr_outline')}
      >
        {DOSSIER_CHAPTERS.map((chapter) => (
          <button
            key={chapter.key}
            type="button"
            role="tab"
            id={`${sectionId(chapter.key)}-tab`}
            aria-selected={active === chapter.key}
            aria-controls={sectionId(chapter.key)}
            className="dsr-step"
            onClick={() => onActiveChange(chapter.key)}
          >
            <span className="dsr-step-num">{localize(chapter.num)}</span>
            <span className="dsr-step-label">{localize(chapter.label)}</span>
          </button>
        ))}
      </div>
      <section
        id={sectionId(active)}
        role="tabpanel"
        aria-labelledby={`${sectionId(active)}-tab`}
        className="dsr-pane"
        data-chapter={active}
      >
        <DossierChapter dossier={dossier} chapter={active} onJump={jump} />
      </section>
    </div>
  );
}
