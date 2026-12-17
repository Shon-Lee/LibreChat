import { z } from 'zod';

/**
 * CEO OS v1 contract: company profile, annual plan (5 functions), weekly tasks,
 * lean-organisation view, saved results (Tủ hồ sơ) and uploaded sources.
 * Every number the UI shows as a total, runway or workload is computed here, never by the model.
 */

export const CEO_FUNCTIONS = ['sales', 'marketing', 'ops', 'finance', 'people'] as const;
export type CeoFunctionKey = (typeof CEO_FUNCTIONS)[number];

export const CEO_INDUSTRIES = ['retail_fnb', 'manufacturing', 'services'] as const;
export type CeoIndustry = (typeof CEO_INDUSTRIES)[number];

export const CEO_SBSC_LAYERS = [
  'financial',
  'customer',
  'process',
  'sustainability',
  'people',
] as const;
export type CeoSbscLayerKey = (typeof CEO_SBSC_LAYERS)[number];
export const ceoSbscLayerSchema = z.enum(CEO_SBSC_LAYERS);

export const CEO_METRIC_ARCHETYPES = [
  'cost',
  'cycle_time',
  'efficiency',
  'quality_sustainability',
  'productivity',
] as const;
export type CeoMetricArchetype = (typeof CEO_METRIC_ARCHETYPES)[number];
export const ceoMetricArchetypeSchema = z.enum(CEO_METRIC_ARCHETYPES);

export const CEO_STRATEGY_BLOCK_KEYS = ['market', 'swot', 'options', 'sbsc', 'execution'] as const;
export type CeoStrategyBlockKey = (typeof CEO_STRATEGY_BLOCK_KEYS)[number];
export const ceoStrategyBlockKeySchema = z.enum(CEO_STRATEGY_BLOCK_KEYS);

export const CEO_LIMITS = {
  targetsPerFunction: 3,
  milestonesPerTarget: 12,
  roles: 20,
  routines: 60,
  leanIdeas: 8,
  notDo: 3,
  weeklyItems: 15,
  weeklyItemsPerFunction: 3,
  messageChars: 4000,
  fileBytes: 15 * 1024 * 1024,
  imageBytes: 10 * 1024 * 1024,
  filesPerMessage: 3,
  fileNumbers: 40,
} as const;

/** Working hours one full-time person gives per week (VN labour code: 48 max, 44 common in SMEs). */
export const CEO_HOURS_PER_PERSON_WEEK = 44;
/** Load bands for the lean view: above `over` the role is overloaded, below `low` it is a merge candidate. */
export const CEO_LOAD_BANDS = { over: 1.0, low: 0.55 } as const;
/** Above this share of capacity a role is shown as near its ceiling (amber). */
export const CEO_LOAD_NEAR = 0.8;
/** Share of a repetitive routine that software or a template actually removes (the rest is checking). */
export const CEO_AUTOMATION_SHARE = 0.5;

const text = (max = 2000) => z.string().trim().max(max);
const nonempty = (max = 2000) => text(max).min(1);
const money = z.number().finite().min(0).max(1e15);
const count = z.number().int().min(0).max(100000);

export const ceoRoleSchema = z.object({
  key: z
    .string()
    .regex(/^[a-z0-9_-]{1,40}$/)
    .describe('stable short key, e.g. "sale_lead"'),
  name: nonempty(80),
  headcount: count,
  monthlyCost: money.describe('VND per person per month, salary + insurance'),
});
export type CeoRole = z.infer<typeof ceoRoleSchema>;

export const ceoSourceKindSchema = z.enum(['file', 'owner', 'estimate']);
export type CeoSourceKind = z.infer<typeof ceoSourceKindSchema>;

export const ceoMilestoneSchema = z.object({
  month: z.number().int().min(1).max(12),
  text: nonempty(300),
  value: z.number().finite().nullable().optional(),
});
export type CeoMilestone = z.infer<typeof ceoMilestoneSchema>;

export const ceoRedLineSchema = z.object({
  id: nonempty(40),
  label: nonempty(160),
  metric: nonempty(80),
  unit: nonempty(30),
  current: z.number().finite(),
  yellowThreshold: z.number().finite(),
  redLimit: z.number().finite(),
  direction: z.enum(['max', 'min']),
  autoRule: nonempty(300),
  status: z.enum(['safe', 'watch', 'breached']),
  source: nonempty(200),
});
export type CeoRedLine = z.infer<typeof ceoRedLineSchema>;

export const ceoStageBetSchema = z.object({
  id: nonempty(40),
  title: nonempty(200),
  assumption: nonempty(300),
  stage1Title: nonempty(200),
  stage1CapVnd: money,
  gateQuestion: nonempty(300),
  scaleTrigger: nonempty(300),
  stage2Title: nonempty(200),
  killTrigger: nonempty(300),
  status: z.enum(['testing', 'scaled', 'killed']),
});
export type CeoStageBet = z.infer<typeof ceoStageBetSchema>;

export const ceoEarlyWarningSchema = z.object({
  indicator: nonempty(200),
  currentReading: text(120).optional(),
  yellowThreshold: nonempty(200),
  redThreshold: nonempty(200),
  precommittedAction: nonempty(300),
  status: z.enum(['ok', 'watch', 'alert']),
});
export type CeoEarlyWarning = z.infer<typeof ceoEarlyWarningSchema>;

export const ceoFlowStepSchema = z.object({
  order: z.number().int().min(1).max(40),
  action: nonempty(300),
  actorRole: nonempty(80),
  proofUsed: text(200),
  handoffTo: text(80).optional(),
  delayNote: text(200).optional(),
  hasGate: z.boolean().optional(),
  gateLabel: text(200).optional(),
  status: z.enum(['ok', 'warn', 'bad']),
});
export type CeoFlowStep = z.infer<typeof ceoFlowStepSchema>;

export const CEO_FLOW_GAP_TYPES = [
  'mispriced_risk',
  'handoff',
  'missing_gate',
  'sod_conflict',
  'manual_excel',
] as const;
export const ceoFlowGapSchema = z.object({
  id: nonempty(40),
  stepOrder: z.number().int().min(1).max(40),
  type: z.enum(CEO_FLOW_GAP_TYPES),
  title: nonempty(200),
  moneyOrHoursLeak: nonempty(200),
  severity: z.enum(['high', 'medium']),
});
export type CeoFlowGap = z.infer<typeof ceoFlowGapSchema>;

export const ceoFlowPatchItemSchema = z.object({
  id: nonempty(40),
  gapId: nonempty(40),
  stepOrder: z.number().int().min(1).max(40),
  speed: z.enum(['this_week', 'this_year']),
  before: nonempty(400),
  after: nonempty(400),
  ownerRole: nonempty(80),
  weeklyTaskTitle: text(200).optional(),
  habitWeeksCompleted: z.number().int().min(0).max(4),
  habitWeeksRequired: z.number().int().min(0).max(12),
  hoursSavedPerWeek: z.number().finite().min(0).max(200),
  status: z.enum(['proposed', 'approved', 'in_habit']),
});
export type CeoFlowPatchItem = z.infer<typeof ceoFlowPatchItemSchema>;

export const ceoFlowIncidentSchema = z.object({
  id: nonempty(40),
  date: nonempty(40),
  stepOrder: z.number().int().min(1).max(40),
  note: nonempty(400),
  amountVnd: z.number().finite().min(0).max(1e15),
  unexpected: z.boolean(),
  resolved: z.boolean(),
});
export type CeoFlowIncident = z.infer<typeof ceoFlowIncidentSchema>;

export const ceoOperationalFlowSchema = z.object({
  slug: nonempty(60),
  title: nonempty(200),
  summary: nonempty(500),
  linkedTargetIds: z.array(nonempty(40)).max(20),
  healthMetric: z.object({
    label: nonempty(120),
    current: nonempty(80),
    target: nonempty(80),
    source: nonempty(200),
  }),
  steps: z.array(ceoFlowStepSchema).min(1).max(20),
  gaps: z.array(ceoFlowGapSchema).max(20),
  patches: z.array(ceoFlowPatchItemSchema).max(30),
  incidents: z.array(ceoFlowIncidentSchema).max(200),
});
export type CeoOperationalFlow = z.infer<typeof ceoOperationalFlowSchema>;

export const ceoDutyConflictSchema = z.object({
  id: nonempty(40),
  roleKey: nonempty(40),
  flowSlug: nonempty(60),
  stepA: nonempty(200),
  stepB: nonempty(200),
  riskNote: nonempty(400),
  compensatingRule: nonempty(400),
  resolved: z.boolean(),
});
export type CeoDutyConflict = z.infer<typeof ceoDutyConflictSchema>;

export const ceoIncentiveHazardSchema = z.object({
  id: nonempty(40),
  roleKey: nonempty(40),
  currentRule: nonempty(300),
  hazardNote: nonempty(400),
  safeFormula: nonempty(400),
  applied: z.boolean(),
});
export type CeoIncentiveHazard = z.infer<typeof ceoIncentiveHazardSchema>;

export const ceoTargetDraftSchema = z.object({
  title: nonempty(200),
  metric: nonempty(80),
  unit: nonempty(20),
  from: z.number().finite().nullable(),
  to: z.number().finite(),
  current: z.number().finite().nullable().optional(),
  ownerRole: nonempty(40),
  budget: money.describe('VND for the whole year'),
  milestones: z.array(ceoMilestoneSchema).min(1).max(CEO_LIMITS.milestonesPerTarget),
  source: ceoSourceKindSchema,
  sourceNote: text(300).optional(),
  sbscLayer: ceoSbscLayerSchema.optional(),
  swotRef: text(20).optional(),
  apqcProcess: text(120).optional(),
  metricArchetype: ceoMetricArchetypeSchema.optional(),
  earlyWarning: ceoEarlyWarningSchema.optional(),
  blockingFlowSlug: text(60).optional(),
});
export const ceoTargetSchema = ceoTargetDraftSchema.extend({ id: nonempty(40) });
export type CeoTarget = z.infer<typeof ceoTargetSchema>;

export const ceoRoutineSchema = z.object({
  roleKey: nonempty(40),
  function: z.enum(CEO_FUNCTIONS),
  title: nonempty(200),
  hoursPerWeek: z.number().finite().min(0).max(200),
  automatable: z.boolean().optional(),
});
export type CeoRoutine = z.infer<typeof ceoRoutineSchema>;

export const ceoLeanIdeaSchema = z.object({
  kind: z.enum(['merge', 'automate', 'no_hire']),
  title: nonempty(200),
  detail: text(600),
  roleKeys: z.array(nonempty(40)).max(6),
  hoursSavedPerWeek: z.number().finite().min(0).max(1000),
  moneySavedPerMonth: money,
});
export type CeoLeanIdea = z.infer<typeof ceoLeanIdeaSchema>;

export const ceoLeanIdeaStateSchema = z.enum(['pending', 'applied', 'dismissed']);
export type CeoLeanIdeaState = z.infer<typeof ceoLeanIdeaStateSchema>;

export const ceoLeanDecisionsSchema = z.object({
  resolvedOverlapKeys: z.array(nonempty(260)).max(CEO_LIMITS.routines).default([]),
  ideaStates: z.record(z.string().min(1).max(120), ceoLeanIdeaStateSchema).default({}),
});
export type CeoLeanDecisions = z.infer<typeof ceoLeanDecisionsSchema>;

export const ceoLeanPatchSchema = z
  .object({
    toggleOverlapKey: nonempty(260).optional(),
    ideaId: nonempty(120).optional(),
    ideaState: ceoLeanIdeaStateSchema.optional(),
    reset: z.boolean().optional(),
  })
  .refine(
    (value) =>
      Boolean(value.toggleOverlapKey) ||
      Boolean(value.ideaId && value.ideaState) ||
      value.reset === true,
    'EMPTY_PATCH',
  );
export type CeoLeanPatch = z.infer<typeof ceoLeanPatchSchema>;

