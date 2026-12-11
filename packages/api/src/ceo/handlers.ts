import { z } from 'zod';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  aop,
  CEO_LIMITS,
  ceoWeekOf,
  foldVietnamese,
  ceoSkillModeSchema,
  ceoLeanPatchSchema,
  ceoFastOnboardInputSchema,
  ceoStrategyBlocksPatchSchema,
  ceoFlowsPatchSchema,
  ceoTargetPatchSchema,
  ceoCompanyPatchSchema,
  ceoCompanyInputSchema,
  ceoWeeklyItemPatchSchema,
  ceoWeeklyItemCreateSchema,
  ceoWeeklyCreateInputSchema,
  ceoMonthlyActualPatchSchema,
  ceoDossierShareActionSchema,
} from 'librechat-data-provider';
import type {
  CeoDoc,
  CeoFile,
  CeoCompany,
  CeoMessage,
  CeoPlanDoc,
  CeoPlanContent,
  CeoDossierShareInfo,
  CeoPublicDossierResponse,
  CeoWeeklyDoc,
  CeoWeeklyDraft,
  CeoStreamEvent,
  CeoCursorTarget,
  CeoLeanDecisions,
  CeoWeeklyItemCreate,
} from 'librechat-data-provider';
import type { Request, Response, RequestHandler, ErrorRequestHandler } from 'express';
import type { CeoScope, CeoMethods, CeoAopBundle } from '@librechat/data-schemas';
import type { AdvisorInput, AdvisorTurn, CeoAdvisor } from './advisor/types';
import type { CeoAiClient, CeoSiteCache } from './ai/types';
import type { PdfTextExtractor } from './files';
import type { ResearchDeps } from './research';
import {
  applyAopAction,
  hydrateAopFromHostCompany,
  ingestEightNumbers,
  ingestTabularDelimited,
  ingestWorkbookBuffer,
  parseIntakeWorkbookBuffer,
} from './aop';
import { buildPlanDraft, buildWeeklyDraft, buildStrategyBlocksForPlan } from './advisor/templates';
import { ensurePlanDossier, withStrategyDossier, buildStrategyDossier } from './advisor/dossier';
import { findBlockedUrlHost, inspectPublicWebsiteForIntake, readOnboardInput } from './onboard';
import { assignPlanIds, assignWeeklyIds, planTitle, weeklyTitle } from './content';
import { checkCeoUpload, parseCeoFile, ceoFilePath, storeCeoFile } from './files';
import { executeConsultingPlaybook, routeConsultingSkill } from './skills';
import { adviseGrounded, contextTemplate, understandMessage } from './ai';
import { mergeStrategyBlockLocks } from './advisor/blocks';
import { isQuota, pauseLine, withPause } from './ai/quota';
import { ensurePlanEaSystem } from './advisor/eaSystem';
import { researchGet, researchPost } from './research';
import { applyStrategyBlocksPatch } from './strategy';
import { createDemoAdvisor } from './advisor/demo';
import { CeoAdvisorError } from './advisor/types';
import { formatMoney } from './advisor/numbers';
import { readSiteSeed } from './research/seed';
import { fetchProbe } from './research/verify';
import { fetchPages } from './research/pages';
import { chatPost, wantsChat } from './chat';
import { applyFlowsPatch } from './flows';
import { getCeoMcpManifest } from './mcp';

export type CeoOperation =
  | 'status'
  | 'mcpManifest'
  | 'companies'
  | 'companyCreate'
  | 'companyPatch'
  | 'overview'
  | 'threads'
  | 'threadCreate'
  | 'thread'
  | 'message'
  | 'messageStream'
  | 'docs'
  | 'doc'
  | 'docLock'
  | 'docShare'
  | 'publicDossier'
  | 'weekly'
  | 'leanPatch'
  | 'actualsPatch'
  | 'targetPatch'
  | 'blocksPatch'
  | 'flowsPatch'
  | 'fastOnboard'
  | 'itemCreate'
  | 'itemsAcceptAll'
  | 'itemPatch'
  | 'fileUpload'
  | 'files'
  | 'file'
  | 'aopGet'
  | 'aopSave'
  | 'aopIngest'
  | 'aopOverride'
  | 'aopUnderstand'
  | 'aopAdvise'
  | 'aopResearch'
  | 'aopResearchGet';

export interface CeoLogger {
  error(message: string, meta?: Record<string, unknown>): void;
  warn?(message: string, meta?: Record<string, unknown>): void;
}

export interface CeoHandlerDependencies {
  db: CeoMethods;
  advisor: CeoAdvisor;
  /** Root directory for uploaded bytes (`<root>/<userId>/<companyId>/<fileId><ext>`). */
  uploadDir: string;
  logger: CeoLogger;
  now?: () => Date;
  extractPdf?: PdfTextExtractor;
  /** Model client for website reading, chat understanding and grounded advice; absent means rules only. */
  ai?: CeoAiClient;
  /** Per-host cache of finished website readings. */
  siteCache?: CeoSiteCache;
  /** Web research for the 87-element dossier; absent means the research routes answer 503 CEO_RESEARCH_UNAVAILABLE. */
  research?: Omit<ResearchDeps, 'readSite'>;
}

/** `req.file` comes from the multer instance the route wiring installs. */
interface CeoRequest extends Request {
  user?: { id?: string };
}

/** Owner-facing failure with a stable code; nothing else about the error reaches the client. */
class CeoHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly messageText?: string,
  ) {
    super(code);
    this.name = 'CeoHttpError';
  }
}

const notFound = () => new CeoHttpError(404, 'CEO_NOT_FOUND');
const invalid = () => new CeoHttpError(400, 'CEO_INVALID');
const HISTORY = 12;
const SAVE_ATTEMPTS = 3;

const messageBody = z
  .object({
    text: z.string().trim().max(CEO_LIMITS.messageChars).default(''),
    fileIds: z
      .array(z.string().regex(/^[a-f0-9]{24}$/i))
      .max(CEO_LIMITS.filesPerMessage)
      .optional(),
    skillMode: ceoSkillModeSchema.optional(),
  })
  .refine((body) => body.text.length > 0 || (body.fileIds?.length ?? 0) > 0, 'EMPTY_MESSAGE');

const docsQuery = z.object({
  kind: z.enum(['annual_plan', 'weekly_tasks']).optional(),
  status: z.enum(['draft', 'locked', 'old']).optional(),
  weekOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  q: z.string().trim().max(200).optional(),
});

const filesQuery = z.object({ q: z.string().trim().max(200).optional() });

const AOP_FALLBACK_CAP = 100;
const AOP_BATCH_CAP = 50;
/** A sheet longer than this keeps no lines at all: a cut-short catalog would give wrong totals. */
const AOP_TABULAR_ROWS_CAP = 5000;

const aopRowShape = z.object({
  code: z.string().max(80).optional(),
  name: z.string().max(200),
  group: z.string().max(200),
  channel: z.string().max(80).optional(),
  baseVolume: z.number().finite(),
  planVolume: z.number().finite(),
  netPrice: z.number().finite(),
  unitCost: z.number().finite(),
});
const aopRowsShape = z.array(aopRowShape).max(AOP_TABULAR_ROWS_CAP);
const aopBatchShape = z.object({
  id: z.string().min(1).max(64),
  sourceName: z.string().max(255),
  importedAt: z.string().max(40),
  rowCount: z.number().finite(),
  kind: z.enum(['eight_numbers', 'tabular']),
});

/** Keeps well-formed import records; a bad entry is dropped and bad sheet lines are left out. */
function cleanAopBatches(raw: unknown): CeoAopBundle['batches'] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: CeoAopBundle['batches'] = [];
  for (const entry of raw.slice(0, AOP_BATCH_CAP)) {
    const head = aopBatchShape.safeParse(entry);
    if (!head.success) {
      continue;
    }
    const rows = aopRowsShape.safeParse((entry as { tabularRows?: unknown }).tabularRows);
    out.push({
      ...head.data,
      ...(head.data.kind === 'tabular' && rows.success && rows.data.length > 0
        ? { tabularRows: rows.data }
        : {}),
    });
  }
  return out;
}

function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    throw invalid();
  }
  return result.data;
}

const newId = () => randomBytes(12).toString('hex');
const newShareSecret = () => randomBytes(15).toString('base64url');
const SHARE_TOKEN = /^([a-f0-9]{24})_([A-Za-z0-9_-]{12,64})$/;

