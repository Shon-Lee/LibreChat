import { aop, request } from 'librechat-data-provider';
import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { createStorageAtom } from '~/store/jotai-utils';
import { readStream } from '../research/stream';
import { readRecord } from '../research/store';
import { aiUrl, SEED_UNAVAILABLE_CODE } from './ai';

/**
 * The free chat (AI-CONTRACT §3b): a typed question goes to `/aop/advise` with `stream: true`, the
 * research it should read (`jobId` or `host`), the last turns and what the owner said before. The
 * steps arrive live; the answer, its sources, the sums code did and the numbers it still needs come
 * with `done`. What the transcript cannot hold (sources, sums, asks) is kept here by turn.
 */

/** Shown for `CEO_CHAT_FAILED`, any other code, and a stream that ends without an answer. */
export const CHAT_FAILED_TEXT = 'Quân sư chưa trả lời được lần này, anh/chị hỏi lại sau.';

export const CHAT_SEED_UNAVAILABLE_TEXT =
  'Câu này cần dịch vụ AI, máy chủ chưa sẵn sàng để hỏi an toàn. Anh/chị hỏi lại sau ít phút.';

export const RATE_LIMITED_CODE = 'CEO_RATE_LIMITED';

export const CHAT_RATE_LIMITED_TEXT =
  'Anh/chị gửi hơi nhanh trong giờ này. Hệ thống vẫn giữ bản tính theo luật; chờ ít phút rồi hỏi tiếp nhé.';

/**
 * What a failed question says. The paused AI service names itself: the one notice when the pause is
 * first seen (`first`), else the short answer, so the same fact never shows twice in a row. Anything
 * else is the general line.
 */
export const chatFailureText = (code?: string, first = false): string => {
  if (code === SEED_UNAVAILABLE_CODE) {
    return CHAT_SEED_UNAVAILABLE_TEXT;
  }
  if (code === RATE_LIMITED_CODE || code === 'ANON_RATE_LIMITED') {
    return CHAT_RATE_LIMITED_TEXT;
  }
  if (code !== aop.AI_QUOTA_CODE) {
    return CHAT_FAILED_TEXT;
  }
  return first ? aop.AI_QUOTA_NOTICE : aop.AI_QUOTA_ASK;
};

/**
 * A what-if when the adviser cannot be reached: the rules have no numbers of their own for it, and an
 * assumption changed outright still recomputes the plan.
 */
export const CHAT_OFFLINE_TEXT =
  'Câu hỏi này cần quân sư trả lời mà lúc này chưa kết nối được. Anh/chị hỏi lại sau, hoặc đổi thẳng giả định (vd: tăng giá 5%) để xem bảng tính lại.';

/** The server reads pages and checks every sentence; past this the question is given up. */
export const CHAT_TIMEOUT_MS = 180_000;

/** Answers whose sources are kept; older ones show their text only. */
const KEPT_TURNS = 40;
const TURN_TEXT_MAX = 2000;
const FACT_TEXT_MAX = 400;

export type ChatPhase = NonNullable<aop.AiChatStep['phase']>;

/** What one model answer carries beyond its text, tied to the transcript turn that shows it. */
export interface ChatExtra {
  /** Index of the advisor turn in `studioTurns`. */
  idx: number;
  /** The turn's text when the answer landed; a turn rewritten since then shows no extras. */
  answer: string;
  question: string;
  artifactId: aop.ArtifactId;
  route: aop.AiChatRoute;
  steps: aop.AiChatStep[];
  citations: aop.AiChatCitation[];
  computed: aop.AiChatComputed[];
  asks: aop.AiChatAsk[];
  /** Indexes of the asks the owner already answered. */
  answered: number[];
}

export interface ChatMemory {
  /** `ownerFacts` of earlier answers, word for word, oldest first. */
  facts: string[];
  turns: ChatExtra[];
  /** The AI service said it is paused and the chat already said so; cleared once a call succeeds. */
  paused?: boolean;
}

