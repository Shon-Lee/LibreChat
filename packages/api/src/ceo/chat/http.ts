import { aop } from 'librechat-data-provider';
import type { Request, Response } from 'express';
import type { ResearchDeps, ResearchScope } from '../research';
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
};

/** Hồ sơ mới nhất của công ty: theo `jobId` nếu có, không thì theo tên miền; chưa có thì chat chỉ dựa vào web. */
async function loadDossier(
  research: ResearchDeps | undefined,
  scope: ResearchScope,
  jobId?: string,
  host?: string,
): Promise<ChatDeps['dossier']> {
  if (!research) return null;
  const hostName = host ? normalizeHost(host) : null;
  const job = jobId
    ? await research.store.getJob(scope, jobId)
    : hostName
      ? await research.store.findLatestJob(scope, hostName)
      : null;
  if (!job) return null;
  if (job.dossier) return job.dossier;
  return job.items.length ? { items: job.items, openQuestions: [] } : null;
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
  const input = parseChatRequest(req.body, ctx.directory);
  if (!input) return 'invalid';
  const dossier = await loadDossier(ctx.research, scope, input.jobId, input.host);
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
