import {
  aop,
  foldVietnamese,
  ceoFileSearchText,
  ceoPlanContentSchema,
  ceoWeeklyContentSchema,
  ceoCompanyInputSchema,
} from 'librechat-data-provider';
import type {
  CeoDoc,
  CeoMode,
  CeoFile,
  CeoThread,
  CeoCompany,
  CeoMessage,
  CeoDocKind,
  CeoDocStatus,
  CeoFileNumber,
  CeoPlanDoc,
  CeoPlanContent,
  CeoThreadSummary,
  CeoWeeklyContent,
  CeoDocListParams,
  CeoFileListParams,
} from 'librechat-data-provider';
import type { FilterQuery } from 'mongoose';
import type {
  CeoAopStorage,
  CeoDataBatchStorage,
  CeoDocStorage,
  CeoFileStorage,
  CeoThreadStorage,
  CeoCompanyStorage,
  CeoMessageStorage,
} from '~/schema/ceo';
import { CEO_THREAD_MESSAGE_CAP } from '~/schema/ceo';
import { createCeoModels } from '~/models/ceo';

/** Owner identity plus the company every CEO OS row belongs to. */
export interface CeoScope {
  userId: string;
  companyId: string;
}

export type CeoResult<T, C extends string = string> =
  | { ok: true; value: T }
  | { ok: false; error: { code: C } };

export type CeoCompanyFields = Omit<CeoCompany, 'id' | 'createdAt' | 'updatedAt'>;

interface CeoDocCreateBase {
  title: string;
  mode: CeoMode;
  /** Continue an existing series (new version, older drafts become 'old'); omit to start one. */
  seriesId?: string;
  sourceFileIds?: string[];
  threadId?: string;
  changeNote?: string;
}
export type CeoDocCreate =
  | (CeoDocCreateBase & { kind: 'annual_plan'; content: CeoPlanContent })
  | (CeoDocCreateBase & { kind: 'weekly_tasks'; content: CeoWeeklyContent });

export type CeoDocContent = CeoPlanContent | CeoWeeklyContent;

export interface CeoFileCreate {
  /** Optional pre-generated 24-hex id (the bytes are stored under it before the row exists). */
  id?: string;
  name: string;
  mime: string;
  size: number;
  kind: CeoFile['kind'];
  readStatus: CeoFile['readStatus'];
  summary: string;
  numbers: CeoFileNumber[];
  note?: string;
  storagePath: string;
}

export interface CeoPlanState {
  /** Latest locked plan, else the latest draft, else null. */
  plan: Extract<CeoDoc, { kind: 'annual_plan' }> | null;
  /** Latest draft in the locked plan's series when newer than the locked one. */
  pendingPlan: Extract<CeoDoc, { kind: 'annual_plan' }> | null;
}

export class CeoInvariantError extends Error {
  readonly code = 'CEO_INVALID_CONTENT';
  constructor() {
    super('CEO doc content failed validation');
    this.name = 'CeoInvariantError';
  }
}