/** A question on its way: the steps the server has sent so far. */
export interface ChatLive {
  id: number;
  artifactId: aop.ArtifactId;
  steps: aop.AiChatStep[];
}

const EMPTY_MEMORY: ChatMemory = { facts: [], turns: [] };

/** Per host company, across reloads. */
export const chatMemoryAtom = createStorageAtom<Record<string, ChatMemory>>('ceoOs:chat', {});
/** Per host company, this tab only: a reload drops a question still on its way. */
export const chatLiveAtom = atom<Record<string, ChatLive>>({});

const store = () => getDefaultStore();

export function readChatMemory(companyId: string): ChatMemory {
  return store().get(chatMemoryAtom)[companyId] ?? EMPTY_MEMORY;
}

function updateMemory(companyId: string, fn: (mem: ChatMemory) => ChatMemory) {
  store().set(chatMemoryAtom, (all) => ({
    ...all,
    [companyId]: fn(all[companyId] ?? EMPTY_MEMORY),
  }));
}

export function saveChatExtra(companyId: string, extra: ChatExtra): void {
  updateMemory(companyId, (mem) => ({
    ...mem,
    turns: [...mem.turns.filter((t) => t.idx !== extra.idx), extra].slice(-KEPT_TURNS),
  }));
}

export function addChatFacts(companyId: string, facts: readonly string[]): void {
  if (facts.length === 0) {
    return;
  }
  updateMemory(companyId, (mem) => ({ ...mem, facts: mergeFacts(mem.facts, facts) }));
}

export function markAskAnswered(companyId: string, idx: number, ask: number): void {
  updateMemory(companyId, (mem) => ({
    ...mem,
    turns: mem.turns.map((t) =>
      t.idx === idx && !t.answered.includes(ask) ? { ...t, answered: [...t.answered, ask] } : t,
    ),
  }));
}

/**
 * The AI service answered `CEO_AI_QUOTA`. True only the first time since the last call that went
 * through, so the chat says the pause once rather than on every turn.
 */
export function notePause(companyId: string): boolean {
  if (readChatMemory(companyId).paused === true) {
    return false;
  }
  updateMemory(companyId, (mem) => ({ ...mem, paused: true }));
  return true;
}

/** A call went through: the next pause is news again. */
export function noteResume(companyId: string): void {
  if (readChatMemory(companyId).paused !== true) {
    return;
  }
  updateMemory(companyId, (mem) => {
    const next = { ...mem };
    delete next.paused;
    return next;
  });
}

export function clearChatMemory(companyId: string): void {
  store().set(chatMemoryAtom, (all) => {
    if (!(companyId in all)) {
      return all;
    }
    const next = { ...all };
    delete next[companyId];
    return next;
  });
}

export function setChatLive(companyId: string, live: ChatLive): void {
  store().set(chatLiveAtom, (all) => ({ ...all, [companyId]: live }));
}

/** Clears the live steps of question `id`; a newer question's steps stay. */
export function endChatLive(companyId: string, id: number): void {
  store().set(chatLiveAtom, (all) => {
    if (all[companyId]?.id !== id) {
      return all;
    }
    const next = { ...all };
    delete next[companyId];
    return next;
  });
}

export function useChatMemory(companyId: string): ChatMemory {
  return useAtomValue(chatMemoryAtom)[companyId] ?? EMPTY_MEMORY;
}

export function useChatLive(companyId: string): ChatLive | null {
  return useAtomValue(chatLiveAtom)[companyId] ?? null;
}

/**
 * The turns of one document as the contract wants them: owner and adviser lines, oldest first, the
 * last `AI_CHAT_HISTORY_MAX`, each cut to what the server takes.
 */
export function chatHistory(
  turns: readonly aop.StudioChatTurn[],
  artifactId: aop.ArtifactId,
): aop.AiChatTurn[] {
  const lines: aop.AiChatTurn[] = [];
  for (const turn of turns) {
    const text = turn.text.trim();
    if (turn.artifactId !== artifactId || !text) {
      continue;
    }
    lines.push({
      role: turn.role === 'user' ? 'owner' : 'adviser',
      text: text.slice(0, TURN_TEXT_MAX),
    });
  }
  return lines.slice(-aop.AI_CHAT_HISTORY_MAX);
}

