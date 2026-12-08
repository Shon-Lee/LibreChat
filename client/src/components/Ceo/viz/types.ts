/**
 * Self-contained prop shapes for the Frappe Espresso v16 visualizations.
 * They mirror the `librechat-data-provider` CEO schemas field-for-field (flows, red lines,
 * early warnings, stage bets, duty conflicts, incentive hazards and visual blocks) so a parsed
 * server object can be passed straight in without mapping.
 */

export type VizTone = 'ok' | 'warn' | 'bad' | 'neutral';

/* ---------- Tier 1: operational flows (Luồng việc hiện tại) ---------- */

export type VizFlowStepStatus = 'ok' | 'warn' | 'bad';

export interface VizFlowStep {
  order: number;
  action: string;
  actorRole: string;
  proofUsed: string;
  handoffTo?: string;
  delayNote?: string;
  hasGate?: boolean;
  gateLabel?: string;
  status: VizFlowStepStatus;
}

export const VIZ_FLOW_GAP_TYPES = [
  'mispriced_risk',
  'handoff',
  'missing_gate',
  'sod_conflict',
  'manual_excel',
] as const;
export type VizFlowGapType = (typeof VIZ_FLOW_GAP_TYPES)[number];

export interface VizFlowGap {
  id: string;
  stepOrder: number;
  type: VizFlowGapType;
  title: string;
  moneyOrHoursLeak: string;
  severity: 'high' | 'medium';
}

export type VizPatchSpeed = 'this_week' | 'this_year';

export interface VizFlowPatch {
  id: string;
  gapId: string;
  stepOrder: number;
  speed: VizPatchSpeed;
  before: string;
  after: string;
  ownerRole: string;
  weeklyTaskTitle?: string;
  habitWeeksCompleted: number;
  habitWeeksRequired: number;
  hoursSavedPerWeek: number;
  status: 'proposed' | 'approved' | 'in_habit';
}

export interface VizFlowIncident {
  id: string;
  date: string;
  stepOrder: number;
  note: string;
  amountVnd: number;
  unexpected: boolean;
  resolved: boolean;
}

export interface VizOperationalFlow {
  slug: string;
  title: string;
  summary: string;
  linkedTargetIds: string[];
  healthMetric: { label: string; current: string; target: string; source: string };
  steps: VizFlowStep[];
  gaps: VizFlowGap[];
  patches: VizFlowPatch[];
  incidents: VizFlowIncident[];
}

/** Mirrors the `addIncident` body of the flows PATCH endpoint. */
export interface VizIncidentDraft {
  flowSlug: string;
  stepOrder: number;
  note: string;
  amountVnd?: number;
  unexpected?: boolean;
}

/* ---------- Tier 1: people (Bộ máy) ---------- */

export interface VizDutyConflict {
  id: string;
  roleKey: string;
  flowSlug: string;
  stepA: string;
  stepB: string;
  riskNote: string;
  compensatingRule: string;
  resolved: boolean;
}

export interface VizIncentiveHazard {
  id: string;
  roleKey: string;
  currentRule: string;
  hazardNote: string;
  safeFormula: string;
  applied: boolean;
}

export interface VizRoleCapacity {
  roleKey: string;
  label: string;
  person?: string;
  /** Hours per week on work only this role can do. */
  coreHours: number;
  /** Hours per week on manual, repeatable routines (copying, chasing, re-typing). */
  routineHours: number;
  /** Contracted hours per week. */
  capacityHours: number;
}

/* ---------- Tier 1: direction & yearly plan ---------- */

export interface VizRedLine {
  id: string;
  label: string;
  metric: string;
  unit: string;
  current: number;
  yellowThreshold: number;
  redLimit: number;
  /** 'max': must stay below the limit (debt, concentration); 'min': must stay above (cash floor). */
  direction: 'max' | 'min';
  autoRule: string;
  status: 'safe' | 'watch' | 'breached';
  source: string;
}

export interface VizEarlyWarning {
  indicator: string;
  currentReading?: string;
  yellowThreshold: string;
  redThreshold: string;
  precommittedAction: string;
  status: 'ok' | 'watch' | 'alert';
}

export interface VizStageBet {
  id: string;
  title: string;
  assumption: string;
  stage1Title: string;
  stage1CapVnd: number;
  gateQuestion: string;
  scaleTrigger: string;
  stage2Title: string;
  killTrigger: string;
  status: 'testing' | 'scaled' | 'killed';
}

export interface VizSwotItem {
  id: string;
  code: string;
  text: string;
  evidenceNote: string;
  source?: 'file' | 'owner' | 'estimate';
}

export interface VizPairedMove {
  id: string;
  kind: 'SO' | 'ST' | 'WO' | 'WT';
  pairCodes: string[];
  action: string;
  impactNote: string;
}

export type VizQuadrantKey = 'strengths' | 'weaknesses' | 'opportunities' | 'threats';

export interface VizPaceMonth {
  month: number;
  planned: number | null;
  actual: number | null;
  note?: string;
}

/* ---------- Tier 2: AI-selectable visual blocks ---------- */

export interface VizWaterfallBlock {
  type: 'waterfall_bridge';
  title: string;
  steps: Array<{ label: string; valueVnd: number; kind: 'start' | 'minus' | 'plus' | 'total' }>;
  takeaway?: string;
}

export interface VizDivergingBlock {
  type: 'diverging_ranking';
  title: string;
  axisLabel?: string;
  rows: Array<{ label: string; valueVnd: number; note?: string }>;
  takeaway?: string;
}

export interface VizOptionStressBlock {
  type: 'option_stress_table';
  title: string;
  options: Array<{
    key: 'A' | 'B' | 'C';
    label: string;
    upfrontCashVnd: number;
    paybackMonths: number | null;
    stressRunwayMonths: number | null;
    verdict: string;
    recommended?: boolean;
  }>;
  stressNote?: string;
}

export interface VizCausalLeaf {
  label: string;
  value?: string;
  flowSlug?: string;
  stepOrder?: number;
}

export interface VizCausalTreeBlock {
  type: 'causal_tree';
  title: string;
  root: { label: string; value?: string };
  branches: Array<{ label: string; value?: string; children?: VizCausalLeaf[] }>;
}

export interface VizBeforeAfterBlock {
  type: 'before_after_patch';
  title: string;
  flowSlug?: string;
  patchId?: string;
  before: { title: string; detail: string; leak?: string };
  after: { title: string; detail: string };
  habitWeeksRequired?: number;
}

export interface VizActionScriptBlock {
  type: 'action_script_card';
  title: string;
  channel: 'zalo' | 'call' | 'meeting';
  body: string;
  ladder?: Array<{ step: string; text: string }>;
}

export type VizVisualBlock =
  | VizWaterfallBlock
  | VizDivergingBlock
  | VizOptionStressBlock
  | VizCausalTreeBlock
  | VizBeforeAfterBlock
  | VizActionScriptBlock;

export type VizVisualBlockType = VizVisualBlock['type'];

/** Every interaction a Tier 2 block can raise to its host (chat turn, artifact or workspace view). */
export type VizBlockAction =
  | { type: 'open_flow'; flowSlug: string; stepOrder?: number }
  | { type: 'apply_patch'; patchId?: string; flowSlug?: string }
  | { type: 'copy_script'; text: string };
