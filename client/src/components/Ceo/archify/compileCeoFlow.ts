import type {
  ArchifyEdge,
  ArchifyGroup,
  ArchifyLane,
  ArchifyNode,
  ArchifySpan,
  ArchifyNodeKind,
  ArchifyWorkflow,
} from './engine';
import type { VizDutyConflict, VizFlowGap, VizFlowStep, VizOperationalFlow } from '../viz/types';
import { compileWorkflow, textUnits } from './engine';
import { foldText } from '../viz/primitives';

export type CeoFlowMode = 'before' | 'after';
export type ArchifyPreset = 'signal-flow' | 'blueprint' | 'classic';

export const EXCEPTION_LANE_ID = 'lane_exception';
export const EXCEPTION_LANE_LABEL = 'Chỗ rò & Chốt kiểm soát';
export const CONFLICT_GROUP_LABEL = '1 người ôm 2 khâu nhạy cảm';
export const NO_PROOF_LABEL = 'Không có giấy tờ làm bằng';
export const LEAK_NODE_ID = 'leak';
export const GATE_NODE_ID = 'gate';
export const GATE_NODE_LABEL = 'Chốt kiểm soát tuần';
export const LOCKED_TAG = 'Đã khóa chốt';

const PHASE_LABELS = ['Tiếp nhận & Báo giá', 'Chốt điều kiện & Thực thi', 'Đối chiếu & Thu tiền'];
const MAX_COLS = 6;
const LEDGER_PROOF = /sao ke|hoa don|cong no|\bso\b/;

export interface CeoFlowStepInfo {
  order: number;
  nodeId: string;
  laneId: string;
  kind: ArchifyNodeKind;
}

export interface CompiledCeoFlow {
  ok: boolean;
  svg: string;
  workflow: ArchifyWorkflow;
  profile: 'showcase' | 'standard' | 'none';
  /** nodeId → step order for every step node. */
  stepOrder: Record<string, number>;
  steps: CeoFlowStepInfo[];
  /** Step order whose gap drives the exception lane, if any. */
  leakStepOrder?: number;
  /** True when the leak is drawn as a locked control instead of an open leak. */
  locked: boolean;
  conflictRole?: string;
  error?: string;
}

/** Step that owns the worst gap: first high-severity gap, then any gap, then any bad step. */
export function findLeak(flow: VizOperationalFlow): { step?: VizFlowStep; gap?: VizFlowGap } {
  const gap = flow.gaps.find((g) => g.severity === 'high') ?? flow.gaps[0];
  if (gap) {
    return { step: flow.steps.find((s) => s.order === gap.stepOrder), gap };
  }
  return { step: flow.steps.find((s) => s.status === 'bad') };
}

/** Reason the handoff after `step` is broken, or null when it holds. */
export function brokenHandoff(
  step: VizFlowStep,
  next: VizFlowStep | undefined,
  gaps: VizFlowGap[],
): string | null {
  if (!next) {
    return null;
  }
  if (step.delayNote) {
    return step.delayNote;
  }
  const gap = gaps.find(
    (g) => g.type === 'handoff' && (g.stepOrder === step.order || g.stepOrder === next.order),
  );
  return gap ? gap.title : null;
}

/** Role whose lane carries an unresolved duty conflict (one person, two sensitive steps). */
export function findConflictRole(
  flow: VizOperationalFlow,
  conflicts: VizDutyConflict[],
  roles: string[],
): string | undefined {
  for (const role of roles) {
    const key = foldText(role);
    const hit = conflicts.some(
      (c) => !c.resolved && c.flowSlug === flow.slug && foldText(c.roleKey) === key,
    );
    const sod = flow.gaps.some(
      (g) =>
        g.type === 'sod_conflict' &&
        flow.steps.some((s) => s.order === g.stepOrder && s.actorRole === role),
    );
    if (hit || sod) {
      return role;
    }
  }
  return undefined;
}

export function isLocked(
  flow: VizOperationalFlow,
  leakOrder: number | undefined,
  mode: CeoFlowMode,
) {
  if (leakOrder == null) {
    return false;
  }
  if (mode === 'after') {
    return true;
  }
  return flow.patches.some(
    (p) => p.stepOrder === leakOrder && (p.status === 'approved' || p.status === 'in_habit'),
  );
}

function columnFor(index: number, count: number) {
  return count <= MAX_COLS ? index : Math.floor((index * MAX_COLS) / count);
}

const LABEL_PX_PER_UNIT = 6.8;
const MIN_NODE_WIDTH = 164;
const MAX_NODE_WIDTH = 216;
/** Archify rejects labels wider than node width + 6px; sublabels/tags shrink to ~3.6px per unit. */
const MAX_LABEL_UNITS = Math.floor((MAX_NODE_WIDTH + 6) / LABEL_PX_PER_UNIT);
const MAX_SMALL_TEXT_UNITS = 52;

