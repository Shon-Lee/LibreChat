import { aop } from 'librechat-data-provider';
import type { Request, Response } from 'express';
import type { ResearchDeps, ResearchJob, ResearchScope } from '../research';
import type { ChatDeps } from './run';
import { createCitedReader, createTitleReader } from './pages';
import { normalizeHost } from '../research';
import { parseChatRequest } from './parse';
import { adviseChat } from './run';

/** Một dòng chú thích SSE định kỳ: biên không coi luồng là im lặng (cùng nhịp với luồng nghiên cứu). */
const KEEPALIVE_MS = 15_000;

export type ChatHttpOutcome = 'ok' | 'invalid';

type Context = Pick<ChatDeps, 'ai' | 'now'> & {
  research?: ResearchDeps;
  directory?: aop.PiiDirectory;
  companyJobs?: ResearchJob[];
};

/**
 * Hồ sơ mới nhất của công ty và danh bạ tên riêng rút từ các yêu cầu nghiên cứu đã lưu (M1 & M-4):
 * tái sử dụng danh sách job đã đọc ở tầng handler để không đọc lại lần hai hoặc nuốt lỗi ngầm;
 * khi được gọi độc lập mà chưa có `preloadedJobs`, đọc trực tiếp và để lỗi nổi lên (fail closed).
 */
async function loadDossierAndSeededDirectory(
  research: ResearchDeps | undefined,
  scope: ResearchScope,
  jobId?: string,
  host?: string,
  baseDirectory?: aop.PiiDirectory,
  preloadedJobs?: ResearchJob[],
): Promise<{ dossier: ChatDeps['dossier']; directory?: aop.PiiDirectory }> {
  if (!research) return { dossier: null, directory: baseDirectory };
  const hostName = host ? normalizeHost(host) : null;
  const companyJobs: ResearchJob[] =
    preloadedJobs ?? (research.store.listCompanyJobs ? await research.store.listCompanyJobs(scope) : []);
  const job = jobId
    ? await research.store.getJob(scope, jobId)
    : hostName
      ? await research.store.findLatestJob(scope, hostName)
      : (companyJobs.find((j) => j.status !== 'running') ?? companyJobs[0] ?? null);
  const seedTexts: string[] = [];
  const seenJobIds = new Set<string>();
  for (const candidate of [...(job ? [job] : []), ...companyJobs]) {
    if (!candidate || seenJobIds.has(candidate.id)) continue;
    seenJobIds.add(candidate.id);
    if (candidate.request?.text) {
      seedTexts.push(candidate.request.text);
    }
    for (const ans of candidate.request?.ownerAnswers ?? []) {
      if (ans?.answer) {
        seedTexts.push(ans.answer);
      }
    }
  }
  const researchNames = aop.extractNamesFromTexts(seedTexts, baseDirectory);
  const directory: aop.PiiDirectory | undefined =
    researchNames.length > 0
      ? {
          ...baseDirectory,
          names: [...new Set([...(baseDirectory?.names ?? []), ...researchNames])],
        }
      : baseDirectory;
  const dossier = !job
    ? null
    : job.dossier
      ? job.dossier
      : job.items.length
        ? { items: job.items, openQuestions: [] }
        : null;
  return { dossier, directory };
}

export function restoreChatEvent(
  event: aop.AiChatEvent,
  masker?: aop.PiiMasker,
): aop.AiChatEvent {
  if (!masker) return event;
  const cleanOr = (s: string, fallback: string): string =>
    aop.restoreCleanString(masker, s) ?? fallback;
  if (event.type === 'step') {
    const query =
      event.query !== undefined
        ? (aop.restoreCleanString(masker, event.query) ?? undefined)
        : undefined;
    const source = event.source
      ? {
          host: event.source.host,
          ...(event.source.title
            ? { title: cleanOr(event.source.title, event.source.host) }
            : {}),
        }
      : undefined;
    const { query: _q, source: _s, ...rest } = event;
    return {
      ...rest,
      label: cleanOr(event.label, 'Đang tra cứu thông tin'),
      ...(query !== undefined ? { query } : {}),
      ...(source !== undefined ? { source } : {}),
    };
  }
  if (event.type === 'done') {
    return {
      ...event,
      answer: cleanOr(event.answer, 'Chưa có đủ dữ liệu hợp lệ để hiển thị.'),
      asks: event.asks.flatMap((a) => {
        const q = aop.restoreCleanString(masker, a.question);
        const u = a.unit !== undefined ? aop.restoreCleanString(masker, a.unit) : undefined;
        if (!q || (a.unit !== undefined && u === null)) return [];
        return [{ question: q, ...(u ? { unit: u } : {}) }];
      }),
      computed: event.computed.flatMap((c) => {
        const label = aop.restoreCleanString(masker, c.label);
        const text = aop.restoreCleanString(masker, c.text);
        return label && text ? [{ label, text }] : [];
      }),
      citations: event.citations.map((c) => ({
        ...c,
        title: cleanOr(c.title, c.elementId ?? 'Nguồn tham khảo'),
      })),
      ownerFacts: event.ownerFacts.flatMap((f) => {
        const clean = aop.restoreCleanString(masker, f);
        return clean ? [clean] : [];
      }),
    };
  }
  const extraMsg = (event as { message?: unknown }).message;
  if (typeof extraMsg === 'string') {
    return {
      ...event,
      message: cleanOr(extraMsg, 'Chưa trả lời được lúc này.'),
    } as aop.AiChatEvent;
  }
  return event;
}

/**
 * POST .../aop/advise với `stream: true`: một luồng `step` (đang làm gì) rồi đúng một `done` (câu trả lời) hay `error`.
 * Yêu cầu qua `parseChatRequest`, nên chữ đã lọc thông tin cá nhân trước khi tới mô hình hay câu tìm web.
 */
export async function chatPost(
  ctx: Context,
  req: Request,
  res: Response,
  scope: ResearchScope,
): Promise<ChatHttpOutcome> {
  const precheck = aop.AiChatRequestSchema.safeParse(req.body);
  if (!precheck.success) return 'invalid';
  const { dossier, directory } = await loadDossierAndSeededDirectory(
    ctx.research,
    scope,
    precheck.data.jobId,
    precheck.data.host,
    ctx.directory,
    ctx.companyJobs,
  );
  const input = parseChatRequest(req.body, directory);
  if (!input) return 'invalid';
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  const timer = setInterval(() => {
    if (!res.writableEnded) res.write(': keepalive\n\n');
  }, KEEPALIVE_MS);
  (timer as { unref?: () => void }).unref?.();
  const emit = (event: aop.AiChatEvent): void => {
    if (res.writableEnded) return;
    const restored = restoreChatEvent(event, input.masker);
    res.write(`event: ${restored.type}\ndata: ${JSON.stringify(restored)}\n\n`);
  };
  try {
    await adviseChat(
      {
        ai: ctx.ai,
        research: ctx.research?.client,
        dossier,
        readPage: createCitedReader(ctx.research?.readPages),
        readTitle: createTitleReader(),
        now: ctx.now,
      },
      input,
      emit,
    );
  } catch {
    // Không bao giờ đưa nội dung lỗi ra ngoài: chỉ mã ổn định.
    emit({ type: 'error', code: 'CEO_CHAT_FAILED' });
  } finally {
    clearInterval(timer);
    res.end();
  }
  return 'ok';
}
