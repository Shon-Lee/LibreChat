import type { CeoEaSystem, CeoEaCapability, CeoEaRoadmapMove } from 'librechat-data-provider';
import type {
  ArchifyEdge,
  ArchifyNode,
  ArchifySpan,
  ArchifyDocument,
  ArchifyNodeKind,
  ArchifyWorkflow,
} from './engine';
import type { VizCausalTreeBlock, VizWaterfallBlock } from '../viz/types';
import {
  textUnits,
  compileTree,
  compileWorkflow,
  compileWaterfall,
  compileArchitecture,
} from './engine';
import { formatVnd } from '../viz/primitives';
import { bridgeBars } from '../viz/bridge';

export type EaPreset = 'signal-flow' | 'blueprint' | 'classic';

export interface CompiledDiagram {
  ok: boolean;
  svg: string;
  error?: string;
}

export const DOMAIN_LABEL: Record<CeoEaCapability['domain'], string> = {
  sales: 'Kinh doanh & Khách hàng',
  ops: 'Vận hành',
  supply: 'Chuỗi cung ứng',
  finance: 'Tài chính & Sổ gốc',
  people: 'Con người',
};

export const HEALTH_LABEL: Record<CeoEaCapability['health'], string> = {
  healthy: 'Ổn',
  friction: 'Nhiều công cụ rời / chậm',
  leaking: 'Đang rò tiền',
};

export const HEALTH_KIND: Record<CeoEaCapability['health'], ArchifyNodeKind> = {
  healthy: 'backend',
  friction: 'cloud',
  leaking: 'security',
};

export const HUB_NODE_ID = 'hub';
export const HUB_LABEL = 'Sổ chuẩn chung';

export const LANE_LABEL: Record<CeoEaRoadmapMove['lane'], string> = {
  business: 'Nghiệp vụ & Chốt chặn',
  data: 'Dữ liệu & Sổ gốc',
  apps: 'Công cụ & Phần mềm',
  people: 'Con người & Thói quen',
};

const PHASE_VARIANT: Partial<Record<CeoEaRoadmapMove['horizon'], 'emphasis' | 'dashed'>> = {
  now: 'emphasis',
  later: 'dashed',
};

export const HORIZON_LABEL: Record<CeoEaRoadmapMove['horizon'], string> = {
  now: 'Ngay 0-3 tháng',
  next: 'Kế tiếp 3-9 tháng',
  later: 'Dài hạn 9-18+ tháng',
};

export const STATUS_LABEL: Record<CeoEaRoadmapMove['status'], string> = {
  planned: 'Dự kiến',
  active: 'Đang chạy',
  done: 'Hoàn tất',
};

const STATUS_KIND: Record<CeoEaRoadmapMove['status'], ArchifyNodeKind> = {
  planned: 'external',
  active: 'cloud',
  done: 'backend',
};

export const DEPENDENCY_LABEL: Record<NonNullable<CeoEaRoadmapMove['dependencyKind']>, string> = {
  technical: 'Phụ thuộc dữ liệu',
  operational: 'Phụ thuộc vận hành',
  legal_vendor: 'Phụ thuộc hợp đồng',
};

const DEPENDENCY_VARIANT: Record<
  NonNullable<CeoEaRoadmapMove['dependencyKind']>,
  ArchifyEdge['variant']
> = {
  technical: 'emphasis',
  operational: 'default',
  legal_vendor: 'dashed',
};

const LANES: CeoEaRoadmapMove['lane'][] = ['business', 'data', 'apps', 'people'];
const HORIZONS: CeoEaRoadmapMove['horizon'][] = ['now', 'next', 'later'];
const DOMAINS: CeoEaCapability['domain'][] = ['sales', 'ops', 'supply', 'finance', 'people'];

const CAP_W = 176;
const CAP_H = 64;
const CAP_LABEL_UNITS = Math.floor((CAP_W - 12) / 6.8);
const SMALL_UNITS = 46;
const MOVE_LABEL_UNITS = 30;
const MOVES_PER_CELL = 2;

export function clip(text: string, maxUnits: number): string {
  if (textUnits(text) <= maxUnits) {
    return text;
  }
  const chars = Array.from(text);
  while (chars.length > 1 && textUnits(`${chars.join('').trimEnd()}…`) > maxUnits) {
    chars.pop();
  }
  return `${chars.join('').trimEnd()}…`;
}

