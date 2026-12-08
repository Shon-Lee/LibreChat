import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sun, Moon, Plus, Minus, Rows3, Search, Download, Waypoints, X } from 'lucide-react';
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import type {
  VizFlowStep,
  VizDutyConflict,
  VizIncidentDraft,
  VizOperationalFlow,
} from '../viz/types';
import type { ArchifyPreset, CeoFlowMode } from './compileCeoFlow';
import type { ArchifyNodeKind } from './engine';
import type { CosTheme } from './theme';
import type { GraphMatch, ReachDirection } from './graph';
import {
  brokenHandoff,
  compileCeoFlow,
  CONFLICT_GROUP_LABEL,
  GATE_NODE_ID,
  LEAK_NODE_ID,
  NO_PROOF_LABEL,
} from './compileCeoFlow';
import { focusMatch, neighbors, reachMatch, routeMatch } from './graph';
import { DotBadge, foldText, formatVnd, STEP_TONE_LABEL } from '../viz/primitives';
import PatchPanel, { patchEffect } from './PatchPanel';
import { useCosTheme } from './theme';
import { COPY } from '../viz/copy';
import './archify-console.css';

/** Visible copy for the console (Vietnamese defaults), kept in one table like viz/copy.ts. */
const AX = {
  themeLight: 'Sáng',
  themeDark: 'Tối',
  live: 'Live',
  still: 'Tĩnh',
  beforePatch: 'Trước khi vá',
  afterPatch: 'Sau khi vá',
  exportSvg: 'Xuất SVG',
  passportKicker: 'HỒ SƠ BƯỚC',
  who: 'Ai làm',
  proof: 'Giấy tờ',
  status: 'Tình trạng',
  kind: 'Loại',
  upstream: 'Đầu vào',
  downstream: 'Ảnh hưởng sau',
  receivesFrom: 'Nhận từ',
  startPoint: 'Điểm bắt đầu',
  sendsTo: 'Chuyển tới',
  endPoint: 'Điểm kết thúc',
  routeKicker: 'DÒ ĐƯỜNG',
  routeFromLabel: 'Từ bước',
  routeFromPlaceholder: 'Từ…',
  routeToLabel: 'Đến bước',
  routeToPlaceholder: 'Đến…',
  lensKicker: 'LỌC LOẠI',
  compileFallback: 'Chưa vẽ được sơ đồ cho luồng này, đang hiện bản sổ dọc.',
  leakKicker: 'CHỖ RÒ CẦN VÁ',
  openInPassport: 'Đang mở trong Hồ sơ bước trên sơ đồ',
  noLeak: 'Luồng này chưa thấy chỗ rò cần vá.',
  healthKicker: 'SỨC KHỎE LUỒNG',
  handoffsClear: 'Các khâu bàn giao đang thông.',
  proofKicker: 'GIẤY TỜ & PHÂN QUYỀN',
} as const;

export type ConsoleView = 'lanes' | 'ledger';

const PRESET_LABEL: Record<ArchifyPreset, string> = {
  'signal-flow': 'Dòng tín hiệu',
  blueprint: 'Bản vẽ kỹ thuật',
  classic: 'Cổ điển',
};

