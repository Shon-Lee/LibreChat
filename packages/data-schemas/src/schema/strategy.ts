import { Schema } from 'mongoose';
import type { SchemaDefinition, SchemaTypeOptions } from 'mongoose';
import type { StrategyKind } from 'librechat-data-provider';

const string = (maxlength = 4000): SchemaTypeOptions<string> => ({ type: String, maxlength });
const enumeration = (...values: string[]): SchemaTypeOptions<string> => ({
  type: String,
  enum: values,
  maxlength: 64,
});
const object = (fields: SchemaDefinition): Schema =>
  new Schema(fields, { _id: false, strict: 'throw', minimize: false });
const array = (
  child: Schema | SchemaTypeOptions<string>,
  max: number,
): SchemaTypeOptions<unknown[]> => ({
  type: [child],
  default: undefined,
  validate: { validator: (value: unknown[]) => value.length <= max, message: 'ARRAY_LIMIT' },
});
const id = string(24);
const provenance = object({
  kind: enumeration('web', 'estimate', 'owner', 'company_data', 'record'),
  sourceId: id,
  method: string(),
  inputSourceIds: array(id, 20),
  saidAt: Date,
  quote: string(8000),
  headId: id,
  speakerName: string(160),
  answerId: id,
  title: string(160),
  outside: Boolean,
});
const quantityFields = {
  value: { type: Number, min: -1e15, max: 1e15, required: true },
  unit: string(160),
  currency: string(3),
  provenance: { type: provenance, required: true },
};
const quantity = object(quantityFields);
const text = object({ text: string(8000), numbers: array(quantity, 32), provenance });
const tag = object({ tone: enumeration('green', 'amber', 'red', 'blue', 'neutral'), text });
/** Nested block content is fully validated by the shared Zod contract before every write. */
const mixed = { type: Schema.Types.Mixed };
const tierFields = {
  ...quantityFields,
  year: { type: Number, min: 1900, max: 2200 },
  note: text,
  scope: text,
};
const reference = object({
  kind: enumeration('claim', 'goal', 'options', 'if_then', 'round', 'notebook', 'strategy'),
  id,
});
const part = (content: Schema | SchemaTypeOptions<unknown[]>): Schema =>
  object({
    decided: object({ content, decidedAt: Date, decidedBy: id }),
    proposal: object({ content, proposedAt: Date }),
  });
const goalStatus = enumeration('on_track', 'off_track', 'needs_decision', 'unknown');
const fields: Record<StrategyKind, SchemaDefinition> = {
  company: {
    name: string(160),
    industry: string(160),
    region: string(160),
    websiteUrl: string(2048),
    ownerDescription: string(8000),
    ownerSaidAt: Date,
    ownerProvenance: provenance,
    websiteText: string(20000),
    websiteSourceId: id,
    profileSummary: text,
    activeAt: Date,
    websiteFetch: enumeration('not_requested', 'pending', 'ready', 'failed'),
    websiteFetchCode: string(64),
  },
  source: {
    url: string(2048),
    title: string(500),
    publisher: string(160),
    publishedAt: Date,
    accessedAt: Date,
    snippet: string(),
  },
  notebook: {
    type: enumeration(
      'fact',
      'decision',
      'owner_claim',
      'promise',
      'open_question',
      'owner_preference',
    ),
    text,
    quote: string(),
    date: Date,
    provenance,
    status: enumeration('active', 'archived'),
    decisionRef: object({ kind: enumeration('options', 'strategy'), id }),
  },
  claim: {
    text,
    saidAt: Date,
    verdict: enumeration('unchecked', 'true', 'false', 'insufficient'),
    evidence: array(object({ text, provenance }), 20),
    cheapCheck: text,
    note: text,
    label: tag,
    doNow: text,
    hedge: text,
    assignee: string(160),
  },
  market: {
    tiers: object({
      total: object(tierFields),
      reachable: object(tierFields),
      winnable_this_year: object(tierFields),
    }),
    targetCustomers: array(
      object({
        id,
        name: string(160),
        segment: string(160),
        why: text,
        status: enumeration('target', 'contacted', 'won', 'lost'),
        size: quantity,
        handover: text,
        distance: text,
        incumbent: tag,
        ownerName: string(160),
        meetOn: string(10),
        muted: Boolean,
      }),
      100,
    ),
    lossLog: array(
      object({
        id,
        customer: string(160),
        lostAt: Date,
        reason: text,
        amount: quantity,
        competitor: string(160),
        gap: tag,
        lesson: text,
      }),
      100,
    ),
    countedOn: string(10),
    reviewOn: string(10),
    conclusion: text,
    winds: mixed,
    evidence: mixed,
    targetTitle: text,
    targetNote: text,
    targetFooter: text,
    lossNote: text,
    lossFooter: text,
  },
  goals: {
    goalDecisionRevision: { type: Number, select: false },
    goals: array(
      object({
        id,
        title: text,
        metric: string(160),
        target: quantity,
        deadline: string(10),
        ownerName: string(160),
        status: goalStatus,
        condition: text,
        note: text,
        progress: object({ done: Number, total: Number }),
      }),
      3,
    ),
    conclusion: text,
  },
  page: {
    bottleneck: part(text),
    direction: part(text),
    notDoing: part(array(text, 10)),
    goals: part(array(id, 3)),
  },
  options: {
    question: text,
    options: array(
      object({
        label: enumeration('A', 'B', 'C'),
        summary: text,
        cost: text,
        gain: text,
        risk: text,
        runway: text,
        people: text,
        fit: tag,
        evidence: text,
      }),
      3,
    ),
    caption: string(160),
    hedge: text,
    createdVia: enumeration('owner_form'),
    recommended: enumeration('A', 'B', 'C'),
    status: enumeration('proposed', 'decided', 'rejected'),
    decidedLabel: enumeration('A', 'B', 'C'),
    decidedAt: Date,
    decidedBy: id,
  },
  rule: {
    ifText: text,
    thenText: text,
    earlySignal: text,
    watcherName: string(160),
    status: enumeration('watching', 'triggered', 'retired'),
    prepared: text,
    statusNote: text,
  },
  head: {
    name: string(160),
    role: string(160),
    email: string(254),
    active: Boolean,
    tokenHash: { ...string(64), select: false },
    tokenCreatedAt: { type: Date, select: false },
    tokenExpiresAt: { type: Date, select: false },
    revokedAt: { type: Date, select: false },
  },
  round: {
    weekOf: string(10),
    status: enumeration('draft', 'open', 'closed'),
    closesAt: Date,
    questions: array(object({ headId: id, items: array(object({ id, text }), 4) }), 50),
  },
  answer: {
    publicPending: { type: Boolean, select: false },
    roundId: id,
    headId: id,
    answers: array(object({ questionId: id, text: string() }), 4),
    submittedAt: Date,
    via: enumeration('typed', 'voice', 'pasted'),
  },
  summary: {
    roundId: id,
    perGoal: array(object({ goalId: id, status: goalStatus, bullets: array(text, 5) }), 3),
    flags: array(
      object({ headId: id, kind: enumeration('missing', 'evasive', 'late'), note: text }),
      150,
    ),
    ownerDecisions: array(text, 2),
  },
  today: {
    date: string(10),
    items: array(
      object({
        id,
        title: text,
        recommendation: object({
          who: string(160),
          deadline: string(10),
          cost: quantity,
          note: text,
          why: text,
        }),
        actionLabel: string(160),
        secondary: enumeration('ask', 'later'),
        ref: reference,
        status: enumeration('open', 'done', 'dismissed'),
      }),
      3,
    ),
    keyNumbers: array(object({ label: string(160), quantity, note: text }), 3),
  },
  binding: { conversationId: string(36) },
  block: {
    slot: enumeration('lede', 'headline', 'core', 'numbers', 'market', 'risks'),
    order: { type: Number, min: 0, max: 99 },
    money: Boolean,
    icon: string(12),
    size: enumeration('one', 'two', 'full'),
    title: text,
    state: mixed,
    conclusion: text,
    big: mixed,
    rows: mixed,
    checks: mixed,
    tiles: mixed,
    chain: mixed,
    grid: mixed,
    ranked: mixed,
    table: mixed,
    risks: mixed,
    winds: mixed,
    chart: mixed,
    callout: mixed,
    footer: text,
    sources: mixed,
    link: mixed,
    pills: mixed,
    steps: mixed,
    evidence: mixed,
  },
};