function parseSvg(svg: string): { root: Element; serialize: () => string } | null {
  if (typeof DOMParser === 'undefined' || !svg) {
    return null;
  }
  const root = new DOMParser().parseFromString(svg.trim(), 'image/svg+xml').documentElement;
  if (!root || root.nodeName !== 'svg') {
    return null;
  }
  return { root, serialize: () => new XMLSerializer().serializeToString(root) };
}

/** Shared accessibility pass: one label for the whole drawing, focusable legend chips. */
function baseDecorate(root: Element, label: string) {
  root.querySelectorAll(':scope > title, :scope > desc').forEach((el) => el.remove());
  root.setAttribute('role', 'group');
  root.setAttribute('lang', 'vi');
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  root.removeAttribute('aria-labelledby');
  root.setAttribute('aria-label', label);
  root.querySelectorAll('[data-legend-kind]').forEach((el) => {
    el.setAttribute('aria-hidden', 'true');
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Panel 1: capability map                                                                  */
/* ---------------------------------------------------------------------------------------- */

export function capabilityAmount(cap: CeoEaCapability): string {
  const value = Math.abs(cap.annualLeakOrGainVnd);
  if (value === 0) {
    return HEALTH_LABEL[cap.health];
  }
  return cap.annualLeakOrGainVnd < 0
    ? `Rò ${formatVnd(value)}/năm`
    : `Được ${formatVnd(value)}/năm`;
}

/** Pure mapping: one region per business domain, friction/leaking capabilities feed the shared ledger. */
export function buildCapabilityArchitecture(ea: CeoEaSystem): ArchifyDocument {
  const caps = ea.capabilities;
  const rows = DOMAINS.filter((d) => caps.some((c) => c.domain === d));
  const perRow: Record<string, number> = {};
  const components: Record<string, unknown>[] = caps.map((cap) => {
    const col = (perRow[cap.domain] = (perRow[cap.domain] ?? -1) + 1);
    return {
      id: cap.id,
      type: HEALTH_KIND[cap.health],
      label: clip(cap.name, CAP_LABEL_UNITS),
      sublabel: clip(capabilityAmount(cap), SMALL_UNITS),
      row: rows.indexOf(cap.domain),
      col,
      size: [CAP_W, CAP_H],
    };
  });
  const maxCols = Math.max(1, ...Object.values(perRow).map((n) => n + 1));
  const feeders = caps.filter((c) => c.health !== 'healthy');
  if (feeders.length > 0) {
    components.push({
      id: HUB_NODE_ID,
      type: 'database',
      label: HUB_LABEL,
      sublabel: '1 nguồn số liệu',
      row: Math.floor((rows.length - 1) / 2),
      col: maxCols + 1,
      size: [CAP_W, CAP_H],
    });
  }
  return {
    schema_version: 1,
    diagram_type: 'architecture',
    meta: { title: 'Bản đồ năng lực', locale: 'vi' },
    layout: {
      mode: 'grid',
      cols: maxCols + (feeders.length > 0 ? 2 : 0),
      cellW: CAP_W,
      cellH: CAP_H,
      gapX: 48,
      gapY: 56,
      origin: [40, 80],
    },
    components,
    boundaries: rows.map((domain) => ({
      kind: 'region',
      label: DOMAIN_LABEL[domain],
      wraps: caps.filter((c) => c.domain === domain).map((c) => c.id),
    })),
    connections: feeders.map((cap) => ({
      id: `merge_${cap.id}`,
      from: cap.id,
      to: HUB_NODE_ID,
      label: 'gộp về',
      variant: cap.health === 'leaking' ? 'security' : 'dashed',
    })),
  };
}

function decorateCapabilities(svg: string, ea: CeoEaSystem): string {
  const parsed = parseSvg(svg);
  if (!parsed) {
    return svg;
  }
  const { root } = parsed;
  baseDecorate(root, 'Bản đồ năng lực, tô màu theo sức khỏe');
  const byId = new Map(ea.capabilities.map((c) => [c.id, c]));
  root.querySelectorAll('[data-node-id]').forEach((el) => {
    const id = el.getAttribute('data-node-id') ?? '';
    el.querySelectorAll('title').forEach((t) => t.remove());
    const cap = byId.get(id);
    if (!cap) {
      el.setAttribute('aria-label', `${HUB_LABEL}: nơi các công cụ rời được gộp về`);
      return;
    }
    el.setAttribute('data-capability-id', id);
    el.setAttribute('role', 'button');
    el.setAttribute(
      'aria-label',
      `${cap.name} · ${HEALTH_LABEL[cap.health]} · ${capabilityAmount(cap)}`,
    );
  });
  return parsed.serialize();
}

function tryArchitecture(doc: ArchifyDocument): string {
  const compiled = compileArchitecture(doc) as ReturnType<typeof compileArchitecture> & {
    validateArchitecture?: () => unknown;
  };
  compiled.validateArchitecture?.();
  return compiled.renderSvg();
}

/** Compile the capability map; drops boundaries, then connections, when a layout rule fails. */
export function compileCapabilityMap(ea: CeoEaSystem): CompiledDiagram {
  if (ea.capabilities.length === 0) {
    return { ok: false, svg: '', error: 'empty' };
  }
  const full = buildCapabilityArchitecture(ea);
  const attempts: ArchifyDocument[] = [
    full,
    { ...full, boundaries: [] },
    { ...full, boundaries: [], connections: [] },
  ];
  let error = 'compile_failed';
  for (const doc of attempts) {
    try {
      const svg = tryArchitecture(doc);
      if (svg) {
        return { ok: true, svg: decorateCapabilities(svg, ea) };
      }
    } catch (err) {
      error = err instanceof Error ? err.message : error;
    }
  }
  return { ok: false, svg: '', error };
}

/* ---------------------------------------------------------------------------------------- */
/* Panel 3: roadmap                                                                         */
/* ---------------------------------------------------------------------------------------- */

export interface RoadmapBuild {
  workflow: ArchifyWorkflow;
  /** Moves that did not fit a lane cell (more than two per lane and horizon). */
  overflow: CeoEaRoadmapMove[];
}

/** Pure mapping: 4 lanes × 3 horizons, at most two moves per cell, dependency arrows labelled. */
export function buildRoadmapWorkflow(
  ea: CeoEaSystem,
  preset: EaPreset = 'signal-flow',
): RoadmapBuild {
  const moves = ea.roadmapMoves;
  const used = HORIZONS.filter((h) => moves.some((m) => m.horizon === h));
  const widths = used.map((h) =>
    Math.min(
      MOVES_PER_CELL,
      Math.max(1, ...LANES.map((l) => moves.filter((m) => m.horizon === h && m.lane === l).length)),
    ),
  );
  const startCol: Record<string, number> = {};
  let cursor = 0;
  const phases: ArchifySpan[] = used.map((h, i) => {
    startCol[h] = cursor;
    const span: ArchifySpan = {
      id: `phase_${h}`,
      label: HORIZON_LABEL[h],
      fromCol: cursor,
      toCol: cursor + widths[i] - 1,
      ...(PHASE_VARIANT[h] ? { variant: PHASE_VARIANT[h] } : {}),
    };
    cursor += widths[i];
    return span;
  });

  const nodes: ArchifyNode[] = [];
  const overflow: CeoEaRoadmapMove[] = [];
  const placed = new Set<string>();
  const cellCount: Record<string, number> = {};
  for (const move of moves) {
    const key = `${move.lane}:${move.horizon}`;
    const index = cellCount[key] ?? 0;
    if (index >= MOVES_PER_CELL) {
      overflow.push(move);
      continue;
    }
    cellCount[key] = index + 1;
    placed.add(move.id);
    const label = clip(move.title, MOVE_LABEL_UNITS);
    nodes.push({
      id: move.id,
      lane: `lane_${move.lane}`,
      col: startCol[move.horizon] + index,
      type: STATUS_KIND[move.status],
      label,
      sublabel: clip(move.outcome, SMALL_UNITS),
      tag: STATUS_LABEL[move.status],
      width: Math.max(176, Math.min(216, Math.ceil(textUnits(label) * 6.8) + 8)),
    });
  }

  const edges: ArchifyEdge[] = moves
    .filter((m) => m.dependsOnId && placed.has(m.id) && placed.has(m.dependsOnId))
    .map((m) => {
      const kind = m.dependencyKind ?? 'operational';
      return {
        id: `dep_${m.dependsOnId}_${m.id}`,
        from: m.dependsOnId as string,
        to: m.id,
        label: DEPENDENCY_LABEL[kind],
        variant: DEPENDENCY_VARIANT[kind],
        role: kind === 'legal_vendor' ? 'async' : 'branch',
      };
    });

  return {
    overflow,
    workflow: {
      schema_version: 2,
      diagram_type: 'workflow',
      meta: {
        title: 'Lộ trình chuyển đổi',
        output: 'ceo-roadmap.html',
        locale: 'vi',
        animation: 'none',
        visual_preset: preset,
        quality_profile: 'showcase',
      },
      lanes: LANES.map((lane) => ({ id: `lane_${lane}`, label: LANE_LABEL[lane] })),
      phases,
      nodes,
      edges,
    },
  };
}

function decorateRoadmap(svg: string, ea: CeoEaSystem): string {
  const parsed = parseSvg(svg);
  if (!parsed) {
    return svg;
  }
  const { root } = parsed;
  baseDecorate(root, 'Lộ trình chuyển đổi chia 4 làn và 3 chặng');
  const byId = new Map(ea.roadmapMoves.map((m) => [m.id, m]));
  root.querySelectorAll('[data-node-id]').forEach((el) => {
    const id = el.getAttribute('data-node-id') ?? '';
    el.querySelectorAll('title').forEach((t) => t.remove());
    const move = byId.get(id);
    if (!move) {
      return;
    }
    el.setAttribute('data-move-id', id);
    el.setAttribute('data-move-status', move.status);
    el.setAttribute('role', 'button');
    el.setAttribute(
      'aria-label',
      `${move.title} · ${HORIZON_LABEL[move.horizon]} · ${STATUS_LABEL[move.status]}`,
    );
  });
  // The workflow legend names step kinds; on a roadmap the colours mean status.
  const legendText: Partial<Record<ArchifyNodeKind, string>> = {
    external: STATUS_LABEL.planned,
    cloud: STATUS_LABEL.active,
    backend: STATUS_LABEL.done,
  };
  root.querySelectorAll('[data-legend-kind]').forEach((el) => {
    const kind = el.getAttribute('data-legend-kind') as ArchifyNodeKind;
    const label = legendText[kind];
    const text = el.querySelector('text');
    if (label && text) {
      text.textContent = label;
      el.setAttribute('data-legend-label', label);
    }
  });
  return parsed.serialize();
}

/** Compile the roadmap; falls back to standard routing, then to a drawing without arrows. */
export function compileEaRoadmap(
  ea: CeoEaSystem,
  preset: EaPreset = 'signal-flow',
): CompiledDiagram & RoadmapBuild {
  const build = buildRoadmapWorkflow(ea, preset);
  if (build.workflow.nodes.length === 0) {
    return { ...build, ok: false, svg: '', error: 'empty' };
  }
  let error = 'compile_failed';
  const attempts: Array<{ profile: 'showcase' | 'standard'; edges: ArchifyEdge[] }> = [
    { profile: 'showcase', edges: build.workflow.edges },
    { profile: 'standard', edges: build.workflow.edges },
    { profile: 'standard', edges: [] },
  ];
  for (const attempt of attempts) {
    try {
      const workflow: ArchifyWorkflow = {
        ...build.workflow,
        edges: attempt.edges,
        meta: { ...build.workflow.meta, quality_profile: attempt.profile },
      };
      const result = compileWorkflow({ workflow, qualityProfile: attempt.profile });
      if (result.ok && result.svg) {
        return { ...build, workflow, ok: true, svg: decorateRoadmap(result.svg, ea) };
      }
      error = result.ok ? 'empty_svg' : (result.error ?? error);
    } catch (err) {
      error = err instanceof Error ? err.message : error;
    }
  }
  return { ...build, ok: false, svg: '', error };
}

/* ---------------------------------------------------------------------------------------- */
/* Visual blocks: money bridge and causal tree                                              */
/* ---------------------------------------------------------------------------------------- */

const MILLION = 1_000_000;
const NUMBER_MS = /(-?[\d,]+(?:\.\d+)?)\s*ms/g;

function bridgeAmount(kind: string, from: number, to: number): string {
  const amount = kind === 'start' || kind === 'total' ? to : to - from;
  return kind === 'plus' ? `+${formatVnd(amount)}` : formatVnd(amount);
}

/** A money bridge drawn with the Archify waterfall; every timing label is rewritten into đồng. */
export function compileMoneyBridge(block: VizWaterfallBlock): CompiledDiagram {
  const bars = bridgeBars(block.steps);
  if (bars.length === 0) {
    return { ok: false, svg: '', error: 'empty' };
  }
  const lo = Math.min(0, ...bars.flatMap((b) => [b.from, b.to]));
  const scaled = (v: number) => Math.round(((v - lo) / MILLION) * 10) / 10;
  const spans = bars.map((b, i) => {
    const start = scaled(Math.min(b.from, b.to));
    const end = Math.max(start + 0.1, scaled(Math.max(b.from, b.to)));
    return {
      id: `bar_${i}`,
      name: clip(b.label, 28),
      start,
      end,
      status: b.kind === 'minus' || (b.kind === 'total' && b.to < 0) ? 'error' : 'ok',
    };
  });
  try {
    const svg = compileWaterfall({
      schema_version: 1,
      diagram_type: 'waterfall',
      meta: {
        title: block.title,
        evidence: 'measured',
        unit: 'ms',
        locale: 'vi',
        order: 'authored',
      },
      spans,
    }).renderSvg();
    const parsed = parseSvg(svg);
    if (!parsed) {
      return { ok: true, svg };
    }
    const { root } = parsed;
    baseDecorate(root, `Cầu nối số tiền: ${block.title}`);
    root.querySelectorAll('[data-waterfall-total]').forEach((el) => el.remove());
    root.querySelectorAll('[data-waterfall-evidence]').forEach((el) => el.remove());
    const toVnd = (raw: string) => formatVnd(Number(raw.replace(/,/g, '')) * MILLION + lo);
    root.querySelectorAll('[data-node-id]').forEach((el) => {
      const index = Number((el.getAttribute('data-node-id') ?? '').replace('bar_', ''));
      const bar = bars[index];
      el.querySelectorAll('title').forEach((t) => t.remove());
      if (!bar) {
        return;
      }
      const amount = bridgeAmount(bar.kind, bar.from, bar.to);
      el.setAttribute('aria-label', `${bar.label}: ${amount}`);
      el.setAttribute('data-node-sublabel', amount);
      el.querySelectorAll('.wf-num').forEach((t) => {
        t.textContent = amount;
      });
    });
    root.querySelectorAll('text').forEach((el) => {
      if (NUMBER_MS.test(el.textContent ?? '')) {
        el.textContent = (el.textContent ?? '').replace(NUMBER_MS, (_m, n: string) => toVnd(n));
      }
      NUMBER_MS.lastIndex = 0;
    });
    return { ok: true, svg: parsed.serialize() };
  } catch (err) {
    return { ok: false, svg: '', error: err instanceof Error ? err.message : 'compile_failed' };
  }
}

/** The causal tree drawn left to right with the Archify tree renderer. */
export function compileCausalTree(block: VizCausalTreeBlock): CompiledDiagram {
  const nodes: Record<string, unknown>[] = [
    {
      id: 'root',
      label: clip(block.root.label, 30),
      ...(block.root.value ? { sublabel: clip(block.root.value, 30) } : {}),
    },
  ];
  block.branches.forEach((branch, i) => {
    nodes.push({
      id: `b${i}`,
      parent: 'root',
      label: clip(branch.label, 30),
      ...(branch.value ? { sublabel: clip(branch.value, 30) } : {}),
    });
    (branch.children ?? []).forEach((leaf, j) => {
      nodes.push({
        id: `b${i}l${j}`,
        parent: `b${i}`,
        label: clip(leaf.label, 30),
        ...(leaf.value ? { sublabel: clip(leaf.value, 30) } : {}),
      });
    });
  });
  try {
    const svg = compileTree({
      schema_version: 1,
      diagram_type: 'tree',
      meta: { title: block.title, locale: 'vi' },
      layout: { direction: 'right' },
      nodes,
    }).renderSvg();
    const parsed = parseSvg(svg);
    if (!parsed) {
      return { ok: true, svg };
    }
    const { root } = parsed;
    baseDecorate(root, `Cây nguyên nhân: ${block.title}`);
    root.querySelectorAll('[data-node-id]').forEach((el) => {
      el.querySelectorAll('title').forEach((t) => t.remove());
      const label = el.getAttribute('data-node-label') ?? '';
      const sub = el.getAttribute('data-node-sublabel');
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-pressed');
      el.setAttribute('aria-label', sub ? `${label} · ${sub}` : label);
    });
    // Collapse toggles need the renderer's own script; the static card keeps every branch open.
    root
      .querySelectorAll('[data-tree-toggle], [data-tree-expand-all]')
      .forEach((el) => el.remove());
    return { ok: true, svg: parsed.serialize() };
  } catch (err) {
    return { ok: false, svg: '', error: err instanceof Error ? err.message : 'compile_failed' };
  }
}