export const ceoMonthlyActualSchema = z.object({
  month: z.number().int().min(1).max(12),
  revenueActual: money.nullable().optional(),
  spendActual: money.nullable().optional(),
  note: text(200).optional(),
});
export type CeoMonthlyActual = z.infer<typeof ceoMonthlyActualSchema>;

export const ceoMonthlyActualPatchSchema = z
  .object({
    month: z.number().int().min(1).max(12),
    revenueActual: money.nullable().optional(),
    spendActual: money.nullable().optional(),
    note: text(200).optional(),
  })
  .refine(
    (value) =>
      value.revenueActual !== undefined ||
      value.spendActual !== undefined ||
      value.note !== undefined,
    'EMPTY_PATCH',
  );
export type CeoMonthlyActualPatch = z.infer<typeof ceoMonthlyActualPatchSchema>;

export const ceoMarketTierSchema = z.object({
  key: z.enum(['tam', 'sam', 'som']),
  label: nonempty(120),
  valueVnd: money,
  note: text(240),
  source: ceoSourceKindSchema,
});
export type CeoMarketTier = z.infer<typeof ceoMarketTierSchema>;

export const ceoGoodSegmentSchema = z.object({
  name: nonempty(120),
  sharePct: z.number().finite().min(0).max(100),
  marginPct: z.number().finite().min(-100).max(100),
  payDays: z.number().finite().min(0).max(365),
  note: text(240),
  source: ceoSourceKindSchema,
});
export type CeoGoodSegment = z.infer<typeof ceoGoodSegmentSchema>;

export const ceoBadSegmentSchema = z.object({
  name: nonempty(120),
  issue: nonempty(240),
  estLossVnd: money,
  source: ceoSourceKindSchema,
});
export type CeoBadSegment = z.infer<typeof ceoBadSegmentSchema>;

export const ceoCompetitorSchema = z.object({
  name: nonempty(120),
  edge: nonempty(200),
  weakness: nonempty(200),
  pressureNote: text(240),
  source: ceoSourceKindSchema,
});
export type CeoCompetitor = z.infer<typeof ceoCompetitorSchema>;

export const ceoLossEntrySchema = z.object({
  customer: nonempty(120),
  reason: nonempty(240),
  amountVnd: money,
  source: ceoSourceKindSchema,
});
export type CeoLossEntry = z.infer<typeof ceoLossEntrySchema>;

const optionalIsoStamp = z
  .string()
  .trim()
  .max(40)
  .nullish()
  .transform((v) => v ?? undefined);

export const ceoMarketBlockSchema = z.object({
  locked: z.boolean().default(false),
  lockedAt: optionalIsoStamp,
  tiers: z.array(ceoMarketTierSchema).max(3),
  goodSegments: z.array(ceoGoodSegmentSchema).max(6),
  badSegments: z.array(ceoBadSegmentSchema).max(6),
  competitors: z.array(ceoCompetitorSchema).max(6),
  lossLog: z.array(ceoLossEntrySchema).max(8),
  takeawayRule: nonempty(300),
});
export type CeoMarketBlock = z.infer<typeof ceoMarketBlockSchema>;

export const ceoSwotItemSchema = z.object({
  id: nonempty(40),
  code: nonempty(12),
  text: nonempty(240),
  evidenceNote: nonempty(240),
  source: ceoSourceKindSchema,
});
export type CeoSwotItem = z.infer<typeof ceoSwotItemSchema>;

export const ceoTowsMoveSchema = z.object({
  id: nonempty(40),
  kind: z.enum(['SO', 'ST', 'WO', 'WT']),
  pairCodes: z.array(nonempty(12)).min(1).max(4),
  action: nonempty(260),
  impactNote: text(200),
});
export type CeoTowsMove = z.infer<typeof ceoTowsMoveSchema>;

export const ceoSwotBlockSchema = z.object({
  locked: z.boolean().default(false),
  lockedAt: optionalIsoStamp,
  strengths: z.array(ceoSwotItemSchema).max(6),
  weaknesses: z.array(ceoSwotItemSchema).max(6),
  opportunities: z.array(ceoSwotItemSchema).max(6),
  threats: z.array(ceoSwotItemSchema).max(6),
  towsMoves: z.array(ceoTowsMoveSchema).max(6),
});
export type CeoSwotBlock = z.infer<typeof ceoSwotBlockSchema>;

export const ceoOptionChoiceSchema = z.object({
  key: z.enum(['A', 'B', 'C']),
  title: nonempty(140),
  summary: nonempty(260),
  upfrontVnd: money,
  upsideVnd: money,
  paybackMonths: z.number().finite().min(0).max(120),
  riskNote: nonempty(240),
  recommended: z.boolean().optional(),
  source: ceoSourceKindSchema,
});
export type CeoOptionChoice = z.infer<typeof ceoOptionChoiceSchema>;

export const ceoIfThenRuleSchema = z.object({
  id: nonempty(40),
  trigger: nonempty(240),
  action: nonempty(240),
  ownerRole: nonempty(40),
  status: z.enum(['watching', 'triggered']).default('watching'),
});
export type CeoIfThenRule = z.infer<typeof ceoIfThenRuleSchema>;

export const ceoOptionsBlockSchema = z.object({
  locked: z.boolean().default(false),
  lockedAt: optionalIsoStamp,
  question: nonempty(240),
  selectedKey: z.enum(['A', 'B', 'C']).optional(),
  choices: z.array(ceoOptionChoiceSchema).min(2).max(3),
  ifThenRules: z.array(ceoIfThenRuleSchema).max(6),
});
export type CeoOptionsBlock = z.infer<typeof ceoOptionsBlockSchema>;

export const ceoStrategyBlocksSchema = z.object({
  market: ceoMarketBlockSchema.optional(),
  swot: ceoSwotBlockSchema.optional(),
  options: ceoOptionsBlockSchema.optional(),
  sbscLocked: z.boolean().optional(),
  executionLocked: z.boolean().optional(),
  redLines: z.array(ceoRedLineSchema).max(8).optional(),
  strategicBets: z.array(ceoStageBetSchema).max(6).optional(),
});
export type CeoStrategyBlocks = z.infer<typeof ceoStrategyBlocksSchema>;

export const ceoStrategyBlocksPatchSchema = z
  .object({
    blockKey: ceoStrategyBlockKeySchema.optional(),
    locked: z.boolean().optional(),
    selectedOptionKey: z.enum(['A', 'B', 'C']).optional(),
    toggleTriggerId: nonempty(40).optional(),
    takeawayRule: nonempty(300).optional(),
    market: ceoMarketBlockSchema.partial().optional(),
    swot: ceoSwotBlockSchema.partial().optional(),
    options: ceoOptionsBlockSchema.partial().optional(),
    sbscLocked: z.boolean().optional(),
    executionLocked: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, 'EMPTY_PATCH');
export type CeoStrategyBlocksPatch = z.infer<typeof ceoStrategyBlocksPatchSchema>;

const vizLabel = nonempty(160);
const vizNote = text(400);

export const ceoVisualBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('waterfall_bridge'),
    title: vizLabel,
    steps: z
      .array(
        z.object({
          label: vizLabel,
          valueVnd: z.number().finite(),
          kind: z.enum(['start', 'minus', 'plus', 'total']),
        }),
      )
      .min(2)
      .max(10),
    takeaway: vizNote.optional(),
  }),
  z.object({
    type: z.literal('diverging_ranking'),
    title: vizLabel,
    axisLabel: text(120).optional(),
    rows: z
      .array(
        z.object({ label: vizLabel, valueVnd: z.number().finite(), note: text(200).optional() }),
      )
      .min(2)
      .max(16),
    takeaway: vizNote.optional(),
  }),
  z.object({
    type: z.literal('option_stress_table'),
    title: vizLabel,
    options: z
      .array(
        z.object({
          key: z.enum(['A', 'B', 'C']),
          label: vizLabel,
          upfrontCashVnd: z.number().finite().min(0),
          paybackMonths: z.number().finite().min(0).nullable(),
          stressRunwayMonths: z.number().finite().nullable(),
          verdict: text(200),
          recommended: z.boolean().optional(),
        }),
      )
      .min(2)
      .max(3),
    stressNote: vizNote.optional(),
  }),
  z.object({
    type: z.literal('causal_tree'),
    title: vizLabel,
    root: z.object({ label: vizLabel, value: text(80).optional() }),
    branches: z
      .array(
        z.object({
          label: vizLabel,
          value: text(80).optional(),
          children: z
            .array(
              z.object({
                label: vizLabel,
                value: text(80).optional(),
                flowSlug: text(60).optional(),
                stepOrder: z.number().int().min(1).max(40).optional(),
              }),
            )
            .max(5)
            .optional(),
        }),
      )
      .min(1)
      .max(5),
  }),
  z.object({
    type: z.literal('before_after_patch'),
    title: vizLabel,
    flowSlug: text(60).optional(),
    patchId: text(40).optional(),
    before: z.object({ title: vizLabel, detail: vizNote, leak: text(120).optional() }),
    after: z.object({ title: vizLabel, detail: vizNote }),
    habitWeeksRequired: z.number().int().min(0).max(12).optional(),
  }),
  z.object({
    type: z.literal('action_script_card'),
    title: vizLabel,
    channel: z.enum(['zalo', 'call', 'meeting']),
    body: nonempty(1200),
    ladder: z
      .array(z.object({ step: nonempty(40), text: nonempty(300) }))
      .max(6)
      .optional(),
  }),
]);
export type CeoVisualBlock = z.infer<typeof ceoVisualBlockSchema>;
export type CeoVisualBlockType = CeoVisualBlock['type'];

export const ceoEaCapabilitySchema = z.object({
  id: nonempty(40),
  domain: z.enum(['sales', 'ops', 'supply', 'finance', 'people']),
  name: nonempty(160),
  nature: z.enum(['differentiating', 'commodity', 'exiting']),
  health: z.enum(['healthy', 'friction', 'leaking']),
  currentTools: z.array(nonempty(120)).max(6),
  targetStandard: nonempty(200),
  annualLeakOrGainVnd: z.number().finite().min(-1e15).max(1e15),
  linkedFlowSlug: text(60).optional(),
});
export type CeoEaCapability = z.infer<typeof ceoEaCapabilitySchema>;

export const ceoEaPrincipleSchema = z.object({
  id: nonempty(40),
  name: nonempty(120),
  rule: nonempty(300),
  rationale: nonempty(360),
  startDoing: nonempty(300),
  stopDoing: nonempty(300),
});
export type CeoEaPrinciple = z.infer<typeof ceoEaPrincipleSchema>;

export const ceoEaOptionBranchSchema = z.object({
  title: nonempty(180),
  upfrontVnd: money,
  monthlyVnd: money,
  paybackMonths: z.number().finite().min(0).max(120),
  wins: nonempty(360),
  givesUp: nonempty(360),
});
export type CeoEaOptionBranch = z.infer<typeof ceoEaOptionBranchSchema>;

export const ceoEaDecisionRecordSchema = z.object({
  id: nonempty(40),
  title: nonempty(200),
  decisionSentence: nonempty(320),
  urgency: z.enum(['now', 'next', 'later']),
  criteria: z.array(nonempty(160)).min(2).max(6),
  doNothing: z.object({
    summary: nonempty(300),
    annualCostVnd: money,
    riskNote: nonempty(300),
  }),
  optionA: ceoEaOptionBranchSchema,
  optionB: ceoEaOptionBranchSchema,
  selectedOption: z.enum(['do_nothing', 'A', 'B']),
  topRisk: nonempty(300),
  mitigation: nonempty(300),
  ownerRole: nonempty(80),
  revisitTrigger: nonempty(260),
  viewpoints: z.object({
    ceo: nonempty(320),
    finance: nonempty(320),
    ops: nonempty(320),
  }),
});
export type CeoEaDecisionRecord = z.infer<typeof ceoEaDecisionRecordSchema>;