function clip(text: string, maxUnits: number): string {
  if (textUnits(text) <= maxUnits) {
    return text;
  }
  const chars = Array.from(text);
  while (chars.length > 1 && textUnits(`${chars.join('').trimEnd()}…`) > maxUnits) {
    chars.pop();
  }
  return `${chars.join('').trimEnd()}…`;
}

function fitLabel(prefix: string, body: string): string {
  return clip(`${prefix}${body}`, MAX_LABEL_UNITS);
}

function nodeWidth(label: string) {
  const needed = Math.ceil(textUnits(label) * LABEL_PX_PER_UNIT - 6) + 8;
  return Math.max(MIN_NODE_WIDTH, Math.min(MAX_NODE_WIDTH, needed));
}

function stepKind(
  step: VizFlowStep,
  index: number,
  gaps: VizFlowGap[],
): { kind: ArchifyNodeKind; tag?: string } {
  const high = gaps.find((g) => g.severity === 'high');
  const medium = gaps.find((g) => g.severity === 'medium');
  if (high || step.status === 'bad') {
    return { kind: 'security', tag: high ? `Rò ${high.moneyOrHoursLeak}` : 'Đang hỏng' };
  }
  if (step.status === 'warn' || medium) {
    if (step.hasGate) {
      return { kind: 'cloud', tag: `Chốt: ${step.gateLabel ?? 'đã có người duyệt'}` };
    }
    return { kind: 'cloud', tag: medium ? `Rò ${medium.moneyOrHoursLeak}` : 'Cần để ý' };
  }
  const tag = step.hasGate ? `Chốt: ${step.gateLabel ?? 'đã có người duyệt'}` : undefined;
  if (LEDGER_PROOF.test(foldText(step.proofUsed))) {
    return { kind: 'database', tag };
  }
  return { kind: index === 0 ? 'frontend' : 'backend', tag };
}

function phases(colCount: number): ArchifySpan[] {
  if (colCount >= 3) {
    const a = Math.floor(colCount / 3) - 1 + (colCount % 3 > 0 ? 1 : 0);
    const b = a + Math.floor(colCount / 3) + (colCount % 3 > 1 ? 1 : 0);
    return [
      { id: 'phase_intake', label: PHASE_LABELS[0], fromCol: 0, toCol: a },
      { id: 'phase_run', label: PHASE_LABELS[1], fromCol: a + 1, toCol: b, variant: 'emphasis' },
      {
        id: 'phase_close',
        label: PHASE_LABELS[2],
        fromCol: b + 1,
        toCol: colCount - 1,
        variant: 'dashed',
      },
    ];
  }
  if (colCount === 2) {
    return [
      { id: 'phase_intake', label: PHASE_LABELS[0], fromCol: 0, toCol: 0 },
      { id: 'phase_close', label: PHASE_LABELS[2], fromCol: 1, toCol: 1, variant: 'dashed' },
    ];
  }
  return [{ id: 'phase_run', label: PHASE_LABELS[1], fromCol: 0, toCol: 0, variant: 'emphasis' }];
}

export interface CeoWorkflowBuild {
  workflow: ArchifyWorkflow;
  stepOrder: Record<string, number>;
  steps: CeoFlowStepInfo[];
  leakStepOrder?: number;
  locked: boolean;
  conflictRole?: string;
  roleLanes: string[];
}