/** Earlier facts plus the new ones, word for word, each once, the newest `AI_CHAT_FACTS_MAX`. */
export function mergeFacts(prev: readonly string[], next: readonly string[]): string[] {
  const all = [...prev, ...next]
    .map((f) => f.trim().slice(0, FACT_TEXT_MAX))
    .filter((f) => f !== '');
  const kept: string[] = [];
  for (let i = all.length - 1; i >= 0; i--) {
    if (!kept.includes(all[i])) {
      kept.unshift(all[i]);
    }
  }
  return kept.slice(-aop.AI_CHAT_FACTS_MAX);
}

/** The research the question should read: the finished job of this site, else the site itself. */
export function chatTarget(
  companyId: string,
  profile: Pick<aop.IntakeCompanyProfile, 'sourceInput'>,
): Pick<aop.AiChatRequest, 'host' | 'jobId'> {
  const { url } = aop.splitIntakeInput(profile.sourceInput ?? '');
  const host = url ? aop.extractUrlHostname(url) : null;
  if (!host) {
    return {};
  }
  const rec = readRecord(companyId);
  if (rec && rec.host === host && rec.status === 'done' && rec.jobId) {
    return { jobId: rec.jobId };
  }
  return { host };
}

const PHASES: readonly ChatPhase[] = ['dossier', 'compute', 'search', 'read', 'check'];
const ROUTES: readonly aop.AiChatRoute[] = ['dossier', 'web', 'owner'];

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function readStep(r: Record<string, unknown>): aop.AiChatStep | null {
  if (!isText(r.label)) {
    return null;
  }
  const source = r.source as { title?: unknown; host?: unknown } | undefined;
  return {
    label: r.label.trim(),
    ...(PHASES.includes(r.phase as ChatPhase) ? { phase: r.phase as ChatPhase } : {}),
    ...(isText(r.query) ? { query: r.query } : {}),
    ...(source && isText(source.host)
      ? { source: { host: source.host, ...(isText(source.title) ? { title: source.title } : {}) } }
      : {}),
  };
}

function readCitation(raw: unknown): aop.AiChatCitation | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const c = raw as Record<string, unknown>;
  if ((c.kind !== 'dossier' && c.kind !== 'web') || !isText(c.title)) {
    return null;
  }
  if (c.kind === 'web' && !(isText(c.url) && /^https?:\/\//i.test(c.url))) {
    return null;
  }
  return {
    kind: c.kind,
    title: c.title.trim(),
    ...(isText(c.elementId) ? { elementId: c.elementId } : {}),
    ...(isText(c.url) && /^https?:\/\//i.test(c.url) ? { url: c.url } : {}),
    ...(isText(c.publishedAt) ? { publishedAt: c.publishedAt } : {}),
  };
}

const list = <T>(raw: unknown, read: (v: unknown) => T | null): T[] =>
  Array.isArray(raw) ? raw.map(read).filter((v): v is T => v !== null) : [];

function readDone(r: Record<string, unknown>): aop.AiChatDone | null {
  if (!isText(r.answer)) {
    return null;
  }
  return {
    answer: r.answer.trim(),
    source: r.source === 'ai' ? 'ai' : 'template',
    ...(typeof r.model === 'string' ? { model: r.model } : {}),
    route: ROUTES.includes(r.route as aop.AiChatRoute) ? (r.route as aop.AiChatRoute) : 'dossier',
    citations: list(r.citations, readCitation),
    asks: list(r.asks, (v) => {
      const a = v as { question?: unknown; unit?: unknown } | null;
      return a && isText(a.question)
        ? { question: a.question.trim(), ...(isText(a.unit) ? { unit: a.unit.trim() } : {}) }
        : null;
    }),
    computed: list(r.computed, (v) => {
      const c = v as { label?: unknown; text?: unknown } | null;
      return c && isText(c.label) && isText(c.text)
        ? { label: c.label.trim(), text: c.text.trim() }
        : null;
    }),
    ownerFacts: list(r.ownerFacts, (v) => (isText(v) ? v : null)),
    checks: list(r.checks, (v) => (isText(v) ? v : null)),
    ...(r.code === aop.AI_QUOTA_CODE ? { code: aop.AI_QUOTA_CODE } : {}),
  };
}

/** The client never trusts a shape it did not check; an event it cannot read is dropped. */
export function readChatEvent(raw: unknown): aop.AiChatEvent | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const r = raw as Record<string, unknown>;
  if (r.type === 'step') {
    const step = readStep(r);
    return step ? { type: 'step', ...step } : null;
  }
  if (r.type === 'done') {
    const done = readDone(r);
    return done ? { type: 'done', ...done } : null;
  }
  if (r.type === 'error') {
    return { type: 'error', code: isText(r.code) ? r.code : 'CEO_CHAT_FAILED' };
  }
  return null;
}