export interface CeoMethods {
  listCeoCompanies(userId: string): Promise<CeoCompany[]>;
  createCeoCompany(userId: string, data: CeoCompanyFields): Promise<CeoCompany>;
  getCeoCompany(scope: CeoScope): Promise<CeoCompany | null>;
  updateCeoCompany(scope: CeoScope, patch: Partial<CeoCompanyFields>): Promise<CeoCompany | null>;
  findCeoCompanyByName(userId: string, name: string): Promise<CeoCompany | null>;
  listCeoThreads(scope: CeoScope): Promise<CeoThreadSummary[]>;
  createCeoThread(scope: CeoScope): Promise<CeoThread>;
  getCeoThread(scope: CeoScope, threadId: string): Promise<CeoThread | null>;
  appendCeoMessages(
    scope: CeoScope,
    threadId: string,
    messages: CeoMessage[],
    title?: string,
  ): Promise<CeoThread | null>;
  listCeoDocs(scope: CeoScope, params?: CeoDocListParams): Promise<CeoDoc[]>;
  getCeoDoc(scope: CeoScope, docId: string): Promise<CeoDoc | null>;
  getCeoPlanState(scope: CeoScope): Promise<CeoPlanState>;
  /**
   * Unauthenticated lookup of an annual plan by its id for the shared dossier link.
   * Returns null for an unknown id, a non-plan doc or a missing company; the caller checks the secret.
   */
  getCeoSharedPlanByDocId(
    docId: string,
  ): Promise<{ company: CeoCompany; doc: CeoPlanDoc; files: CeoFile[] } | null>;
  getLatestCeoWeekly(scope: CeoScope): Promise<Extract<CeoDoc, { kind: 'weekly_tasks' }> | null>;
  findCeoWeekly(
    scope: CeoScope,
    planId: string,
    weekOf: string,
  ): Promise<Extract<CeoDoc, { kind: 'weekly_tasks' }> | null>;
  createCeoDoc(scope: CeoScope, input: CeoDocCreate): Promise<CeoDoc>;
  saveCeoDocContent(
    scope: CeoScope,
    docId: string,
    content: CeoDocContent,
    expected: { statuses: CeoDocStatus[]; updatedAt: string },
  ): Promise<CeoResult<CeoDoc, 'CEO_NOT_FOUND' | 'CEO_CONFLICT'>>;
  lockCeoDoc(
    scope: CeoScope,
    docId: string,
    now: Date,
  ): Promise<CeoResult<CeoDoc, 'CEO_NOT_FOUND' | 'CEO_DOC_LOCKED' | 'CEO_DOC_OLD'>>;
  createCeoFile(scope: CeoScope, data: CeoFileCreate): Promise<CeoFile>;
  getCeoFile(scope: CeoScope, fileId: string): Promise<CeoFile | null>;
  getCeoFiles(scope: CeoScope, fileIds: string[]): Promise<CeoFile[]>;
  /** The company's uploaded files, newest first; `q` matches the name without accents or dashes. */
  listCeoFiles(scope: CeoScope, params?: CeoFileListParams): Promise<CeoFile[]>;
  /** Removes every thread, doc and file record of one company (the company itself stays). */
  clearCeoCompanyContent(scope: CeoScope): Promise<CeoClearResult>;
  /** Loads the stored AOP causal graph model and import batches for one company. */
  getCeoAopModel?(scope: CeoScope): Promise<CeoAopBundle | null>;
  /** Validates and upserts the AOP model, import batches and chat intake session for one company. */
  saveCeoAopModel?(scope: CeoScope, data: CeoAopBundle): Promise<CeoAopBundle>;
}

/** What one company keeps for its annual plan; `updatedAt` is set by the store, never by callers. */
export interface CeoAopBundle {
  company: aop.CompanyT;
  batches: CeoDataBatchStorage[];
  intakeV2?: aop.IntakeV2SessionState;
  updatedAt?: string;
}