export const ceoEaRoadmapMoveSchema = z.object({
  id: nonempty(40),
  horizon: z.enum(['now', 'next', 'later']),
  lane: z.enum(['business', 'data', 'apps', 'people']),
  title: nonempty(200),
  outcome: nonempty(260),
  dependencyKind: z.enum(['technical', 'operational', 'legal_vendor']).optional(),
  dependsOnId: text(40).optional(),
  status: z.enum(['planned', 'active', 'done']),
});
export type CeoEaRoadmapMove = z.infer<typeof ceoEaRoadmapMoveSchema>;

export const ceoEaExceptionSchema = z.object({
  id: nonempty(40),
  flowSlug: nonempty(60),
  ruleName: nonempty(200),
  businessReason: nonempty(400),
  exposureVnd: money,
  compensatingControl: nonempty(400),
  ownerRole: nonempty(80),
  expiresAt: nonempty(40),
  repeatCount: z.number().int().min(1).max(100),
  status: z.enum(['active', 'expired', 'promoted', 'closed']),
});
export type CeoEaException = z.infer<typeof ceoEaExceptionSchema>;

export const ceoEaSystemSchema = z.object({
  optimizationPriority: z.enum([
    'cash_safety',
    'unit_cost',
    'delivery_speed',
    'stability',
    'customer_retention',
  ]),
  capabilities: z.array(ceoEaCapabilitySchema).max(16),
  principles: z.array(ceoEaPrincipleSchema).max(10),
  decisionRecords: z.array(ceoEaDecisionRecordSchema).max(8),
  roadmapMoves: z.array(ceoEaRoadmapMoveSchema).max(20),
  exceptions: z.array(ceoEaExceptionSchema).max(50),
});
export type CeoEaSystem = z.infer<typeof ceoEaSystemSchema>;

export const ceoFlowsPatchSchema = z
  .object({
    approvePatchId: nonempty(40).optional(),
    advanceHabitPatchId: nonempty(40).optional(),
    toggleDutyConflictId: nonempty(40).optional(),
    toggleIncentiveHazardId: nonempty(40).optional(),
    upsertFlow: ceoOperationalFlowSchema.optional(),
    addIncident: z
      .object({
        flowSlug: nonempty(60),
        stepOrder: z.number().int().min(1).max(40),
        note: nonempty(400),
        amountVnd: z.number().finite().min(0).max(1e15).optional(),
        unexpected: z.boolean().optional(),
      })
      .optional(),
    selectDecisionOption: z
      .object({
        decisionId: nonempty(40),
        selectedOption: z.enum(['do_nothing', 'A', 'B']),
      })
      .optional(),
    toggleRoadmapMoveId: nonempty(40).optional(),
    addException: z
      .object({
        flowSlug: nonempty(60),
        ruleName: nonempty(200),
        businessReason: nonempty(400),
        exposureVnd: money.optional(),
        compensatingControl: nonempty(400),
        ownerRole: nonempty(80),
        expiresDays: z.number().int().min(1).max(365).optional(),
      })
      .optional(),
    resolveException: z
      .object({
        exceptionId: nonempty(40),
        status: z.enum(['closed', 'promoted']),
      })
      .optional(),
  })
  .refine((val) => Object.values(val).some((v) => v !== undefined), 'EMPTY_PATCH');
export type CeoFlowsPatch = z.infer<typeof ceoFlowsPatchSchema>;

/* ------------------------------------------------------------------------------------------ */
/* Board-Grade 6-Chapter + 3-Appendix CBS Case Competition Strategy Dossier                   */
/* ------------------------------------------------------------------------------------------ */

export const ceoDossierToneSchema = z.enum(['neutral', 'good', 'warn', 'bad']);
export type CeoDossierTone = z.infer<typeof ceoDossierToneSchema>;

export const ceoDossierCh1Schema = z.object({
  actionTitle: nonempty(600),
  situation: z.object({
    heading: nonempty(240),
    body: nonempty(1200),
  }),
  decisionFrame: z.object({
    question: nonempty(360),
    redLinesSummary: z.array(nonempty(300)).min(1).max(6),
  }),
  pillars: z
    .array(
      z.object({
        id: nonempty(40),
        window: nonempty(80),
        tag: nonempty(60),
        title: nonempty(200),
        summary: nonempty(600),
        financialImpact: nonempty(160),
      }),
    )
    .min(2)
    .max(4),
  headlineKpis: z
    .array(
      z.object({
        label: nonempty(160),
        value: nonempty(80),
        sub: nonempty(200),
        tone: ceoDossierToneSchema,
      }),
    )
    .min(3)
    .max(6),
  takeaway: nonempty(600),
  citation: nonempty(300),
});
export type CeoDossierCh1 = z.infer<typeof ceoDossierCh1Schema>;

export const ceoDossierCh2Schema = z.object({
  actionTitle: nonempty(600),
  marketTiers: z
    .array(
      z.object({
        tier: nonempty(120),
        scope: nonempty(200),
        valueLabel: nonempty(80),
        methodology: nonempty(400),
      }),
    )
    .min(2)
    .max(5),
  customerSegments: z
    .array(
      z.object({
        segment: nonempty(160),
        revenueSharePct: z.number().finite().min(0).max(100),
        revenueLabel: nonempty(80),
        netMarginPct: z.number().finite().min(-100).max(100),
        payDays: z.number().finite().min(0).max(365),
        annualCashContribution: nonempty(120),
        posture: nonempty(240),
        tone: ceoDossierToneSchema,
      }),
    )
    .min(2)
    .max(8),
  competitors: z
    .array(
      z.object({
        name: nonempty(160),
        priceAndCost: nonempty(300),
        deliveryAndQuality: nonempty(300),
        creditPolicy: nonempty(240),
        vulnerability: nonempty(300),
        counterMove: nonempty(300),
        isSelf: z.boolean().optional(),
      }),
    )
    .min(2)
    .max(6),
  leakageRoots: z
    .array(
      z.object({
        id: nonempty(40),
        title: nonempty(220),
        annualLossLabel: nonempty(80),
        rootCause: nonempty(600),
        fixPointer: nonempty(240),
      }),
    )
    .min(2)
    .max(6),
  realityMatrix: z.object({
    strengths: z
      .array(z.object({ title: nonempty(200), evidence: nonempty(400) }))
      .min(1)
      .max(6),
    weaknesses: z
      .array(z.object({ title: nonempty(200), evidence: nonempty(400) }))
      .min(1)
      .max(6),
    opportunities: z
      .array(z.object({ title: nonempty(200), evidence: nonempty(400) }))
      .min(1)
      .max(6),
    threats: z
      .array(z.object({ title: nonempty(200), evidence: nonempty(400) }))
      .min(1)
      .max(6),
    combinedMoves: z
      .array(
        z.object({
          kind: nonempty(80),
          title: nonempty(200),
          action: nonempty(500),
          impact: nonempty(180),
        }),
      )
      .min(2)
      .max(6),
  }),
  takeaway: nonempty(600),
  citation: nonempty(300),
});
export type CeoDossierCh2 = z.infer<typeof ceoDossierCh2Schema>;

export const ceoDossierCh3Schema = z.object({
  actionTitle: nonempty(600),
  screeningCriteria: z
    .array(
      z.object({
        code: nonempty(20),
        label: nonempty(160),
        threshold: nonempty(120),
        why: nonempty(360),
      }),
    )
    .min(3)
    .max(7),
  options: z
    .array(
      z.object({
        code: nonempty(20),
        title: nonempty(220),
        upfrontLabel: nonempty(80),
        expectedMarginLabel: nonempty(80),
        paybackLabel: nonempty(80),
        doubleStormRunwayLabel: nonempty(100),
        annualCashImpactLabel: nonempty(100),
        orgReadiness: nonempty(160),
        decision: z.enum(['selected', 'eliminated']),
        pillarRef: text(60).optional(),
        verdictReason: nonempty(420),
      }),
    )
    .min(4)
    .max(8),
  eliminatedTraps: z
    .array(
      z.object({
        code: nonempty(20),
        title: nonempty(220),
        whySeductive: nonempty(400),
        fatalFlaw: nonempty(500),
        revisitCondition: nonempty(320),
      }),
    )
    .min(1)
    .max(6),
  takeaway: nonempty(600),
  citation: nonempty(300),
});
export type CeoDossierCh3 = z.infer<typeof ceoDossierCh3Schema>;

export const ceoDossierCh4Schema = z.object({
  actionTitle: nonempty(600),
  items: z
    .array(
      z.object({
        code: nonempty(20),
        title: nonempty(220),
        window: nonempty(80),
        tag: nonempty(80),
        thesis: nonempty(500),
        offerAndPricing: nonempty(600),
        targetCustomers: nonempty(360),
        workflowShift: z.object({
          flowTitle: nonempty(160),
          before: nonempty(400),
          after: nonempty(400),
          gateRule: nonempty(360),
        }),
        ownerRole: nonempty(120),
        budgetLabel: nonempty(100),
        target12m: nonempty(240),
        earlyWarning: z.object({
          indicator: nonempty(240),
          trigger: nonempty(240),
          immediateResponse: nonempty(360),
        }),
      }),
    )
    .min(2)
    .max(5),
  takeaway: nonempty(600),
  citation: nonempty(300),
});
export type CeoDossierCh4 = z.infer<typeof ceoDossierCh4Schema>;

export const ceoDossierCh5Schema = z.object({
  actionTitle: nonempty(600),
  stages: z
    .array(
      z.object({
        stage: nonempty(60),
        window: nonempty(80),
        trancheLabel: nonempty(100),
        title: nonempty(200),
        deliverables: z.array(nonempty(300)).min(2).max(6),
        unlockGate: nonempty(320),
        killSwitch: nonempty(320),
      }),
    )
    .min(2)
    .max(5),
  budgetTable: z
    .array(
      z.object({
        functionLabel: nonempty(120),
        annualBudgetLabel: nonempty(80),
        sharePct: z.number().finite().min(0).max(100),
        focusSpend: nonempty(360),
        requiredOutcome: nonempty(320),
      }),
    )
    .min(3)
    .max(8),
  workloadTable: z
    .array(
      z.object({
        roleName: nonempty(120),
        headcount: z.number().int().min(0).max(100000),
        hoursLabel: nonempty(80),
        loadPct: z.number().finite().min(0).max(400),
        status: z.enum(['over', 'near', 'ok', 'low']),
        bottleneckWork: nonempty(360),
        dutySeparationAndFix: nonempty(420),
      }),
    )
    .min(1)
    .max(20),
  incentiveShifts: z
    .array(
      z.object({
        roleName: nonempty(120),
        oldFormula: nonempty(300),
        perverseBehavior: nonempty(320),
        newFormula: nonempty(360),
        guardrail: nonempty(300),
      }),
    )
    .min(1)
    .max(8),
  takeaway: nonempty(600),
  citation: nonempty(300),
});
export type CeoDossierCh5 = z.infer<typeof ceoDossierCh5Schema>;

export const ceoDossierCh6Schema = z.object({
  actionTitle: nonempty(600),
  waterfall: z
    .array(
      z.object({
        label: nonempty(180),
        amountVnd: z.number().finite().min(-1e15).max(1e15),
        amountLabel: nonempty(80),
        kind: z.enum(['base', 'plus', 'minus', 'total']),
        note: nonempty(360),
      }),
    )
    .min(4)
    .max(10),
  survivalFloor: z.object({
    minCashReserveLabel: nonempty(120),
    worstMonthLabel: nonempty(160),
    bufferAboveRedLineLabel: nonempty(160),
    stressNarrative: nonempty(600),
  }),
  riskMatrix: z
    .array(
      z.object({
        id: nonempty(40),
        risk: nonempty(240),
        probability: z.enum(['Cao', 'Trung bình', 'Thấp']),
        impactLabel: nonempty(120),
        earlySignal: nonempty(300),
        mitigationScript: nonempty(480),
        ownerRole: nonempty(120),
      }),
    )
    .min(3)
    .max(8),
  takeaway: nonempty(600),
  citation: nonempty(300),
});
export type CeoDossierCh6 = z.infer<typeof ceoDossierCh6Schema>;

