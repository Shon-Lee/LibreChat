import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type {
  VizFlowGap,
  VizFlowStep,
  VizDutyConflict,
  VizIncidentDraft,
  VizOperationalFlow,
} from './types';
import type { CosTheme } from '../archify/theme';
import ArchifyWorkflowConsole from '../archify/ArchifyWorkflowConsole';
import { DotBadge, foldText, STEP_TONE_LABEL } from './primitives';
import { brokenHandoff } from '../archify/compileCeoFlow';
import { COPY } from './copy';

export type SwimlaneView = 'lanes' | 'ledger';

/** Below this container width the lane chart becomes the vertical ledger. */
export const SWIMLANE_NARROW_PX = 768;

type LaneConflict = { label: string; detail: string };

function stepGaps(gaps: VizFlowGap[], order: number) {
  return gaps.filter((g) => g.stepOrder === order);
}

function useNarrow(ref: RefObject<HTMLElement>) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      setNarrow(width > 0 && width < SWIMLANE_NARROW_PX);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return narrow;
}

function GateDiamond({ step, gaps }: { step: VizFlowStep; gaps: VizFlowGap[] }) {
  if (step.hasGate) {
    return (
      <span className="cos-viz-gate" data-state="active">
        {`◆ Chốt: ${step.gateLabel ?? 'đã có người duyệt'}`}
      </span>
    );
  }
  const missing = gaps.find((g) => g.type === 'missing_gate');
  if (!missing) {
    return null;
  }
  return (
    <span className="cos-viz-gate" data-state="missing">
      {`◆ Thiếu chốt: ${missing.title}`}
    </span>
  );
}

function ConflictBracket({ conflict }: { conflict: LaneConflict }) {
  return (
    <span className="cos-viz-conflict" title={conflict.detail}>
      <i aria-hidden="true" />
      {conflict.label}
    </span>
  );
}

/**
 * Operational flow card. The lane view is the Archify workflow console (compiled swimlane SVG with
 * focus, reach, route, lens and a before/after patch diff); the ledger view is the vertical table
 * used on narrow screens and for screen-reader-first reading.
 */
export default function RoleSwimlaneFlow({
  flow,
  conflicts = [],
  initialView = 'lanes',
  selectedStepOrder,
  onSelectStep,
  onApprovePatch,
  onAdvanceHabit,
  onAddIncident,
  theme,
  onThemeChange,
}: {
  flow: VizOperationalFlow;
  conflicts?: VizDutyConflict[];
  initialView?: SwimlaneView;
  selectedStepOrder?: number;
  onSelectStep?: (order: number) => void;
  onApprovePatch?: (patchId: string) => void;
  onAdvanceHabit?: (patchId: string) => void;
  onAddIncident?: (draft: VizIncidentDraft) => void;
  /** Workspace theme; when omitted the console keeps its own choice in `cos-theme`. */
  theme?: CosTheme;
  onThemeChange?: (theme: CosTheme) => void;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const narrow = useNarrow(rootRef);
  const [view, setView] = useState<SwimlaneView>(initialView);
  const steps = useMemo(() => [...flow.steps].sort((a, b) => a.order - b.order), [flow.steps]);
  const firstLeak = flow.gaps[0]?.stepOrder ?? steps[0]?.order;
  const [localSelected, setLocalSelected] = useState<number | undefined>(firstLeak);
  const selected = selectedStepOrder ?? localSelected;
  const effectiveView: SwimlaneView = narrow ? 'ledger' : view;

  const laneConflicts = useMemo(() => {
    const map = new Map<string, LaneConflict>();
    const roles = Array.from(new Set(steps.map((s) => s.actorRole)));
    for (const lane of roles) {
      const key = foldText(lane);
      const c = conflicts.find(
        (item) => !item.resolved && item.flowSlug === flow.slug && foldText(item.roleKey) === key,
      );
      if (c) {
        map.set(lane, { label: '1 người ôm 2 khâu nhạy cảm', detail: `${c.stepA} + ${c.stepB}` });
        continue;
      }
      const sod = flow.gaps.find(
        (g) =>
          g.type === 'sod_conflict' &&
          steps.some((s) => s.order === g.stepOrder && s.actorRole === lane),
      );
      if (sod) {
        map.set(lane, { label: '1 người ôm 2 khâu nhạy cảm', detail: sod.title });
      }
    }
    return map;
  }, [conflicts, flow.gaps, flow.slug, steps]);

  const select = (order: number) => {
    setLocalSelected(order);
    onSelectStep?.(order);
  };

  const ledger = (
    <div
      className="cos-viz-tablewrap"
      role="region"
      aria-label={`Sổ dọc: ${flow.title}`}
      tabIndex={0}
    >
      <table className="cos-viz-table">
        <thead>
          <tr>
            <th scope="col">{COPY.buoc}</th>
            <th scope="col">{COPY.viec}</th>
            <th scope="col">{COPY.aiLam}</th>
            <th scope="col">{COPY.bangChung}</th>
            <th scope="col">{COPY.banGiao}</th>
            <th scope="col">{COPY.tinhTrang}</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step, i) => {
            const broken = brokenHandoff(step, steps[i + 1], flow.gaps);
            const conflict = laneConflicts.get(step.actorRole);
            return (
              <tr key={step.order} aria-selected={selected === step.order}>
                <td className="num">{step.order}</td>
                <td>
                  <button
                    type="button"
                    className="cos-viz-linkbtn"
                    onClick={() => select(step.order)}
                  >
                    {step.action}
                  </button>
                  <GateDiamond step={step} gaps={stepGaps(flow.gaps, step.order)} />
                </td>
                <td>
                  {step.actorRole}
                  {conflict && <ConflictBracket conflict={conflict} />}
                </td>
                <td>{step.proofUsed || 'Không có giấy tờ làm bằng'}</td>
                <td>
                  {broken ? (
                    <span className="cos-viz-broken">{`⇢ Đứt bàn giao · ${broken}`}</span>
                  ) : (
                    (step.handoffTo ?? '—')
                  )}
                </td>
                <td>
                  <DotBadge tone={step.status}>{STEP_TONE_LABEL[step.status]}</DotBadge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <section ref={rootRef} className="cos-viz cos-viz-card cos-viz-flow" data-view={effectiveView}>
      <ArchifyWorkflowConsole
        flow={flow}
        conflicts={conflicts}
        selectedStepOrder={selected}
        onSelectStep={select}
        onApprovePatch={onApprovePatch}
        onAdvanceHabit={onAdvanceHabit}
        onAddIncident={onAddIncident}
        theme={theme}
        onThemeChange={onThemeChange}
        view={effectiveView}
        onViewChange={setView}
        viewLocked={narrow}
        ledger={ledger}
      />
    </section>
  );
}