/** Pure mapping from a CEO operational flow to an Archify workflow v2 document. */
export function buildCeoWorkflow(
  flow: VizOperationalFlow,
  conflicts: VizDutyConflict[] = [],
  options: { mode?: CeoFlowMode; preset?: ArchifyPreset } = {},
): CeoWorkflowBuild {
  const mode = options.mode ?? 'before';
  const steps = [...flow.steps].sort((a, b) => a.order - b.order);
  const roles: string[] = [];
  for (const s of steps) {
    if (!roles.includes(s.actorRole)) {
      roles.push(s.actorRole);
    }
  }
  const laneOf = (role: string) => `role_${roles.indexOf(role)}`;
  const { step: leakStep, gap: leakGap } = findLeak({ ...flow, steps });
  const locked = isLocked(flow, leakStep?.order, mode);
  const conflictRole = findConflictRole(flow, conflicts, roles);

  const lanes: ArchifyLane[] = [];
  for (const role of roles) {
    lanes.push({ id: laneOf(role), label: role });
    if (leakStep && leakStep.actorRole === role) {
      lanes.push({ id: EXCEPTION_LANE_ID, label: EXCEPTION_LANE_LABEL, variant: 'exception' });
    }
  }

  const stepOrder: Record<string, number> = {};
  const infos: CeoFlowStepInfo[] = [];
  const nodes: ArchifyNode[] = [];
  const cols: number[] = [];
  steps.forEach((step, i) => {
    const id = `step_${step.order}`;
    const col = columnFor(i, steps.length);
    cols.push(col);
    const gaps = flow.gaps.filter((g) => g.stepOrder === step.order);
    let { kind, tag } = stepKind(step, i, gaps);
    if (locked && leakStep && step.order === leakStep.order) {
      kind = 'backend';
      tag = LOCKED_TAG;
    }
    const label = fitLabel(`Bước ${step.order}: `, step.action);
    stepOrder[id] = step.order;
    infos.push({ order: step.order, nodeId: id, laneId: laneOf(step.actorRole), kind });
    nodes.push({
      id,
      lane: laneOf(step.actorRole),
      col,
      type: kind,
      label,
      sublabel: clip(
        step.proofUsed?.trim() ? step.proofUsed : NO_PROOF_LABEL,
        MAX_SMALL_TEXT_UNITS,
      ),
      ...(tag ? { tag: clip(tag, MAX_SMALL_TEXT_UNITS) } : {}),
      width: nodeWidth(label),
    });
  });

  const edges: ArchifyEdge[] = [];
  steps.forEach((step, i) => {
    const next = steps[i + 1];
    if (!next) {
      return;
    }
    const broken = brokenHandoff(step, next, flow.gaps);
    const base = {
      id: `handoff_${step.order}`,
      from: `step_${step.order}`,
      to: `step_${next.order}`,
    };
    if (broken) {
      edges.push({ ...base, label: `Đứt bàn giao · ${broken}`, variant: 'security', role: 'main' });
    } else if (next.actorRole !== step.actorRole) {
      edges.push({
        ...base,
        label: `Chuyển ${step.handoffTo ?? next.actorRole}`,
        variant: 'emphasis',
        role: 'main',
      });
    } else {
      edges.push({ ...base, variant: 'default', role: 'main' });
    }
  });

  const colCount = Math.max(...cols) + 1;
  const groups: ArchifyGroup[] = [];
  if (conflictRole) {
    const roleCols = steps
      .map((s, i) => (s.actorRole === conflictRole ? cols[i] : -1))
      .filter((c) => c >= 0);
    groups.push({
      id: 'group_conflict',
      label: CONFLICT_GROUP_LABEL,
      lane: laneOf(conflictRole),
      fromCol: Math.min(...roleCols),
      toCol: Math.max(...roleCols),
      variant: 'security',
    });
  }

  if (leakStep) {
    const leakIndex = steps.findIndex((s) => s.order === leakStep.order);
    const leakCol = cols[leakIndex];
    const from = `step_${leakStep.order}`;
    const reason = leakGap?.title ?? 'Bước đang hỏng';
    if (locked) {
      const patch = flow.patches.find((p) => p.stepOrder === leakStep.order);
      nodes.push({
        id: GATE_NODE_ID,
        lane: EXCEPTION_LANE_ID,
        col: leakCol,
        type: 'backend',
        label: GATE_NODE_LABEL,
        sublabel: clip(patch?.after ?? 'Có người duyệt trước khi đi tiếp', MAX_SMALL_TEXT_UNITS),
        tag: LOCKED_TAG,
        width: 196,
      });
      edges.push({
        id: 'gate_check',
        from,
        to: GATE_NODE_ID,
        label: 'qua chốt',
        variant: 'emphasis',
        role: 'branch',
      });
    } else {
      nodes.push({
        id: LEAK_NODE_ID,
        lane: EXCEPTION_LANE_ID,
        col: leakCol,
        type: 'security',
        label: fitLabel('Rò: ', reason),
        sublabel: clip(
          leakGap ? `Mất ${leakGap.moneyOrHoursLeak}` : 'Chưa đo được',
          MAX_SMALL_TEXT_UNITS,
        ),
        width: nodeWidth(fitLabel('Rò: ', reason)),
      });
      edges.push({
        id: 'leak_path',
        from,
        to: LEAK_NODE_ID,
        label: 'chưa khóa chốt',
        variant: 'security',
        role: 'error',
      });
    }
    groups.push({
      id: 'group_exception',
      label: locked ? 'Chốt kiểm soát đã khóa' : 'Nhánh rò tiền khi thiếu chốt',
      lane: EXCEPTION_LANE_ID,
      fromCol: leakCol,
      toCol: leakCol,
      variant: locked ? 'emphasis' : 'security',
    });
  }

  const workflow: ArchifyWorkflow = {
    schema_version: 2,
    diagram_type: 'workflow',
    meta: {
      title: flow.title || 'Luồng việc',
      ...(flow.summary ? { subtitle: flow.summary } : {}),
      output: 'ceo-flow.html',
      locale: 'vi',
      animation: 'none',
      visual_preset: options.preset ?? 'signal-flow',
      quality_profile: 'showcase',
    },
    lanes,
    phases: phases(colCount),
    ...(groups.length ? { groups } : {}),
    ...(steps.length >= 2 ? { mainPath: steps.map((s) => `step_${s.order}`) } : {}),
    nodes,
    edges,
  };

  return {
    workflow,
    stepOrder,
    steps: infos,
    leakStepOrder: leakStep?.order,
    locked,
    conflictRole,
    roleLanes: roles.map(laneOf),
  };
}

