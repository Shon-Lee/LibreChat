import { z } from 'zod';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  CEO_LIMITS,
  ceoWeekOf,
  foldVietnamese,
  ceoSkillModeSchema,
  ceoLeanPatchSchema,
  ceoTargetPatchSchema,
  ceoCompanyPatchSchema,
  ceoCompanyInputSchema,
  ceoWeeklyItemPatchSchema,
  ceoWeeklyItemCreateSchema,
  ceoWeeklyCreateInputSchema,
} from 'librechat-data-provider';
import type {
  CeoDoc,
  CeoFile,
  CeoMessage,
  CeoPlanDoc,
  CeoWeeklyDoc,
  CeoWeeklyDraft,
  CeoStreamEvent,
  CeoCursorTarget,
  CeoLeanDecisions,
} from 'librechat-data-provider';
import type { Request, Response, RequestHandler, ErrorRequestHandler } from 'express';
import type { CeoScope, CeoMethods } from '@librechat/data-schemas';
import type { AdvisorTurn, CeoAdvisor } from './advisor/types';
import type { PdfTextExtractor } from './files';
import { assignPlanIds, assignWeeklyIds, planTitle, weeklyTitle } from './content';
import { checkCeoUpload, parseCeoFile, ceoFilePath, storeCeoFile } from './files';
import { executeConsultingPlaybook, routeConsultingSkill } from './skills';
import { buildWeeklyDraft } from './advisor/templates';
import { CeoAdvisorError } from './advisor/types';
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
  | 'weekly'
  | 'leanPatch'
  | 'targetPatch'
  | 'itemCreate'
  | 'itemsAcceptAll'
  | 'itemPatch'
  | 'fileUpload'
  | 'files'
  | 'file';

export interface CeoLogger {
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface CeoHandlerDependencies {
  db: CeoMethods;
  advisor: CeoAdvisor;
  /** Root directory for uploaded bytes (`<root>/<userId>/<companyId>/<fileId><ext>`). */
  uploadDir: string;
  logger: CeoLogger;
  now?: () => Date;
  extractPdf?: PdfTextExtractor;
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

function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    throw invalid();
  }
  return result.data;
}

const newId = () => randomBytes(12).toString('hex');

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
    const turn = await advisor.reply({
      company,
      history: thread.messages.slice(-HISTORY),
      text: body.text,
      files,
      ...(body.skillMode ? { skillMode: body.skillMode } : {}),
      plan: planState.plan,
      pendingPlan: planState.pendingPlan,
      now: ownerAt,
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
    const saved = await saveTurnDoc(scope, turn, { ...planState, files, threadId: thread.id });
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
      const turn = await advisor.reply({
        company,
        history: recentHistory,
        text: body.text,
        files,
        ...(body.skillMode ? { skillMode: body.skillMode } : {}),
        plan: planState.plan,
        pendingPlan: planState.pendingPlan,
        now: ownerAt,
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
      const saved = await saveTurnDoc(scope, turn, { ...planState, files, threadId: thread.id });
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
      if (error instanceof CeoAdvisorError) {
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

  async function patchTarget(req: CeoRequest, scope: CeoScope): Promise<unknown> {
    const patch = parse(ceoTargetPatchSchema, req.body);
    await requireCompany(scope);
    const targetId = String(req.params.targetId ?? '');
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const doc = asPlan(await db.getCeoDoc(scope, String(req.params.docId ?? '')));
      if (!doc) {
        throw notFound();
      }
      if (doc.status !== 'draft') {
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
            t.id === targetId ? { ...t, ...patch, source: 'owner' as const } : t,
          ),
        })),
      };
      const result = await db.saveCeoDocContent(scope, doc.id, content, {
        statuses: ['draft'],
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
        const [planState, weekly] = await Promise.all([
          db.getCeoPlanState(scope),
          db.getLatestCeoWeekly(scope),
        ]);
        res.json({ company, ...planState, weekly });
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
        await requireCompany(scope);
        const doc = await db.getCeoDoc(scope, String(req.params.docId ?? ''));
        if (!doc) {
          throw notFound();
        }
        res.json(doc);
        return;
      }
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
      case 'targetPatch':
        res.json(await patchTarget(req, scope));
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
    }
  }

  return (operation) =>
    async (req: CeoRequest, res: Response): Promise<void> => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ code: 'CEO_UNAUTHORIZED' });
        return;
      }
      try {
        await run(operation, req, res, String(userId));
      } catch (error) {
        if (res.headersSent) {
          return;
        }
        if (error instanceof CeoHttpError) {
          res.status(error.status).json({ code: error.code });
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