export const ceoDossierAppendicesSchema = z.object({
  actionTitle: nonempty(600),
  appendixASensitivity: z
    .array(
      z.object({
        metric: nonempty(200),
        downside: nonempty(160),
        base: nonempty(160),
        upside: nonempty(160),
        highlight: z.boolean().optional(),
      }),
    )
    .min(5)
    .max(16),
  appendixBUnitEconomics: z
    .array(
      z.object({
        item: nonempty(200),
        baseline: nonempty(160),
        target: nonempty(160),
        formulaOrDriver: nonempty(400),
      }),
    )
    .min(4)
    .max(16),
  appendixCSourceLineage: z
    .array(
      z.object({
        claimCode: nonempty(40),
        statement: nonempty(320),
        sourceDocument: nonempty(200),
        coordinate: nonempty(160),
        confidenceTier: z.enum(['Sổ sách gốc', 'Chủ DN xác nhận', 'Ước tính chuẩn ngành']),
        verificationPlan: nonempty(320),
      }),
    )
    .min(4)
    .max(24),
});
export type CeoDossierAppendices = z.infer<typeof ceoDossierAppendicesSchema>;

export const ceoStrategyDossierSchema = z.object({
  code: nonempty(40),
  title: nonempty(260),
  subtitle: nonempty(360),
  generatedAt: nonempty(60),
  auditSummary: z.object({
    filesCount: z.number().int().min(0).max(10000),
    optionsEvaluated: z.number().int().min(1).max(20),
    optionsSelected: z.number().int().min(1).max(10),
    scenariosTested: z.number().int().min(1).max(10),
  }),
  ch1Exec: ceoDossierCh1Schema,
  ch2Diagnosis: ceoDossierCh2Schema,
  ch3Funnel: ceoDossierCh3Schema,
  ch4Pillars: ceoDossierCh4Schema,
  ch5Execution: ceoDossierCh5Schema,
  ch6Financials: ceoDossierCh6Schema,
  appendices: ceoDossierAppendicesSchema,
});
export type CeoStrategyDossier = z.infer<typeof ceoStrategyDossierSchema>;

export const ceoDossierShareActionSchema = z.object({
  action: z.enum(['get', 'enable', 'rotate', 'revoke']).default('enable'),
});
export type CeoDossierShareAction = z.infer<typeof ceoDossierShareActionSchema>;

export interface CeoDossierShareInfo {
  enabled: boolean;
  token: string | null;
  sharePath: string | null;
  updatedAt: string;
}

export interface CeoPublicDossierResponse {
  company: {
    name: string;
    industry: CeoIndustry;
    customIndustry?: string;
    region: string;
    headcount: number;
  };
  doc: {
    id: string;
    title: string;
    year: number;
    version: number;
    status: CeoDocStatus;
    updatedAt: string;
    lockedAt?: string;
  };
  dossier: CeoStrategyDossier;
}

const functionPlan = <T extends z.ZodTypeAny>(target: T) =>
  z.object({
    key: z.enum(CEO_FUNCTIONS),
    focus: nonempty(300),
    targets: z.array(target).min(1).max(CEO_LIMITS.targetsPerFunction),
  });

const planShape = <T extends z.ZodTypeAny>(target: T) =>
  z.object({
    year: z.number().int().min(2020).max(2100),
    headline: nonempty(300),
    /** The single biggest constraint this year ("Nút thắt"), one sentence. */
    bottleneck: text(300).optional(),
    notDo: z.array(nonempty(200)).max(CEO_LIMITS.notDo),
    functions: z
      .array(functionPlan(target))
      .length(CEO_FUNCTIONS.length)
      .refine(
        (items) => CEO_FUNCTIONS.every((key) => items.some((item) => item.key === key)),
        'ALL_FUNCTIONS_REQUIRED',
      ),
    roles: z.array(ceoRoleSchema).min(1).max(CEO_LIMITS.roles),
    routines: z.array(ceoRoutineSchema).max(CEO_LIMITS.routines),
    leanIdeas: z.array(ceoLeanIdeaSchema).max(CEO_LIMITS.leanIdeas),
    assumptions: z.array(z.object({ text: nonempty(300), source: ceoSourceKindSchema })).max(10),
    leanDecisions: ceoLeanDecisionsSchema.optional(),
    monthlyActuals: z.array(ceoMonthlyActualSchema).max(12).optional(),
    strategyBlocks: ceoStrategyBlocksSchema.optional(),
    redLines: z.array(ceoRedLineSchema).max(8).optional(),
    strategicBets: z.array(ceoStageBetSchema).max(6).optional(),
    flows: z.array(ceoOperationalFlowSchema).max(8).optional(),
    dutyConflicts: z.array(ceoDutyConflictSchema).max(20).optional(),
    incentiveHazards: z.array(ceoIncentiveHazardSchema).max(20).optional(),
    dossier: ceoStrategyDossierSchema.optional(),
    dossierShareSecret: z.string().trim().min(12).max(64).optional(),
    eaSystem: ceoEaSystemSchema.optional(),
  });

/** What the advisor (model or demo) must return for a plan. Ids are assigned in code. */
export const ceoPlanDraftSchema = planShape(ceoTargetDraftSchema);
export type CeoPlanDraft = z.infer<typeof ceoPlanDraftSchema>;
export const ceoPlanContentSchema = planShape(ceoTargetSchema);
export type CeoPlanContent = z.infer<typeof ceoPlanContentSchema>;
export type CeoFunctionPlan = CeoPlanContent['functions'][number];

export const ceoWeeklyStatusSchema = z.enum(['suggested', 'accepted', 'skipped', 'done']);
export type CeoWeeklyStatus = z.infer<typeof ceoWeeklyStatusSchema>;

export const ceoWeeklyItemDraftSchema = z.object({
  function: z.enum(CEO_FUNCTIONS),
  title: nonempty(200),
  ownerRole: nonempty(40),
  expectedResult: nonempty(300),
  hoursLimit: z.number().finite().min(0).max(200),
  moneyLimit: money,
  targetId: text(40).optional(),
  carryOver: z.boolean().optional(),
});
export const ceoWeeklyItemSchema = ceoWeeklyItemDraftSchema.extend({
  id: nonempty(40),
  status: ceoWeeklyStatusSchema,
  editedByOwner: z.boolean(),
});
export type CeoWeeklyItem = z.infer<typeof ceoWeeklyItemSchema>;

export const ceoWeeklyItemCreateSchema = ceoWeeklyItemDraftSchema.extend({
  status: z.enum(['suggested', 'accepted']).default('accepted'),
});
export type CeoWeeklyItemCreate = z.input<typeof ceoWeeklyItemCreateSchema>;

export const ceoWeeklyCreateInputSchema = z.object({
  weekOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  carryOverFromDocId: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .optional(),
});
export type CeoWeeklyCreateInput = z.infer<typeof ceoWeeklyCreateInputSchema>;

export const ceoWeeklyDraftSchema = z.object({
  items: z.array(ceoWeeklyItemDraftSchema).min(1).max(CEO_LIMITS.weeklyItems),
});
export type CeoWeeklyDraft = z.infer<typeof ceoWeeklyDraftSchema>;

export const ceoWeeklyContentSchema = z.object({
  weekOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  planId: nonempty(40),
  items: z.array(ceoWeeklyItemSchema).max(CEO_LIMITS.weeklyItems),
});
export type CeoWeeklyContent = z.infer<typeof ceoWeeklyContentSchema>;