export const KIND_LABEL: Record<ArchifyNodeKind, string> = {
  frontend: 'Điểm mở đầu',
  backend: 'Bước ổn định',
  database: 'Sổ sách / Chứng từ',
  cloud: 'Cần để ý',
  security: 'Điểm rò / Chốt chặn',
  messagebus: 'Bàn giao',
  external: 'Bên ngoài',
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;
const DRAG_THRESHOLD_PX = 4;
/** Readable cap: a narrow flow should not blow its text up to the full card width. */
const MAX_SCALE = 1.35;

const MATCH_ATTRS = [
  'data-focus-match',
  'data-focus-selected',
  'data-reach-match',
  'data-reach-origin',
  'data-lens-match',
  'data-route-match',
  'data-route-start',
  'data-route-end',
  'data-search-match',
];
const ACTIVE_ATTRS = [
  'data-focus-active',
  'data-reach-active',
  'data-lens-active',
  'data-route-active',
  'data-search-active',
];

const EXPORT_TOKENS = [
  '--bg',
  '--grid',
  '--text',
  '--text-muted',
  '--text-dim',
  '--mask',
  '--lane-fill',
  '--lane-stroke',
  '--arrow',
  '--arrow-emphasis',
  '--arrow-security',
  '--arrow-dashed',
  '--edge-label',
  ...(
    ['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external'] as const
  ).flatMap((k) => [`--${k}-fill`, `--${k}-stroke`]),
];

const EXPORT_CSS = `
.c-grid{stroke:var(--grid);fill:none}.c-mask{fill:var(--mask);stroke:none}
.c-lane{fill:var(--lane-fill);stroke:var(--lane-stroke)}
.c-security-group{fill:transparent;stroke:var(--security-stroke);stroke-dasharray:4,4}
${['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external']
  .map(
    (k) =>
      `.c-${k}{fill:var(--${k}-fill);stroke:var(--${k}-stroke)}.t-${k}{fill:var(--${k}-stroke)}.s-${k}{color:var(--${k}-stroke)}`,
  )
  .join('')}
.t-primary{fill:var(--text)}.t-muted{fill:var(--text-muted)}.t-dim{fill:var(--text-dim)}
.t-edge-default{fill:var(--edge-label)}.t-edge-emphasis{fill:var(--arrow-emphasis)}
.t-edge-security{fill:var(--arrow-security)}.t-edge-dashed{fill:var(--arrow-dashed)}
.a-default{stroke:var(--arrow);fill:none}.a-emphasis{stroke:var(--arrow-emphasis);fill:none}
.a-security{stroke:var(--arrow-security);fill:none;stroke-dasharray:5,5}
.a-dashed{stroke:var(--arrow-dashed);fill:none;stroke-dasharray:4,4}
.m-default{fill:var(--arrow)}.m-emphasis{fill:var(--arrow-emphasis)}
.m-security{fill:var(--arrow-security)}.m-dashed{fill:var(--arrow-dashed)}
.semantic-sigil{fill:none;stroke:currentColor;stroke-width:1.35;opacity:.76}
.semantic-sigil .sigil-fill{fill:currentColor;stroke:none}
.phase-rule{opacity:.5;stroke-dasharray:none}
`;

function prefersReducedMotion() {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

function viewBoxOf(svg: string): { width: number; height: number } | null {
  const match = /viewBox="([\d.\s-]+)"/.exec(svg);
  if (!match) {
    return null;
  }
  const parts = match[1].trim().split(/\s+/).map(Number);
  return parts.length === 4 ? { width: parts[2], height: parts[3] } : null;
}

function markMatch(svg: SVGSVGElement, family: string, match: GraphMatch) {
  match.nodes.forEach((id) => {
    svg
      .querySelectorAll(`[data-node-id="${id}"]`)
      .forEach((el) => el.setAttribute(`data-${family}-match`, ''));
  });
  match.edges.forEach((key) => {
    const [from, to] = key.split('->');
    svg
      .querySelectorAll(`[data-edge-from="${from}"][data-edge-to="${to}"]`)
      .forEach((el) => el.setAttribute(`data-${family}-match`, ''));
  });
}

function slugFile(text: string) {
  return (
    foldText(text)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'luong-viec'
  );
}

interface ConsoleProps {
  flow: VizOperationalFlow;
  conflicts?: VizDutyConflict[];
  /** Step the bottom patch card follows (the parent owns selection). */
  selectedStepOrder?: number;
  onSelectStep?: (order: number) => void;
  onApprovePatch?: (patchId: string) => void;
  onAdvanceHabit?: (patchId: string) => void;
  onAddIncident?: (draft: VizIncidentDraft) => void;
  theme?: CosTheme;
  onThemeChange?: (theme: CosTheme) => void;
  view: ConsoleView;
  onViewChange: (view: ConsoleView) => void;
  /** True when the container is too narrow for lanes; the lane button is disabled. */
  viewLocked?: boolean;
  /** Ledger table rendered in place of the stage when `view` is 'ledger'. */
  ledger: ReactNode;
  initialMode?: CeoFlowMode;
  initialPreset?: ArchifyPreset;
}

export default function ArchifyWorkflowConsole({
  flow,
  conflicts = [],
  selectedStepOrder,
  onSelectStep,
  onApprovePatch,
  onAdvanceHabit,
  onAddIncident,
  theme: themeProp,
  onThemeChange,
  view,
  onViewChange,
  viewLocked = false,
  ledger,
  initialMode = 'before',
  initialPreset = 'signal-flow',
}: ConsoleProps) {
  const { theme, setTheme } = useCosTheme({ theme: themeProp, onThemeChange });
  const [preset, setPreset] = useState<ArchifyPreset>(initialPreset);
  const [live, setLive] = useState(() => !prefersReducedMotion());
  const [mode, setMode] = useState<CeoFlowMode>(initialMode);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [passportSide, setPassportSide] = useState<'left' | 'right'>('right');
  const [reach, setReach] = useState<ReachDirection | null>(null);
  const [lens, setLens] = useState<ArchifyNodeKind | null>(null);
  const [routeFrom, setRouteFrom] = useState('');
  const [routeTo, setRouteTo] = useState('');
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const svgHostRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(
    null,
  );

  const steps = useMemo(() => [...flow.steps].sort((a, b) => a.order - b.order), [flow.steps]);
  const compiled = useMemo(
    () => compileCeoFlow(flow, conflicts, { mode, preset: 'signal-flow' }),
    [flow, conflicts, mode],
  );
  const edges = compiled.workflow.edges;
  const nodesById = useMemo(
    () => new Map(compiled.workflow.nodes.map((n) => [n.id, n])),
    [compiled.workflow.nodes],
  );
  const stepByNode = useCallback(
    (id: string): VizFlowStep | undefined => {
      const order =
        id === LEAK_NODE_ID || id === GATE_NODE_ID
          ? compiled.leakStepOrder
          : compiled.stepOrder[id];
      return steps.find((s) => s.order === order);
    },
    [compiled.leakStepOrder, compiled.stepOrder, steps],
  );
  const viewBox = useMemo(() => viewBoxOf(compiled.svg), [compiled.svg]);
  const presentKinds = useMemo(() => {
    const kinds: ArchifyNodeKind[] = [];
    for (const n of compiled.workflow.nodes) {
      if (!kinds.includes(n.type)) {
        kinds.push(n.type);
      }
    }
    return kinds;
  }, [compiled.workflow.nodes]);

  const searchHits = useMemo(() => {
    const q = foldText(query);
    if (!q) {
      return [];
    }
    return compiled.workflow.nodes
      .filter((n) => foldText(`${n.label} ${n.sublabel ?? ''}`).includes(q))
      .map((n) => n.id);
  }, [query, compiled.workflow.nodes]);

  const route = useMemo(
    () => (routeFrom && routeTo ? routeMatch(edges, routeFrom, routeTo) : null),
    [edges, routeFrom, routeTo],
  );

  const focusNode = focusId ? nodesById.get(focusId) : undefined;
  const focusStep = focusId ? stepByNode(focusId) : undefined;
  const passportOpen = Boolean(focusNode);

  /* Drop interaction state that points at nodes the current compile no longer has. */
  useEffect(() => {
    if (focusId && !nodesById.has(focusId)) {
      setFocusId(null);
      setReach(null);
    }
    if (routeFrom && !nodesById.has(routeFrom)) {
      setRouteFrom('');
    }
    if (routeTo && !nodesById.has(routeTo)) {
      setRouteTo('');
    }
  }, [nodesById, focusId, routeFrom, routeTo]);

  /* Mirror reader state onto the SVG as data-* attributes; CSS owns every visual consequence. */
  useEffect(() => {
    const svg = svgHostRef.current?.querySelector('svg');
    if (!svg) {
      return;
    }
    svg.setAttribute('data-preset', preset);
    svg.setAttribute('data-motion', live ? 'live' : 'still');
    ACTIVE_ATTRS.forEach((attr) => svg.removeAttribute(attr));
    svg.querySelectorAll(MATCH_ATTRS.map((a) => `[${a}]`).join(',')).forEach((el) => {
      MATCH_ATTRS.forEach((attr) => el.removeAttribute(attr));
    });
    svg.querySelectorAll('[data-node-id]').forEach((el) => {
      el.setAttribute('aria-pressed', String(el.getAttribute('data-node-id') === focusId));
    });
    svg.querySelectorAll('[data-legend-kind]').forEach((el) => {
      el.setAttribute('aria-pressed', String(el.getAttribute('data-legend-kind') === lens));
    });

    if (focusId && nodesById.has(focusId)) {
      if (reach) {
        svg.setAttribute('data-reach-active', reach);
        markMatch(svg, 'reach', reachMatch(edges, focusId, reach));
        svg
          .querySelectorAll(`[data-node-id="${focusId}"]`)
          .forEach((el) => el.setAttribute('data-reach-origin', ''));
      } else {
        svg.setAttribute('data-focus-active', '');
        markMatch(svg, 'focus', focusMatch(edges, focusId));
        svg
          .querySelectorAll(`[data-node-id="${focusId}"]`)
          .forEach((el) => el.setAttribute('data-focus-selected', ''));
      }
    }
    if (lens) {
      svg.setAttribute('data-lens-active', lens);
      svg
        .querySelectorAll(`[data-node-kind="${lens}"]`)
        .forEach((el) => el.setAttribute('data-lens-match', ''));
    }
    if (route) {
      svg.setAttribute('data-route-active', '');
      markMatch(svg, 'route', route);
      svg
        .querySelectorAll(`[data-node-id="${routeFrom}"]`)
        .forEach((el) => el.setAttribute('data-route-start', ''));
      svg
        .querySelectorAll(`[data-node-id="${routeTo}"]`)
        .forEach((el) => el.setAttribute('data-route-end', ''));
    }
    if (query.trim()) {
      svg.setAttribute('data-search-active', '');
      searchHits.forEach((id) =>
        svg
          .querySelectorAll(`[data-node-id="${id}"]`)
          .forEach((el) => el.setAttribute('data-search-match', '')),
      );
    }
  }, [
    compiled.svg,
    preset,
    live,
    focusId,
    reach,
    lens,
    route,
    routeFrom,
    routeTo,
    query,
    searchHits,
    edges,
    nodesById,
  ]);

  /* Ctrl/Cmd + wheel zooms; React's onWheel is passive and cannot cancel page scroll. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }
      event.preventDefault();
      setZoom((z) => clampZoom(z + (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)));
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [view]);

  const openNode = (id: string, el?: Element | null) => {
    const node = nodesById.get(id);
    if (!node) {
      return;
    }
    if (viewBox && el) {
      const rect = el.querySelector('rect:not(.c-mask)');
      const x = Number(rect?.getAttribute('x') ?? 0) + Number(rect?.getAttribute('width') ?? 0) / 2;
      setPassportSide(x > viewBox.width / 2 ? 'left' : 'right');
    }
    setFocusId(id);
    setReach(null);
    const step = stepByNode(id);
    if (step && compiled.stepOrder[id] != null) {
      onSelectStep?.(step.order);
    }
  };

  const closePassport = () => {
    setFocusId(null);
    setReach(null);
  };

  const activate = (target: Element | null) => {
    const legend = target?.closest('[data-legend-kind]');
    if (legend) {
      const kind = legend.getAttribute('data-legend-kind') as ArchifyNodeKind;
      setLens((current) => (current === kind ? null : kind));
      return true;
    }
    const node = target?.closest('[data-node-id]');
    if (node) {
      openNode(node.getAttribute('data-node-id') ?? '', node);
      return true;
    }
    return false;
  };

  const onStageClick = (event: MouseEvent<HTMLDivElement>) => {
    if (drag.current?.moved) {
      return;
    }
    if (!activate(event.target as Element)) {
      closePassport();
    }
  };

  const onStageKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      closePassport();
      return;
    }
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    if (activate(event.target as Element)) {
      event.preventDefault();
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
      return;
    }
    d.moved = true;
    setPan({ x: d.panX + dx, y: d.panY + dy });
  };
  const onPointerUp = () => {
    const d = drag.current;
    if (d && !d.moved) {
      drag.current = null;
      return;
    }
    // Let the click that follows a drag see `moved`, then reset.
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const exportSvg = () => {
    const svg = svgHostRef.current?.querySelector('svg');
    const root = rootRef.current;
    if (!svg || !root || typeof URL.createObjectURL !== 'function') {
      return;
    }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    ACTIVE_ATTRS.forEach((attr) => clone.removeAttribute(attr));
    clone.querySelectorAll(MATCH_ATTRS.map((a) => `[${a}]`).join(',')).forEach((el) => {
      MATCH_ATTRS.forEach((attr) => el.removeAttribute(attr));
    });
    const computed = getComputedStyle(root);
    const tokens = EXPORT_TOKENS.map((t) => `${t}:${computed.getPropertyValue(t).trim()}`).join(
      ';',
    );
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('data-theme', theme);
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `svg{${tokens};background:${computed.getPropertyValue('--bg').trim()};font-family:'Be Vietnam Pro',Inter,system-ui,sans-serif}${EXPORT_CSS}`;
    clone.insertBefore(style, clone.firstChild);
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugFile(flow.title)}-${mode === 'after' ? 'sau-khi-va' : 'truoc-khi-va'}.svg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  /* ---------- derived copy for the cards ---------- */
  const hasPatchWork = (order?: number) =>
    order != null &&
    (flow.gaps.some((g) => g.stepOrder === order) ||
      flow.patches.some((p) => p.stepOrder === order));
  const cardOrder = hasPatchWork(selectedStepOrder)
    ? selectedStepOrder
    : (compiled.leakStepOrder ?? flow.gaps[0]?.stepOrder);
  const cardStep = steps.find((s) => s.order === cardOrder) ?? steps[0];
  const cardGaps = cardStep ? flow.gaps.filter((g) => g.stepOrder === cardStep.order) : [];
  const cardPatch = cardStep
    ? (flow.patches.find((p) => p.stepOrder === cardStep.order && p.speed === 'this_week') ??
      flow.patches.find((p) => p.stepOrder === cardStep.order))
    : undefined;
  const handoffs = steps
    .map((s, i) => ({ step: s, reason: brokenHandoff(s, steps[i + 1], flow.gaps) }))
    .filter((h): h is { step: VizFlowStep; reason: string } => h.reason != null);
  const counts = {
    ok: steps.filter((s) => s.status === 'ok').length,
    warn: steps.filter((s) => s.status === 'warn').length,
    bad: steps.filter((s) => s.status === 'bad').length,
  };
  const noProof = steps.filter((s) => !s.proofUsed?.trim());
  const flowConflicts = conflicts.filter((c) => !c.resolved && c.flowSlug === flow.slug);
  const sodGaps = flow.gaps.filter((g) => g.type === 'sod_conflict');
  const lost = flow.incidents.reduce((sum, i) => sum + i.amountVnd, 0);
  const metric = `${flow.healthMetric.label}: ${flow.healthMetric.current} → ${flow.healthMetric.target}`;
  const stepNodes = compiled.workflow.nodes.filter((n) => compiled.stepOrder[n.id] != null);
  const focusNeighbors = focusId ? neighbors(edges, focusId) : { incoming: [], outgoing: [] };
  const scaleCap = viewBox ? `${Math.round(viewBox.width * MAX_SCALE)}px` : undefined;

  const neighborChip = (id: string) => {
    const step = compiled.stepOrder[id] != null ? stepByNode(id) : undefined;
    const label = step ? `Bước ${step.order}` : (nodesById.get(id)?.label ?? id);
    return (
      <li key={id}>
        <button
          type="button"
          className="cos-ax-chip"
          onClick={() => openNode(id, svgHostRef.current?.querySelector(`[data-node-id="${id}"]`))}
        >
          {label}
        </button>
        {step && <span className="cos-ax-chip-note">{step.action}</span>}
      </li>
    );
  };

  const stepChip = (order: number) => (
    <button
      type="button"
      className="cos-ax-chip"
      onClick={() => {
        onViewChange('lanes');
        openNode(
          `step_${order}`,
          svgHostRef.current?.querySelector(`[data-node-id="step_${order}"]`),
        );
      }}
    >
      {`Bước ${order}`}
    </button>
  );

  const stageFallback =
    view === 'lanes' ? (
      <div className="cos-ax-fallback" role="status">
        <p>{AX.compileFallback}</p>
        {ledger}
      </div>
    ) : (
      <div className="cos-ax-ledger">{ledger}</div>
    );

  return (
    <div
      ref={rootRef}
      className="cos-ax"
      data-theme={theme}
      data-preset={preset}
      data-motion={live ? 'live' : 'still'}
      data-mode={mode}
    >
      <header className="cos-ax-head">
        <div className="cos-ax-head-row">
          <span className="cos-ax-dot" aria-hidden="true" />
          <h3 className="cos-ax-title">{flow.title}</h3>
          <span
            className="cos-ax-pill"
            data-kind="preset"
          >{`Kiểu vẽ: ${PRESET_LABEL[preset]}`}</span>
          <span className="cos-ax-pill num" data-kind="metric">
            {metric}
          </span>
        </div>
        {flow.summary && <p className="cos-ax-sub">{flow.summary}</p>}
      </header>

      <div className="cos-ax-toolbar" role="toolbar" aria-label="Điều khiển sơ đồ">
        <div className="cos-ax-seg" role="group" aria-label="Giao diện">
          <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
            <Sun size={13} strokeWidth={1.6} aria-hidden="true" />
            {AX.themeLight}
          </button>
          <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
            <Moon size={13} strokeWidth={1.6} aria-hidden="true" />
            {AX.themeDark}
          </button>
        </div>
        <div className="cos-ax-seg" role="group" aria-label="Kiểu vẽ">
          {(Object.keys(PRESET_LABEL) as ArchifyPreset[]).map((key) => (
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
        <div className="cos-ax-seg" role="group" aria-label="Chuyển động">
          <button type="button" aria-pressed={live} onClick={() => setLive(true)}>
            {AX.live}
          </button>
          <button type="button" aria-pressed={!live} onClick={() => setLive(false)}>
            {AX.still}
          </button>
        </div>
        <div className="cos-ax-seg" role="group" aria-label="Trạng thái vá">
          <button type="button" aria-pressed={mode === 'before'} onClick={() => setMode('before')}>
            {AX.beforePatch}
          </button>
          <button type="button" aria-pressed={mode === 'after'} onClick={() => setMode('after')}>
            {AX.afterPatch}
          </button>
        </div>
        <div className="cos-ax-seg" role="group" aria-label="Cách xem luồng">
          <button
            type="button"
            aria-pressed={view === 'lanes'}
            disabled={viewLocked}
            onClick={() => onViewChange('lanes')}
          >
            <Waypoints size={13} strokeWidth={1.5} aria-hidden="true" />
            {COPY.soDoChiaLan}
          </button>
          <button
            type="button"
            aria-pressed={view === 'ledger'}
            onClick={() => onViewChange('ledger')}
          >
            <Rows3 size={13} strokeWidth={1.5} aria-hidden="true" />
            {COPY.soDoc}
          </button>
        </div>
        <button
          type="button"
          className="cos-ax-btn"
          onClick={exportSvg}
          disabled={view !== 'lanes' || !compiled.ok}
        >
          <Download size={13} strokeWidth={1.6} aria-hidden="true" />
          {AX.exportSvg}
        </button>
      </div>

      {view === 'lanes' && compiled.ok ? (
        <>
          <div
            ref={stageRef}
            className="cos-ax-stage"
            data-passport={passportOpen ? passportSide : undefined}
            data-zoomed={zoom !== 1 || pan.x !== 0 || pan.y !== 0 ? 'true' : undefined}
            onClick={onStageClick}
            onKeyDown={onStageKey}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          >
            <div
              className="cos-ax-canvas"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              <div
                ref={svgHostRef}
                className="cos-ax-svg"
                style={scaleCap ? { maxWidth: scaleCap } : undefined}
                dangerouslySetInnerHTML={{ __html: compiled.svg }}
              />
            </div>

            {focusNode && (
              <aside
                className="cos-ax-passport"
                data-side={passportSide}
                aria-label={`Hồ sơ bước: ${focusNode.label}`}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="cos-ax-passport-hd">
                  <span className="cos-ax-kicker">{AX.passportKicker}</span>
                  <button
                    type="button"
                    className="cos-ax-icon"
                    onClick={closePassport}
                    aria-label="Đóng hồ sơ bước"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
                <strong className="cos-ax-passport-title">
                  {focusStep && compiled.stepOrder[focusNode.id] != null
                    ? `Bước ${focusStep.order}: ${focusStep.action}`
                    : focusNode.label}
                </strong>
                <dl className="cos-ax-facts">
                  {focusStep && (
                    <>
                      <div>
                        <dt>{AX.who}</dt>
                        <dd>{focusStep.actorRole}</dd>
                      </div>
                      <div>
                        <dt>{AX.proof}</dt>
                        <dd>{focusStep.proofUsed?.trim() || NO_PROOF_LABEL}</dd>
                      </div>
                      <div>
                        <dt>{AX.status}</dt>
                        <dd>
                          <DotBadge tone={focusStep.status}>
                            {STEP_TONE_LABEL[focusStep.status]}
                          </DotBadge>
                        </dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt>{AX.kind}</dt>
                    <dd>{KIND_LABEL[focusNode.type]}</dd>
                  </div>
                </dl>
                <div className="cos-ax-seg" role="group" aria-label="Dò ảnh hưởng">
                  <button
                    type="button"
                    aria-pressed={reach === 'upstream'}
                    onClick={() => setReach((r) => (r === 'upstream' ? null : 'upstream'))}
                  >
                    {AX.upstream}
                  </button>
                  <button
                    type="button"
                    aria-pressed={reach === 'downstream'}
                    onClick={() => setReach((r) => (r === 'downstream' ? null : 'downstream'))}
                  >
                    {AX.downstream}
                  </button>
                </div>
                <div className="cos-ax-links">
                  <div>
                    <span className="cos-ax-label">{AX.receivesFrom}</span>
                    {focusNeighbors.incoming.length ? (
                      <ul>{focusNeighbors.incoming.map(neighborChip)}</ul>
                    ) : (
                      <span className="cos-ax-muted">{AX.startPoint}</span>
                    )}
                  </div>
                  <div>
                    <span className="cos-ax-label">{AX.sendsTo}</span>
                    {focusNeighbors.outgoing.length ? (
                      <ul>{focusNeighbors.outgoing.map(neighborChip)}</ul>
                    ) : (
                      <span className="cos-ax-muted">{AX.endPoint}</span>
                    )}
                  </div>
                </div>
                {focusStep && (
                  <PatchPanel
                    key={focusStep.order}
                    flow={flow}
                    step={focusStep}
                    onApprovePatch={onApprovePatch}
                    onAdvanceHabit={onAdvanceHabit}
                    onAddIncident={onAddIncident}
                  />
                )}
              </aside>
            )}
          </div>

          <div className="cos-ax-dock">
            <div className="cos-ax-dock-group" role="group" aria-label="Dò đường">
              <span className="cos-ax-kicker">{AX.routeKicker}</span>
              <label className="cos-ax-field">
                <span className="sr-only">{AX.routeFromLabel}</span>
                <select
                  value={routeFrom}
                  onChange={(e) => setRouteFrom(e.target.value)}
                  aria-label="Dò đường từ"
                >
                  <option value="">{AX.routeFromPlaceholder}</option>
                  {stepNodes.map((n) => (
                    <option key={n.id} value={n.id}>{`Bước ${compiled.stepOrder[n.id]}`}</option>
                  ))}
                </select>
              </label>
              <label className="cos-ax-field">
                <span className="sr-only">{AX.routeToLabel}</span>
                <select
                  value={routeTo}
                  onChange={(e) => setRouteTo(e.target.value)}
                  aria-label="Dò đường đến"
                >
                  <option value="">{AX.routeToPlaceholder}</option>
                  {stepNodes.map((n) => (
                    <option key={n.id} value={n.id}>{`Bước ${compiled.stepOrder[n.id]}`}</option>
                  ))}
                </select>
              </label>
              {routeFrom && routeTo && (
                <span className="cos-ax-muted" role="status">
                  {route ? `Đi qua ${route.nodes.size} điểm` : 'Không có đường nối'}
                </span>
              )}
              {(routeFrom || routeTo) && (
                <button
                  type="button"
                  className="cos-ax-icon"
                  aria-label="Bỏ dò đường"
                  onClick={() => {
                    setRouteFrom('');
                    setRouteTo('');
                  }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="cos-ax-dock-group" role="group" aria-label="Lọc loại">
              <span className="cos-ax-kicker">{AX.lensKicker}</span>
              {presentKinds.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="cos-ax-lens"
                  data-kind={kind}
                  aria-pressed={lens === kind}
                  onClick={() => setLens((current) => (current === kind ? null : kind))}
                >
                  <i aria-hidden="true" />
                  {KIND_LABEL[kind]}
                </button>
              ))}
            </div>
            <div className="cos-ax-dock-group" role="search">
              <label className="cos-ax-search">
                <Search size={13} strokeWidth={1.6} aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  placeholder="Tìm bước"
                  aria-label="Tìm bước"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchHits[0]) {
                      e.preventDefault();
                      openNode(
                        searchHits[0],
                        svgHostRef.current?.querySelector(`[data-node-id="${searchHits[0]}"]`),
                      );
                    }
                  }}
                />
              </label>
              {query.trim() && (
                <span className="cos-ax-muted" role="status">{`${searchHits.length} kết quả`}</span>
              )}
            </div>
            <div className="cos-ax-dock-group" role="group" aria-label="Thu phóng">
              <button
                type="button"
                className="cos-ax-icon"
                aria-label="Thu nhỏ"
                onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
                disabled={zoom <= ZOOM_MIN}
              >
                <Minus size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="cos-ax-btn num"
                aria-label="Về cỡ gốc"
                onClick={resetView}
              >
                {`${Math.round(zoom * 100)}%`}
              </button>
              <button
                type="button"
                className="cos-ax-icon"
                aria-label="Phóng to"
                onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
                disabled={zoom >= ZOOM_MAX}
              >
                <Plus size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      ) : (
        stageFallback
      )}

      <div className="cos-ax-cards">
        <section className="cos-ax-card" data-tone="rose" aria-label="Chỗ rò cần vá">
          <span className="cos-ax-kicker">{AX.leakKicker}</span>
          {cardStep && (cardGaps.length > 0 || cardPatch) ? (
            <>
              <strong className="cos-ax-card-title">{`Bước ${cardStep.order} · ${cardStep.action}`}</strong>
              {cardGaps.map((g) => (
                <span key={g.id} className="cos-viz-leakline">
                  <DotBadge tone={g.severity === 'high' ? 'bad' : 'warn'}>{g.title}</DotBadge>
                  <span className="num">{g.moneyOrHoursLeak}</span>
                </span>
              ))}
              {passportOpen ? (
                <div className="cos-ax-compact">
                  {cardPatch && (
                    <p>
                      <span className="cos-ax-label">{COPY.sauKhiVa}</span>
                      {` ${cardPatch.after} · ${patchEffect(cardPatch, cardGaps)}`}
                    </p>
                  )}
                  <p className="cos-ax-muted">{AX.openInPassport}</p>
                </div>
              ) : (
                <PatchPanel
                  key={cardStep.order}
                  flow={flow}
                  step={cardStep}
                  onApprovePatch={onApprovePatch}
                  onAdvanceHabit={onAdvanceHabit}
                  onAddIncident={onAddIncident}
                />
              )}
            </>
          ) : (
            <p className="cos-ax-muted">{AX.noLeak}</p>
          )}
        </section>

        <section className="cos-ax-card" data-tone="emerald" aria-label="Sức khỏe luồng">
          <span className="cos-ax-kicker">{AX.healthKicker}</span>
          <strong className="cos-ax-card-title num">{metric}</strong>
          {flow.healthMetric.source && (
            <span className="cos-ax-muted">{`Nguồn số: ${flow.healthMetric.source}`}</span>
          )}
          <p className="cos-ax-counts num">
            {`${counts.ok} bước ổn · ${counts.warn} cần để ý · ${counts.bad} đang rò`}
          </p>
          {handoffs.length ? (
            <ul className="cos-ax-list">
              {handoffs.map((h) => (
                <li key={h.step.order}>
                  {stepChip(h.step.order)}
                  <span>{`Bàn giao bị đứt sau bước ${h.step.order}: ${h.reason}`}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cos-ax-muted">{AX.handoffsClear}</p>
          )}
        </section>

        <section className="cos-ax-card" data-tone="cyan" aria-label="Giấy tờ và phân quyền">
          <span className="cos-ax-kicker">{AX.proofKicker}</span>
          <strong className="cos-ax-card-title num">
            {noProof.length
              ? `${noProof.length}/${steps.length} bước chưa có giấy tờ làm bằng`
              : `Cả ${steps.length} bước đều có giấy tờ làm bằng`}
          </strong>
          {noProof.length > 0 && (
            <ul className="cos-ax-list cos-ax-list-inline">
              {noProof.map((s) => (
                <li key={s.order}>{stepChip(s.order)}</li>
              ))}
            </ul>
          )}
          {flowConflicts.map((c) => (
            <div key={c.id} className="cos-ax-conflict">
              <span className="cos-ax-conflict-hd">{`${CONFLICT_GROUP_LABEL} · ${c.roleKey}`}</span>
              <span>{`${c.stepA} + ${c.stepB}`}</span>
              {c.compensatingRule && (
                <span className="cos-ax-muted">{`Kiểm tra bù: ${c.compensatingRule}`}</span>
              )}
            </div>
          ))}
          {flowConflicts.length === 0 &&
            sodGaps.map((g) => (
              <div key={g.id} className="cos-ax-conflict">
                <span className="cos-ax-conflict-hd">{`${CONFLICT_GROUP_LABEL} · bước ${g.stepOrder}`}</span>
                <span>{g.title}</span>
              </div>
            ))}
          <p className="cos-ax-counts num">
            {flow.incidents.length
              ? `${flow.incidents.length} sự cố đã ghi${lost > 0 ? ` · mất ${formatVnd(lost)}` : ''}`
              : 'Chưa ghi sự cố nào'}
          </p>
          {flow.incidents.length > 0 && (
            <ul className="cos-ax-list">
              {flow.incidents
                .slice(-3)
                .reverse()
                .map((i) => (
                  <li key={i.id}>
                    {stepChip(i.stepOrder)}
                    <span>{i.note}</span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function clampZoom(value: number) {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
}
