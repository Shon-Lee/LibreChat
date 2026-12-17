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
  CeoFile,
  CeoThread,
  CeoCompany,
  CeoMessage,
  CeoDocKind,
  CeoPlanContent,
  CeoThreadSummary,
  CeoWeeklyContent,
} from 'librechat-data-provider';
import type {
  CeoMethods,
  CeoScope,
  CeoAopBundle,
  CeoDocContent,
  CeoCompanyFields,
} from '../vendor/db-types';
import { CeoInvariantError } from '../vendor/db-types';
import { isId, newId } from './ids';

/** Same cap as the Mongo schema (`CEO_THREAD_MESSAGE_CAP`). */
const THREAD_MESSAGE_CAP = 400;

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0) || 0);
const json = <T>(v: unknown, fallback: T): T => {
  try {
    return typeof v === 'string' ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Folded text the docs search matches against (mirrors data-schemas `ceoDocSearchText`). */
export function docSearchText(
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
      for (const target of fn.targets) parts.push(target.title, target.metric);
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
  if (!parsed.success) throw new CeoInvariantError();
  return parsed.data;
}

const toCompany = (r: Row): CeoCompany => ({
  id: str(r.id),
  name: str(r.name),
  ...(r.website ? { website: str(r.website) } : {}),
  industry: str(r.industry) as CeoCompany['industry'],
  ...(r.custom_industry ? { customIndustry: str(r.custom_industry) } : {}),
  region: str(r.region),
  headcount: num(r.headcount),
  revenueLastYear: num(r.revenue_last_year),
  cashOnHand: num(r.cash_on_hand),
  monthlyFixedCost: num(r.monthly_fixed_cost),
  description: str(r.description),
  roles: json<CeoCompany['roles']>(r.roles_json, []).map(
    ({ key, name, headcount, monthlyCost }) => ({ key, name, headcount, monthlyCost }),
  ),
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
});

const toMessage = (r: Row): CeoMessage => {
  const quick = json<string[]>(r.quick_replies_json, []);
  const insight = json<CeoMessage['insight'] | null>(r.insight_json, null);
  return {
    id: str(r.id),
    role: str(r.role) as CeoMessage['role'],
    text: str(r.text),
    fileIds: json<string[]>(r.file_ids_json, []),
    ...(r.skill_mode ? { skillMode: str(r.skill_mode) as CeoMessage['skillMode'] } : {}),
    ...(r.doc_id ? { docId: str(r.doc_id) } : {}),
    ...(r.doc_action ? { docAction: str(r.doc_action) as CeoMessage['docAction'] } : {}),
    ...(quick.length ? { quickReplies: quick } : {}),
    ...(insight ? { insight } : {}),
    createdAt: str(r.created_at),
  };
};

function toDoc(r: Row): CeoDoc {
  const base = {
    id: str(r.id),
    companyId: str(r.company_id),
    title: str(r.title),
    status: str(r.status) as CeoDoc['status'],
    version: num(r.version),
    seriesId: str(r.series_id),
    sourceFileIds: json<string[]>(r.source_file_ids_json, []),
    ...(r.thread_id ? { threadId: str(r.thread_id) } : {}),
    ...(r.change_note ? { changeNote: str(r.change_note) } : {}),
    mode: str(r.mode) as CeoDoc['mode'],
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
    ...(r.locked_at ? { lockedAt: str(r.locked_at) } : {}),
  };
  const content = json<unknown>(r.content_json, {});
  return str(r.kind) === 'annual_plan'
    ? { ...base, kind: 'annual_plan', content: content as CeoPlanContent }
    : { ...base, kind: 'weekly_tasks', content: content as CeoWeeklyContent };
}

const toFile = (r: Row): CeoFile => ({
  id: str(r.id),
  companyId: str(r.company_id),
  name: str(r.name),
  mime: str(r.mime),
  size: num(r.size),
  kind: str(r.kind) as CeoFile['kind'],
  readStatus: str(r.read_status) as CeoFile['readStatus'],
  summary: str(r.summary),
  numbers: json<CeoFile['numbers']>(r.numbers_json, []).map(({ label, value, unit, where }) => ({
    label,
    value,
    unit: unit ?? '',
    where: where ?? '',
  })),
  ...(r.note ? { note: str(r.note) } : {}),
  uploadedAt: str(r.created_at),
});

const companyPatchSchema = ceoCompanyInputSchema.partial();
const COMPANY_COLUMNS: Record<string, string> = {
  name: 'name',
  website: 'website',
  industry: 'industry',
  customIndustry: 'custom_industry',
  region: 'region',
  headcount: 'headcount',
  revenueLastYear: 'revenue_last_year',
  cashOnHand: 'cash_on_hand',
  monthlyFixedCost: 'monthly_fixed_cost',
  description: 'description',
  roles: 'roles_json',
};

/** Same shape rules as the Mongo store; sheet lines past the cap are dropped whole, never cut short. */
const TABULAR_ROWS_CAP = 5000;
function cleanBatch(b: CeoAopBundle['batches'][number]): CeoAopBundle['batches'][number] {
  const rows = Array.isArray(b.tabularRows) ? b.tabularRows : [];
  return {
    id: String(b.id).slice(0, 64),
    sourceName: String(b.sourceName).slice(0, 255),
    importedAt: String(b.importedAt).slice(0, 40),
    rowCount: Math.max(0, Math.round(Number(b.rowCount) || 0)),
    kind: b.kind === 'tabular' ? 'tabular' : 'eight_numbers',
    ...(b.kind === 'tabular' && rows.length > 0 && rows.length <= TABULAR_ROWS_CAP
      ? { tabularRows: rows }
      : {}),
  };
}

export interface D1CeoDb extends CeoMethods {
  /** Drops every knowledge chunk of a company (used with `clearCeoCompanyContent`). */
  clearKnowledge(scope: CeoScope): Promise<number>;
}

/** CeoMethods on Cloudflare D1: parameterized statements only, ISO timestamps, Web Crypto ids. */
export function createD1CeoDb(db: D1Database, now: () => Date = () => new Date()): D1CeoDb {
  const valid = (scope: CeoScope) => isId(scope.userId) && isId(scope.companyId);
  const stamp = () => now().toISOString();

  async function all(sql: string, ...binds: unknown[]): Promise<Row[]> {
    const result = await db
      .prepare(sql)
      .bind(...binds)
      .all<Row>();
    return result.results;
  }
  async function first(sql: string, ...binds: unknown[]): Promise<Row | null> {
    return db
      .prepare(sql)
      .bind(...binds)
      .first<Row>();
  }
  const run = (sql: string, ...binds: unknown[]) =>
    db
      .prepare(sql)
      .bind(...binds)
      .run();

  async function getCeoCompany(scope: CeoScope): Promise<CeoCompany | null> {
    if (!valid(scope)) return null;
    const row = await first(
      'SELECT * FROM companies WHERE id = ? AND user_id = ?',
      scope.companyId,
      scope.userId,
    );
    return row ? toCompany(row) : null;
  }

  async function getCeoDoc(scope: CeoScope, docId: string): Promise<CeoDoc | null> {
    if (!valid(scope) || !isId(docId)) return null;
    const row = await first(
      'SELECT * FROM docs WHERE id = ? AND user_id = ? AND company_id = ?',
      docId,
      scope.userId,
      scope.companyId,
    );
    return row ? toDoc(row) : null;
  }

  async function getThread(scope: CeoScope, threadId: string): Promise<CeoThread | null> {
    if (!valid(scope) || !isId(threadId)) return null;
    const row = await first(
      'SELECT * FROM threads WHERE id = ? AND user_id = ? AND company_id = ?',
      threadId,
      scope.userId,
      scope.companyId,
    );
    if (!row) return null;
    const messages = await all(
      'SELECT * FROM (SELECT * FROM messages WHERE thread_id = ? ORDER BY seq DESC LIMIT ?) ORDER BY seq ASC',
      threadId,
      THREAD_MESSAGE_CAP,
    );
    return {
      id: str(row.id),
      companyId: str(row.company_id),
      title: str(row.title),
      messages: messages.map(toMessage),
      createdAt: str(row.created_at),
      updatedAt: str(row.updated_at),
    };
  }

  async function sourceFileNames(scope: CeoScope, fileIds: string[]): Promise<string[]> {
    const ids = fileIds.filter(isId);
    if (!valid(scope) || ids.length === 0) return [];
    const marks = ids.map(() => '?').join(',');
    const rows = await all(
      `SELECT name FROM files WHERE id IN (${marks}) AND user_id = ? AND company_id = ?`,
      ...ids,
      scope.userId,
      scope.companyId,
    );
    return rows.map((r) => str(r.name));
  }

  const methods: D1CeoDb = {
    async clearCeoCompanyContent(scope) {
      if (!valid(scope)) return { threads: 0, docs: 0, files: 0 };
      const [, , threads, docs, files] = await db.batch([
        db
          .prepare('DELETE FROM messages WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
        db
          .prepare('DELETE FROM knowledge_chunks WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
        db
          .prepare('DELETE FROM threads WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
        db
          .prepare('DELETE FROM docs WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
        db
          .prepare('DELETE FROM files WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
        db
          .prepare('DELETE FROM aop_models WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
        db
          .prepare('DELETE FROM research_jobs WHERE user_id = ? AND company_id = ?')
          .bind(scope.userId, scope.companyId),
      ]);
      return {
        threads: threads.meta.changes,
        docs: docs.meta.changes,
        files: files.meta.changes,
      };
    },

    async getCeoAopModel(scope) {
      if (!valid(scope)) return null;
      const row = await first(
        'SELECT * FROM aop_models WHERE user_id = ? AND company_id = ?',
        scope.userId,
        scope.companyId,
      );
      if (!row) return null;
      const company = aop.Company.safeParse(json<unknown>(row.company_json, null));
      if (!company.success) return null;
      const intake = aop.IntakeV2SessionSchema.safeParse(json<unknown>(row.intake_json, null));
      return {
        company: company.data,
        batches: json<CeoAopBundle['batches']>(row.batches_json, []),
        ...(intake.success ? { intakeV2: intake.data } : {}),
        updatedAt: str(row.updated_at),
      };
    },

    async saveCeoAopModel(scope, data) {
      if (!valid(scope)) throw new CeoInvariantError();
      const company = aop.Company.parse(data.company);
      const intake =
        data.intakeV2 === undefined ? null : aop.IntakeV2SessionSchema.parse(data.intakeV2);
      const batches = (data.batches ?? []).map(cleanBatch);
      const at = stamp();
      await run(
        `INSERT INTO aop_models (user_id, company_id, company_json, batches_json, intake_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, company_id) DO UPDATE SET
           company_json = excluded.company_json,
           batches_json = excluded.batches_json,
           intake_json = COALESCE(excluded.intake_json, aop_models.intake_json),
           updated_at = excluded.updated_at`,
        scope.userId,
        scope.companyId,
        JSON.stringify(company),
        JSON.stringify(batches),
        intake ? JSON.stringify(intake) : null,
        at,
        at,
      );
      const saved = await methods.getCeoAopModel?.(scope);
      if (!saved) throw new CeoInvariantError();
      return saved;
    },

    async clearKnowledge(scope) {
      if (!valid(scope)) return 0;
      const result = await run(
        'DELETE FROM knowledge_chunks WHERE user_id = ? AND company_id = ?',
        scope.userId,
        scope.companyId,
      );
      return result.meta.changes;
    },

    async listCeoCompanies(userId) {
      if (!isId(userId)) return [];
      const rows = await all(
        'SELECT * FROM companies WHERE user_id = ? ORDER BY created_at ASC, rowid ASC LIMIT 50',
        userId,
      );
      return rows.map(toCompany);
    },

    async createCeoCompany(userId, data: CeoCompanyFields) {
      const parsed = ceoCompanyInputSchema.parse(data);
      const id = newId(now());
      const at = stamp();
      await run(
        `INSERT INTO companies (id, user_id, name, website, industry, custom_industry, region, headcount,
           revenue_last_year, cash_on_hand, monthly_fixed_cost, description, roles_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        userId,
        parsed.name,
        parsed.website ?? '',
        parsed.industry,
        parsed.customIndustry ?? null,
        parsed.region ?? '',
        parsed.headcount ?? 0,
        parsed.revenueLastYear ?? 0,
        parsed.cashOnHand ?? 0,
        parsed.monthlyFixedCost ?? 0,
        parsed.description ?? '',
        JSON.stringify(parsed.roles ?? []),
        at,
        at,
      );
      const created = await getCeoCompany({ userId, companyId: id });
      if (!created) throw new Error('CEO_D1_INSERT_LOST');
      return created;
    },

    getCeoCompany,

    async updateCeoCompany(scope, patch) {
      if (!valid(scope)) return null;
      const parsed = companyPatchSchema.parse(patch) as Record<string, unknown>;
      const sets: string[] = [];
      const binds: unknown[] = [];
      for (const [key, value] of Object.entries(parsed)) {
        if (value === undefined) continue;
        const column = COMPANY_COLUMNS[key];
        if (!column) continue;
        sets.push(`${column} = ?`);
        binds.push(key === 'roles' ? JSON.stringify(value) : value);
      }
      sets.push('updated_at = ?');
      binds.push(stamp());
      const result = await run(
        `UPDATE companies SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`,
        ...binds,
        scope.companyId,
        scope.userId,
      );
      if (result.meta.changes === 0) return null;
      return getCeoCompany(scope);
    },

    async findCeoCompanyByName(userId, name) {
      if (!isId(userId)) return null;
      const row = await first(
        'SELECT * FROM companies WHERE user_id = ? AND name = ? ORDER BY created_at ASC LIMIT 1',
        userId,
        name,
      );
      return row ? toCompany(row) : null;
    },

    async listCeoThreads(scope): Promise<CeoThreadSummary[]> {
      if (!valid(scope)) return [];
      const rows = await all(
        'SELECT * FROM threads WHERE user_id = ? AND company_id = ? ORDER BY updated_at DESC, rowid DESC LIMIT 100',
        scope.userId,
        scope.companyId,
      );
      return rows.map((r) => ({
        id: str(r.id),
        companyId: str(r.company_id),
        title: str(r.title),
        lastText: str(r.last_text),
        createdAt: str(r.created_at),
        updatedAt: str(r.updated_at),
      }));
    },

    async createCeoThread(scope) {
      const id = newId(now());
      const at = stamp();
      await run(
        'INSERT INTO threads (id, user_id, company_id, title, last_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id,
        scope.userId,
        scope.companyId,
        '',
        '',
        at,
        at,
      );
      const thread = await getThread(scope, id);
      if (!thread) throw new Error('CEO_D1_INSERT_LOST');
      return thread;
    },

    getCeoThread: getThread,

    async appendCeoMessages(scope, threadId, messages, title) {
      if (!valid(scope) || !isId(threadId) || messages.length === 0) return null;
      const existing = await first(
        'SELECT id FROM threads WHERE id = ? AND user_id = ? AND company_id = ?',
        threadId,
        scope.userId,
        scope.companyId,
      );
      if (!existing) return null;
      const last = messages[messages.length - 1];
      const statements = messages.map((m) =>
        db
          .prepare(
            `INSERT INTO messages (id, thread_id, user_id, company_id, role, text, file_ids_json, skill_mode,
               doc_id, doc_action, quick_replies_json, insight_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            m.id,
            threadId,
            scope.userId,
            scope.companyId,
            m.role,
            m.text,
            JSON.stringify(m.fileIds ?? []),
            m.skillMode ?? null,
            m.docId ?? null,
            m.docAction ?? null,
            m.quickReplies?.length ? JSON.stringify(m.quickReplies) : null,
            m.insight ? JSON.stringify(m.insight) : null,
            m.createdAt,
          ),
      );
      statements.push(
        db
          .prepare(
            'DELETE FROM messages WHERE thread_id = ? AND seq NOT IN (SELECT seq FROM messages WHERE thread_id = ? ORDER BY seq DESC LIMIT ?)',
          )
          .bind(threadId, threadId, THREAD_MESSAGE_CAP),
        title
          ? db
              .prepare('UPDATE threads SET last_text = ?, title = ?, updated_at = ? WHERE id = ?')
              .bind(last.text.slice(0, 400), title, stamp(), threadId)
          : db
              .prepare('UPDATE threads SET last_text = ?, updated_at = ? WHERE id = ?')
              .bind(last.text.slice(0, 400), stamp(), threadId),
      );
      await db.batch(statements);
      return getThread(scope, threadId);
    },

    async listCeoDocs(scope, params = {}) {
      if (!valid(scope)) return [];
      const where = ['user_id = ?', 'company_id = ?'];
      const binds: unknown[] = [scope.userId, scope.companyId];
      if (params.kind) {
        where.push('kind = ?');
        binds.push(params.kind);
      }
      if (params.status) {
        where.push('status = ?');
        binds.push(params.status);
      }
      if (params.weekOf) {
        where.push('week_of = ?');
        binds.push(params.weekOf);
      }
      const q = params.q ? foldVietnamese(params.q) : '';
      if (q) {
        where.push("search_text LIKE ? ESCAPE '\\'");
        binds.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
      }
      const rows = await all(
        `SELECT * FROM docs WHERE ${where.join(' AND ')} ORDER BY created_at DESC, rowid DESC LIMIT 200`,
        ...binds,
      );
      return rows.map(toDoc);
    },

    getCeoDoc,

    async getCeoPlanState(scope) {
      if (!valid(scope)) return { plan: null, pendingPlan: null };
      const [lockedRows, drafts] = await Promise.all([
        all(
          `SELECT * FROM docs WHERE user_id = ? AND company_id = ? AND kind = 'annual_plan' AND status = 'locked'
             ORDER BY locked_at DESC, created_at DESC LIMIT 1`,
          scope.userId,
          scope.companyId,
        ),
        all(
          `SELECT * FROM docs WHERE user_id = ? AND company_id = ? AND kind = 'annual_plan' AND status = 'draft'
             ORDER BY created_at DESC, rowid DESC LIMIT 20`,
          scope.userId,
          scope.companyId,
        ),
      ]);
      type PlanDoc = Awaited<ReturnType<CeoMethods['getCeoPlanState']>>['plan'];
      const locked = lockedRows[0];
      if (!locked) {
        return { plan: drafts[0] ? (toDoc(drafts[0]) as PlanDoc) : null, pendingPlan: null };
      }
      const pending = drafts.find(
        (d) =>
          str(d.series_id) === str(locked.series_id) &&
          new Date(str(d.created_at)).valueOf() >= new Date(str(locked.created_at)).valueOf(),
      );
      return {
        plan: toDoc(locked) as PlanDoc,
        pendingPlan: pending ? (toDoc(pending) as PlanDoc) : null,
      };
    },

    async getLatestCeoWeekly(scope) {
      if (!valid(scope)) return null;
      const row = await first(
        `SELECT * FROM docs WHERE user_id = ? AND company_id = ? AND kind = 'weekly_tasks' AND status != 'old'
           ORDER BY created_at DESC, rowid DESC LIMIT 1`,
        scope.userId,
        scope.companyId,
      );
      return row ? (toDoc(row) as Extract<CeoDoc, { kind: 'weekly_tasks' }>) : null;
    },

    async findCeoWeekly(scope, planId, weekOf) {
      if (!valid(scope)) return null;
      const row = await first(
        `SELECT * FROM docs WHERE user_id = ? AND company_id = ? AND kind = 'weekly_tasks'
           AND plan_id = ? AND week_of = ? AND status != 'old' ORDER BY created_at DESC LIMIT 1`,
        scope.userId,
        scope.companyId,
        planId,
        weekOf,
      );
      return row ? (toDoc(row) as Extract<CeoDoc, { kind: 'weekly_tasks' }>) : null;
    },

    async createCeoDoc(scope, input) {
      const content = validateContent(input.kind, input.content);
      const fileNames = await sourceFileNames(scope, input.sourceFileIds ?? []);
      const id = newId(now());
      let version = 1;
      if (input.seriesId) {
        const latest = await first(
          'SELECT MAX(version) AS v FROM docs WHERE user_id = ? AND company_id = ? AND series_id = ?',
          scope.userId,
          scope.companyId,
          input.seriesId,
        );
        version = num(latest?.v) + 1;
      }
      const seriesId = input.seriesId ?? id;
      const weekly =
        input.kind === 'weekly_tasks'
          ? { planId: input.content.planId, weekOf: input.content.weekOf }
          : { planId: null, weekOf: null };
      const at = stamp();
      const statements = [
        db
          .prepare(
            `INSERT INTO docs (id, user_id, company_id, kind, title, status, version, series_id, plan_id, week_of,
               content_json, search_text, source_file_ids_json, thread_id, change_note, mode, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            id,
            scope.userId,
            scope.companyId,
            input.kind,
            input.title,
            version,
            seriesId,
            weekly.planId,
            weekly.weekOf,
            JSON.stringify(content),
            docSearchText(input.title, input.kind, content, fileNames),
            JSON.stringify(input.sourceFileIds ?? []),
            input.threadId ?? null,
            input.changeNote ?? null,
            input.mode,
            at,
            at,
          ),
      ];
      if (input.seriesId) {
        statements.push(
          db
            .prepare(
              `UPDATE docs SET status = 'old' WHERE user_id = ? AND company_id = ? AND series_id = ?
                 AND status = 'draft' AND id != ?`,
            )
            .bind(scope.userId, scope.companyId, seriesId, id),
        );
      }
      await db.batch(statements);
      const created = await getCeoDoc(scope, id);
      if (!created) throw new Error('CEO_D1_INSERT_LOST');
      return created;
    },

    async saveCeoDocContent(scope, docId, content, expected) {
      const current = await getCeoDoc(scope, docId);
      if (!current) return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
      const valid2 = validateContent(current.kind, content);
      const fileNames = await sourceFileNames(scope, current.sourceFileIds);
      let updatedAt = stamp();
      if (updatedAt === expected.updatedAt) {
        updatedAt = new Date(now().valueOf() + 1).toISOString();
      }
      const marks = expected.statuses.map(() => '?').join(',');
      const result = await run(
        `UPDATE docs SET content_json = ?, search_text = ?, updated_at = ?
           WHERE id = ? AND user_id = ? AND company_id = ? AND status IN (${marks}) AND updated_at = ?`,
        JSON.stringify(valid2),
        docSearchText(current.title, current.kind, valid2, fileNames),
        updatedAt,
        docId,
        scope.userId,
        scope.companyId,
        ...expected.statuses,
        expected.updatedAt,
      );
      if (result.meta.changes === 0) return { ok: false, error: { code: 'CEO_CONFLICT' } };
      const saved = await getCeoDoc(scope, docId);
      return saved ? { ok: true, value: saved } : { ok: false, error: { code: 'CEO_NOT_FOUND' } };
    },

    async lockCeoDoc(scope, docId, at) {
      if (!valid(scope) || !isId(docId)) return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
      const iso = at.toISOString();
      const result = await run(
        `UPDATE docs SET status = 'locked', locked_at = ?, updated_at = ?
           WHERE id = ? AND user_id = ? AND company_id = ? AND status = 'draft'`,
        iso,
        iso,
        docId,
        scope.userId,
        scope.companyId,
      );
      if (result.meta.changes === 0) {
        const current = await getCeoDoc(scope, docId);
        if (!current) return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
        return {
          ok: false,
          error: { code: current.status === 'locked' ? 'CEO_DOC_LOCKED' : 'CEO_DOC_OLD' },
        };
      }
      const row = await getCeoDoc(scope, docId);
      if (!row) return { ok: false, error: { code: 'CEO_NOT_FOUND' } };
      await run(
        `UPDATE docs SET status = 'old' WHERE user_id = ? AND company_id = ? AND series_id = ?
           AND id != ? AND status IN ('draft', 'locked')`,
        scope.userId,
        scope.companyId,
        row.seriesId,
        docId,
      );
      return { ok: true, value: row };
    },

    async createCeoFile(scope, data) {
      const id = data.id && isId(data.id) ? data.id : newId(now());
      await run(
        `INSERT INTO files (id, user_id, company_id, name, mime, size, kind, read_status, summary, numbers_json,
           note, storage_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        scope.userId,
        scope.companyId,
        data.name,
        data.mime,
        data.size,
        data.kind,
        data.readStatus,
        data.summary,
        JSON.stringify(data.numbers),
        data.note ?? null,
        data.storagePath,
        stamp(),
      );
      const file = await methods.getCeoFile(scope, id);
      if (!file) throw new Error('CEO_D1_INSERT_LOST');
      return file;
    },

    async getCeoFile(scope, fileId) {
      if (!valid(scope) || !isId(fileId)) return null;
      const row = await first(
        'SELECT * FROM files WHERE id = ? AND user_id = ? AND company_id = ?',
        fileId,
        scope.userId,
        scope.companyId,
      );
      return row ? toFile(row) : null;
    },

    async getCeoFiles(scope, fileIds) {
      const ids = fileIds.filter(isId);
      if (!valid(scope) || ids.length === 0) return [];
      const rows = await all(
        `SELECT * FROM files WHERE id IN (${ids.map(() => '?').join(',')}) AND user_id = ? AND company_id = ?`,
        ...ids,
        scope.userId,
        scope.companyId,
      );
      const byId = new Map(rows.map((r) => [str(r.id), toFile(r)]));
      return ids.flatMap((id) => {
        const file = byId.get(id);
        return file ? [file] : [];
      });
    },

    async getCeoSharedPlanByDocId(docId) {
      if (!isId(docId)) return null;
      const row = await first("SELECT * FROM docs WHERE id = ? AND kind = 'annual_plan'", docId);
      if (!row) return null;
      const doc = toDoc(row);
      if (doc.kind !== 'annual_plan') return null;
      const companyRow = await first(
        'SELECT * FROM companies WHERE id = ? AND user_id = ?',
        str(row.company_id),
        str(row.user_id),
      );
      if (!companyRow) return null;
      const fileRows = await all(
        'SELECT * FROM files WHERE user_id = ? AND company_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50',
        str(row.user_id),
        str(row.company_id),
      );
      return { company: toCompany(companyRow), doc, files: fileRows.map(toFile) };
    },

    async listCeoFiles(scope, params = {}) {
      if (!valid(scope)) return [];
      const rows = await all(
        'SELECT * FROM files WHERE user_id = ? AND company_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200',
        scope.userId,
        scope.companyId,
      );
      const q = params.q ? ceoFileSearchText(params.q) : '';
      const files = rows.map(toFile);
      return q ? files.filter((f) => ceoFileSearchText(f.name).includes(q)) : files;
    },
  };
  return methods;
}