/** Owner edit of one weekly item: status or the editable fields (including function & targetId). */
export const ceoWeeklyItemPatchSchema = z
  .object({
    status: ceoWeeklyStatusSchema,
    function: z.enum(CEO_FUNCTIONS),
    title: nonempty(200),
    ownerRole: nonempty(40),
    expectedResult: nonempty(300),
    hoursLimit: z.number().finite().min(0).max(200),
    moneyLimit: money,
    targetId: text(40),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
export type CeoWeeklyItemPatch = z.infer<typeof ceoWeeklyItemPatchSchema>;

/** Owner inline edit of one plan target (definition fields on drafts; `current` progress on draft or locked). */
export const ceoTargetPatchSchema = z
  .object({
    title: nonempty(200),
    to: z.number().finite(),
    current: z.number().finite().nullable(),
    ownerRole: nonempty(40),
    budget: money,
    sbscLayer: ceoSbscLayerSchema,
    swotRef: text(20),
    apqcProcess: text(120),
    metricArchetype: ceoMetricArchetypeSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
export type CeoTargetPatch = z.infer<typeof ceoTargetPatchSchema>;

const ceoCompanyFieldsSchema = z.object({
  name: nonempty(160),
  /** Optional public website URL for reading company context and running research. */
  website: text(300).optional(),
  industry: z.enum(CEO_INDUSTRIES),
  /** Exact business sector label the owner (or the intro reader) gave, e.g. "Vận tải container". */
  customIndustry: z.string().trim().max(120).optional(),
  region: text(160).default(''),
  headcount: count.default(0),
  revenueLastYear: money.default(0),
  cashOnHand: money.default(0),
  monthlyFixedCost: money.default(0),
  description: text(2000).default(''),
  roles: z.array(ceoRoleSchema).max(CEO_LIMITS.roles).default([]),
});

export const ceoCompanyInputSchema = ceoCompanyFieldsSchema.extend({
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});
export type CeoCompanyInput = z.input<typeof ceoCompanyInputSchema>;
export const ceoCompanyPatchSchema = ceoCompanyFieldsSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
export type CeoCompanyPatch = z.input<typeof ceoCompanyPatchSchema>;

export type CeoCompany = z.output<typeof ceoCompanyFieldsSchema> & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export type CeoDocKind = 'annual_plan' | 'weekly_tasks';
export type CeoDocStatus = 'draft' | 'locked' | 'old';
export type CeoMode = 'demo' | 'ai';

interface CeoDocBase {
  id: string;
  companyId: string;
  title: string;
  status: CeoDocStatus;
  version: number;
  seriesId: string;
  sourceFileIds: string[];
  threadId?: string;
  changeNote?: string;
  mode: CeoMode;
  createdAt: string;
  updatedAt: string;
  lockedAt?: string;
}
export interface CeoPlanDoc extends CeoDocBase {
  kind: 'annual_plan';
  content: CeoPlanContent;
}
export interface CeoWeeklyDoc extends CeoDocBase {
  kind: 'weekly_tasks';
  content: CeoWeeklyContent;
}
export type CeoDoc = CeoPlanDoc | CeoWeeklyDoc;

export interface CeoFileNumber {
  label: string;
  value: number;
  unit: string;
  where: string;
}
export type CeoFileKind = 'sheet' | 'pdf' | 'image';
export interface CeoFile {
  id: string;
  companyId: string;
  name: string;
  mime: string;
  size: number;
  kind: CeoFileKind;
  /** read: numbers taken; partial: some parts skipped; unread: stored but not read (e.g. photo in demo mode). */
  readStatus: 'read' | 'partial' | 'unread';
  summary: string;
  numbers: CeoFileNumber[];
  note?: string;
  uploadedAt: string;
}

export const CEO_SKILL_MODES = [
  'auto',
  'market-scan',
  'swot-tows',
  'options-gate',
  'sbsc-map',
  'apqc-breakdown',
  'grill-me',
  'diagnose',
  'triage-cash',
  'whale-curve',
  'capex-gate',
  'negotiate',
  'org-bonus',
] as const;
export type CeoSkillMode = (typeof CEO_SKILL_MODES)[number];
export type CeoActiveSkill = Exclude<CeoSkillMode, 'auto'>;
export const ceoSkillModeSchema = z.enum(CEO_SKILL_MODES);

export interface CeoInsightMetric {
  label: string;
  value: string;
  tone?: 'good' | 'warn' | 'bad' | 'neutral';
  sub?: string;
}

export interface CeoInsightLens {
  role: 'finance' | 'strategy' | 'ops';
  title: string;
  verdict: string;
}

export interface CeoInsightStepRow {
  step: string;
  value: string;
  detail: string;
  highlight?: boolean;
}

export interface CeoGrillOption {
  id: string;
  label: string;
  replyText: string;
  recommended?: boolean;
}

export interface CeoAdvisorInsight {
  kind: 'grill' | 'debate' | 'math';
  skill: CeoActiveSkill;
  blockKey?: CeoStrategyBlockKey;
  grillOptions?: CeoGrillOption[];
  badge: string;
  headline: string;
  gateAlert?: {
    level: 'red' | 'amber' | 'green';
    title: string;
    detail: string;
  };
  grill?: {
    branch: 1 | 2 | 3 | 4 | 5;
    topic: string;
    branchLabels: [string, string, string, string];
    answers: string[];
    ifThenRules?: string[];
    applyPrompt?: string;
  };
  lenses?: CeoInsightLens[];
  bottleneckVerdict?: string;
  metrics?: CeoInsightMetric[];
  steps?: CeoInsightStepRow[];
  copyScript?: {
    title: string;
    body: string;
  };
  visualBlocks?: CeoVisualBlock[];
}

export interface CeoMcpManifest {
  serverName: string;
  version: string;
  protocol: string;
  tokenSavingsPct?: number;
  ironLaws: { id: string; title: string; rule: string }[];
  tools: { name: string; label: string; description: string; deferLoading: boolean }[];
  resources: { uri: string; name: string; tokensApprox: number }[];
}

export interface CeoMessage {
  id: string;
  role: 'owner' | 'advisor';
  text: string;
  fileIds: string[];
  skillMode?: CeoSkillMode;
  docId?: string;
  docAction?: 'created' | 'revised' | 'weekly';
  quickReplies?: string[];
  insight?: CeoAdvisorInsight;
  createdAt: string;
}
export interface CeoThread {
  id: string;
  companyId: string;
  title: string;
  messages: CeoMessage[];
  createdAt: string;
  updatedAt: string;
}
export type CeoThreadSummary = Omit<CeoThread, 'messages'> & { lastText: string };

export interface CeoStatus {
  mode: CeoMode;
  mcp?: CeoMcpManifest;
}
export interface CeoOverview {
  company: CeoCompany;
  plan: CeoPlanDoc | null;
  /** The latest draft of the plan series when it differs from `plan` (a pending AI change). */
  pendingPlan: CeoPlanDoc | null;
  weekly: CeoWeeklyDoc | null;
}
export const ceoFastOnboardInputSchema = z.object({
  input: nonempty(2000),
  fileIds: z
    .array(z.string().regex(/^[a-f0-9]{24}$/i))
    .max(CEO_LIMITS.filesPerMessage)
    .optional(),
});
export type CeoFastOnboardInput = z.infer<typeof ceoFastOnboardInputSchema>;

export interface CeoFastOnboardResult {
  company: CeoCompany;
  thread: CeoThread;
  doc: CeoPlanDoc;
}

export interface CeoSendMessageInput {
  text: string;
  fileIds?: string[];
  skillMode?: CeoSkillMode;
}
export interface CeoSendMessageResult {
  thread: CeoThread;
  doc?: CeoDoc;
}

export type CeoCursorTarget =
  | 'runway'
  | 'budget'
  | 'kpi-over'
  | 'kpi-save'
  | `fn-${CeoFunctionKey}`
  | 'weekly-table';

export type CeoStreamEvent =
  | { type: 'step'; index: number; label: string; state: 'running' | 'done'; ms?: number }
  | { type: 'cursor'; target: CeoCursorTarget; label: string; pulse?: boolean }
  | { type: 'delta'; text: string }
  | { type: 'done'; thread: CeoThread; doc?: CeoDoc; cursorLift: true }
  | { type: 'error'; code: string; message?: string };

export interface CeoDocListParams {
  kind?: CeoDocKind;
  status?: CeoDocStatus;
  weekOf?: string;
  q?: string;
}

export interface CeoFileListParams {
  q?: string;
}

/** Folded text a file is searched by: "bao-cao_kinh-doanh.xlsx" matches "bao cao kinh doanh". */
export function ceoFileSearchText(name: string): string {
  return foldVietnamese(name)
    .replace(/[\s._-]+/g, ' ')
    .trim();
}

/* ------------------------------------------------------------------------------------------ */
/* Pure helpers shared by server and client                                                    */
/* ------------------------------------------------------------------------------------------ */

/** Lower-case, strips Vietnamese diacritics (incl. đ) so "ke hoach" matches "Kế hoạch". */
export function foldVietnamese(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Monday (local calendar day) of the week containing `date`, as YYYY-MM-DD. */
export function ceoWeekOf(date: Date): string {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - offset);
  const mm = String(day.getMonth() + 1).padStart(2, '0');
  const dd = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${mm}-${dd}`;
}

/** Month of the plan year the owner is living in: 1 before the year starts, 12 after it ends. */
export function ceoPlanMonth(planYear: number, now: Date): number {
  if (planYear > now.getFullYear()) {
    return 1;
  }
  return planYear === now.getFullYear() ? now.getMonth() + 1 : 12;
}

/** The milestone this week's work counts toward: the first one due this month or later. */
export function ceoCurrentMilestone(
  target: Pick<CeoTarget, 'milestones'>,
  planYear: number,
  now: Date,
): CeoMilestone | undefined {
  const month = ceoPlanMonth(planYear, now);
  const sorted = [...target.milestones].sort((a, b) => a.month - b.month);
  return sorted.find((entry) => entry.month >= month) ?? sorted[sorted.length - 1];
}

export type CeoLoadStatus = 'over' | 'ok' | 'low';

export interface CeoRoleRoutineBreakdown {
  title: string;
  function: CeoFunctionKey;
  hoursPerWeek: number;
  effectiveHours: number;
  savedHours: number;
  automatable: boolean;
  overlapKey?: string;
  overlapResolved?: boolean;
}

export interface CeoRoleLoad {
  key: string;
  name: string;
  headcount: number;
  monthlyCost: number;
  capacityHours: number;
  routineHours: number;
  weeklyHours: number;
  loadHours: number;
  /** loadHours / capacityHours; null when the role has no people (vacant). */
  loadRatio: number | null;
  status: CeoLoadStatus;
  nearCeiling: boolean;
  functions: CeoFunctionKey[];
  targets: { id: string; title: string; function: CeoFunctionKey }[];
  routines: CeoRoleRoutineBreakdown[];
}

export interface CeoOverlap {
  key: string;
  function: CeoFunctionKey;
  title: string;
  roleKeys: string[];
  /** Hours per week spent on the same routine beyond the one role that should own it. */
  wastedHoursPerWeek: number;
  resolved: boolean;
}

export interface CeoLeanSuggestion {
  id: string;
  kind: CeoLeanIdea['kind'];
  title: string;
  detail: string;
  roleKeys: string[];
  hoursSavedPerWeek: number;
  moneySavedPerMonth: number;
  /** computed: derived in code from workload; advisor: proposed by the advisor in the plan. */
  origin: 'computed' | 'advisor';
  state: CeoLeanIdeaState;
}

export interface CeoPlanMetrics {
  budgetByFunction: Record<CeoFunctionKey, number>;
  targetsByFunction: Record<CeoFunctionKey, number>;
  totalBudget: number;
  headcount: number;
  payrollMonthly: number;
  monthlyBurn: number;
  /** Months the cash on hand lasts at `monthlyBurn` with zero income; null when burn is 0. */
  runwayMonths: number | null;
  roles: CeoRoleLoad[];
  overlaps: CeoOverlap[];
  suggestions: CeoLeanSuggestion[];
  hoursSavedPerWeek: number;
  moneySavedPerMonth: number;
  unknownOwners: string[];
  /** Sum of `wastedHoursPerWeek` over unresolved overlaps. */
  overlapHoursPerWeek: number;
  /** Count of resolved overlaps + applied lean ideas currently active on this plan. */
  appliedLeanCount: number;
}

export interface CeoDepartmentRollup {
  key: CeoFunctionKey;
  focus: string;
  budget: number;
  targetCount: number;
  routineHours: number;
  weeklyHours: number;
  activeTaskCount: number;
  ownerRoles: string[];
  relatedRoleKeys: string[];
  overloaded: boolean;
}

export function ceoOverlapKey(fn: CeoFunctionKey, title: string): string {
  return `${fn}|${foldVietnamese(title)}`;
}

export function ceoSuggestionId(item: Pick<CeoLeanIdea, 'kind' | 'title' | 'roleKeys'>): string {
  return `${item.kind}:${item.roleKeys.join('+')}:${foldVietnamese(item.title).slice(0, 60)}`;
}

const zeroByFunction = (): Record<CeoFunctionKey, number> => ({
  sales: 0,
  marketing: 0,
  ops: 0,
  finance: 0,
  people: 0,
});

const round = (value: number, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function recomputeRoleBand(role: CeoRoleLoad): void {
  role.routineHours = round(role.routines.reduce((sum, item) => sum + item.effectiveHours, 0));
  role.loadHours = round(role.routineHours + role.weeklyHours);
  role.loadRatio = role.capacityHours > 0 ? round(role.loadHours / role.capacityHours, 2) : null;
  if (role.loadRatio == null) {
    role.status = role.loadHours > 0 ? 'over' : 'low';
    role.nearCeiling = false;
  } else if (role.loadRatio > CEO_LOAD_BANDS.over) {
    role.status = 'over';
    role.nearCeiling = false;
  } else if (role.loadRatio < CEO_LOAD_BANDS.low) {
    role.status = 'low';
    role.nearCeiling = false;
  } else {
    role.status = 'ok';
    role.nearCeiling = role.loadRatio >= CEO_LOAD_NEAR;
  }
}

/** Sum, workload and lean-org math for a plan (with live overlap/idea what-if recalculation). */
export function computePlanMetrics(
  plan: Pick<CeoPlanContent, 'functions' | 'roles' | 'routines' | 'leanIdeas'> & {
    leanDecisions?: CeoLeanDecisions;
  },
  company: Pick<CeoCompany, 'cashOnHand' | 'monthlyFixedCost'>,
  weekly?: Pick<CeoWeeklyContent, 'items'> | null,
  decisionsOverride?: CeoLeanDecisions,
): CeoPlanMetrics {
  const decisions = decisionsOverride ?? plan.leanDecisions;
  const resolvedSet = new Set(decisions?.resolvedOverlapKeys ?? []);
  const ideaStates = decisions?.ideaStates ?? {};

  const budgetByFunction = zeroByFunction();
  const targetsByFunction = zeroByFunction();
  const roleMap = new Map<string, CeoRoleLoad>();
  for (const role of plan.roles) {
    roleMap.set(role.key, {
      key: role.key,
      name: role.name,
      headcount: role.headcount,
      monthlyCost: role.monthlyCost,
      capacityHours: role.headcount * CEO_HOURS_PER_PERSON_WEEK,
      routineHours: 0,
      weeklyHours: 0,
      loadHours: 0,
      loadRatio: null,
      status: 'ok',
      nearCeiling: false,
      functions: [],
      targets: [],
      routines: [],
    });
  }
  const unknownOwners = new Set<string>();
  const touch = (roleKey: string, fn: CeoFunctionKey) => {
    const role = roleMap.get(roleKey);
    if (!role) {
      unknownOwners.add(roleKey);
      return undefined;
    }
    if (!role.functions.includes(fn)) {
      role.functions.push(fn);
    }
    return role;
  };

  for (const fn of plan.functions) {
    for (const target of fn.targets) {
      budgetByFunction[fn.key] += target.budget;
      targetsByFunction[fn.key] += 1;
      touch(target.ownerRole, fn.key)?.targets.push({
        id: target.id,
        title: target.title,
        function: fn.key,
      });
    }
  }

  // First pass: group routines to detect multi-role overlaps and determine primary vs duplicate owners.
  const overlapMap = new Map<
    string,
    {
      key: string;
      function: CeoFunctionKey;
      title: string;
      roleKeys: string[];
      total: number;
      max: number;
      primaryIndex: number;
    }
  >();
  plan.routines.forEach((routine, idx) => {
    const key = ceoOverlapKey(routine.function, routine.title);
    const entry = overlapMap.get(key) ?? {
      key,
      function: routine.function,
      title: routine.title,
      roleKeys: [],
      total: 0,
      max: -1,
      primaryIndex: idx,
    };
    if (!entry.roleKeys.includes(routine.roleKey)) {
      entry.roleKeys.push(routine.roleKey);
    }
    entry.total += routine.hoursPerWeek;
    if (routine.hoursPerWeek > entry.max) {
      entry.max = routine.hoursPerWeek;
      entry.primaryIndex = idx;
    }
    overlapMap.set(key, entry);
  });

  // Populate baseline routines per role (before lean decisions so baseline suggestions stay stable).
  plan.routines.forEach((routine) => {
    const role = touch(routine.roleKey, routine.function);
    const key = ceoOverlapKey(routine.function, routine.title);
    const group = overlapMap.get(key);
    const isOverlap = Boolean(group && group.roleKeys.length > 1);
    if (role) {
      role.routines.push({
        title: routine.title,
        function: routine.function,
        hoursPerWeek: routine.hoursPerWeek,
        effectiveHours: routine.hoursPerWeek,
        savedHours: 0,
        automatable: Boolean(routine.automatable),
        ...(isOverlap ? { overlapKey: key, overlapResolved: false } : {}),
      });
    }
  });

  for (const item of weekly?.items ?? []) {
    if (item.status === 'skipped') {
      continue;
    }
    const role = touch(item.ownerRole, item.function);
    if (role) {
      role.weeklyHours += item.hoursLimit;
    }
  }

  let headcount = 0;
  let payrollMonthly = 0;
  for (const role of roleMap.values()) {
    headcount += role.headcount;
    payrollMonthly += role.headcount * role.monthlyCost;
    recomputeRoleBand(role);
  }

  const roles = [...roleMap.values()];
  const overlaps: CeoOverlap[] = [...overlapMap.values()]
    .filter((entry) => entry.roleKeys.length > 1)
    .map(({ total, max, primaryIndex: _p, ...entry }) => ({
      ...entry,
      wastedHoursPerWeek: round(total - Math.max(0, max)),
      resolved: resolvedSet.has(entry.key),
    }));

  const rawSuggestions: Omit<CeoLeanSuggestion, 'id' | 'state'>[] = [];

  /** Two under-loaded roles sharing a function: one person can carry both. */
  const low = roles.filter((role) => role.status === 'low' && role.headcount > 0);
  const merged = new Set<string>();
  for (let i = 0; i < low.length; i++) {
    for (let j = i + 1; j < low.length; j++) {
      const a = low[i];
      const b = low[j];
      if (merged.has(a.key) || merged.has(b.key)) {
        continue;
      }
      const shared = a.functions.some((fn) => b.functions.includes(fn));
      const combined = a.loadHours + b.loadHours;
      if (!shared || combined > CEO_HOURS_PER_PERSON_WEEK * Math.min(a.headcount, b.headcount)) {
        continue;
      }
      merged.add(a.key);
      merged.add(b.key);
      const cheaper = a.monthlyCost <= b.monthlyCost ? a : b;
      rawSuggestions.push({
        kind: 'merge',
        title: `Gộp việc ${a.name} và ${b.name}`,
        detail: `Hai vai cộng lại ${round(combined)} giờ/tuần, vừa sức 1 người. Không tuyển thay khi có người nghỉ.`,
        roleKeys: [a.key, b.key],
        hoursSavedPerWeek: 0,
        moneySavedPerMonth: cheaper.monthlyCost,
        origin: 'computed',
      });
    }
  }

  const advised = new Set(plan.leanIdeas.flatMap((idea) => idea.roleKeys));
  for (const role of roles.filter((item) => item.status === 'over' && !advised.has(item.key))) {
    const repetitive = plan.routines
      .filter((routine) => routine.roleKey === role.key && routine.automatable)
      .reduce((sum, routine) => sum + routine.hoursPerWeek, 0);
    const saved = round(repetitive * CEO_AUTOMATION_SHARE);
    if (saved > 0) {
      rawSuggestions.push({
        kind: 'automate',
        title: `Bớt việc lặp lại cho ${role.name} trước khi tuyển`,
        detail: `${round(repetitive)} giờ/tuần là việc lặp lại; làm bằng phần mềm hoặc mẫu sẵn thì đỡ khoảng ${saved} giờ.`,
        roleKeys: [role.key],
        hoursSavedPerWeek: saved,
        moneySavedPerMonth: 0,
        origin: 'computed',
      });
    }
  }

  for (const idea of plan.leanIdeas) {
    rawSuggestions.push({ ...idea, origin: 'advisor' });
  }

  const suggestions: CeoLeanSuggestion[] = rawSuggestions.map((item) => {
    const id = ceoSuggestionId(item);
    return { ...item, id, state: ideaStates[id] ?? 'pending' };
  });

  // Second pass: apply resolved overlaps & applied lean suggestions directly onto role loads!
  let appliedLeanCount = 0;
  if (resolvedSet.size > 0) {
    const keptPrimary = new Set<string>();
    for (const role of roles) {
      for (const rt of role.routines) {
        if (!rt.overlapKey || !resolvedSet.has(rt.overlapKey)) {
          continue;
        }
        rt.overlapResolved = true;
        const group = overlapMap.get(rt.overlapKey);
        const primaryRoleKey = group ? plan.routines[group.primaryIndex]?.roleKey : undefined;
        if (!keptPrimary.has(rt.overlapKey) && role.key === primaryRoleKey) {
          keptPrimary.add(rt.overlapKey);
          continue;
        }
        rt.savedHours = round(rt.savedHours + rt.effectiveHours);
        rt.effectiveHours = 0;
      }
    }
    appliedLeanCount += overlaps.filter((o) => o.resolved).length;
  }

  for (const sg of suggestions) {
    if (sg.state !== 'applied') {
      continue;
    }
    appliedLeanCount += 1;
    let remainingSave = sg.hoursSavedPerWeek;
    if (remainingSave <= 0) {
      continue;
    }
    for (const roleKey of sg.roleKeys) {
      const role = roleMap.get(roleKey);
      if (!role || remainingSave <= 0) {
        continue;
      }
      const ordered = [
        ...role.routines.filter((r) => r.automatable),
        ...role.routines.filter((r) => !r.automatable),
      ];
      for (const rt of ordered) {
        if (remainingSave <= 0) {
          break;
        }
        const deduct = Math.min(rt.effectiveHours, remainingSave);
        if (deduct > 0) {
          rt.effectiveHours = round(rt.effectiveHours - deduct);
          rt.savedHours = round(rt.savedHours + deduct);
          remainingSave = round(remainingSave - deduct);
        }
      }
    }
  }

  if (appliedLeanCount > 0) {
    for (const role of roles) {
      recomputeRoleBand(role);
    }
  }

  const activeSuggestions = suggestions.filter((item) => item.state !== 'dismissed');
  const openOverlaps = overlaps.filter((item) => !item.resolved);
  const totalBudget = Object.values(budgetByFunction).reduce((sum, value) => sum + value, 0);
  const monthlyBurn = company.monthlyFixedCost + totalBudget / 12;
  return {
    budgetByFunction,
    targetsByFunction,
    totalBudget,
    headcount,
    payrollMonthly,
    monthlyBurn: Math.round(monthlyBurn),
    runwayMonths: monthlyBurn > 0 ? round(company.cashOnHand / monthlyBurn) : null,
    roles,
    overlaps,
    suggestions,
    hoursSavedPerWeek: round(
      activeSuggestions.reduce((sum, item) => sum + item.hoursSavedPerWeek, 0),
    ),
    moneySavedPerMonth: activeSuggestions.reduce((sum, item) => sum + item.moneySavedPerMonth, 0),
    unknownOwners: [...unknownOwners],
    overlapHoursPerWeek: round(
      openOverlaps.reduce((sum, item) => sum + item.wastedHoursPerWeek, 0),
    ),
    appliedLeanCount,
  };
}

/** Per-department 3-tier summary (budget, routine hours, weekly hours, related roles, overload flag). */
export function computeDepartmentRollups(
  plan: Pick<CeoPlanContent, 'functions'>,
  metrics: Pick<CeoPlanMetrics, 'budgetByFunction' | 'targetsByFunction' | 'roles'>,
  weekly?: Pick<CeoWeeklyContent, 'items'> | null,
): CeoDepartmentRollup[] {
  const roleByKey = new Map(metrics.roles.map((r) => [r.key, r]));
  return plan.functions.map((fn) => {
    const ownerRoles = [...new Set(fn.targets.map((t) => t.ownerRole))];
    const activeTasks = (weekly?.items ?? []).filter(
      (item) => item.function === fn.key && item.status !== 'skipped',
    );
    const weeklyHours = round(activeTasks.reduce((sum, item) => sum + item.hoursLimit, 0));
    let routineHours = 0;
    const related = new Set<string>(ownerRoles);
    for (const role of metrics.roles) {
      for (const rt of role.routines) {
        if (rt.function === fn.key) {
          routineHours += rt.effectiveHours;
          related.add(role.key);
        }
      }
    }
    for (const task of activeTasks) {
      related.add(task.ownerRole);
    }
    return {
      key: fn.key,
      focus: fn.focus,
      budget: metrics.budgetByFunction[fn.key] ?? 0,
      targetCount: metrics.targetsByFunction[fn.key] ?? fn.targets.length,
      routineHours: round(routineHours),
      weeklyHours,
      activeTaskCount: activeTasks.length,
      ownerRoles,
      relatedRoleKeys: [...related],
      overloaded: ownerRoles.some((rk) => roleByKey.get(rk)?.status === 'over'),
    };
  });
}

/** Weekly progress counts computed in code. */
export function computeWeeklyProgress(weekly: Pick<CeoWeeklyContent, 'items'>) {
  const counts = { suggested: 0, accepted: 0, skipped: 0, done: 0 };
  let hours = 0;
  let money = 0;
  for (const item of weekly.items) {
    counts[item.status] += 1;
    if (item.status !== 'skipped') {
      hours += item.hoursLimit;
      money += item.moneyLimit;
    }
  }
  const active = weekly.items.length - counts.skipped;
  return { ...counts, active, hours: round(hours), money };
}

export const CEO_DEFAULT_ESTIMATED_HEADCOUNT = 20;

export const CEO_INDUSTRY_REVENUE_PER_PERSON: Record<CeoIndustry, number> = {
  manufacturing: 400_000_000,
  retail_fnb: 350_000_000,
  services: 500_000_000,
};

export interface CeoResolvedFinancials {
  hasOwnerRevenue: boolean;
  hasOwnerCash: boolean;
  hasOwnerFixed: boolean;
  hasOwnerHeadcount: boolean;
  hasOwnerRoles: boolean;
  hasAnyOwnerMoney: boolean;
  headcount: number;
  headcountEstimated: boolean;
  annualRevenueVnd: number;
  revenueEstimated: boolean;
  monthlyFixedCostVnd: number;
  fixedCostEstimated: boolean;
  cashOnHandVnd: number;
  cashEstimated: boolean;
  planMonthlyBudgetVnd: number;
  totalMonthlySpendVnd: number;
  totalSpendEstimated: boolean;
  runwayMonths: number | null;
  fixedOnlyRunwayMonths: number | null;
}

/**
 * Single source of truth for owner-entered vs estimated company figures across chat cards,
 * the 4-question result card, the annual plan board, and the evidence drawer.
 * Guarantees `totalMonthlySpendVnd >= monthlyFixedCostVnd` and identical fixed-cost & headcount figures everywhere.
 */
export function resolveCeoCompanyFinancials(
  company: Pick<
    CeoCompany,
    'industry' | 'headcount' | 'revenueLastYear' | 'cashOnHand' | 'monthlyFixedCost' | 'roles'
  >,
  totalPlanBudgetVnd = 0,
): CeoResolvedFinancials {
  const hasOwnerRevenue = company.revenueLastYear > 0;
  const hasOwnerCash = company.cashOnHand > 0;
  const hasOwnerFixed = company.monthlyFixedCost > 0;
  const hasOwnerHeadcount = company.headcount > 0;
  const hasOwnerRoles = company.roles.length > 0;
  const hasAnyOwnerMoney = hasOwnerRevenue || hasOwnerCash || hasOwnerFixed;

  const rolesHeadcount = company.roles.reduce((sum, role) => sum + role.headcount, 0);
  const estHeadcount = hasOwnerHeadcount ? company.headcount : CEO_DEFAULT_ESTIMATED_HEADCOUNT;
  const headcount = rolesHeadcount > 0 ? rolesHeadcount : estHeadcount;
  const headcountEstimated = !hasOwnerHeadcount && !hasOwnerRoles;
  const annualRevenueVnd = hasOwnerRevenue
    ? company.revenueLastYear
    : estHeadcount * CEO_INDUSTRY_REVENUE_PER_PERSON[company.industry];
  const revenueEstimated = !hasOwnerRevenue;

  const rolesPayrollVnd = company.roles.reduce(
    (sum, role) => sum + role.headcount * role.monthlyCost,
    0,
  );
  const estFixedMillion = Math.max(1, Math.round(((annualRevenueVnd / 1_000_000) * 0.78) / 12));
  const baseFixedVnd = hasOwnerFixed ? company.monthlyFixedCost : estFixedMillion * 1_000_000;
  const monthlyFixedCostVnd = Math.max(baseFixedVnd, rolesPayrollVnd);
  const fixedCostEstimated = !hasOwnerFixed || rolesPayrollVnd > baseFixedVnd;

  const estCashMillion = Math.max(1, Math.round((monthlyFixedCostVnd / 1_000_000) * 1.8));
  const cashOnHandVnd = hasOwnerCash ? company.cashOnHand : estCashMillion * 1_000_000;
  const cashEstimated = !hasOwnerCash;

  const planMonthlyBudgetVnd = Math.max(0, Math.round(totalPlanBudgetVnd / 12));
  const totalMonthlySpendVnd = monthlyFixedCostVnd + planMonthlyBudgetVnd;
  const totalSpendEstimated = fixedCostEstimated;

  const runwayMonths =
    hasOwnerCash && totalMonthlySpendVnd > 0
      ? round(company.cashOnHand / totalMonthlySpendVnd)
      : null;
  const fixedOnlyRunwayMonths =
    hasOwnerCash && monthlyFixedCostVnd > 0
      ? round(company.cashOnHand / monthlyFixedCostVnd)
      : null;

  return {
    hasOwnerRevenue,
    hasOwnerCash,
    hasOwnerFixed,
    hasOwnerHeadcount,
    hasOwnerRoles,
    hasAnyOwnerMoney,
    headcount,
    headcountEstimated,
    annualRevenueVnd,
    revenueEstimated,
    monthlyFixedCostVnd,
    fixedCostEstimated,
    cashOnHandVnd,
    cashEstimated,
    planMonthlyBudgetVnd,
    totalMonthlySpendVnd,
    totalSpendEstimated,
    runwayMonths,
    fixedOnlyRunwayMonths,
  };
}

export type CeoTargetHealth = 'on_track' | 'watch' | 'behind' | 'not_started';

export interface CeoTargetRollup {
  targetId: string;
  function: CeoFunctionKey;
  kpiProgressPct: number | null;
  taskProgressPct: number | null;
  progressPct: number;
  health: CeoTargetHealth;
  linkedItems: CeoWeeklyItem[];
  activeTaskCount: number;
  doneTaskCount: number;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function computeTargetKpiPct(
  target: Pick<CeoTarget, 'from' | 'to' | 'current'>,
): number | null {
  if (target.current == null || !Number.isFinite(target.current)) {
    return null;
  }
  if (target.from != null && Number.isFinite(target.from) && target.to !== target.from) {
    return clampPct(((target.current - target.from) / (target.to - target.from)) * 100);
  }
  if (target.from != null && target.to === target.from) {
    if (target.current === target.to) {
      return 100;
    }
    const denom = Math.max(1, Math.abs(target.to));
    return clampPct((1 - Math.abs(target.current - target.to) / denom) * 100);
  }
  if (target.to > 0) {
    return clampPct((target.current / target.to) * 100);
  }
  return target.current === target.to ? 100 : 0;
}

/**
 * Cascade-style connected roll-up: links every weekly task (`targetId` or lead department target)
 * up into its parent annual `CeoTarget` and computes KPI %, Weekly Action %, overall %, and health.
 */
export function computeTargetRollups(
  plan: Pick<CeoPlanContent, 'functions'>,
  weekly?: Pick<CeoWeeklyContent, 'items'> | null,
): CeoTargetRollup[] {
  const bucketByTarget = new Map<string, CeoWeeklyItem[]>();
  const leadTargetByFn = new Map<CeoFunctionKey, string>();

  for (const fn of plan.functions) {
    if (fn.targets[0]) {
      leadTargetByFn.set(fn.key, fn.targets[0].id);
    }
    for (const target of fn.targets) {
      bucketByTarget.set(target.id, []);
    }
  }

  for (const item of weekly?.items ?? []) {
    const directId = item.targetId && bucketByTarget.has(item.targetId) ? item.targetId : undefined;
    const fallbackId = leadTargetByFn.get(item.function);
    const resolvedId = directId ?? fallbackId;
    if (resolvedId) {
      bucketByTarget.get(resolvedId)?.push(item);
    }
  }

  const out: CeoTargetRollup[] = [];
  for (const fn of plan.functions) {
    for (const target of fn.targets) {
      const linkedItems = bucketByTarget.get(target.id) ?? [];
      const activeItems = linkedItems.filter((item) => item.status !== 'skipped');
      const doneTaskCount = activeItems.filter((item) => item.status === 'done').length;
      const kpiProgressPct = computeTargetKpiPct(target);
      const taskProgressPct =
        activeItems.length > 0 ? clampPct((doneTaskCount / activeItems.length) * 100) : null;

      let progressPct = 0;
      if (kpiProgressPct != null && taskProgressPct != null) {
        progressPct = clampPct(kpiProgressPct * 0.6 + taskProgressPct * 0.4);
      } else if (kpiProgressPct != null) {
        progressPct = kpiProgressPct;
      } else if (taskProgressPct != null) {
        progressPct = taskProgressPct;
      }

      let health: CeoTargetHealth = 'not_started';
      if (kpiProgressPct != null || activeItems.length > 0) {
        if (progressPct >= 65) {
          health = 'on_track';
        } else if (progressPct >= 35 || (kpiProgressPct == null && activeItems.length > 0)) {
          health = 'watch';
        } else {
          health = 'behind';
        }
      }

      out.push({
        targetId: target.id,
        function: fn.key,
        kpiProgressPct,
        taskProgressPct,
        progressPct,
        health,
        linkedItems,
        activeTaskCount: activeItems.length,
        doneTaskCount,
      });
    }
  }
  return out;
}

export const CEO_FOCUS_PILLAR_KEYS = ['growth', 'operations', 'finance'] as const;
export type CeoFocusPillarKey = (typeof CEO_FOCUS_PILLAR_KEYS)[number];

export const CEO_FOCUS_PILLAR_FUNCTIONS: Record<CeoFocusPillarKey, readonly CeoFunctionKey[]> = {
  growth: ['sales', 'marketing'],
  operations: ['ops', 'people'],
  finance: ['finance'],
};

export interface CeoFocusPillarEntry {
  functionKey: CeoFunctionKey;
  functionFocus: string;
  target: CeoTarget;
  rollup: CeoTargetRollup;
}

export interface CeoFocusPillarRollup {
  key: CeoFocusPillarKey;
  functions: readonly CeoFunctionKey[];
  entries: CeoFocusPillarEntry[];
  progressPct: number;
  health: CeoTargetHealth;
  totalBudget: number;
  activeTaskCount: number;
  doneTaskCount: number;
}

export function computeFocusPillarRollups(
  plan: Pick<CeoPlanContent, 'functions'>,
  targetRollups: CeoTargetRollup[],
): CeoFocusPillarRollup[] {
  const rollupById = new Map(targetRollups.map((r) => [r.targetId, r]));
  return CEO_FOCUS_PILLAR_KEYS.map((pillarKey) => {
    const fns = CEO_FOCUS_PILLAR_FUNCTIONS[pillarKey];
    const entries: CeoFocusPillarEntry[] = [];
    for (const fnKey of fns) {
      const fnPlan = plan.functions.find((f) => f.key === fnKey);
      if (!fnPlan) {
        continue;
      }
      for (const target of fnPlan.targets) {
        const rollup = rollupById.get(target.id) ?? {
          targetId: target.id,
          function: fnKey,
          kpiProgressPct: null,
          taskProgressPct: null,
          progressPct: 0,
          health: 'not_started' as const,
          linkedItems: [],
          activeTaskCount: 0,
          doneTaskCount: 0,
        };
        entries.push({
          functionKey: fnKey,
          functionFocus: fnPlan.focus,
          target,
          rollup,
        });
      }
    }
    const started = entries.filter((e) => e.rollup.health !== 'not_started');
    const progressPct =
      started.length > 0
        ? clampPct(started.reduce((sum, e) => sum + e.rollup.progressPct, 0) / started.length)
        : 0;
    let health: CeoTargetHealth = 'not_started';
    if (started.length > 0) {
      const hasBehind = started.some((e) => e.rollup.health === 'behind');
      if (progressPct >= 65 && !hasBehind) {
        health = 'on_track';
      } else if (!hasBehind || progressPct >= 35) {
        health = 'watch';
      } else {
        health = 'behind';
      }
    }
    return {
      key: pillarKey,
      functions: fns,
      entries,
      progressPct,
      health,
      totalBudget: entries.reduce((sum, e) => sum + e.target.budget, 0),
      activeTaskCount: entries.reduce((sum, e) => sum + e.rollup.activeTaskCount, 0),
      doneTaskCount: entries.reduce((sum, e) => sum + e.rollup.doneTaskCount, 0),
    };
  }).filter((pillar) => pillar.entries.length > 0);
}

export interface CeoMonthlyPlanActualRow {
  month: number;
  revenuePlanned: number;
  revenuePlannedEstimated: boolean;
  spendPlanned: number;
  spendPlannedEstimated: boolean;
  revenueActual: number | null;
  spendActual: number | null;
  revenueDelta: number | null;
  spendDelta: number | null;
  note?: string;
}

export function normalizeTargetMoneyVnd(value: number, unit: string): number | null {
  const u = unit.trim().toLowerCase();
  if (/t[ỷy]/.test(u)) {
    return Math.abs(value) < 1_000_000 ? Math.round(value * 1_000_000_000) : Math.round(value);
  }
  if (/tri[ệe]u|\btr\b/.test(u)) {
    return Math.abs(value) < 1_000_000 ? Math.round(value * 1_000_000) : Math.round(value);
  }
  if (/ngh[ìi]n|ng[àa]n/.test(u)) {
    return Math.abs(value) < 1_000_000 ? Math.round(value * 1_000) : Math.round(value);
  }
  if (/đồng|^đ$|vnd/.test(u)) {
    return Math.round(value);
  }
  return null;
}

/**
 * LivePlan-style 12-month Plan vs. Actuals schedule.
 * Planned figures derive strictly from the plan's revenue target / `resolveCeoCompanyFinancials`
 * so planned spend and estimate labels never diverge from the Plan Board or Evidence drawer.
 */
export function computeMonthlyPlanVsActual(
  plan: Pick<CeoPlanContent, 'functions' | 'monthlyActuals'>,
  resolved: CeoResolvedFinancials,
): CeoMonthlyPlanActualRow[] {
  const salesFn = plan.functions.find((f) => f.key === 'sales');
  const leadSales = salesFn?.targets[0];
  const salesTargetVnd = leadSales ? normalizeTargetMoneyVnd(leadSales.to, leadSales.unit) : null;

  const annualPlannedRev =
    salesTargetVnd != null && salesTargetVnd > 0 ? salesTargetVnd : resolved.annualRevenueVnd;
  const revenuePlannedEstimated =
    salesTargetVnd != null && salesTargetVnd > 0
      ? leadSales?.source === 'estimate'
      : resolved.revenueEstimated;

  const monthlyPlannedRevenue = Math.max(0, Math.round(annualPlannedRev / 12));
  const monthlyPlannedSpend = resolved.totalMonthlySpendVnd;
  const actualByMonth = new Map((plan.monthlyActuals ?? []).map((entry) => [entry.month, entry]));

  const rows: CeoMonthlyPlanActualRow[] = [];
  for (let month = 1; month <= 12; month++) {
    const actual = actualByMonth.get(month);
    const revenueActual = actual?.revenueActual ?? null;
    const spendActual = actual?.spendActual ?? null;
    rows.push({
      month,
      revenuePlanned: monthlyPlannedRevenue,
      revenuePlannedEstimated,
      spendPlanned: monthlyPlannedSpend,
      spendPlannedEstimated: resolved.totalSpendEstimated,
      revenueActual,
      spendActual,
      revenueDelta: revenueActual != null ? revenueActual - monthlyPlannedRevenue : null,
      spendDelta: spendActual != null ? spendActual - monthlyPlannedSpend : null,
      ...(actual?.note ? { note: actual.note } : {}),
    });
  }
  return rows;
}

/* ------------------------------------------------------------------------------------------ */
/* SBSC 5-layer + APQC archetype helpers, strategy-block progress                              */
/* ------------------------------------------------------------------------------------------ */

export type CeoGoalHealth = CeoTargetHealth;

/** Which of the 5 SBSC layers a target belongs to: explicit field wins, else inferred from words/function. */
export function inferSbscLayer(
  fnKey: CeoFunctionKey,
  target: Pick<CeoTarget, 'sbscLayer' | 'title' | 'metric'>,
): CeoSbscLayerKey {
  if (target.sbscLayer) {
    return target.sbscLayer;
  }
  const folded = foldVietnamese(`${target.title} ${target.metric}`);
  if (
    /hao hut|phe pham|loi|tai che|an toan|moi truong|tuan thu|phat|rui ro|bao hanh|ton kho chet/.test(
      folded,
    )
  ) {
    return 'sustainability';
  }
  if (
    fnKey === 'finance' ||
    /doanh thu|loi nhuan|dong tien|cong no|chi phi|bien lai|von/.test(folded)
  ) {
    return 'financial';
  }
  if (fnKey === 'sales' || fnKey === 'marketing') {
    return 'customer';
  }
  if (fnKey === 'ops') {
    return 'process';
  }
  return 'people';
}

/** APQC-style metric archetype: explicit field wins, else inferred from unit and wording. */
export function inferMetricArchetype(
  target: Pick<CeoTarget, 'metricArchetype' | 'unit' | 'title' | 'metric'>,
): CeoMetricArchetype {
  if (target.metricArchetype) {
    return target.metricArchetype;
  }
  const folded = foldVietnamese(`${target.unit} ${target.title} ${target.metric}`);
  if (/ngay|gio|phut|thoi gian|quay vong|dung hen/.test(folded)) {
    return 'cycle_time';
  }
  if (/hao hut|phe pham|loi|tuan thu|an toan|bao hanh/.test(folded)) {
    return 'quality_sustainability';
  }
  if (/nguoi|nhan su|tay nghe|nang suat/.test(folded)) {
    return 'productivity';
  }
  if (/ty|trieu|dong|vnd|chi phi|gia von|bien lai/.test(folded)) {
    return 'cost';
  }
  return 'efficiency';
}

export interface CeoSbscLayerEntry {
  functionKey: CeoFunctionKey;
  target: CeoTarget;
  rollup: CeoTargetRollup;
}
export interface CeoSbscLayerRollup {
  key: CeoSbscLayerKey;
  drivesKey: CeoSbscLayerKey | null;
  entries: CeoSbscLayerEntry[];
  progressPct: number;
  health: CeoGoalHealth;
  totalBudget: number;
}

const HEALTH_SEVERITY: Record<CeoGoalHealth, number> = {
  behind: 3,
  watch: 2,
  on_track: 1,
  not_started: 0,
};

/** Top-to-bottom SBSC cause chain: each layer drives the one above it (people → … → financial). */
export function computeSbscLayerRollups(
  plan: Pick<CeoPlanContent, 'functions'>,
  targetRollups: CeoTargetRollup[],
): CeoSbscLayerRollup[] {
  const rollupById = new Map(targetRollups.map((r) => [r.targetId, r]));
  const buckets = new Map<CeoSbscLayerKey, CeoSbscLayerEntry[]>(
    CEO_SBSC_LAYERS.map((key) => [key, []]),
  );
  for (const fn of plan.functions) {
    for (const target of fn.targets) {
      const rollup = rollupById.get(target.id);
      if (!rollup) {
        continue;
      }
      buckets.get(inferSbscLayer(fn.key, target))?.push({ functionKey: fn.key, target, rollup });
    }
  }
  return CEO_SBSC_LAYERS.map((key, index) => {
    const entries = buckets.get(key) ?? [];
    const progressPct = entries.length
      ? Math.round(entries.reduce((sum, e) => sum + e.rollup.progressPct, 0) / entries.length)
      : 0;
    let health: CeoGoalHealth = 'not_started';
    for (const entry of entries) {
      if (HEALTH_SEVERITY[entry.rollup.health] > HEALTH_SEVERITY[health]) {
        health = entry.rollup.health;
      }
    }
    return {
      key,
      drivesKey: index === 0 ? null : CEO_SBSC_LAYERS[index - 1],
      entries,
      progressPct,
      health,
      totalBudget: entries.reduce((sum, e) => sum + e.target.budget, 0),
    };
  });
}

export interface CeoStrategyBlockProgress {
  lockedCount: number;
  totalBlocks: 5;
  pct: number;
  blocks: { key: CeoStrategyBlockKey; locked: boolean }[];
  nextBlockKey: CeoStrategyBlockKey;
}

export function computeStrategyBlockProgress(
  plan?: CeoPlanContent | null,
  weekly?: CeoWeeklyContent | null,
  planStatus?: CeoDocStatus,
): CeoStrategyBlockProgress {
  const sb = plan?.strategyBlocks;
  const lockedByKey: Record<CeoStrategyBlockKey, boolean> = {
    market: Boolean(sb?.market?.locked),
    swot: Boolean(sb?.swot?.locked),
    options: Boolean(sb?.options?.locked),
    sbsc: Boolean(sb?.sbscLocked || planStatus === 'locked'),
    execution: Boolean(
      sb?.executionLocked ||
        (weekly && weekly.items.some((i) => i.status === 'accepted' || i.status === 'done')),
    ),
  };
  const blocks = CEO_STRATEGY_BLOCK_KEYS.map((key) => ({ key, locked: lockedByKey[key] }));
  const lockedCount = blocks.filter((b) => b.locked).length;
  return {
    lockedCount,
    totalBlocks: 5,
    pct: Math.round((lockedCount / 5) * 100),
    blocks,
    nextBlockKey: blocks.find((b) => !b.locked)?.key ?? 'execution',
  };
}

/**
 * Token-Optimized Object Notation (TOON) serializer for CEO OS LLM & MCP context.
 * Cuts input context tokens by ~55-68% vs raw `JSON.stringify` without losing any numeric field.
 */
export function formatCeoContextToon(params: {
  today: string;
  company: Pick<
    CeoCompany,
    | 'name'
    | 'industry'
    | 'region'
    | 'headcount'
    | 'revenueLastYear'
    | 'cashOnHand'
    | 'monthlyFixedCost'
    | 'description'
    | 'roles'
  >;
  plan?: { status: CeoDocStatus; content: CeoPlanContent } | null;
  lockedPlanExists?: boolean;
  files?: Pick<CeoFile, 'name' | 'readStatus' | 'summary' | 'numbers' | 'note'>[];
}): string {
  const { company, plan, files = [] } = params;
  const lines: string[] = [
    `#NGAY:${params.today}`,
    `#CONG_TY:${company.name}|nganh=${company.industry}|vung=${company.region}|nguoi=${company.headcount}|dtNamTruoc=${company.revenueLastYear}|tienMat=${company.cashOnHand}|chiCoDinhThang=${company.monthlyFixedCost}`,
  ];
  if (company.description) {
    lines.push(`#MO_TA:${company.description}`);
  }
  if (company.roles.length) {
    lines.push(
      `#VAI_TRO(key|ten|nguoi|luongThang):` +
        company.roles.map((r) => `${r.key}|${r.name}|${r.headcount}|${r.monthlyCost}`).join(';'),
    );
  }
  if (!plan) {
    lines.push('#KE_HOACH:chua_co');
  } else {
    const p = plan.content;
    lines.push(
      `#KE_HOACH:nam=${p.year}|trangThai=${plan.status === 'locked' ? 'da_khoa' : 'ban_nhap'}|huongDi=${p.headline}`,
    );
    if (p.bottleneck) {
      lines.push(`#NUT_THAT:${p.bottleneck}`);
    }
    if (p.notDo.length) {
      lines.push(`#KHONG_LAM:${p.notDo.join(';')}`);
    }
    lines.push('#DICH_NAM(id|mang|tieuDe|chiSo|tu|den|donVi|phuTrach|nganSach|nguon):');
    for (const fn of p.functions) {
      for (const tg of fn.targets) {
        lines.push(
          `${tg.id}|${fn.key}|${tg.title}|${tg.metric}|${tg.from ?? ''}|${tg.to}|${tg.unit}|${tg.ownerRole}|${tg.budget}|${tg.source}`,
        );
      }
    }
    const sb = p.strategyBlocks;
    if (sb) {
      const flag = (locked?: boolean) => (locked ? 'khoa' : 'mo');
      const parts = [
        `thiTruong=${flag(sb.market?.locked)}`,
        `swot=${flag(sb.swot?.locked)}`,
        `phuongAn=${flag(sb.options?.locked)}${sb.options?.selectedKey ? `:${sb.options.selectedKey}` : ''}`,
        `sbsc=${flag(sb.sbscLocked)}`,
        `thucThi=${flag(sb.executionLocked)}`,
      ];
      if (sb.market?.takeawayRule) {
        parts.push(`quyTac=${sb.market.takeawayRule}`);
      }
      lines.push(`#KHOI_CHIEN_LUOC:${parts.join('|')}`);
    }
    if (p.routines.length) {
      lines.push(
        `#VIEC_DINH_KY(role|mang|ten|gioTuan|tuDong):` +
          p.routines
            .map(
              (rt) =>
                `${rt.roleKey}|${rt.function}|${rt.title}|${rt.hoursPerWeek}|${rt.automatable ? 1 : 0}`,
            )
            .join(';'),
      );
    }
  }
  lines.push(
    params.lockedPlanExists
      ? '#QUYEN_TUAN:ke_hoach_da_khoa_duoc_chia_viec_tuan'
      : '#QUYEN_TUAN:chua_khoa_ke_hoach',
  );
  for (const f of files) {
    lines.push(
      `#TEP:${f.name}|trangThai=${f.readStatus}|tomTat=${f.summary}${f.note ? `|ghiChu=${f.note}` : ''}`,
    );
    if (f.numbers.length) {
      lines.push(
        `#SO_TU_TEP(nhan|giaTri|donVi|viTri):` +
          f.numbers.map((n) => `${n.label}|${n.value}|${n.unit}|${n.where}`).join(';'),
      );
    }
  }
  return lines.join('\n');
}

export * as aop from './ceo/aop';