export class ChatHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super(`chat ${status}`);
  }
}

/** POSTs the question and feeds every event it can read to `onEvent` until the server closes. */
export async function streamChat(
  companyId: string,
  body: aop.AiChatRequest,
  onEvent: (event: aop.AiChatEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await request.authenticatedFetch(aiUrl(companyId, 'advise'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    credentials: 'include',
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    let code: string | undefined;
    if (res.status === 503 || res.status === 429) {
      const errBody = (await res.json().catch(() => null)) as { code?: unknown } | null;
      if (typeof errBody?.code === 'string') {
        code = errBody.code;
      } else if (res.status === 429) {
        code = RATE_LIMITED_CODE;
      }
    }
    throw new ChatHttpError(res.status, code);
  }
  await readStream<{ type: string }>(res, (raw) => {
    const event = readChatEvent(raw);
    if (event) {
      onEvent(event);
    }
  });
}

/** "tienphongnam.vn" from a page address; the address itself when it does not parse. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * The name a web chip shows first: the page's title, or, when the server only had the host, the
 * readable end of the address ("catalogue hdpe"), or "Trang chủ" for the site's front page.
 */
export function pageTitle(cite: Pick<aop.AiChatCitation, 'title' | 'url'>): string {
  const title = cite.title.trim();
  const url = cite.url ?? '';
  const host = hostOf(url);
  if (title && title.toLowerCase().replace(/^www\./, '') !== host.toLowerCase()) {
    return title;
  }
  let last = '';
  try {
    last = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
    last = decodeURIComponent(last);
  } catch {
    return title || host;
  }
  const words = last
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[-_+]+/g, ' ')
    .trim();
  return words || 'Trang chủ';
}

/** Where a chip leads: a page by its address, a dossier source by its element. */
export const citationKey = (c: aop.AiChatCitation): string =>
  c.kind === 'web' && c.url ? c.url : (c.elementId ?? c.url ?? c.title);

/** One chip per place: citations that lead to the same page or element keep the first title. */
export function uniqueCitations(citations: readonly aop.AiChatCitation[]): aop.AiChatCitation[] {
  const seen = new Set<string>();
  return citations.filter((c) => {
    const key = citationKey(c);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** Distinct sources the answer looked at: what it cites and the pages it read. */
export function sourceCount(extra: Pick<ChatExtra, 'steps' | 'citations'>): number {
  const keys = new Set<string>();
  for (const c of extra.citations) {
    keys.add(citationKey(c));
  }
  for (const s of extra.steps) {
    if (s.source) {
      keys.add(`${s.source.host}|${s.source.title ?? ''}`);
    }
  }
  return keys.size;
}

/** The owner's answer to one ask, as the owner turn that goes back in the history. */
export function askAnswerText(asks: readonly aop.AiChatAsk[], ask: number, value: string): string {
  const item = asks[ask];
  const unit = item?.unit ? ` ${item.unit}` : '';
  const said = `${value.trim()}${unit}`;
  return asks.length > 1 && item ? `${item.question} ${said}` : said;
}