export interface CeoClearResult {
  threads: number;
  docs: number;
  files: number;
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && OBJECT_ID.test(value);
const iso = (value: Date | string | undefined): string =>
  value instanceof Date ? value.toISOString() : String(value ?? '');
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Folded text the docs search matches against: title, the content a reader would quote, and the
 * names of the files the doc cites (separators as spaces, so `bao-cao.xlsx` matches "bao cao").
 */
export function ceoDocSearchText(
  title: string,
  kind: CeoDocKind,
  content: CeoDocContent,
  fileNames: string[] = [],
): string {
  const parts: string[] = [title, ...fileNames.map((name) => name.replace(/[-_.]+/g, ' '))];
  if (kind === 'annual_plan') {
    const plan = content as CeoPlanContent;
    parts.push(plan.headline, ...plan.notDo);
    for (const fn of plan.functions) {
      parts.push(fn.focus);
      for (const target of fn.targets) {
        parts.push(target.title, target.metric);
      }
    }
  } else {
    for (const item of (content as CeoWeeklyContent).items) {
      parts.push(item.title, item.expectedResult);
    }
  }
  return foldVietnamese(parts.join(' ')).slice(0, 20000);
}

function validateContent(kind: CeoDocKind, content: unknown): CeoDocContent {
  const parsed =
    kind === 'annual_plan'
      ? ceoPlanContentSchema.safeParse(content)
      : ceoWeeklyContentSchema.safeParse(content);
  if (!parsed.success) {
    throw new CeoInvariantError();
  }
  return parsed.data;
}

type Lean<T> = T & { _id: { toString(): string } };

function toCompany(row: Lean<CeoCompanyStorage>): CeoCompany {
  return {
    id: row._id.toString(),
    name: row.name,
    ...(row.website ? { website: row.website } : {}),
    industry: row.industry,
    ...(row.customIndustry ? { customIndustry: row.customIndustry } : {}),
    region: row.region ?? '',
    headcount: row.headcount ?? 0,
    revenueLastYear: row.revenueLastYear ?? 0,
    cashOnHand: row.cashOnHand ?? 0,
    monthlyFixedCost: row.monthlyFixedCost ?? 0,
    description: row.description ?? '',
    roles: (row.roles ?? []).map(({ key, name, headcount, monthlyCost }) => ({
      key,
      name,
      headcount,
      monthlyCost,
    })),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toMessage(row: CeoMessageStorage): CeoMessage {
  return {
    id: row.id,
    role: row.role,
    text: row.text,
    fileIds: [...(row.fileIds ?? [])],
    ...(row.skillMode ? { skillMode: row.skillMode } : {}),
    ...(row.docId ? { docId: row.docId } : {}),
    ...(row.docAction ? { docAction: row.docAction } : {}),
    ...(row.quickReplies?.length ? { quickReplies: [...row.quickReplies] } : {}),
    ...(row.insight ? { insight: row.insight } : {}),
    createdAt: iso(row.createdAt),
  };
}

function toThread(row: Lean<CeoThreadStorage>): CeoThread {
  return {
    id: row._id.toString(),
    companyId: row.companyId,
    title: row.title ?? '',
    messages: (row.messages ?? []).map(toMessage),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toDoc(row: Lean<CeoDocStorage>): CeoDoc {
  const base = {
    id: row._id.toString(),
    companyId: row.companyId,
    title: row.title,
    status: row.status,
    version: row.version,
    seriesId: row.seriesId,
    sourceFileIds: [...(row.sourceFileIds ?? [])],
    ...(row.threadId ? { threadId: row.threadId } : {}),
    ...(row.changeNote ? { changeNote: row.changeNote } : {}),
    mode: row.mode,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    ...(row.lockedAt ? { lockedAt: iso(row.lockedAt) } : {}),
  };
  // Content passed the shared Zod schema on every write; this codec is the read boundary.
  return row.kind === 'annual_plan'
    ? { ...base, kind: 'annual_plan', content: row.content as CeoPlanContent }
    : { ...base, kind: 'weekly_tasks', content: row.content as CeoWeeklyContent };
}

/** Caps what one sheet may keep: past it the lines are dropped whole, never cut short. */
const CEO_TABULAR_ROWS_CAP = 5000;

function toBatch(b: CeoDataBatchStorage): CeoDataBatchStorage {
  const rows = Array.isArray(b.tabularRows) ? b.tabularRows : [];
  return {
    id: String(b.id).slice(0, 64),
    sourceName: String(b.sourceName).slice(0, 255),
    importedAt: String(b.importedAt).slice(0, 40),
    rowCount: Math.max(0, Math.round(Number(b.rowCount) || 0)),
    kind: b.kind === 'tabular' ? 'tabular' : 'eight_numbers',
    ...(b.kind === 'tabular' && rows.length > 0 && rows.length <= CEO_TABULAR_ROWS_CAP
      ? { tabularRows: rows }
      : {}),
  };
}

function toFile(row: Lean<CeoFileStorage>): CeoFile {
  return {
    id: row._id.toString(),
    companyId: row.companyId,
    name: row.name,
    mime: row.mime ?? '',
    size: row.size,
    kind: row.kind,
    readStatus: row.readStatus,
    summary: row.summary ?? '',
    numbers: (row.numbers ?? []).map(({ label, value, unit, where }) => ({
      label,
      value,
      unit: unit ?? '',
      where: where ?? '',
    })),
    ...(row.note ? { note: row.note } : {}),
    uploadedAt: iso(row.createdAt),
  };
}

const companyFields = ceoCompanyInputSchema.omit({ idempotencyKey: true }).partial();

export function createCeoMethods(mongoose: typeof import('mongoose')): CeoMethods {
  const { CeoCompany, CeoThread, CeoDoc, CeoFile, CeoAop } = createCeoModels(mongoose);
  const userOf = (userId: string) => new mongoose.Types.ObjectId(userId);
  const scoped = (scope: CeoScope) => ({ user: userOf(scope.userId), companyId: scope.companyId });
  const validScope = (scope: CeoScope) => isId(scope.userId) && isId(scope.companyId);

  async function getCeoCompany(scope: CeoScope): Promise<CeoCompany | null> {
    if (!validScope(scope)) {
      return null;
    }
    const row = await CeoCompany.findOne({
      _id: scope.companyId,
      user: userOf(scope.userId),
    }).lean<Lean<CeoCompanyStorage>>();
    return row ? toCompany(row) : null;
  }

  async function getCeoDoc(scope: CeoScope, docId: string): Promise<CeoDoc | null> {
    if (!validScope(scope) || !isId(docId)) {
      return null;
    }
    const row = await CeoDoc.findOne({ _id: docId, ...scoped(scope) }).lean<Lean<CeoDocStorage>>();
    return row ? toDoc(row) : null;
  }

  async function sourceFileNames(scope: CeoScope, fileIds: string[]): Promise<string[]> {
    const ids = fileIds.filter(isId);
    if (!validScope(scope) || ids.length === 0) {
      return [];
    }
    const rows = await CeoFile.find({ _id: { $in: ids }, ...scoped(scope) })
      .select({ name: 1 })
      .lean<Pick<CeoFileStorage, 'name'>[]>();
    return rows.map((row) => row.name);
  }

  return {
    async clearCeoCompanyContent(scope) {
      if (!validScope(scope)) {
        return { threads: 0, docs: 0, files: 0 };
      }
      const filter = scoped(scope);
      const [threads, docs, files] = await Promise.all([
        CeoThread.deleteMany(filter),
        CeoDoc.deleteMany(filter),
        CeoFile.deleteMany(filter),
        CeoAop.deleteMany(filter),
      ]);
      return {
        threads: threads.deletedCount,
        docs: docs.deletedCount,
        files: files.deletedCount,
      };
    },

    async listCeoCompanies(userId) {
      if (!isId(userId)) {
        return [];
      }
      const rows = await CeoCompany.find({ user: userOf(userId) })
        .sort({ createdAt: 1 })
        .limit(50)
        .lean<Lean<CeoCompanyStorage>[]>();
      return rows.map(toCompany);
    },

    async createCeoCompany(userId, data) {
      const { idempotencyKey, ...fields } = ceoCompanyInputSchema.parse(data);
      if (idempotencyKey) {
        try {
          const row = await CeoCompany.findOneAndUpdate(
            { user: userOf(userId), idempotencyKey },
            { $setOnInsert: { ...fields, idempotencyKey, user: userOf(userId) } },
            { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
          ).lean<Lean<CeoCompanyStorage>>();
          if (row) {
            return toCompany(row);
          }
        } catch (err) {
          if ((err as { code?: number } | null)?.code === 11000) {
            const existing = await CeoCompany.findOne({
              user: userOf(userId),
              idempotencyKey,
            }).lean<Lean<CeoCompanyStorage>>();
            if (existing) {
              return toCompany(existing);
            }
          }
          throw err;
        }
      }
      const created = await CeoCompany.create({ ...fields, user: userOf(userId) });
      return toCompany(created.toObject() as Lean<CeoCompanyStorage>);
    },

    getCeoCompany,

    async updateCeoCompany(scope, patch) {
      if (!validScope(scope)) {
        return null;
      }
      const parsed = companyFields.parse(patch);
      const row = await CeoCompany.findOneAndUpdate(
        { _id: scope.companyId, user: userOf(scope.userId) },
        { $set: parsed },
        { new: true, runValidators: true },
      ).lean<Lean<CeoCompanyStorage>>();
      return row ? toCompany(row) : null;
    },

    async findCeoCompanyByName(userId, name) {
      if (!isId(userId)) {
        return null;
      }
      const row = await CeoCompany.findOne({ user: userOf(userId), name }).lean<
        Lean<CeoCompanyStorage>
      >();
      return row ? toCompany(row) : null;
    },

    async listCeoThreads(scope) {
      if (!validScope(scope)) {
        return [];
      }
      const rows = await CeoThread.find(scoped(scope))
        .select({ messages: 0 })
        .sort({ updatedAt: -1, _id: -1 })
        .limit(100)
        .lean<Lean<CeoThreadStorage>[]>();
      return rows.map((row) => ({
        id: row._id.toString(),
        companyId: row.companyId,
        title: row.title ?? '',
        lastText: row.lastText ?? '',
        createdAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt),
      }));
    },

    async createCeoThread(scope) {
      const created = await CeoThread.create({
        ...scoped(scope),
        title: '',
        lastText: '',
        messages: [],
      });
      return toThread(created.toObject() as Lean<CeoThreadStorage>);
    },

    async getCeoThread(scope, threadId) {
      if (!validScope(scope) || !isId(threadId)) {
        return null;
      }
      const row = await CeoThread.findOne({ _id: threadId, ...scoped(scope) }).lean<
        Lean<CeoThreadStorage>
      >();
      return row ? toThread(row) : null;
    },

    async appendCeoMessages(scope, threadId, messages, title) {
      if (!validScope(scope) || !isId(threadId) || messages.length === 0) {
        return null;
      }
      const last = messages[messages.length - 1];
      const row = await CeoThread.findOneAndUpdate(
        { _id: threadId, ...scoped(scope) },
        {
          $push: {
            messages: {
              $each: messages.map((message) => ({
                ...message,
                createdAt: new Date(message.createdAt),
              })),
              $slice: -CEO_THREAD_MESSAGE_CAP,
            },
          },
          $set: { lastText: last.text.slice(0, 400), ...(title ? { title } : {}) },
        },
        { new: true, runValidators: true },
      ).lean<Lean<CeoThreadStorage>>();
      return row ? toThread(row) : null;
    },

    async listCeoDocs(scope, params = {}) {
      if (!validScope(scope)) {
        return [];
      }
      const filter: FilterQuery<CeoDocStorage> = scoped(scope);
      if (params.kind) {
        filter.kind = params.kind;
      }
      if (params.status) {
        filter.status = params.status;
      }
      if (params.weekOf) {
        filter.weekOf = params.weekOf;
      }
      const q = params.q ? foldVietnamese(params.q) : '';
      if (q) {
        filter.searchText = { $regex: escapeRegex(q) };
      }
      const rows = await CeoDoc.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(200)
        .lean<Lean<CeoDocStorage>[]>();
      return rows.map(toDoc);
    },

    getCeoDoc,

    async getCeoSharedPlanByDocId(docId) {
      if (!isId(docId)) {
        return null;
      }
      const row = await CeoDoc.findOne({ _id: docId, kind: 'annual_plan' }).lean<
        Lean<CeoDocStorage>
      >();
      if (!row || !isId(row.companyId)) {
        return null;
      }
      const doc = toDoc(row);
      if (doc.kind !== 'annual_plan') {
        return null;
      }
      const companyRow = await CeoCompany.findOne({ _id: row.companyId, user: row.user }).lean<
        Lean<CeoCompanyStorage>
      >();
      if (!companyRow) {
        return null;
      }
      const fileRows = await CeoFile.find({ companyId: row.companyId, user: row.user })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean<Lean<CeoFileStorage>[]>();
      return { company: toCompany(companyRow), doc, files: fileRows.map(toFile) };
    },

    async getCeoPlanState(scope) {
      if (!validScope(scope)) {
        return { plan: null, pendingPlan: null };
      }
      const base = { ...scoped(scope), kind: 'annual_plan' };
      const [locked, drafts] = await Promise.all([
        CeoDoc.findOne({ ...base, status: 'locked' })
          .sort({ lockedAt: -1, createdAt: -1 })
          .lean<Lean<CeoDocStorage>>(),
        CeoDoc.find({ ...base, status: 'draft' })
          .sort({ createdAt: -1, _id: -1 })
          .limit(20)
          .lean<Lean<CeoDocStorage>[]>(),
      ]);
      type PlanDoc = CeoPlanState['plan'];
      if (!locked) {
        return { plan: drafts[0] ? (toDoc(drafts[0]) as PlanDoc) : null, pendingPlan: null };
      }
      const pending = drafts.find(
        (draft) =>
          draft.seriesId === locked.seriesId &&
          new Date(draft.createdAt).valueOf() >= new Date(locked.createdAt).valueOf(),
      );
      return {
        plan: toDoc(locked) as PlanDoc,
        pendingPlan: pending ? (toDoc(pending) as PlanDoc) : null,
      };
    },

    async getLatestCeoWeekly(scope) {
      if (!validScope(scope)) {
        return null;
      }
      const row = await CeoDoc.findOne({
        ...scoped(scope),
        kind: 'weekly_tasks',
        status: { $ne: 'old' },
      })
        .sort({ createdAt: -1, _id: -1 })
        .lean<Lean<CeoDocStorage>>();
      return row ? (toDoc(row) as Extract<CeoDoc, { kind: 'weekly_tasks' }>) : null;
    },

    async findCeoWeekly(scope, planId, weekOf) {
      if (!validScope(scope)) {
        return null;
      }
      const row = await CeoDoc.findOne({
        ...scoped(scope),
        kind: 'weekly_tasks',
        planId,
        weekOf,
        status: { $ne: 'old' },
      })
        .sort({ createdAt: -1 })
        .lean<Lean<CeoDocStorage>>();
      return row ? (toDoc(row) as Extract<CeoDoc, { kind: 'weekly_tasks' }>) : null;
    },

    async createCeoDoc(scope, input) {
      const content = validateContent(input.kind, input.content);
      const fileNames = sourceFileNames(scope, input.sourceFileIds ?? []);
      const id = new mongoose.Types.ObjectId();
      let version = 1;
      if (input.seriesId) {
        const latest = await CeoDoc.findOne({ ...scoped(scope), seriesId: input.seriesId })
          .sort({ version: -1 })
          .select({ version: 1 })
          .lean<Lean<CeoDocStorage>>();
        version = (latest?.version ?? 0) + 1;
      }
      const seriesId = input.seriesId ?? id.toString();
      const weekly =
        input.kind === 'weekly_tasks'
          ? { planId: input.content.planId, weekOf: input.content.weekOf }
          : {};
      const created = await CeoDoc.create({
        _id: id,
        ...scoped(scope),
        kind: input.kind,
        title: input.title,
        status: 'draft',
        version,
        seriesId,
        ...weekly,
        content,
        searchText: ceoDocSearchText(input.title, input.kind, content, await fileNames),
        sourceFileIds: input.sourceFileIds ?? [],
        ...(input.threadId ? { threadId: input.threadId } : {}),
        ...(input.changeNote ? { changeNote: input.changeNote } : {}),
        mode: input.mode,
      });
      if (input.seriesId) {
        await CeoDoc.updateMany(
          { ...scoped(scope), seriesId, status: 'draft', _id: { $ne: id } },
          { $set: { status: 'old' } },
        );
      }
      return toDoc(created.toObject() as Lean<CeoDocStorage>);
    },

    async saveCeoDocContent(scope, docId, content, expected) {
      const current = await getCeoDoc(scope, docId);
      if (!current) {
        return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
      }
      const valid = validateContent(current.kind, content);
      const fileNames = await sourceFileNames(scope, current.sourceFileIds);
      const row = await CeoDoc.findOneAndUpdate(
        {
          _id: docId,
          ...scoped(scope),
          status: { $in: expected.statuses },
          updatedAt: new Date(expected.updatedAt),
        },
        {
          $set: {
            content: valid,
            searchText: ceoDocSearchText(current.title, current.kind, valid, fileNames),
          },
        },
        { new: true },
      ).lean<Lean<CeoDocStorage>>();
      return row ? { ok: true, value: toDoc(row) } : { ok: false, error: { code: 'CEO_CONFLICT' } };
    },

    async lockCeoDoc(scope, docId, now) {
      if (!validScope(scope) || !isId(docId)) {
        return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
      }
      const row = await CeoDoc.findOneAndUpdate(
        { _id: docId, ...scoped(scope), status: 'draft' },
        { $set: { status: 'locked', lockedAt: now } },
        { new: true },
      ).lean<Lean<CeoDocStorage>>();
      if (!row) {
        const current = await getCeoDoc(scope, docId);
        if (!current) {
          return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
        }
        return {
          ok: false,
          error: { code: current.status === 'locked' ? 'CEO_DOC_LOCKED' : 'CEO_DOC_OLD' },
        };
      }
      await CeoDoc.updateMany(
        {
          ...scoped(scope),
          seriesId: row.seriesId,
          _id: { $ne: row._id },
          status: { $in: ['draft', 'locked'] },
        },
        { $set: { status: 'old' } },
      );
      return { ok: true, value: toDoc(row) };
    },

    async createCeoFile(scope, data) {
      const { id, ...fields } = data;
      const created = await CeoFile.create({
        ...(id && isId(id) ? { _id: id } : {}),
        ...scoped(scope),
        ...fields,
      });
      return toFile(created.toObject() as Lean<CeoFileStorage>);
    },

    async getCeoFile(scope, fileId) {
      if (!validScope(scope) || !isId(fileId)) {
        return null;
      }
      const row = await CeoFile.findOne({ _id: fileId, ...scoped(scope) }).lean<
        Lean<CeoFileStorage>
      >();
      return row ? toFile(row) : null;
    },

    async getCeoFiles(scope, fileIds) {
      const ids = fileIds.filter(isId);
      if (!validScope(scope) || ids.length === 0) {
        return [];
      }
      const rows = await CeoFile.find({ _id: { $in: ids }, ...scoped(scope) }).lean<
        Lean<CeoFileStorage>[]
      >();
      const byId = new Map(rows.map((row) => [row._id.toString(), toFile(row)]));
      return ids.flatMap((id) => (byId.has(id) ? [byId.get(id) as CeoFile] : []));
    },

    async listCeoFiles(scope, params = {}) {
      if (!validScope(scope)) {
        return [];
      }
      const rows = await CeoFile.find(scoped(scope))
        .sort({ createdAt: -1, _id: -1 })
        .limit(200)
        .lean<Lean<CeoFileStorage>[]>();
      const q = params.q ? ceoFileSearchText(params.q) : '';
      const files = rows.map(toFile);
      return q ? files.filter((file) => ceoFileSearchText(file.name).includes(q)) : files;
    },

    async getCeoAopModel(scope) {
      if (!validScope(scope)) {
        return null;
      }
      const row = await CeoAop.findOne(scoped(scope)).lean<Lean<CeoAopStorage>>();
      if (!row) {
        return null;
      }
      const checked = aop.Company.safeParse(row.model);
      if (!checked.success) {
        return null;
      }
      const intake = aop.IntakeV2SessionSchema.safeParse(row.intakeV2);
      return {
        company: checked.data,
        batches: (row.batches ?? []).map(toBatch),
        ...(intake.success ? { intakeV2: intake.data } : {}),
        updatedAt: new Date(row.updatedAt).toISOString(),
      };
    },

    async saveCeoAopModel(scope, data) {
      const validCompany = aop.Company.parse(data.company);
      const validIntake =
        data.intakeV2 === undefined ? undefined : aop.IntakeV2SessionSchema.parse(data.intakeV2);
      const cleanBatches = (data.batches ?? []).map(toBatch);
      const saved = await CeoAop.findOneAndUpdate(
        scoped(scope),
        {
          $set: {
            model: validCompany,
            batches: cleanBatches,
            ...(validIntake ? { intakeV2: validIntake } : {}),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean<Lean<CeoAopStorage>>();
      return {
        company: validCompany,
        batches: cleanBatches,
        ...(validIntake ? { intakeV2: validIntake } : {}),
        ...(saved?.updatedAt ? { updatedAt: new Date(saved.updatedAt).toISOString() } : {}),
      };
    },
  };
}
