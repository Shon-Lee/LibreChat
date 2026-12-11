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
  const restoreText = (s: string): string => (input.masker ? input.masker.restore(s) : s);
  const emit = (event: aop.AiChatEvent): void => {
    if (res.writableEnded) return;
    const restored: aop.AiChatEvent =
      event.type === 'done'
        ? {
            ...event,
            answer: restoreText(event.answer),
            asks: event.asks.map((a) => ({ ...a, question: restoreText(a.question) })),
            ownerFacts: event.ownerFacts.map(restoreText),
          }
        : event;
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