function decorateSvg(svg: string, build: CeoWorkflowBuild, flow: VizOperationalFlow): string {
  if (typeof DOMParser === 'undefined') {
    return svg;
  }
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName !== 'svg') {
    return svg;
  }
  root.querySelectorAll(':scope > title, :scope > desc').forEach((el) => el.remove());
  root.setAttribute('role', 'group');
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  root.setAttribute('lang', 'vi');
  root.removeAttribute('aria-labelledby');
  root.setAttribute('aria-label', `Sơ đồ chia làn: ${flow.title}`);

  const laneIds = build.workflow.lanes.map((l) => l.id);
  const roleNames = build.workflow.lanes.map((l) => l.label);
  root.querySelectorAll('[data-composition-frame-kind="lane"]').forEach((el) => {
    const index = Number((el.getAttribute('data-composition-frame-id') ?? '').replace('lane-', ''));
    const laneId = laneIds[index];
    if (!laneId || laneId === EXCEPTION_LANE_ID) {
      el.setAttribute('data-lane-id', laneId ?? '');
      return;
    }
    el.setAttribute('data-lane-id', laneId);
    el.setAttribute('role', 'row');
    el.setAttribute('aria-label', `Làn ${roleNames[index]}`);
  });

  let laneNumber = 0;
  root.querySelectorAll('text').forEach((el) => {
    const match = /^\d{2} \/ (.*)$/.exec(el.textContent ?? '');
    if (match) {
      laneNumber += 1;
      el.textContent = `${String(laneNumber).padStart(2, '0')} / ${match[1]}`;
    }
  });

  root.querySelectorAll('[data-legend-kind]').forEach((el) => {
    const label = el.getAttribute('data-legend-label') ?? el.textContent ?? '';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', `Lọc loại: ${label}`);
  });

  const stepsByOrder = new Map(flow.steps.map((s) => [s.order, s]));
  root.querySelectorAll('[data-node-id]').forEach((el) => {
    const id = el.getAttribute('data-node-id') ?? '';
    const order = build.stepOrder[id];
    const step = order != null ? stepsByOrder.get(order) : undefined;
    el.querySelectorAll('title').forEach((t) => t.remove());
    if (!step) {
      const node = build.workflow.nodes.find((n) => n.id === id);
      el.setAttribute('aria-label', [node?.label, node?.sublabel].filter(Boolean).join(' · '));
      return;
    }
    el.setAttribute('role', 'button');
    el.setAttribute('data-step-order', String(order));
    el.setAttribute(
      'aria-label',
      `Bước ${step.order}: ${step.action} · ${step.actorRole} · ${step.proofUsed?.trim() ? step.proofUsed : NO_PROOF_LABEL}`,
    );
  });
  return new XMLSerializer().serializeToString(root);
}

/** Compile a CEO flow to an Archify SVG, falling back from showcase to standard routing. */
export function compileCeoFlow(
  flow: VizOperationalFlow,
  conflicts: VizDutyConflict[] = [],
  options: { mode?: CeoFlowMode; preset?: ArchifyPreset } = {},
): CompiledCeoFlow {
  const build = buildCeoWorkflow(flow, conflicts, options);
  const base = {
    workflow: build.workflow,
    stepOrder: build.stepOrder,
    steps: build.steps,
    leakStepOrder: build.leakStepOrder,
    locked: build.locked,
    conflictRole: build.conflictRole,
  };
  if (flow.steps.length === 0) {
    return { ...base, ok: false, svg: '', profile: 'none', error: 'empty' };
  }
  let lastError = 'compile_failed';
  for (const profile of ['showcase', 'standard'] as const) {
    try {
      const workflow = {
        ...build.workflow,
        meta: { ...build.workflow.meta, quality_profile: profile },
      };
      const result = compileWorkflow({ workflow, qualityProfile: profile });
      if (result.ok && result.svg) {
        return { ...base, workflow, ok: true, profile, svg: decorateSvg(result.svg, build, flow) };
      }
      lastError = result.ok ? 'empty_svg' : (result.error ?? 'compile_failed');
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'compile_failed';
    }
  }
  return { ...base, ok: false, svg: '', profile: 'none', error: lastError };
}
