import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sun, Moon, X, ArrowUpRight, Check } from 'lucide-react';
import type {
  CeoCompany,
  CeoPlanDoc,
  CeoEaSystem,
  CeoEaCapability,
  CeoEaDecisionRecord,
} from 'librechat-data-provider';
import type { EaPreset } from './compileCeoEaGraphs';
import type { CosTheme } from './theme';
import {
  HEALTH_KIND,
  STATUS_LABEL,
  DOMAIN_LABEL,
  HEALTH_LABEL,
  HORIZON_LABEL,
  LANE_LABEL,
  capabilityAmount,
  compileEaRoadmap,
  compileCapabilityMap,
} from './compileCeoEaGraphs';
import { EA, STAGES, NATURE_LABEL, PRESET_LABEL, URGENCY_LABEL, PRIORITY_LABEL } from './eaCopy';
import { formatVnd } from '../viz/primitives';
import EaDiagramStage from './EaDiagramStage';
import { useEaSystem } from './eaState';
import { PLAN_PATHS } from '../paths';
import { useCosTheme } from './theme';
import { useCeo } from '../context';
import './archify-console.css';
import './ea-console.css';

type Viewpoint = 'ceo' | 'finance' | 'ops';
type OptionKey = CeoEaDecisionRecord['selectedOption'];

const VIEWPOINTS: { key: Viewpoint; label: string }[] = [
  { key: 'ceo', label: EA.viewCeo },
  { key: 'finance', label: EA.viewFinance },
  { key: 'ops', label: EA.viewOps },
];

function totalLeak(ea: CeoEaSystem): number {
  return ea.capabilities.reduce(
    (sum, c) => sum + (c.annualLeakOrGainVnd < 0 ? -c.annualLeakOrGainVnd : 0),
    0,
  );
}

function CapabilityPassport({
  cap,
  onClose,
  onOpenFlow,
}: {
  cap: CeoEaCapability;
  onClose: () => void;
  onOpenFlow: (slug: string) => void;
}) {
  return (
    <aside
      className="cos-ea-passport"
      aria-label={`${EA.passportKicker}: ${cap.name}`}
      data-testid="ea-capability-passport"
    >
      <div className="cos-ea-passport-hd">
        <span className="cos-ax-kicker">{EA.passportKicker}</span>
        <button
          type="button"
          className="cos-ax-icon"
          onClick={onClose}
          aria-label={EA.closePassport}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <h4 className="cos-ea-passport-title">{cap.name}</h4>
      <dl className="cos-ea-dl">
        <dt>{EA.domain}</dt>
        <dd>{DOMAIN_LABEL[cap.domain]}</dd>
        <dt>{EA.health}</dt>
        <dd>
          <span className="cos-ea-chip" data-kind={HEALTH_KIND[cap.health]}>
            {HEALTH_LABEL[cap.health]}
          </span>
        </dd>
        <dt>{EA.nature}</dt>
        <dd>{NATURE_LABEL[cap.nature]}</dd>
        <dt>{EA.tools}</dt>
        <dd>{cap.currentTools.join(', ') || '—'}</dd>
        <dt>{EA.target}</dt>
        <dd>{cap.targetStandard}</dd>
        <dt>{EA.money}</dt>
        <dd className="num">{capabilityAmount(cap)}</dd>
      </dl>
      {cap.linkedFlowSlug ? (
        <button
          type="button"
          className="cos-ax-btn"
          data-testid="ea-open-flow"
          onClick={() => onOpenFlow(cap.linkedFlowSlug as string)}
        >
          {EA.openFlow}
          <ArrowUpRight size={13} aria-hidden="true" />
        </button>
      ) : (
        <p className="cos-ea-muted">{EA.noFlow}</p>
      )}
    </aside>
  );
}