export interface StrategyStorage {
  companyId: string;
  ownerId: string;
  tenantId?: string;
  goalDecisionRevision?: number;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: unknown;
}

export function createStrategySchema(kind: StrategyKind): Schema<StrategyStorage> {
  const schema = new Schema<StrategyStorage>(
    {
      companyId: { ...id, required: true, immutable: true },
      ownerId: { ...id, required: true, immutable: true },
      tenantId: string(160),
      ...fields[kind],
    },
    { strict: 'throw', timestamps: true, versionKey: false, minimize: false },
  );
  schema.index({ companyId: 1, updatedAt: -1, _id: -1 });
  if (['company', 'market', 'goals', 'page'].includes(kind)) {
    schema.index({ companyId: 1 }, { unique: true });
  }
  if (kind === 'company') {
    // Infrastructure owner-list index, like OwnerState; domain queries remain company-scoped.
    schema.index({ ownerId: 1, tenantId: 1, updatedAt: -1, _id: -1 });
  }
  if (kind === 'notebook') {
    schema.index({ companyId: 1, status: 1, date: -1, _id: -1 });
  }
  if (kind === 'round') {
    schema.index({ companyId: 1, weekOf: 1 }, { unique: true });
    schema.index(
      { companyId: 1, status: 1 },
      { unique: true, partialFilterExpression: { status: 'open' } },
    );
  }
  if (kind === 'answer') {
    schema.index({ companyId: 1, roundId: 1, headId: 1 }, { unique: true });
  }
  if (kind === 'summary') {
    schema.index({ companyId: 1, roundId: 1 }, { unique: true });
  }
  if (kind === 'today') {
    schema.index({ companyId: 1, date: 1 }, { unique: true });
  }
  if (kind === 'head') {
    schema.index(
      { companyId: 1, tokenHash: 1 },
      { partialFilterExpression: { tokenHash: { $type: 'string' } } },
    );
  }
  if (kind === 'binding') {
    schema.index({ companyId: 1, ownerId: 1, conversationId: 1 }, { unique: true });
    schema.index({ ownerId: 1, tenantId: 1, conversationId: 1 }, { unique: true });
  }
  return schema;
}

export interface StrategyOwnerStateStorage {
  ownerId: string;
  tenantId?: string;
  activeCompanyId: string | null;
}
export const strategyOwnerStateSchema: Schema<StrategyOwnerStateStorage> =
  new Schema<StrategyOwnerStateStorage>(
    {
      ownerId: { ...id, required: true, immutable: true },
      tenantId: string(160),
      activeCompanyId: { type: String, maxlength: 24, default: null },
    },
    { strict: 'throw', timestamps: true, versionKey: false },
  );
strategyOwnerStateSchema.index({ ownerId: 1, tenantId: 1 }, { unique: true });