function secretsMatch(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The plan content with the share secret set, or the key removed so storage never holds a null. */
function withoutSecret(content: CeoPlanContent, secret?: string): CeoPlanContent {
  const { dossierShareSecret: _previous, ...rest } = content;
  return secret ? { ...rest, dossierShareSecret: secret } : rest;
}

const shareInfo = (doc: CeoPlanDoc): CeoDossierShareInfo => {
  const secret = doc.content.dossierShareSecret;
  const token = secret ? `${doc.id}_${secret}` : null;
  return {
    enabled: token != null,
    token,
    sharePath: token ? `/dossier/${token}` : null,
    updatedAt: doc.updatedAt,
  };
};

/** Multer decodes multipart filenames as latin1; recover UTF-8 Vietnamese names. */
function displayName(name: string): string {
  const base = path.basename(name.replace(/\\/g, '/')).trim() || 'file';
  const decoded = Buffer.from(base, 'latin1').toString('utf8');
  const fixed = /[\u0080-ÿ]/.test(base) && !decoded.includes('�') ? decoded : base;
  return fixed.slice(0, 255);
}

const asPlan = (doc: CeoDoc | null): CeoPlanDoc | null =>
  doc && doc.kind === 'annual_plan' ? doc : null;
const asWeekly = (doc: CeoDoc | null): CeoWeeklyDoc | null =>
  doc && doc.kind === 'weekly_tasks' ? doc : null;

export function createCeoHandlers(
  deps: CeoHandlerDependencies,
): (operation: CeoOperation) => RequestHandler {
  const { db, advisor, logger } = deps;
  const rulesAdvisor = createDemoAdvisor();

  /** The model refused the account: the rules engine answers and the pause sentence is added once (alone when the rules had nothing to say). */
  async function adviseTurn(input: AdvisorInput): Promise<AdvisorTurn> {
    try {
      return await advisor.reply(input);
    } catch (error) {
      if (!isQuota(error)) throw error;
      const turn = await rulesAdvisor.reply(input);
      const { unmatched, ...rest } = turn;
      const previous = input.history.filter((m) => m.role === 'advisor').slice(-1)[0]?.text;
      return { ...rest, text: withPause(turn.text, unmatched, pauseLine(previous)) };
    }
  }
  const now = deps.now ?? (() => new Date());

  async function requireCompany(scope: CeoScope) {
    const company = await db.getCeoCompany(scope);
    if (!company) {
      throw notFound();
    }
    return company;
  }

  function defaultPlanningWeekOf(date: Date): string {
    const day = date.getDay();
    // On Saturday (6) or Sunday (0), Friday of the calendar week has already passed;
    // start a newly created week on the upcoming Monday so its Friday deadline is never in the past.
    if (day === 6 || day === 0) {
      const upcomingMonday = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + (day === 6 ? 2 : 1),
      );
      return ceoWeekOf(upcomingMonday);
    }
    return ceoWeekOf(date);
  }

  /** Builds the dossier and EA 7-stage system for a plan about to be stored. */
  function withDossier(
    company: CeoCompany,
    plan: CeoPlanContent,
    files: CeoFile[],
    docVersion: number,
    secret?: string | null,
    previousEa?: CeoPlanContent['eaSystem'],
  ): CeoPlanContent {
    const nowIso = now().toISOString();
    let next = plan;
    try {
      next = withStrategyDossier({
        company,
        plan: next,
        files,
        docVersion,
        nowIso,
        secret,
      });
    } catch (error) {
      logger.error('[ceo] dossier build failed', {
        errorName: error instanceof Error ? error.name : 'unknown',
      });
    }
    return ensurePlanEaSystem({ company, plan: next, nowIso, previous: previousEa });
  }

  /** Fills `plan.dossier` and `plan.eaSystem` in memory for stored plans that predate them. */
  async function hydrate<T extends CeoPlanDoc | null>(
    scope: CeoScope,
    company: CeoCompany,
    doc: T,
  ): Promise<T> {
    if (!doc || (doc.content.dossier && doc.content.eaSystem)) {
      return doc;
    }
    let content = doc.content;
    if (!content.dossier) {
      const files = await db.listCeoFiles(scope, {});
      content = ensurePlanDossier({
        company,
        plan: content,
        files,
        docVersion: doc.version,
        nowIso: doc.updatedAt,
      });
    }
    content = ensurePlanEaSystem({ company, plan: content, nowIso: doc.updatedAt });
    return { ...doc, content };
  }

  async function ensureWeekly(
    scope: CeoScope,
    plan: CeoPlanDoc,
    draft: CeoWeeklyDraft | undefined,
    threadId?: string,
    options?: { weekOf?: string; carryOverFromDocId?: string },
  ): Promise<CeoWeeklyDoc> {
    const timestamp = now();
    const weekOf = options?.weekOf ?? defaultPlanningWeekOf(timestamp);
    const existing = await db.findCeoWeekly(scope, plan.id, weekOf);
    if (existing) {
      return existing;
    }
    const baseDraft = draft ?? buildWeeklyDraft(plan.content);
    let mergedItems = baseDraft.items;
    if (options?.carryOverFromDocId) {
      const prev = asWeekly(await db.getCeoDoc(scope, options.carryOverFromDocId));
      if (prev) {
        const unfinished = prev.content.items
          .filter((item) => item.status === 'accepted' || item.status === 'suggested')
          .map(({ id: _id, status: _st, editedByOwner: _ed, ...rest }) => ({
            ...rest,
            carryOver: true,
          }));
        mergedItems = [...unfinished, ...baseDraft.items].slice(0, CEO_LIMITS.weeklyItems);
      }
    }
    const content = assignWeeklyIds(
      { items: mergedItems },
      {
        weekOf,
        planId: plan.id,
      },
    );
    const created = await db.createCeoDoc(scope, {
      kind: 'weekly_tasks',
      title: weeklyTitle(weekOf),
      content,
      mode: advisor.mode,
      sourceFileIds: plan.sourceFileIds,
      ...(threadId ? { threadId } : {}),
    });
    return created as CeoWeeklyDoc;
  }

  /** Saves the doc produced by an advisor turn: new plan series, plan revision or weekly tasks. */
  async function saveTurnDoc(
    scope: CeoScope,
    turn: AdvisorTurn,
    context: {
      company: CeoCompany;
      plan: CeoPlanDoc | null;
      pendingPlan: CeoPlanDoc | null;
      files: CeoFile[];
      threadId: string;
    },
  ): Promise<{ doc: CeoDoc; action: NonNullable<CeoMessage['docAction']> } | null> {
    const contributing = context.files
      .filter((file) => file.readStatus !== 'unread' && file.numbers.length > 0)
      .map((file) => file.id);
    if (turn.action === 'weekly') {
      if (context.plan?.status !== 'locked') {
        return null;
      }
      return {
        doc: await ensureWeekly(scope, context.plan, turn.weekly, context.threadId),
        action: 'weekly',
      };
    }
    if ((turn.action !== 'plan' && turn.action !== 'revise_plan') || !turn.plan) {
      return null;
    }
    let content;
    try {
      content = assignPlanIds(turn.plan);
    } catch {
      throw new CeoAdvisorError('CEO_ADVISOR_INVALID', 'plan failed validation');
    }
    const base = context.pendingPlan ?? context.plan;
    const continues =
      base && (turn.action === 'revise_plan' || base.content.year === content.year) ? base : null;
    if (continues?.content.monthlyActuals && !content.monthlyActuals) {
      content = { ...content, monthlyActuals: continues.content.monthlyActuals };
    }
    const freshBlocks =
      content.strategyBlocks ?? buildStrategyBlocksForPlan(context.company, content);
    content = {
      ...content,
      strategyBlocks: mergeStrategyBlockLocks(freshBlocks, continues?.content.strategyBlocks),
    };
    content = withDossier(
      context.company,
      content,
      context.files,
      (continues?.version ?? 0) + 1,
      continues ? (continues.content.dossierShareSecret ?? null) : undefined,
      continues?.content.eaSystem,
    );
    const doc = await db.createCeoDoc(scope, {
      kind: 'annual_plan',
      title: planTitle(content.year),
      content,
      mode: advisor.mode,
      threadId: context.threadId,
      sourceFileIds: [...new Set([...(continues?.sourceFileIds ?? []), ...contributing])],
      ...(continues
        ? {
            seriesId: continues.seriesId,
            changeNote: (turn.changeNote ?? 'Lập lại kế hoạch').slice(0, 600),
          }
        : {}),
    });
    return { doc, action: continues ? 'revised' : 'created' };
  }

  const CEO_SEED_UNAVAILABLE_CODE = 'ceo_seed_unavailable';
  const CEO_SEED_UNAVAILABLE_MESSAGE =
    'Không đọc được danh mục dữ liệu bảo mật của công ty trên máy chủ. Anh/chị vui lòng thử lại.';

  async function loadBundleAndSeededDirectory(
    scope: CeoScope,
    hostCompany: CeoCompany,
    preloadedBundle?: CeoAopBundle,
  ): Promise<{ bundle: CeoAopBundle; directory: aop.PiiDirectory }> {
    const bundlePromise = preloadedBundle
      ? Promise.resolve(preloadedBundle)
      : readAopBundle(scope, hostCompany);
    const jobsPromise = deps.research?.store.listCompanyJobs
      ? deps.research.store.listCompanyJobs(scope)
      : Promise.resolve([]);
    const [bundleResult, jobsResult] = await Promise.allSettled([bundlePromise, jobsPromise]);
    if (bundleResult.status === 'rejected' || jobsResult.status === 'rejected') {
      const warn = logger.warn ?? logger.error;
      warn.call(logger, '[ceo] seeded company directory unavailable', {
        code: CEO_SEED_UNAVAILABLE_CODE,
        aopReadFailed: bundleResult.status === 'rejected' ? 1 : 0,
        researchJobsReadFailed: jobsResult.status === 'rejected' ? 1 : 0,
      });
      throw new CeoHttpError(503, CEO_SEED_UNAVAILABLE_CODE, CEO_SEED_UNAVAILABLE_MESSAGE);
    }
    const current = bundleResult.value;
    const storedJobs = jobsResult.value ?? [];
    const baseDir = aop.extractKnownDirectoryFromCompany(current.company);
    const researchSeedTexts = storedJobs.flatMap((j) => [
      j.request?.text ?? '',
      ...(j.request?.ownerAnswers ?? []).map((a) => a.answer),
    ]);
    const baseWithCompany: aop.PiiDirectory = {
      ...baseDir,
      companyNames: [
        ...(baseDir.companyNames ?? []),
        hostCompany.name,
        current.intakeV2?.profile.name ?? '',
      ].filter(Boolean),
    };
    const researchNames = aop.extractNamesFromTexts(researchSeedTexts, baseWithCompany);
    const directory =
      researchNames.length > 0
        ? {
            ...baseWithCompany,
            names: [...new Set([...(baseWithCompany.names ?? []), ...researchNames])],
          }
        : baseWithCompany;
    return { bundle: current, directory };
  }

  async function buildSeededCompanyDirectory(
    scope: CeoScope,
    hostCompany: CeoCompany,
    bundle?: CeoAopBundle,
  ): Promise<aop.PiiDirectory> {
    const { directory } = await loadBundleAndSeededDirectory(scope, hostCompany, bundle);
    return directory;
  }

  async function sendMessage(req: CeoRequest, scope: CeoScope): Promise<unknown> {
    const body = parse(messageBody, req.body);
    const company = await requireCompany(scope);
    const threadId = String(req.params.threadId ?? '');
    const fileIds = [...new Set(body.fileIds ?? [])];
    const [thread, files, planState] = await Promise.all([
      db.getCeoThread(scope, threadId),
      fileIds.length ? db.getCeoFiles(scope, fileIds) : Promise.resolve([]),
      db.getCeoPlanState(scope),
    ]);
    if (!thread) {
      throw notFound();
    }
    if (files.length !== fileIds.length) {
      throw invalid();
    }
    const ownerAt = now();
    const directory = await buildSeededCompanyDirectory(scope, company);
    const turn = await adviseTurn({
      company,
      history: thread.messages.slice(-HISTORY),
      text: body.text,
      files,
      ...(body.skillMode ? { skillMode: body.skillMode } : {}),
      plan: planState.plan,
      pendingPlan: planState.pendingPlan,
      now: ownerAt,
      directory,
    });
    if (turn.companyPatch && Object.keys(turn.companyPatch).length) {
      const patch = ceoCompanyInputSchema
        .pick({ headcount: true, revenueLastYear: true, cashOnHand: true, monthlyFixedCost: true })
        .partial()
        .safeParse(turn.companyPatch);
      if (patch.success && Object.keys(patch.data).length) {
        await db.updateCeoCompany(scope, patch.data);
      }
    }
    const saved = await saveTurnDoc(scope, turn, {
      ...planState,
      company,
      files,
      threadId: thread.id,
    });
    const advisorAt = new Date(Math.max(now().valueOf(), ownerAt.valueOf() + 1));
    const messages: CeoMessage[] = [
      {
        id: newId(),
        role: 'owner',
        text: body.text,
        fileIds,
        ...(body.skillMode && body.skillMode !== 'auto' ? { skillMode: body.skillMode } : {}),
        createdAt: ownerAt.toISOString(),
      },
      {
        id: newId(),
        role: 'advisor',
        text: turn.text,
        fileIds: [],
        ...(saved ? { docId: saved.doc.id, docAction: saved.action } : {}),
        ...(turn.quickReplies?.length ? { quickReplies: turn.quickReplies.slice(0, 3) } : {}),
        ...(turn.insight ? { insight: turn.insight } : {}),
        createdAt: advisorAt.toISOString(),
      },
    ];
    const title = thread.title
      ? undefined
      : (body.text || files[0]?.name || 'Cuộc trò chuyện mới').slice(0, 60);
    const updated = await db.appendCeoMessages(scope, thread.id, messages, title);
    if (!updated) {
      throw notFound();
    }
    return saved ? { thread: updated, doc: saved.doc } : { thread: updated };
  }

  function inferFinalCursorTarget(turn: AdvisorTurn, foldedText: string): CeoCursorTarget {
    if (turn.action === 'weekly') {
      return 'weekly-table';
    }
    if (turn.action === 'lean' || /bo may|tinh gon|qua tai|thua nguoi/.test(foldedText)) {
      return 'kpi-save';
    }
    if (/marketing|khach moi/.test(foldedText)) return 'fn-marketing';
    if (/van hanh|giao hang|hang hong/.test(foldedText)) return 'fn-ops';
    if (/tai chinh|lai gop|cong no|tien/.test(foldedText)) return 'fn-finance';
    if (/nhan su|nguoi/.test(foldedText)) return 'fn-people';
    return 'fn-sales';
  }

  async function streamMessage(req: CeoRequest, res: Response, scope: CeoScope): Promise<void> {
    const body = parse(messageBody, req.body);
    const company = await requireCompany(scope);
    const threadId = String(req.params.threadId ?? '');
    const fileIds = [...new Set(body.fileIds ?? [])];
    const [thread, files, planState] = await Promise.all([
      db.getCeoThread(scope, threadId),
      fileIds.length ? db.getCeoFiles(scope, fileIds) : Promise.resolve([]),
      db.getCeoPlanState(scope),
    ]);
    if (!thread) {
      throw notFound();
    }
    if (files.length !== fileIds.length) {
      throw invalid();
    }
    const directory = await buildSeededCompanyDirectory(scope, company);

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });
    const emit = (event: CeoStreamEvent) => {
      if (!closed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    };

    const folded = foldVietnamese(body.text);
    const isLean = /bo may|tinh gon|qua tai|thua nguoi/.test(folded);
    const recentHistory = thread.messages.slice(-HISTORY);
    const preRoute = routeConsultingSkill({
      text: body.text,
      explicitMode: body.skillMode,
      history: recentHistory,
    });
    const prePlaybook = executeConsultingPlaybook({
      route: preRoute,
      company,
      plan: planState.pendingPlan ?? planState.plan,
      files,
      text: body.text,
    });
    let stepLabels: [string, string, string] = prePlaybook?.stepLabels ?? [
      'Đọc thông tin công ty & tiền mặt hiện có',
      'Tính ngân sách dự kiến cho 5 mảng',
      'Cập nhật số liệu lên Bản nháp kế hoạch',
    ];
    if (!prePlaybook && files.length) {
      stepLabels = [
        `Đọc tệp ${files[0].name} (${files[0].summary})`,
        'Tính lại tiền mặt, ngân sách 5 mảng & khối lượng việc',
        'Cập nhật số liệu lên Bản nháp kế hoạch',
      ];
    } else if (!prePlaybook && isLean) {
      stepLabels = [
        'Xem số giờ làm hằng tuần của từng vai trò',
        'Tìm việc đang làm trùng & cách giảm quá tải',
        'Tổng hợp cách sắp xếp lại không cần tuyển thêm',
      ];
    }

    const t0 = Date.now();
    emit({ type: 'step', index: 0, label: stepLabels[0], state: 'running' });
    emit({
      type: 'cursor',
      target: isLean ? 'kpi-over' : 'runway',
      label: isLean ? 'Trợ lý · xem vai trò quá tải' : 'Trợ lý · kiểm tra tiền mặt',
      pulse: true,
    });

    try {
      const ownerAt = now();
      const turn = await adviseTurn({
        company,
        history: recentHistory,
        text: body.text,
        files,
        ...(body.skillMode ? { skillMode: body.skillMode } : {}),
        plan: planState.plan,
        pendingPlan: planState.pendingPlan,
        now: ownerAt,
        directory,
      });
      if (turn.stepLabels) {
        stepLabels = turn.stepLabels;
      }
      const t1 = Date.now();
      emit({
        type: 'step',
        index: 0,
        label: stepLabels[0],
        state: 'done',
        ms: Math.max(1, t1 - t0),
      });
      emit({ type: 'step', index: 1, label: stepLabels[1], state: 'running' });
      emit({
        type: 'cursor',
        target: isLean ? 'kpi-save' : 'budget',
        label: isLean ? 'Trợ lý · tính cách giảm quá tải' : 'Trợ lý · tính ngân sách 5 mảng',
        pulse: true,
      });

      if (turn.companyPatch && Object.keys(turn.companyPatch).length) {
        const patch = ceoCompanyInputSchema
          .pick({
            headcount: true,
            revenueLastYear: true,
            cashOnHand: true,
            monthlyFixedCost: true,
          })
          .partial()
          .safeParse(turn.companyPatch);
        if (patch.success && Object.keys(patch.data).length) {
          await db.updateCeoCompany(scope, patch.data);
        }
      }
      const saved = await saveTurnDoc(scope, turn, {
        ...planState,
        company,
        files,
        threadId: thread.id,
      });
      const t2 = Date.now();
      emit({
        type: 'step',
        index: 1,
        label: stepLabels[1],
        state: 'done',
        ms: Math.max(1, t2 - t1),
      });
      emit({ type: 'step', index: 2, label: stepLabels[2], state: 'running' });
      emit({
        type: 'cursor',
        target: inferFinalCursorTarget(turn, folded),
        label:
          turn.changeNote?.slice(0, 44) ??
          (saved ? 'Trợ lý · vừa cập nhật Bản nháp' : 'Trợ lý · đưa ra kết luận'),
        pulse: true,
      });

      const chunks = turn.text.match(/(\S+\s*)/g) ?? [turn.text];
      for (let i = 0; i < chunks.length; i += 4) {
        emit({ type: 'delta', text: chunks.slice(i, i + 4).join('') });
      }

      const advisorAt = new Date(Math.max(now().valueOf(), ownerAt.valueOf() + 1));
      const messages: CeoMessage[] = [
        {
          id: newId(),
          role: 'owner',
          text: body.text,
          fileIds,
          ...(body.skillMode && body.skillMode !== 'auto' ? { skillMode: body.skillMode } : {}),
          createdAt: ownerAt.toISOString(),
        },
        {
          id: newId(),
          role: 'advisor',
          text: turn.text,
          fileIds: [],
          ...(saved ? { docId: saved.doc.id, docAction: saved.action } : {}),
          ...(turn.quickReplies?.length ? { quickReplies: turn.quickReplies.slice(0, 3) } : {}),
          ...(turn.insight ? { insight: turn.insight } : {}),
          createdAt: advisorAt.toISOString(),
        },
      ];
      const title = thread.title
        ? undefined
        : (body.text || files[0]?.name || 'Hỏi Trợ lý').slice(0, 60);
      const updated = await db.appendCeoMessages(scope, thread.id, messages, title);
      if (!updated) {
        emit({ type: 'error', code: 'CEO_NOT_FOUND' });
        res.end();
        return;
      }
      emit({
        type: 'step',
        index: 2,
        label: stepLabels[2],
        state: 'done',
        ms: Math.max(1, Date.now() - t2),
      });
      emit({
        type: 'done',
        thread: updated,
        ...(saved ? { doc: saved.doc } : {}),
        cursorLift: true,
      });
      res.end();
    } catch (error) {
      if (error instanceof CeoHttpError) {
        emit({
          type: 'error',
          code: error.code,
          ...(error.messageText ? { message: error.messageText } : {}),
        });
      } else if (error instanceof CeoAdvisorError) {
        logger.error('[ceo] advisor stream failed', { code: error.code });
        emit({ type: 'error', code: error.code });
      } else {
        logger.error('[ceo] stream failed', {
          errorName: error instanceof Error ? error.name : 'unknown',
        });
        emit({ type: 'error', code: 'CEO_INTERNAL' });
      }
      res.end();
    }
  }

  function applyLeanDecisions(
    current: CeoLeanDecisions | undefined,
    patch: z.output<typeof ceoLeanPatchSchema>,
  ): CeoLeanDecisions {
    if (patch.reset) {
      return { resolvedOverlapKeys: [], ideaStates: {} };
    }
    const resolved = new Set(current?.resolvedOverlapKeys ?? []);
    const ideaStates = { ...(current?.ideaStates ?? {}) };
    if (patch.toggleOverlapKey) {
      if (resolved.has(patch.toggleOverlapKey)) {
        resolved.delete(patch.toggleOverlapKey);
      } else {
        resolved.add(patch.toggleOverlapKey);
      }
    }
    if (patch.ideaId && patch.ideaState) {
      if (patch.ideaState === 'pending') {
        delete ideaStates[patch.ideaId];
      } else {
        ideaStates[patch.ideaId] = patch.ideaState;
      }
    }
    return { resolvedOverlapKeys: [...resolved], ideaStates };
  }

  async function patchLean(req: CeoRequest, scope: CeoScope): Promise<CeoPlanDoc> {
    const patch = parse(ceoLeanPatchSchema, req.body);
    await requireCompany(scope);
    const requestedId = String(req.params.docId ?? '');
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const targetDoc = asPlan(await db.getCeoDoc(scope, requestedId));
      if (!targetDoc) {
        throw notFound();
      }
      if (targetDoc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      // Action Gate: never mutate a locked plan in-place; reuse or fork a pending draft in the series.
      if (targetDoc.status === 'locked') {
        const planState = await db.getCeoPlanState(scope);
        const pending =
          planState.pendingPlan && planState.pendingPlan.seriesId === targetDoc.seriesId
            ? planState.pendingPlan
            : null;
        if (!pending) {
          const leanDecisions = applyLeanDecisions(targetDoc.content.leanDecisions, patch);
          const forked = await db.createCeoDoc(scope, {
            kind: 'annual_plan',
            title: targetDoc.title,
            content: { ...targetDoc.content, leanDecisions },
            mode: advisor.mode,
            seriesId: targetDoc.seriesId,
            sourceFileIds: targetDoc.sourceFileIds,
            changeNote: 'Điều chỉnh tinh gọn bộ máy trên Bản nháp',
          });
          return forked as CeoPlanDoc;
        }
        const leanDecisions = applyLeanDecisions(pending.content.leanDecisions, patch);
        const savedPending = await db.saveCeoDocContent(
          scope,
          pending.id,
          { ...pending.content, leanDecisions },
          { statuses: ['draft'], updatedAt: pending.updatedAt },
        );
        if (savedPending.ok) {
          return savedPending.value as CeoPlanDoc;
        }
        continue;
      }

      const leanDecisions = applyLeanDecisions(targetDoc.content.leanDecisions, patch);
      const result = await db.saveCeoDocContent(
        scope,
        targetDoc.id,
        { ...targetDoc.content, leanDecisions },
        { statuses: ['draft'], updatedAt: targetDoc.updatedAt },
      );
      if (result.ok) {
        return result.value as CeoPlanDoc;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function patchBlocks(req: CeoRequest, scope: CeoScope): Promise<CeoPlanDoc> {
    const patch = parse(ceoStrategyBlocksPatchSchema, req.body);
    const company = await requireCompany(scope);
    const requestedId = String(req.params.docId ?? '');
    const apply = (plan: CeoPlanDoc) => {
      const base = plan.content.strategyBlocks ?? buildStrategyBlocksForPlan(company, plan.content);
      const result = applyStrategyBlocksPatch(base, patch, now().toISOString());
      if (!result.ok) {
        throw new CeoHttpError(409, result.error.code);
      }
      return { ...plan.content, strategyBlocks: result.value };
    };
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const targetDoc = asPlan(await db.getCeoDoc(scope, requestedId));
      if (!targetDoc) {
        throw notFound();
      }
      if (targetDoc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      const result = await db.saveCeoDocContent(scope, targetDoc.id, apply(targetDoc), {
        statuses: ['draft', 'locked'],
        updatedAt: targetDoc.updatedAt,
      });
      if (result.ok) {
        return result.value as CeoPlanDoc;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function patchFlows(req: CeoRequest, scope: CeoScope): Promise<CeoPlanDoc> {
    const patch = parse(ceoFlowsPatchSchema, req.body);
    const company = await requireCompany(scope);
    const requestedId = String(req.params.docId ?? '');
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const targetDoc = asPlan(await db.getCeoDoc(scope, requestedId));
      if (!targetDoc) {
        throw notFound();
      }
      if (targetDoc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      const nowIso = now().toISOString();
      const baseContent = targetDoc.content.eaSystem
        ? targetDoc.content
        : ensurePlanEaSystem({ company, plan: targetDoc.content, nowIso });
      const applied = applyFlowsPatch(baseContent, patch, nowIso);
      if (!applied.ok) {
        throw new CeoHttpError(404, applied.error.code);
      }
      const result = await db.saveCeoDocContent(scope, targetDoc.id, applied.value.content, {
        statuses: ['draft', 'locked'],
        updatedAt: targetDoc.updatedAt,
      });
      if (!result.ok) {
        if (result.error.code === 'CEO_NOT_FOUND') {
          throw notFound();
        }
        continue;
      }
      if (applied.value.weeklyItem) {
        await appendWeeklyFlowTask(scope, targetDoc, applied.value.weeklyItem);
      }
      return result.value as CeoPlanDoc;
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  /** Adds an approved this-week flow fix to the current week's tasks, when that week exists. */
  async function appendWeeklyFlowTask(
    scope: CeoScope,
    plan: CeoPlanDoc,
    item: CeoWeeklyItemCreate,
  ): Promise<void> {
    const weekly = await db.findCeoWeekly(scope, plan.id, defaultPlanningWeekOf(now()));
    if (!weekly || weekly.content.items.length >= CEO_LIMITS.weeklyItems) {
      return;
    }
    if (weekly.content.items.some((existing) => existing.title === item.title)) {
      return;
    }
    const used = new Set(weekly.content.items.map((existing) => existing.id));
    let idx = weekly.content.items.length + 1;
    while (used.has(`w${idx}`)) {
      idx += 1;
    }
    await db.saveCeoDocContent(
      scope,
      weekly.id,
      {
        ...weekly.content,
        items: [
          ...weekly.content.items,
          { ...item, status: item.status ?? 'accepted', id: `w${idx}`, editedByOwner: false },
        ],
      },
      { statuses: ['draft', 'locked'], updatedAt: weekly.updatedAt },
    );
  }

  async function fastOnboard(req: CeoRequest, scope: CeoScope): Promise<unknown> {
    const body = parse(ceoFastOnboardInputSchema, req.body);
    const existing = await requireCompany(scope);
    if (await findBlockedUrlHost(body.input)) {
      throw invalid();
    }
    const profile = readOnboardInput(body.input);
    const isGenericName = /^công ty của tôi$|^công ty mới$|^chưa đặt tên$/i.test(
      existing.name.trim(),
    );
    const companyPatch: Record<string, unknown> = {
      ...(isGenericName ? { name: profile.name } : {}),
      ...(!existing.description && profile.description ? { description: profile.description } : {}),
      ...(!existing.headcount && !existing.revenueLastYear ? { industry: profile.industry } : {}),
      ...(profile.customIndustry && !existing.customIndustry
        ? { customIndustry: profile.customIndustry }
        : {}),
      ...(profile.numbers.headcount && profile.numbers.headcount > 0 && existing.headcount === 0
        ? { headcount: profile.numbers.headcount }
        : {}),
      ...(profile.numbers.revenueLastYear &&
      profile.numbers.revenueLastYear > 0 &&
      existing.revenueLastYear === 0
        ? { revenueLastYear: profile.numbers.revenueLastYear }
        : {}),
      ...(profile.numbers.cashOnHand && profile.numbers.cashOnHand > 0 && existing.cashOnHand === 0
        ? { cashOnHand: profile.numbers.cashOnHand }
        : {}),
      ...(profile.numbers.monthlyFixedCost &&
      profile.numbers.monthlyFixedCost > 0 &&
      existing.monthlyFixedCost === 0
        ? { monthlyFixedCost: profile.numbers.monthlyFixedCost }
        : {}),
    };
    const company =
      Object.keys(companyPatch).length > 0
        ? ((await db.updateCeoCompany(scope, companyPatch)) ?? existing)
        : existing;

    const timestamp = now();
    const year = timestamp.getFullYear() + 1;
    const revenueBase =
      profile.numbers.revenueLastYear && profile.numbers.revenueLastYear > 0
        ? profile.numbers.revenueLastYear
        : company.revenueLastYear;
    const planState = await db.getCeoPlanState(scope);
    const activeSeriesId = planState.pendingPlan?.seriesId ?? planState.plan?.seriesId;
    const prevPlan = planState.pendingPlan ?? planState.plan;
    const content = withDossier(
      company,
      assignPlanIds(
        buildPlanDraft(company, {
          year,
          revenueBase,
          revenueSource: revenueBase > 0 ? 'owner' : 'estimate',
          extraText: body.input,
        }),
      ),
      [],
      (prevPlan?.version ?? 0) + 1,
      prevPlan ? (prevPlan.content.dossierShareSecret ?? null) : undefined,
      prevPlan?.content.eaSystem,
    );
    const createdThread = await db.createCeoThread(scope);
    const doc = (await db.createCeoDoc(scope, {
      kind: 'annual_plan',
      title: planTitle(content.year),
      content,
      mode: advisor.mode,
      threadId: createdThread.id,
      ...(activeSeriesId ? { seriesId: activeSeriesId } : {}),
      sourceFileIds: [],
      changeNote: 'Dựng bản nháp 3 Khối chiến lược từ mô tả nhanh',
    })) as CeoPlanDoc;

    const mkt = content.strategyBlocks?.market;
    const somVnd =
      mkt?.tiers.find((t) => t.key === 'som')?.valueVnd ??
      Math.round(revenueBase > 0 ? revenueBase * 1.15 : 9_200_000_000);
    const leakVnd = (mkt?.badSegments ?? []).reduce((sum, seg) => sum + seg.estLossVnd, 0);
    const ruleText = mkt?.takeawayRule ?? 'Ưu tiên giữ nhóm khách đặt đều, siết điều khoản đơn lẻ.';
    const advisorText = [
      `Em đã dựng ngay Khối 01 (Thị trường & Khách hàng) cho năm ${content.year} ở khung bên phải:`,
      '',
      `- Mục tiêu doanh thu giành chắc: ${formatMoney(somVnd)}.`,
      ...(leakVnd > 0
        ? [`- Nhóm đơn bào mòn tiền mặt đang làm hụt khoảng ${formatMoney(leakVnd)}/năm.`]
        : []),
      `- Nguyên tắc đề xuất: ${ruleText}`,
      '',
      'Câu hỏi chốt nhanh trước khi khóa Khối 01: Năm tới anh/chị muốn ưu tiên giữ chặt nhóm khách đặt đều hiện có hay mở thêm kênh khách mới?',
    ].join('\n');

    const grillOptions = [
      {
        id: 'g1',
        label: 'Giữ chặt khách đặt đều & siết cọc đơn lẻ',
        replyText:
          'Đồng ý giữ chặt nhóm khách đặt đều và bắt buộc cọc trước cho đơn lẻ. Tiếp tục rà sang Khối 02 (Điểm mạnh yếu & nước đi kết hợp).',
        recommended: true,
      },
      {
        id: 'g2',
        label: 'Đẩy mạnh mở thêm khách mới / đại lý mới',
        replyText:
          'Tôi muốn đẩy mạnh tìm khách mới để tăng doanh thu nhanh hơn, tính giúp mức vốn cần ứng thêm và rủi ro công nợ.',
      },
      {
        id: 'g3',
        label: 'Chỉnh lại sức ép đối thủ & sổ mất khách',
        replyText:
          'Rà soát kỹ sức ép từ đối thủ chính và sổ mất khách ở Khối 01 Thị trường trước khi chốt.',
      },
    ];
    const isoNow = timestamp.toISOString();
    const ownerMsg: CeoMessage = {
      id: newId(),
      role: 'owner',
      text: body.input,
      fileIds: body.fileIds ?? [],
      createdAt: isoNow,
    };
    const advisorMsg: CeoMessage = {
      id: newId(),
      role: 'advisor',
      text: advisorText,
      fileIds: [],
      skillMode: 'market-scan',
      docId: doc.id,
      docAction: activeSeriesId ? 'revised' : 'created',
      quickReplies: grillOptions.map((o) => o.replyText),
      insight: {
        kind: 'grill',
        skill: 'market-scan',
        blockKey: 'market',
        badge: 'Khối 01 · Thị trường & Khách hàng',
        headline: `Mục tiêu năm ${content.year}: ${formatMoney(somVnd)}${leakVnd > 0 ? ` · Ngăn rò rỉ ${formatMoney(leakVnd)}/năm` : ''}`,
        grillOptions,
      },
      createdAt: isoNow,
    };
    const threadTitle =
      body.input.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Dựng bức tranh chiến lược';
    const thread =
      (await db.appendCeoMessages(scope, createdThread.id, [ownerMsg, advisorMsg], threadTitle)) ??
      createdThread;
    return { company, thread, doc };
  }

  async function shareDossier(req: CeoRequest, scope: CeoScope): Promise<CeoDossierShareInfo> {
    const { action } = parse(ceoDossierShareActionSchema, req.body);
    await requireCompany(scope);
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asPlan(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      const current = doc.content.dossierShareSecret;
      if (
        action === 'get' ||
        (action === 'enable' && current) ||
        (action === 'revoke' && !current)
      ) {
        return shareInfo(doc);
      }
      const secret = action === 'revoke' ? undefined : newShareSecret();
      const result = await db.saveCeoDocContent(scope, doc.id, withoutSecret(doc.content, secret), {
        statuses: action === 'revoke' ? ['draft', 'locked', 'old'] : ['draft', 'locked'],
        updatedAt: doc.updatedAt,
      });
      if (result.ok) {
        return shareInfo(result.value as CeoPlanDoc);
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  /** Unauthenticated read of one plan's dossier; every failure is the same 404 so a token reveals nothing. */
  async function publicDossier(token: string): Promise<CeoPublicDossierResponse> {
    const match = SHARE_TOKEN.exec(token);
    if (!match) {
      throw notFound();
    }
    const shared = await db.getCeoSharedPlanByDocId(match[1]);
    const secret = shared?.doc.content.dossierShareSecret;
    if (!shared || !secret || !secretsMatch(secret, match[2])) {
      throw notFound();
    }
    const { company, doc, files } = shared;
    const dossier =
      doc.content.dossier ??
      buildStrategyDossier({
        company,
        plan: doc.content,
        files,
        docVersion: doc.version,
        nowIso: doc.updatedAt,
      });
    return {
      company: {
        name: company.name,
        industry: company.industry,
        ...(company.customIndustry ? { customIndustry: company.customIndustry } : {}),
        region: company.region,
        headcount: company.headcount,
      },
      doc: {
        id: doc.id,
        title: doc.title,
        year: doc.content.year,
        version: doc.version,
        status: doc.status,
        updatedAt: doc.updatedAt,
        ...(doc.lockedAt ? { lockedAt: doc.lockedAt } : {}),
      },
      dossier,
    };
  }

  async function createItem(req: CeoRequest, scope: CeoScope): Promise<CeoWeeklyDoc> {
    const input = parse(ceoWeeklyItemCreateSchema, req.body);
    await requireCompany(scope);
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asWeekly(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      if (doc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      if (doc.content.items.length >= CEO_LIMITS.weeklyItems) {
        throw invalid();
      }
      const usedIds = new Set(doc.content.items.map((item) => item.id));
      let idx = doc.content.items.length + 1;
      while (usedIds.has(`w${idx}`)) {
        idx += 1;
      }
      const nextItem = {
        ...input,
        id: `w${idx}`,
        editedByOwner: true,
      };
      const content = {
        ...doc.content,
        items: [...doc.content.items, nextItem],
      };
      const result = await db.saveCeoDocContent(scope, doc.id, content, {
        statuses: ['draft', 'locked'],
        updatedAt: doc.updatedAt,
      });
      if (result.ok) {
        return result.value as CeoWeeklyDoc;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function acceptAllItems(req: CeoRequest, scope: CeoScope): Promise<CeoWeeklyDoc> {
    await requireCompany(scope);
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asWeekly(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      if (doc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      const hasSuggested = doc.content.items.some((item) => item.status === 'suggested');
      if (!hasSuggested) {
        return doc;
      }
      const content = {
        ...doc.content,
        items: doc.content.items.map((item) =>
          item.status === 'suggested' ? { ...item, status: 'accepted' as const } : item,
        ),
      };
      const result = await db.saveCeoDocContent(scope, doc.id, content, {
        statuses: ['draft', 'locked'],
        updatedAt: doc.updatedAt,
      });
      if (result.ok) {
        return result.value as CeoWeeklyDoc;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function patchActuals(req: CeoRequest, scope: CeoScope): Promise<CeoPlanDoc> {
    const patch = parse(ceoMonthlyActualPatchSchema, req.body);
    await requireCompany(scope);
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asPlan(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      if (doc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      const prev = doc.content.monthlyActuals ?? [];
      const existing = prev.find((entry) => entry.month === patch.month);
      const revenueActual =
        patch.revenueActual !== undefined ? patch.revenueActual : (existing?.revenueActual ?? null);
      const spendActual =
        patch.spendActual !== undefined ? patch.spendActual : (existing?.spendActual ?? null);
      let note = existing?.note;
      if (patch.note !== undefined) {
        note = patch.note || undefined;
      }
      const isEmpty = revenueActual == null && spendActual == null && !note;
      const merged = {
        month: patch.month,
        revenueActual,
        spendActual,
        ...(note ? { note } : {}),
      };
      const monthlyActuals = [
        ...prev.filter((entry) => entry.month !== patch.month),
        ...(isEmpty ? [] : [merged]),
      ].sort((a, b) => a.month - b.month);
      const result = await db.saveCeoDocContent(
        scope,
        doc.id,
        { ...doc.content, monthlyActuals },
        { statuses: ['draft', 'locked'], updatedAt: doc.updatedAt },
      );
      if (result.ok) {
        return result.value as CeoPlanDoc;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function patchTarget(req: CeoRequest, scope: CeoScope): Promise<unknown> {
    const patch = parse(ceoTargetPatchSchema, req.body);
    await requireCompany(scope);
    const targetId = String(req.params.targetId ?? '');
    const editsDefinition =
      patch.title !== undefined ||
      patch.to !== undefined ||
      patch.ownerRole !== undefined ||
      patch.budget !== undefined;
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asPlan(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      if (doc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      if (editsDefinition && doc.status !== 'draft') {
        throw new CeoHttpError(409, 'CEO_DOC_LOCKED');
      }
      const exists = doc.content.functions.some((fn) => fn.targets.some((t) => t.id === targetId));
      if (!exists) {
        throw notFound();
      }
      const content = {
        ...doc.content,
        functions: doc.content.functions.map((fn) => ({
          ...fn,
          targets: fn.targets.map((t) =>
            t.id === targetId
              ? {
                  ...t,
                  ...patch,
                  ...(editsDefinition ? { source: 'owner' as const } : {}),
                }
              : t,
          ),
        })),
      };
      const result = await db.saveCeoDocContent(scope, doc.id, content, {
        statuses: editsDefinition ? ['draft'] : ['draft', 'locked'],
        updatedAt: doc.updatedAt,
      });
      if (result.ok) {
        return result.value;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function patchItem(req: CeoRequest, scope: CeoScope): Promise<unknown> {
    const patch = parse(ceoWeeklyItemPatchSchema, req.body);
    await requireCompany(scope);
    const itemId = String(req.params.itemId ?? '');
    const { status, ...fields } = patch;
    const edits = Object.keys(fields).length > 0;
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asWeekly(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      if (doc.status === 'old') {
        throw new CeoHttpError(409, 'CEO_DOC_OLD');
      }
      if (edits && doc.status !== 'draft') {
        throw new CeoHttpError(409, 'CEO_DOC_LOCKED');
      }
      if (!doc.content.items.some((item) => item.id === itemId)) {
        throw notFound();
      }
      const content = {
        ...doc.content,
        items: doc.content.items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                ...fields,
                ...(status ? { status } : {}),
                editedByOwner: item.editedByOwner || edits,
              }
            : item,
        ),
      };
      const result = await db.saveCeoDocContent(scope, doc.id, content, {
        statuses: edits ? ['draft'] : ['draft', 'locked'],
        updatedAt: doc.updatedAt,
      });
      if (result.ok) {
        return result.value;
      }
      if (result.error.code === 'CEO_NOT_FOUND') {
        throw notFound();
      }
    }
    throw new CeoHttpError(409, 'CEO_CONFLICT');
  }

  async function uploadFile(req: CeoRequest, scope: CeoScope): Promise<CeoFile> {
    const upload = req.file;
    if (!upload?.buffer) {
      throw invalid();
    }
    const name = displayName(upload.originalname ?? '');
    const check = checkCeoUpload(name, upload.size ?? upload.buffer.length);
    if (!check.ok) {
      throw new CeoHttpError(400, check.error.code);
    }
    await requireCompany(scope);
    const fileId = newId();
    const target = ceoFilePath(
      deps.uploadDir,
      { userId: scope.userId, companyId: scope.companyId, fileId },
      check.ext,
    );
    let parsed;
    try {
      parsed = await parseCeoFile(check.kind, check.ext, upload.buffer, deps.extractPdf);
    } catch (error) {
      logger.error('[ceo] file parse failed', {
        errorName: error instanceof Error ? error.name : 'unknown',
      });
      parsed = {
        readStatus: 'unread' as const,
        summary: 'Không đọc được file',
        numbers: [],
        note: 'File hỏng hoặc định dạng lạ; em đã lưu nhưng không lấy được số.',
      };
    }
    await storeCeoFile(target, upload.buffer);
    return db.createCeoFile(scope, {
      id: fileId,
      name,
      mime: String(upload.mimetype ?? '').slice(0, 160),
      size: upload.buffer.length,
      kind: check.kind,
      ...parsed,
      storagePath: target,
    });
  }

  /** Only used when the database layer has no AOP store (unit tests); bounded so it cannot grow. */
  const aopFallbackStore = new Map<string, CeoAopBundle>();
  const aopKey = (scope: CeoScope): string => `${scope.userId}:${scope.companyId}`;

  async function readAopBundle(scope: CeoScope, hostCompany: CeoCompany): Promise<CeoAopBundle> {
    const existing =
      typeof db.getCeoAopModel === 'function'
        ? await db.getCeoAopModel(scope)
        : (aopFallbackStore.get(aopKey(scope)) ?? null);
    return (
      existing ?? {
        company: hydrateAopFromHostCompany(hostCompany),
        batches: [],
      }
    );
  }

  /** `intakeV2` left out keeps the stored chat session; the store returns what it now holds. */
  async function writeAopBundle(scope: CeoScope, bundle: CeoAopBundle): Promise<CeoAopBundle> {
    const validated: CeoAopBundle = {
      company: aop.Company.parse(bundle.company),
      batches: bundle.batches,
      ...(bundle.intakeV2 ? { intakeV2: bundle.intakeV2 } : {}),
    };
    if (typeof db.saveCeoAopModel === 'function') {
      return db.saveCeoAopModel(scope, validated);
    }
    const key = aopKey(scope);
    const previous = aopFallbackStore.get(key);
    const intakeV2 = validated.intakeV2 ?? previous?.intakeV2;
    const stored: CeoAopBundle = {
      ...validated,
      ...(intakeV2 ? { intakeV2 } : {}),
      updatedAt: now().toISOString(),
    };
    aopFallbackStore.delete(key);
    aopFallbackStore.set(key, stored);
    if (aopFallbackStore.size > AOP_FALLBACK_CAP) {
      const oldest = aopFallbackStore.keys().next().value;
      if (oldest !== undefined) {
        aopFallbackStore.delete(oldest);
      }
    }
    return stored;
  }

  async function run(
    operation: CeoOperation,
    req: CeoRequest,
    res: Response,
    userId: string,
  ): Promise<void> {
    const scope: CeoScope = { userId, companyId: String(req.params.companyId ?? '') };
    switch (operation) {
      case 'status':
        res.json({ mode: advisor.mode });
        return;
      case 'mcpManifest':
        res.json(getCeoMcpManifest());
        return;
      case 'companies':
        res.json({ items: await db.listCeoCompanies(userId) });
        return;
      case 'companyCreate': {
        const input = parse(ceoCompanyInputSchema, req.body);
        res.status(201).json(await db.createCeoCompany(userId, input));
        return;
      }
      case 'companyPatch': {
        const patch = parse(ceoCompanyPatchSchema, req.body);
        const updated = await db.updateCeoCompany(scope, patch);
        if (!updated) {
          throw notFound();
        }
        res.json(updated);
        return;
      }
      case 'overview': {
        const company = await requireCompany(scope);
        const planState = await db.getCeoPlanState(scope);
        const currentWeekOf = defaultPlanningWeekOf(now());
        const currentWeekly = planState.plan
          ? await db.findCeoWeekly(scope, planState.plan.id, currentWeekOf)
          : null;
        const weekly = currentWeekly ?? (await db.getLatestCeoWeekly(scope));
        const [plan, pendingPlan] = await Promise.all([
          hydrate(scope, company, planState.plan),
          hydrate(scope, company, planState.pendingPlan),
        ]);
        res.json({ company, ...planState, plan, pendingPlan, weekly });
        return;
      }
      case 'threads':
        await requireCompany(scope);
        res.json({ items: await db.listCeoThreads(scope) });
        return;
      case 'threadCreate':
        await requireCompany(scope);
        res.status(201).json(await db.createCeoThread(scope));
        return;
      case 'thread': {
        await requireCompany(scope);
        const thread = await db.getCeoThread(scope, String(req.params.threadId ?? ''));
        if (!thread) {
          throw notFound();
        }
        res.json(thread);
        return;
      }
      case 'message':
        res.json(await sendMessage(req, scope));
        return;
      case 'messageStream':
        await streamMessage(req, res, scope);
        return;
      case 'docs': {
        const query = parse(docsQuery, req.query);
        await requireCompany(scope);
        res.json({ items: await db.listCeoDocs(scope, query) });
        return;
      }
      case 'doc': {
        const company = await requireCompany(scope);
        const doc = await db.getCeoDoc(scope, String(req.params.docId ?? ''));
        if (!doc) {
          throw notFound();
        }
        res.json(doc.kind === 'annual_plan' ? await hydrate(scope, company, doc) : doc);
        return;
      }
      case 'docShare':
        res.json(await shareDossier(req, scope));
        return;
      case 'publicDossier':
        res.json(await publicDossier(String(req.params.token ?? '')));
        return;
      case 'docLock': {
        await requireCompany(scope);
        const result = await db.lockCeoDoc(scope, String(req.params.docId ?? ''), now());
        if (!result.ok) {
          throw result.error.code === 'CEO_NOT_FOUND'
            ? notFound()
            : new CeoHttpError(409, result.error.code);
        }
        res.json(result.value);
        return;
      }
      case 'weekly': {
        const input = parse(ceoWeeklyCreateInputSchema, req.body);
        await requireCompany(scope);
        const plan = asPlan(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
        if (!plan) {
          throw notFound();
        }
        if (plan.status !== 'locked') {
          throw new CeoHttpError(409, 'CEO_PLAN_NOT_LOCKED');
        }
        res.json(await ensureWeekly(scope, plan, undefined, undefined, input));
        return;
      }
      case 'leanPatch':
        res.json(await patchLean(req, scope));
        return;
      case 'actualsPatch':
        res.json(await patchActuals(req, scope));
        return;
      case 'targetPatch':
        res.json(await patchTarget(req, scope));
        return;
      case 'blocksPatch':
        res.json(await patchBlocks(req, scope));
        return;
      case 'flowsPatch':
        res.json(await patchFlows(req, scope));
        return;
      case 'fastOnboard':
        res.status(201).json(await fastOnboard(req, scope));
        return;
      case 'itemCreate':
        res.status(201).json(await createItem(req, scope));
        return;
      case 'itemsAcceptAll':
        res.json(await acceptAllItems(req, scope));
        return;
      case 'itemPatch':
        res.json(await patchItem(req, scope));
        return;
      case 'fileUpload':
        res.status(201).json(await uploadFile(req, scope));
        return;
      case 'files': {
        const query = parse(filesQuery, req.query);
        await requireCompany(scope);
        res.json({ items: await db.listCeoFiles(scope, query) });
        return;
      }
      case 'file': {
        await requireCompany(scope);
        const file = await db.getCeoFile(scope, String(req.params.fileId ?? ''));
        if (!file) {
          throw notFound();
        }
        res.json(file);
        return;
      }
      case 'aopGet': {
        const hostCompany = await requireCompany(scope);
        const stored = await readAopBundle(scope, hostCompany);
        const evaluated = aop.evaluateCompany(stored.company);
        res.json({
          company: stored.company,
          batches: stored.batches,
          ...(stored.intakeV2 ? { intakeV2: stored.intakeV2 } : {}),
          ...(stored.updatedAt ? { updatedAt: stored.updatedAt } : {}),
          summary: aop.summarize(evaluated),
          explanations: aop.explain(evaluated),
        });
        return;
      }
      case 'aopSave': {
        await requireCompany(scope);
        const body = (req.body ?? {}) as {
          company?: unknown;
          batches?: unknown;
          intakeV2?: unknown;
        };
        const checked = aop.Company.safeParse(body.company);
        if (!checked.success) {
          throw new CeoHttpError(
            400,
            'CEO_INVALID_AOP',
            'Dữ liệu kế hoạch năm chưa đúng định dạng.',
          );
        }
        let parsedIntake: aop.IntakeV2SessionState | undefined;
        if (body.intakeV2 !== undefined) {
          const intakeCheck = aop.IntakeV2SessionSchema.safeParse(body.intakeV2);
          if (!intakeCheck.success) {
            throw new CeoHttpError(
              400,
              'CEO_INVALID_INTAKE',
              'Trạng thái cửa vào trò chuyện chưa đúng định dạng.',
            );
          }
          parsedIntake = intakeCheck.data;
        }
        const saved = await writeAopBundle(scope, {
          company: checked.data,
          batches: cleanAopBatches(body.batches),
          ...(parsedIntake ? { intakeV2: parsedIntake } : {}),
        });
        const evaluated = aop.evaluateCompany(saved.company);
        res.json({
          company: saved.company,
          batches: saved.batches,
          ...(saved.intakeV2 ? { intakeV2: saved.intakeV2 } : {}),
          ...(saved.updatedAt ? { updatedAt: saved.updatedAt } : {}),
          summary: aop.summarize(evaluated),
          explanations: aop.explain(evaluated),
        });
        return;
      }
      case 'aopIngest': {
        const body = (req.body ?? {}) as Record<string, unknown>;
        if (body.kind === 'website') {
          let directory: aop.PiiDirectory | undefined;
          if (!aop.isStatelessPreviewOrDraftId(scope.companyId)) {
            const hostCompany = await requireCompany(scope);
            const current = await readAopBundle(scope, hostCompany);
            const baseDir = aop.extractKnownDirectoryFromCompany(current.company);
            directory = {
              ...baseDir,
              companyNames: [
                ...(baseDir.companyNames ?? []),
                hostCompany.name,
                current.intakeV2?.profile.name ?? '',
              ].filter(Boolean),
            };
          }
          const rawUrl = typeof body.url === 'string' ? body.url : '';
          const inspected = await inspectPublicWebsiteForIntake(rawUrl, undefined, {
            ai: deps.ai,
            siteCache: deps.siteCache,
            directory,
          });
          if (!inspected.ok) {
            throw new CeoHttpError(400, inspected.code, inspected.message);
          }
          res.status(200).json(inspected);
          return;
        }
        if (body.kind === 'intake_xlsx') {
          if (!aop.isStatelessPreviewOrDraftId(scope.companyId)) {
            await requireCompany(scope);
          }
          const rawB64 = typeof body.base64 === 'string' ? body.base64 : '';
          const buf = Buffer.from(rawB64, 'base64');
          const parsed = parseIntakeWorkbookBuffer(
            typeof body.sourceName === 'string' ? body.sourceName : 'Tệp Excel',
            buf,
            typeof body.wcLabel === 'string' ? body.wcLabel : undefined,
            typeof body.unitName === 'string' ? body.unitName : undefined,
          );
          if (!parsed.ok) {
            throw new CeoHttpError(400, 'CEO_INVALID_TABLE', parsed.error);
          }
          res.status(200).json(parsed);
          return;
        }
        const hostCompany = await requireCompany(scope);
        const current = await readAopBundle(scope, hostCompany);
        if (body.kind === 'xlsx') {
          const rawB64 = typeof body.base64 === 'string' ? body.base64 : '';
          const buf = Buffer.from(rawB64, 'base64');
          const outcome = ingestWorkbookBuffer(
            current.company,
            typeof body.sourceName === 'string' ? body.sourceName : 'Tệp Excel',
            buf,
            now(),
          );
          if (!outcome.ok) {
            throw new CeoHttpError(400, outcome.error.code, outcome.error.message);
          }
          const saved = await writeAopBundle(scope, {
            company: outcome.value.company,
            batches: [outcome.value.batch, ...current.batches],
          });
          res.status(201).json({
            company: saved.company,
            batches: saved.batches,
            summary: outcome.value.summary,
            headlineDelta: outcome.value.headlineDelta,
          });
          return;
        }
        if (body.kind === 'tabular') {
          const outcome = ingestTabularDelimited(
            current.company,
            typeof body.sourceName === 'string' ? body.sourceName : 'Tệp bảng tính',
            typeof body.rawText === 'string' ? body.rawText : '',
            now(),
          );
          if (!outcome.ok) {
            throw new CeoHttpError(400, outcome.error.code, outcome.error.message);
          }
          const saved = await writeAopBundle(scope, {
            company: outcome.value.company,
            batches: [outcome.value.batch, ...current.batches],
          });
          res.status(201).json({
            company: saved.company,
            batches: saved.batches,
            summary: outcome.value.summary,
            headlineDelta: outcome.value.headlineDelta,
          });
          return;
        }
        const outcome = ingestEightNumbers(current.company, body, now());
        if (!outcome.ok) {
          throw new CeoHttpError(400, outcome.error.code, outcome.error.message);
        }
        const saved = await writeAopBundle(scope, {
          company: outcome.value.company,
          batches: [outcome.value.batch, ...current.batches],
        });
        res.status(201).json({
          company: saved.company,
          batches: saved.batches,
          summary: outcome.value.summary,
          firstInsight: outcome.value.firstInsight,
          explanations: outcome.value.explanations,
        });
        return;
      }
      case 'aopUnderstand': {
        const hostCompany = await requireCompany(scope);
        const parsed = aop.AiUnderstandRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw invalid();
        }
        const { bundle: current, directory } = await loadBundleAndSeededDirectory(
          scope,
          hostCompany,
        );
        const stored = current.intakeV2;
        const profile = {
          ...(stored?.profile ?? {}),
          ...(parsed.data.profile as Partial<aop.IntakeCompanyProfile>),
        } as aop.IntakeCompanyProfile;
        const facts = {
          ...(stored?.facts ?? aop.makeEmptyFacts()),
          ...(parsed.data.facts as Partial<Record<aop.FactKey, aop.FactEntry>>),
        } as Record<aop.FactKey, aop.FactEntry>;
        res.status(200).json(
          await understandMessage(
            deps.ai,
            {
              text: parsed.data.text,
              profile,
              facts,
              lastQuestion: parsed.data.lastQuestion,
            },
            undefined,
            directory,
          ),
        );
        return;
      }
      case 'aopAdvise': {
        const hostCompany = await requireCompany(scope);
        const { bundle: current, directory } = await loadBundleAndSeededDirectory(
          scope,
          hostCompany,
        );
        if (wantsChat(req.body)) {
          const research: ResearchDeps | undefined = deps.research && {
            verifyUrl: fetchProbe(),
            readPages: fetchPages(),
            ...deps.research,
            directory,
            readSite: (url) =>
              readSiteSeed(url, { ai: deps.ai, siteCache: deps.siteCache, directory }),
          };
          if (
            (await chatPost(
              { ai: deps.ai, research, now: deps.now, directory },
              req,
              res,
              scope,
            )) === 'invalid'
          ) {
            throw invalid();
          }
          return;
        }
        const parsed = aop.AiAdviseRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw invalid();
        }
        const template = (): string => {
          const answer = aop.answerQuestion(
            parsed.data.question,
            current.company,
            aop.evaluateCompany(current.company),
            current.intakeV2?.facts,
          );
          return answer?.understood ? answer.text : contextTemplate(parsed.data.context);
        };
        res
          .status(200)
          .json(await adviseGrounded(deps.ai, parsed.data, template, undefined, directory));
        return;
      }
      case 'aopResearch':
      case 'aopResearchGet': {
        const hostCompany = await requireCompany(scope);
        if (!deps.research) {
          throw new CeoHttpError(
            503,
            'CEO_RESEARCH_UNAVAILABLE',
            'Tính năng nghiên cứu trên web chưa bật.',
          );
        }
        const { directory } = await loadBundleAndSeededDirectory(scope, hostCompany);
        const research: ResearchDeps = {
          verifyUrl: fetchProbe(),
          readPages: fetchPages(),
          ...deps.research,
          directory,
          readSite: (url) =>
            readSiteSeed(url, { ai: deps.ai, siteCache: deps.siteCache, directory }),
        };
        const outcome =
          operation === 'aopResearch'
            ? await researchPost(research, req, res, scope)
            : await researchGet(research, req, res, scope, String(req.params.jobId ?? ''));
        if (outcome === 'invalid') throw invalid();
        if (outcome === 'notfound') throw notFound();
        return;
      }
      case 'aopOverride': {
        const hostCompany = await requireCompany(scope);
        const current = await readAopBundle(scope, hostCompany);
        const outcome = applyAopAction(current.company, req.body, now());
        if (!outcome.ok) {
          throw new CeoHttpError(400, outcome.error.code, outcome.error.message);
        }
        const saved = await writeAopBundle(scope, {
          company: outcome.value.company,
          batches: current.batches,
        });
        res.json({
          company: saved.company,
          batches: saved.batches,
          summary: outcome.value.summary,
        });
        return;
      }
    }
  }

  return (operation) =>
    async (req: CeoRequest, res: Response): Promise<void> => {
      const userId = req.user?.id;
      if (!userId && operation !== 'publicDossier') {
        res.status(401).json({ code: 'CEO_UNAUTHORIZED' });
        return;
      }
      try {
        await run(operation, req, res, String(userId ?? ''));
      } catch (error) {
        if (res.headersSent) {
          return;
        }
        if (error instanceof CeoHttpError) {
          res
            .status(error.status)
            .json(
              error.messageText
                ? { code: error.code, message: error.messageText }
                : { code: error.code },
            );
          return;
        }
        if (error instanceof CeoAdvisorError) {
          logger.error('[ceo] advisor failed', { operation, code: error.code });
          res.status(502).json({ code: error.code });
          return;
        }
        const code = (error as { code?: unknown } | null)?.code;
        if (code === 'CEO_INVALID_CONTENT') {
          res.status(400).json({ code: 'CEO_INVALID' });
          return;
        }
        logger.error('[ceo] request failed', {
          operation,
          errorName: error instanceof Error ? error.name : 'unknown',
          ...(typeof code === 'string' || typeof code === 'number' ? { errorCode: code } : {}),
        });
        res.status(500).json({ code: 'CEO_INTERNAL' });
      }
    };
}

/** Maps multer failures on the upload route to the CEO error contract. */
export const ceoUploadErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ code: 'CEO_FILE_TOO_LARGE' });
    return;
  }
  if (typeof code === 'string' && code.startsWith('LIMIT_')) {
    res.status(400).json({ code: 'CEO_INVALID' });
    return;
  }
  next(error);
};
