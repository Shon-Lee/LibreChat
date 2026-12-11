import { aop } from 'librechat-data-provider';
import type { Request, Response } from 'express';
import type { ResearchDeps, ResearchEvent, ResearchScope } from './pipeline';
import { attachResearch, snapshotJob, startResearch } from './pipeline';

export type ResearchHttpOutcome = 'ok' | 'invalid' | 'notfound';

/** Một dòng chú thích SSE gửi định kỳ: trình duyệt bỏ qua, nhưng proxy và biên không coi luồng là im lặng quá lâu (biên thường cắt sau khoảng 100 giây). */
export const KEEPALIVE_MS = 15_000;

export interface Stream {
  emit: (event: ResearchEvent) => void;
  stop: () => void;
}

export function openStream(res: Response, keepaliveMs: number = KEEPALIVE_MS): Stream {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  const timer = setInterval(() => {
    if (!res.writableEnded) res.write(': keepalive\n\n');
  }, keepaliveMs);
  (timer as { unref?: () => void }).unref?.();
  return {
    emit: (event) => {
      if (!res.writableEnded) {
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      }
    },
    stop: () => clearInterval(timer),
  };
}

/**
 * POST .../aop/research: một luồng sự kiện (`job`, `step`, `item`, `done`, `error`). Việc chạy tiếp và lưu từng lượt
 * dù người xem đóng trang; tải lại thì GET .../research/:jobId nối vào.
 */
export async function researchPost(
  deps: ResearchDeps,
  req: Request,
  res: Response,
  scope: ResearchScope,
): Promise<ResearchHttpOutcome> {
  const parsed = aop.ResearchRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) return 'invalid';
  const { request: safeRequest, masker } = aop.pseudonymizeResearchRequest(parsed.data);
  aop.logScrub('ceo_research_http', masker);
  let closed = false;
  req.on('close', () => {
    closed = true;
  });
  const stream = openStream(res);
  const emit = (event: ResearchEvent): void => {
    if (!closed) stream.emit(event);
  };
  try {
    const outcome = await startResearch(deps, scope, safeRequest, emit);
    return outcome === 'invalid' ? 'invalid' : 'ok';
  } finally {
    stream.stop();
  }
}

/** GET .../aop/research/:jobId: ảnh chụp JSON, hoặc với `?stream=1` thì nối vào luồng. */
export async function researchGet(
  deps: ResearchDeps,
  req: Request,
  res: Response,
  scope: ResearchScope,
  jobId: string,
): Promise<ResearchHttpOutcome> {
  const wantsStream = req.query?.stream === '1';
  if (!wantsStream) {
    const job = await deps.store.getJob(scope, jobId);
    if (!job) return 'notfound';
    res.status(200).json(snapshotJob(job));
    return 'ok';
  }
  const job = await deps.store.getJob(scope, jobId);
  if (!job) return 'notfound';
  let closed = false;
  req.on('close', () => {
    closed = true;
  });
  const stream = openStream(res);
  try {
    await attachResearch(
      deps,
      scope,
      jobId,
      (event) => (closed ? undefined : stream.emit(event)),
      () => closed,
    );
  } finally {
    stream.stop();
  }
  return 'ok';
}
