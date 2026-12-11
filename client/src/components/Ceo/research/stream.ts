import { aop, request } from 'librechat-data-provider';

export type ResearchEvent = aop.ResearchStreamEvent;

/** The groups a partial rerun can name; the server reruns only these and keeps the rest. */
export type RetryGroup = 'macro' | 'industry' | 'company' | 'regulation' | 'synthesis';

export interface ResearchBody {
  url?: string;
  text?: string;
  refresh?: boolean;
  retry?: RetryGroup[];
  jobId?: string;
  /** The numbers the owner gave for F4 kinds that waited for them; sent with a synthesis rerun. */
  ownerAnswers?: aop.OwnerKindAnswer[];
}

/** What the GET snapshot carries; older servers name the error `message`, the contract says `errorMessage`. */
export interface ResearchSnapshot {
  id: string;
  host?: string;
  status: 'running' | 'done' | 'error';
  steps: string[];
  /** Same order and length as `steps`, with the section, phase and source of each. */
  stepEvents?: aop.ResearchStep[];
  items: aop.DossierItem[];
  failures: aop.DossierFailure[];
  dossier?: aop.Dossier;
  message?: string;
  errorMessage?: string;
  /** `CEO_AI_QUOTA` when the run stopped because the AI service is paused. */
  errorCode?: 'CEO_AI_QUOTA';
}

const base = (companyId: string) =>
  `/api/ceo/companies/${encodeURIComponent(companyId)}/aop/research`;

/** Any server-sent event of the `aop` routes: the data is the whole event object, `type` included. */
type StreamEvent = { type: string };

/** Reads one `event:`/`data:` block; the data is the whole event object. */
export function parseBlock<E extends StreamEvent = ResearchEvent>(block: string): E | null {
  let type = '';
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('event:')) {
      type = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      data.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (data.length === 0) {
    return null;
  }
  try {
    const parsed = JSON.parse(data.join('\n')) as { type?: string };
    const kind = parsed.type ?? type;
    if (!kind) {
      return null;
    }
    return { ...parsed, type: kind } as E;
  } catch {
    return null;
  }
}

/** Splits a growing text buffer into complete blocks; returns the events and the unfinished tail. */
export function splitBlocks<E extends StreamEvent = ResearchEvent>(
  buffer: string,
): { events: E[]; rest: string } {
  const parts = buffer.split(/\r?\n\r?\n/);
  const rest = parts.pop() ?? '';
  const events: E[] = [];
  for (const part of parts) {
    const event = parseBlock<E>(part);
    if (event) {
      events.push(event);
    }
  }
  return { events, rest };
}

/** Feeds every event of a streamed response to `onEvent`; resolves when the server closes the stream. */
export async function readStream<E extends StreamEvent = ResearchEvent>(
  res: Response,
  onEvent: (event: E) => void,
): Promise<void> {
  if (!res.body) {
    const { events } = splitBlocks<E>(`${await res.text()}\n\n`);
    events.forEach(onEvent);
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = splitBlocks<E>(buffer);
    buffer = rest;
    events.forEach(onEvent);
  }
  const { events } = splitBlocks<E>(`${buffer}${decoder.decode()}\n\n`);
  events.forEach(onEvent);
}

export const RESEARCH_SEED_UNAVAILABLE_CODE = 'ceo_seed_unavailable';
export const RESEARCH_SEED_UNAVAILABLE_MESSAGE =
  'Máy chủ chưa sẵn sàng để hỏi dịch vụ AI an toàn nên chưa tìm hiểu được. Anh/chị bấm Thử lại sau ít phút.';

export class ResearchHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly serverMessage?: string,
  ) {
    super(code ? `research ${status} (${code})` : `research ${status}`);
  }
}

async function readResearchHttpError(res: Response): Promise<ResearchHttpError> {
  let code: string | undefined;
  let serverMessage: string | undefined;
  try {
    const body = (await res.json()) as { code?: unknown; message?: unknown };
    if (typeof body?.code === 'string') {
      code = body.code;
    }
    if (typeof body?.message === 'string') {
      serverMessage = body.message;
    }
  } catch {
    /* non-json error body */
  }
  return new ResearchHttpError(res.status, code, serverMessage);
}

/** POST: starts a job (or joins the running one for this host) and streams it. */
export async function postResearch(
  companyId: string,
  body: ResearchBody,
  onEvent: (event: ResearchEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await request.authenticatedFetch(base(companyId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    credentials: 'include',
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    throw await readResearchHttpError(res);
  }
  await readStream(res, onEvent);
}

/** GET ?stream=1: replays what the job already sent, then follows it live. */
export async function followResearch(
  companyId: string,
  jobId: string,
  onEvent: (event: ResearchEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await request.authenticatedFetch(
    `${base(companyId)}/${encodeURIComponent(jobId)}?stream=1`,
    {
      headers: { Accept: 'text/event-stream' },
      credentials: 'include',
      signal,
    },
  );
  if (!res.ok) {
    throw await readResearchHttpError(res);
  }
  await readStream(res, onEvent);
}

/** GET without the stream: where the job stands now. */
export async function snapshotResearch(
  companyId: string,
  jobId: string,
  signal: AbortSignal,
): Promise<ResearchSnapshot> {
  const res = await request.authenticatedFetch(`${base(companyId)}/${encodeURIComponent(jobId)}`, {
    credentials: 'include',
    signal,
  });
  if (!res.ok) {
    throw await readResearchHttpError(res);
  }
  return (await res.json()) as ResearchSnapshot;
}
