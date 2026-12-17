import { Schema } from 'mongoose';
import type {
  CeoMode,
  CeoRole,
  CeoDocKind,
  CeoFileKind,
  CeoDocStatus,
  CeoIndustry,
  CeoSkillMode,
  CeoFileNumber,
  CeoAdvisorInsight,
} from 'librechat-data-provider';
import type { Types } from 'mongoose';

/** Thread messages kept per thread; older ones are dropped on append. */
export const CEO_THREAD_MESSAGE_CAP = 400;

const owner = { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true };
const company = { type: String, required: true, immutable: true, maxlength: 24 };
const tenant = { type: String, maxlength: 160 };
const options = { timestamps: true, versionKey: false, minimize: false } as const;

export interface CeoCompanyStorage {
  user: Types.ObjectId;
  tenantId?: string;
  idempotencyKey?: string;
  name: string;
  website?: string;
  industry: CeoIndustry;
  customIndustry?: string;
  region: string;
  headcount: number;
  revenueLastYear: number;
  cashOnHand: number;
  monthlyFixedCost: number;
  description: string;
  roles: CeoRole[];
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<CeoRole>(
  {
    key: { type: String, required: true, maxlength: 40 },
    name: { type: String, required: true, maxlength: 80 },
    headcount: { type: Number, min: 0, max: 100000, required: true },
    monthlyCost: { type: Number, min: 0, max: 1e15, required: true },
  },
  { _id: false },
);

export const ceoCompanySchema: Schema<CeoCompanyStorage> = new Schema<CeoCompanyStorage>(
  {
    user: owner,
    tenantId: tenant,
    idempotencyKey: { type: String, maxlength: 120 },
    name: { type: String, required: true, maxlength: 160 },
    website: { type: String, default: '', maxlength: 300 },
    industry: {
      type: String,
      enum: ['retail_fnb', 'manufacturing', 'services'],
      required: true,
    },
    customIndustry: { type: String, default: '', maxlength: 120 },
    region: { type: String, default: '', maxlength: 160 },
    headcount: { type: Number, default: 0, min: 0, max: 100000 },
    revenueLastYear: { type: Number, default: 0, min: 0, max: 1e15 },
    cashOnHand: { type: Number, default: 0, min: 0, max: 1e15 },
    monthlyFixedCost: { type: Number, default: 0, min: 0, max: 1e15 },
    description: { type: String, default: '', maxlength: 2000 },
    roles: { type: [roleSchema], default: [] },
  },
  options,
);
ceoCompanySchema.index({ user: 1, tenantId: 1, createdAt: 1 });
ceoCompanySchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export interface CeoMessageStorage {
  id: string;
  role: 'owner' | 'advisor';
  text: string;
  fileIds: string[];
  skillMode?: CeoSkillMode;
  docId?: string;
  docAction?: 'created' | 'revised' | 'weekly';
  quickReplies?: string[];
  insight?: CeoAdvisorInsight;
  createdAt: Date;
}

const messageSchema = new Schema<CeoMessageStorage>(
  {
    id: { type: String, required: true, maxlength: 40 },
    role: { type: String, enum: ['owner', 'advisor'], required: true },
    text: { type: String, default: '', maxlength: 20000 },
    fileIds: { type: [String], default: [] },
    skillMode: { type: String, maxlength: 32 },
    docId: { type: String, maxlength: 24 },
    docAction: { type: String, enum: ['created', 'revised', 'weekly'] },
    quickReplies: { type: [String], default: undefined },
    insight: { type: Schema.Types.Mixed, default: undefined },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

export interface CeoThreadStorage {
  user: Types.ObjectId;
  tenantId?: string;
  companyId: string;
  title: string;
  lastText: string;
  messages: CeoMessageStorage[];
  createdAt: Date;
  updatedAt: Date;
}

export const ceoThreadSchema: Schema<CeoThreadStorage> = new Schema<CeoThreadStorage>(
  {
    user: owner,
    tenantId: tenant,
    companyId: company,
    title: { type: String, default: '', maxlength: 200 },
    lastText: { type: String, default: '', maxlength: 400 },
    messages: { type: [messageSchema], default: [] },
  },
  options,
);
ceoThreadSchema.index({ user: 1, companyId: 1, updatedAt: -1 });

export interface CeoDocStorage {
  user: Types.ObjectId;
  tenantId?: string;
  companyId: string;
  kind: CeoDocKind;
  title: string;
  status: CeoDocStatus;
  version: number;
  seriesId: string;
  /** Weekly docs only: the locked plan they were built from and the Monday of their week. */
  planId?: string;
  weekOf?: string;
  /** Validated against the shared Zod content schema before every write. */
  content: unknown;
  searchText: string;
  sourceFileIds: string[];
  threadId?: string;
  changeNote?: string;
  mode: CeoMode;
  lockedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const ceoDocSchema: Schema<CeoDocStorage> = new Schema<CeoDocStorage>(
  {
    user: owner,
    tenantId: tenant,
    companyId: company,
    kind: { type: String, enum: ['annual_plan', 'weekly_tasks'], required: true, immutable: true },
    title: { type: String, required: true, maxlength: 200 },
    status: { type: String, enum: ['draft', 'locked', 'old'], required: true },
    version: { type: Number, required: true, min: 1 },
    seriesId: { type: String, required: true, maxlength: 24 },
    planId: { type: String, maxlength: 24 },
    weekOf: { type: String, maxlength: 10 },
    content: { type: Schema.Types.Mixed, required: true },
    searchText: { type: String, default: '', maxlength: 20000 },
    sourceFileIds: { type: [String], default: [] },
    threadId: { type: String, maxlength: 24 },
    changeNote: { type: String, maxlength: 600 },
    mode: { type: String, enum: ['demo', 'ai'], required: true },
    lockedAt: { type: Date },
  },
  options,
);
ceoDocSchema.index({ user: 1, companyId: 1, kind: 1, createdAt: -1 });
ceoDocSchema.index({ user: 1, companyId: 1, seriesId: 1, version: -1 });

export interface CeoFileStorage {
  user: Types.ObjectId;
  tenantId?: string;
  companyId: string;
  name: string;
  mime: string;
  size: number;
  kind: CeoFileKind;
  readStatus: 'read' | 'partial' | 'unread';
  summary: string;
  numbers: CeoFileNumber[];
  note?: string;
  /** Server-side location of the bytes; never sent to the client. */
  storagePath: string;
  createdAt: Date;
  updatedAt: Date;
}

const fileNumberSchema = new Schema<CeoFileNumber>(
  {
    label: { type: String, required: true, maxlength: 200 },
    value: { type: Number, required: true },
    unit: { type: String, default: '', maxlength: 40 },
    where: { type: String, default: '', maxlength: 200 },
  },
  { _id: false },
);

export const ceoFileSchema: Schema<CeoFileStorage> = new Schema<CeoFileStorage>(
  {
    user: owner,
    tenantId: tenant,
    companyId: company,
    name: { type: String, required: true, maxlength: 255 },
    mime: { type: String, default: '', maxlength: 160 },
    size: { type: Number, required: true, min: 0 },
    kind: { type: String, enum: ['sheet', 'pdf', 'image'], required: true },
    readStatus: { type: String, enum: ['read', 'partial', 'unread'], required: true },
    summary: { type: String, default: '', maxlength: 600 },
    numbers: { type: [fileNumberSchema], default: [] },
    note: { type: String, maxlength: 600 },
    storagePath: { type: String, required: true, maxlength: 1024 },
  },
  options,
);
ceoFileSchema.index({ user: 1, companyId: 1, createdAt: -1 });

/** One product/service line read from an uploaded sheet; kept so a reload can rebuild the catalog. */
export interface CeoTabularRowStorage {
  code?: string;
  name: string;
  group: string;
  channel?: string;
  baseVolume: number;
  planVolume: number;
  netPrice: number;
  unitCost: number;
}

export interface CeoDataBatchStorage {
  id: string;
  sourceName: string;
  importedAt: string;
  rowCount: number;
  kind: 'eight_numbers' | 'tabular';
  /** The sheet's lines (tabular batches only), so editing facts after a reload keeps the catalog. */
  tabularRows?: CeoTabularRowStorage[];
}

export interface CeoAopStorage {
  user: Types.ObjectId;
  tenantId?: string;
  companyId: string;
  /** Validated against `aop.Company` Zod schema before every write. */
  model: unknown;
  batches: CeoDataBatchStorage[];
  /** Chat-first intake session (answers, confirmed documents); validated against the Zod schema. */
  intakeV2?: unknown;
  createdAt: Date;
  updatedAt: Date;
}

const dataBatchSchema = new Schema<CeoDataBatchStorage>(
  {
    id: { type: String, required: true, maxlength: 64 },
    sourceName: { type: String, required: true, maxlength: 255 },
    importedAt: { type: String, required: true, maxlength: 40 },
    rowCount: { type: Number, required: true, min: 0 },
    kind: { type: String, enum: ['eight_numbers', 'tabular'], required: true },
    tabularRows: { type: [Schema.Types.Mixed], default: undefined },
  },
  { _id: false },
);

export const ceoAopSchema: Schema<CeoAopStorage> = new Schema<CeoAopStorage>(
  {
    user: owner,
    tenantId: tenant,
    companyId: company,
    model: { type: Schema.Types.Mixed, required: true },
    batches: { type: [dataBatchSchema], default: [] },
    intakeV2: { type: Schema.Types.Mixed },
  },
  options,
);
ceoAopSchema.index({ user: 1, companyId: 1 }, { unique: true });