function DecisionRecordCard({
  record,
  onChoose,
}: {
  record: CeoEaDecisionRecord;
  onChoose: (option: OptionKey) => void;
}) {
  const [viewpoint, setViewpoint] = useState<Viewpoint>('ceo');
  const columns: { key: OptionKey; head: string; tone: string }[] = [
    {
      key: 'do_nothing',
      head: EA.doNothing(formatVnd(record.doNothing.annualCostVnd)),
      tone: 'bad',
    },
    { key: 'A', head: EA.optionA, tone: 'good' },
    { key: 'B', head: EA.optionB, tone: 'neutral' },
  ];
  const cell = (key: OptionKey, row: string): string => {
    if (key === 'do_nothing') {
      const map: Record<string, string> = {
        [EA.rowUpfront]: formatVnd(0),
        [EA.rowMonthly]: formatVnd(0),
        [EA.rowPayback]: '—',
        [EA.rowWins]: record.doNothing.summary,
        [EA.rowGivesUp]: record.doNothing.riskNote,
        [EA.rowRisk]: record.doNothing.riskNote,
        [EA.rowRevisit]: record.revisitTrigger,
      };
      return map[row];
    }
    const option = key === 'A' ? record.optionA : record.optionB;
    const map: Record<string, string> = {
      [EA.rowUpfront]: formatVnd(option.upfrontVnd),
      [EA.rowMonthly]: formatVnd(option.monthlyVnd),
      [EA.rowPayback]: EA.payback(option.paybackMonths),
      [EA.rowWins]: option.wins,
      [EA.rowGivesUp]: option.givesUp,
      [EA.rowRisk]: `${record.topRisk} ${record.mitigation}`,
      [EA.rowRevisit]: record.revisitTrigger,
    };
    return map[row];
  };
  const rows = [
    EA.rowUpfront,
    EA.rowMonthly,
    EA.rowPayback,
    EA.rowWins,
    EA.rowGivesUp,
    EA.rowRisk,
    EA.rowRevisit,
  ];

  return (
    <article className="cos-ea-record" data-testid={`ea-record-${record.id}`}>
      <header className="cos-ea-record-hd">
        <span className="cos-ea-chip" data-kind={record.urgency === 'now' ? 'security' : 'cloud'}>
          {URGENCY_LABEL[record.urgency]}
        </span>
        <h4>{record.title}</h4>
        <p>{record.decisionSentence}</p>
      </header>
      <div className="cos-ax-seg" role="group" aria-label={EA.viewpointGroup}>
        {VIEWPOINTS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-pressed={viewpoint === v.key}
            onClick={() => setViewpoint(v.key)}
          >
            {v.label}
          </button>
        ))}
      </div>
      <p className="cos-ea-callout" data-testid="ea-viewpoint-callout" data-viewpoint={viewpoint}>
        {record.viewpoints[viewpoint]}
      </p>
      <p className="cos-ea-criteria">
        <b>{EA.criteria}:</b> {record.criteria.join(' · ')}
      </p>
      <div className="cos-ea-table-wrap">
        <table className="cos-ea-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="cos-ea-sr">{EA.decisionTitle}</span>
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  data-tone={c.tone}
                  data-selected={record.selectedOption === c.key || undefined}
                >
                  {c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <th scope="row">{row}</th>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    data-tone={c.tone}
                    data-selected={record.selectedOption === c.key || undefined}
                    className={row === EA.rowUpfront || row === EA.rowMonthly ? 'num' : undefined}
                  >
                    {cell(c.key, row)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="cos-ea-choose-row">
              <th scope="row">
                {EA.owner}: {record.ownerRole}
              </th>
              {columns.map((c) => (
                <td key={c.key} data-tone={c.tone}>
                  {record.selectedOption === c.key ? (
                    <span className="cos-ea-chosen">
                      <Check size={13} aria-hidden="true" />
                      {EA.chosen}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="cos-ax-btn"
                      data-testid={`ea-choose-${record.id}-${c.key}`}
                      aria-label={`${EA.choose}: ${c.head}`}
                      onClick={() => onChoose(c.key)}
                    >
                      {EA.choose}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}

const STATUS_KIND = { planned: 'external', active: 'cloud', done: 'backend' } as const;

/** Third dossier mode: capability map, 1-page decision records and the roadmap, in one console. */
export default function EaArchitectureDecisionView({
  company,
  doc,
  theme: themeProp,
  onThemeChange,
}: {
  company: CeoCompany;
  doc: CeoPlanDoc;
  theme?: CosTheme;
  onThemeChange?: (theme: CosTheme) => void;
}) {
  const navigate = useNavigate();
  const host = useCeo();
  const { theme, setTheme } = useCosTheme({
    theme: themeProp ?? host.theme,
    onThemeChange: onThemeChange ?? host.setTheme,
  });
  const [preset, setPreset] = useState<EaPreset>('signal-flow');
  const { ea, synthesized, send } = useEaSystem(company, doc);
  const [focusCap, setFocusCap] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);

  const capMap = useMemo(() => compileCapabilityMap(ea), [ea]);
  const roadmap = useMemo(() => compileEaRoadmap(ea, preset), [ea, preset]);
  const leak = totalLeak(ea);
  const focused = ea.capabilities.find((c) => c.id === focusCap) ?? null;
  const record = ea.decisionRecords.find((r) => r.id === recordId) ?? ea.decisionRecords[0];
  const trims = ea.capabilities.filter((c) => c.health !== 'healthy');
  const healthCounts = (['healthy', 'friction', 'leaking'] as const).map((h) => ({
    health: h,
    n: ea.capabilities.filter((c) => c.health === h).length,
  }));

  const toast = (message: string) => host.toast?.(message);
  const failed = () => toast(synthesized ? EA.draftSaved : EA.saveFailed);
  const openFlow = (slug: string) =>
    navigate(`${PLAN_PATHS.flows}?flow=${encodeURIComponent(slug)}`);

  const choose = (decisionId: string, selectedOption: OptionKey) =>
    send(
      { selectDecisionOption: { decisionId, selectedOption } },
      { onSuccess: () => toast(EA.chosenToast), onError: failed },
    );

  const toggleMove = (id: string) =>
    send({ toggleRoadmapMoveId: id }, { onSuccess: () => toast(EA.statusToast), onError: failed });

  const stageCount: Record<string, string> = {
    'ea-stage-priority': PRIORITY_LABEL[ea.optimizationPriority],
    'ea-stage-map': `${ea.capabilities.length}`,
    'ea-stage-trim': `${trims.length}`,
    'ea-stage-rules': `${ea.principles.length}`,
    'ea-stage-decide': `${ea.decisionRecords.length}`,
    'ea-stage-roadmap': `${ea.roadmapMoves.length}`,
    'ea-stage-exceptions': `${ea.exceptions.filter((e) => e.status === 'active').length}`,
  };

  return (
    <div
      className="cos-ax cos-ea"
      data-theme={theme}
      data-preset={preset}
      data-testid="ea-decision-console"
    >
      <header className="cos-ax-head">
        <div className="cos-ax-head-row">
          <span className="cos-ax-dot" aria-hidden="true" />
          <h3 className="cos-ax-title">{EA.title}</h3>
          <span className="cos-ax-pill" data-kind="preset">
            {`${EA.priority}: ${PRIORITY_LABEL[ea.optimizationPriority]}`}
          </span>
          {leak > 0 && (
            <span className="cos-ax-pill num" data-kind="metric">
              {`${EA.totalLeak}: ${formatVnd(leak)}/năm`}
            </span>
          )}
        </div>
        <p className="cos-ax-sub">{EA.sub}</p>
        {synthesized && <p className="cos-ea-muted">{EA.draftNote}</p>}
      </header>

      <div className="cos-ax-toolbar" role="toolbar" aria-label={EA.title}>
        <div className="cos-ax-seg" role="group" aria-label={EA.themeGroup}>
          <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
            <Sun size={13} strokeWidth={1.6} aria-hidden="true" />
            {EA.themeLight}
          </button>
          <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
            <Moon size={13} strokeWidth={1.6} aria-hidden="true" />
            {EA.themeDark}
          </button>
        </div>
        <div className="cos-ax-seg" role="group" aria-label={EA.presetGroup}>
          {(Object.keys(PRESET_LABEL) as EaPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => setPreset(key)}
            >
              {PRESET_LABEL[key]}
            </button>
          ))}
        </div>
      </div>

      <ol className="cos-ea-stages" aria-label={EA.stagesLabel}>
        {STAGES.map((stage, i) => (
          <li key={stage.id}>
            <span className="cos-ea-stage-num num">{String(i + 1).padStart(2, '0')}</span>
            <span className="cos-ea-stage-label">{stage.label}</span>
            <b className="cos-ea-stage-val num">{stageCount[stage.id]}</b>
          </li>
        ))}
      </ol>

      <section className="cos-ea-panel" aria-labelledby="ea-map-title" data-testid="ea-panel-map">
        <header className="cos-ea-panel-hd">
          <h4 id="ea-map-title">{EA.mapTitle}</h4>
          <p>{EA.mapSub}</p>
          <ul className="cos-ea-legend">
            {healthCounts.map(({ health, n }) => (
              <li key={health}>
                <span className="cos-ea-chip" data-kind={HEALTH_KIND[health]}>
                  {HEALTH_LABEL[health]}
                </span>
                <b className="num">{n}</b>
              </li>
            ))}
          </ul>
        </header>
        {capMap.ok ? (
          <EaDiagramStage
            svg={capMap.svg}
            label={EA.mapTitle}
            nodeAttr="data-capability-id"
            selectedId={focusCap}
            onSelect={(id) => setFocusCap((cur) => (cur === id ? null : id))}
            testId="ea-capability-stage"
            aside={
              focused ? (
                <CapabilityPassport
                  cap={focused}
                  onClose={() => setFocusCap(null)}
                  onOpenFlow={openFlow}
                />
              ) : undefined
            }
          />
        ) : (
          <div className="cos-ea-fallback" role="status">
            <p>{EA.mapFallback}</p>
            <ul>
              {ea.capabilities.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setFocusCap(c.id)}>
                    {c.name} · {HEALTH_LABEL[c.health]}
                  </button>
                </li>
              ))}
            </ul>
            {focused && (
              <CapabilityPassport
                cap={focused}
                onClose={() => setFocusCap(null)}
                onOpenFlow={openFlow}
              />
            )}
          </div>
        )}
        <div className="cos-ea-trim" data-testid="ea-rationalize">
          <h5>{EA.rationalizeTitle}</h5>
          {trims.length === 0 ? (
            <p className="cos-ea-muted">{EA.rationalizeEmpty}</p>
          ) : (
            <ul>
              {trims.map((c) => (
                <li key={c.id} data-kind={HEALTH_KIND[c.health]}>
                  <span className="cos-ea-trim-from">
                    <b>{c.name}</b>
                    <span>
                      {EA.toolsCount(c.currentTools.length)}: {c.currentTools.join(', ')}
                    </span>
                  </span>
                  <span className="cos-ea-trim-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="cos-ea-trim-to">{c.targetStandard}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section
        className="cos-ea-panel"
        aria-labelledby="ea-decide-title"
        data-testid="ea-panel-decisions"
      >
        <header className="cos-ea-panel-hd">
          <h4 id="ea-decide-title">{EA.decisionTitle}</h4>
          <p>{EA.decisionSub}</p>
        </header>
        {!record ? (
          <p className="cos-ea-muted">{EA.decisionEmpty}</p>
        ) : (
          <>
            {ea.decisionRecords.length > 1 && (
              <div className="cos-ax-seg cos-ea-records" role="group" aria-label={EA.decisionPick}>
                {ea.decisionRecords.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={r.id === record.id}
                    onClick={() => setRecordId(r.id)}
                  >
                    {r.title}
                  </button>
                ))}
              </div>
            )}
            <DecisionRecordCard
              key={record.id}
              record={record}
              onChoose={(option) => choose(record.id, option)}
            />
          </>
        )}
      </section>

      <section
        className="cos-ea-panel"
        aria-labelledby="ea-roadmap-title"
        data-testid="ea-panel-roadmap"
      >
        <header className="cos-ea-panel-hd">
          <h4 id="ea-roadmap-title">{EA.roadmapTitle}</h4>
          <p>{EA.roadmapSub}</p>
          <ul className="cos-ea-legend">
            {(['planned', 'active', 'done'] as const).map((s) => (
              <li key={s}>
                <span className="cos-ea-chip" data-kind={STATUS_KIND[s]}>
                  {STATUS_LABEL[s]}
                </span>
                <b className="num">{ea.roadmapMoves.filter((m) => m.status === s).length}</b>
              </li>
            ))}
          </ul>
        </header>
        {roadmap.ok ? (
          <EaDiagramStage
            svg={roadmap.svg}
            label={EA.roadmapTitle}
            nodeAttr="data-move-id"
            onSelect={toggleMove}
            testId="ea-roadmap-stage"
          />
        ) : null}
        {(!roadmap.ok || roadmap.overflow.length > 0) && (
          <div className="cos-ea-fallback">
            <p>{roadmap.ok ? EA.roadmapOverflow : EA.roadmapFallback}</p>
            <ul>
              {(roadmap.ok ? roadmap.overflow : ea.roadmapMoves).map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => toggleMove(m.id)}>
                    {`${LANE_LABEL[m.lane]} · ${HORIZON_LABEL[m.horizon]} · ${m.title} · ${STATUS_LABEL[m.status]}`}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
