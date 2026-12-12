import { aop } from 'librechat-data-provider';
import type { ResearchEvent, ResearchSnapshot, RetryGroup } from './stream';
import type { StepDetail } from './checklist';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { ELEMENT_NAMES } from './elements';
import { readStep } from './checklist';

export type ResearchStatus = 'running' | 'done' | 'error';

/** One answer the owner gave to an open question or to an engine suggestion; a range stays a range. */
export interface OwnerAnswer {
  elementId: aop.ElementId;
  /** The figure label the answer fills, so the engine reads it like any dossier figure. */
  label: string;
  unit: string;
  low: number | null;
  high: number | null;
  /** What the owner typed, shown back as is. */
  text: string;
  /** Set when the answer is one of the eight intake numbers; it then goes to the facts, not the dossier. */
  fact?: aop.FactKey;
  /** Set when the answer is the number an F4 kind waits for; it goes back to the server, not the engine. */
  directionKind?: aop.DirectionKind;
}

/** Answers the engine does not read as a dossier line: intake numbers and numbers an F4 kind waits for. */
const offDossier = (answer: OwnerAnswer): boolean =>
  answer.fact != null || answer.directionKind != null;

/** The longest answer the server takes for one kind. */
const OWNER_ANSWER_MAX = 200;

/** The numbers the owner gave for the F4 kinds that waited for them, as the synthesis rerun takes them. */
export function ownerKindAnswers(rec: Pick<ResearchRecord, 'answers'>): aop.OwnerKindAnswer[] {
  const byKind = new Map<aop.DirectionKind, string>();
  for (const answer of Object.values(rec.answers)) {
    if (answer.directionKind) {
      byKind.set(answer.directionKind, answer.text.trim().slice(0, OWNER_ANSWER_MAX));
    }
  }
  return [...byKind].map(([directionKind, answer]) => ({ directionKind, answer }));
}

export interface ResearchRecord {
  url: string;
  host: string;
  jobId: string | null;
  status: ResearchStatus;
  startedAt: number;
  finishedAt: number | null;
  steps: string[];
  /** Each step event as read, with the optional section, phase and source; absent on older records. */
  stepDetails?: StepDetail[];
  items: aop.DossierItem[];
  failures: aop.DossierFailure[];
  dossier: aop.Dossier | null;
  /** Plain line for a whole-run error or a lost connection. */
  message: string | null;
  /** Translation key shown instead of `message` when the client has its own words for the error. */
  messageKey?: TranslationKeys;
  /** The whole run stopped because the AI service is paused (`CEO_AI_QUOTA`); absent on older records. */
  paused?: boolean;
  /** Groups being read again after a "Thử lại". */
  retrying: RetryGroup[];
  answers: Record<string, OwnerAnswer>;
  /** Open questions the owner put off with "Để sau", by question key. */
  deferred: string[];
  /** The dossier and answers last handed to the engine, so the same set is not applied twice. */
  appliedKey: string | null;
}

/** Step events kept for the live line; the oldest ones say nothing the checklist still needs. */
const MAX_STEP_DETAILS = 80;

export function newRecord(url: string, host: string, now: number): ResearchRecord {
  return {
    url,
    host,
    jobId: null,
    status: 'running',
    startedAt: now,
    finishedAt: null,
    steps: [],
    items: [],
    failures: [],
    dossier: null,
    message: null,
    retrying: [],
    answers: {},
    deferred: [],
    appliedKey: null,
  };
}

function upsertItem(items: aop.DossierItem[], item: aop.DossierItem): aop.DossierItem[] {
  const at = items.findIndex((i) => i.elementId === item.elementId);
  if (at < 0) {
    return [...items, item];
  }
  const next = items.slice();
  next[at] = item;
  return next;
}

/** One stream event folded into the record. A repeated element id replaces the earlier line. */
export function applyEvent(
  rec: ResearchRecord,
  event: ResearchEvent,
  now: number = Date.now(),
): ResearchRecord {
  switch (event.type) {
    case 'job':
      return { ...rec, jobId: event.jobId };
    case 'step': {
      const details = [...(rec.stepDetails ?? []), readStep(event)].slice(-MAX_STEP_DETAILS);
      return rec.steps[rec.steps.length - 1] === event.label
        ? { ...rec, stepDetails: details }
        : { ...rec, steps: [...rec.steps, event.label], stepDetails: details };
    }
    case 'item':
      return { ...rec, items: upsertItem(rec.items, event.item) };
    case 'done':
      return {
        ...rec,
        status: 'done',
        finishedAt: now,
        dossier: event.dossier,
        items: event.dossier.items,
        failures: event.dossier.failures,
        message: null,
        paused: false,
        retrying: [],
      };
    case 'error':
      return {
        ...rec,
        status: 'error',
        finishedAt: now,
        message: event.message,
        paused: event.code === aop.AI_QUOTA_CODE,
        retrying: [],
      };
    default:
      return rec;
  }
}

/** A GET snapshot folded into the record (reload, or a stream that closed early). */
export function applySnapshot(
  rec: ResearchRecord,
  snap: ResearchSnapshot,
  now: number = Date.now(),
): ResearchRecord {
  let next: ResearchRecord = {
    ...rec,
    jobId: snap.id || rec.jobId,
    steps: snap.steps.length >= rec.steps.length ? snap.steps : rec.steps,
    stepDetails: snap.stepEvents
      ? snap.stepEvents.map(readStep).slice(-MAX_STEP_DETAILS)
      : rec.stepDetails,
    failures: snap.failures ?? rec.failures,
  };
  for (const item of snap.items ?? []) {
    next = { ...next, items: upsertItem(next.items, item) };
  }
  // A job this tab never saw run (opened after it ended) has no finish time the client knows.
  const watched = rec.steps.length > 0 || rec.items.length > 0;
  const ended = (done: ResearchRecord) => (watched ? done : { ...done, finishedAt: null });
  if (snap.status === 'done' && snap.dossier) {
    return ended(applyEvent(next, { type: 'done', dossier: snap.dossier }, now));
  }
  if (snap.status === 'error') {
    const message = snap.errorMessage ?? snap.message ?? 'Chưa tìm được thông tin nào lần này.';
    const code = snap.errorCode === aop.AI_QUOTA_CODE ? { code: snap.errorCode } : {};
    return ended(applyEvent(next, { type: 'error', message, ...code }, now));
  }
  return next;
}

/** Marks a partial rerun: the named groups' failure lines go away while they are read again. */
export function startRetry(rec: ResearchRecord, groups: RetryGroup[]): ResearchRecord {
  return {
    ...rec,
    status: 'running',
    finishedAt: null,
    message: null,
    messageKey: undefined,
    paused: false,
    retrying: groups,
    failures: rec.failures.filter((f) => !groups.includes(f.group as RetryGroup)),
  };
}

/** A group the paused AI service left unrun: the card says why once, and offers no retry of its own. */
export const isPauseFailure = (failure: Pick<aop.DossierFailure, 'code'>): boolean =>
  failure.code === aop.AI_QUOTA_CODE;

/** The short line an element the pause left unread shows; the reason itself is said once, on the card. */
export const PAUSED_LINE = 'Chưa chạy vì dịch vụ AI tạm dừng.';

/** The research stopped because the AI service is paused: the whole run, or any group left unrun. */
export function isPaused(rec: Pick<ResearchRecord, 'status' | 'paused' | 'failures'>): boolean {
  return rec.status !== 'running' && (rec.paused === true || rec.failures.some(isPauseFailure));
}

const REGULATION_B = new Set<aop.ElementId>(['B14', 'B15', 'B18']);

/** The research group that reads an element; used when a failure line does not list its ids. */
export function groupOfElement(id: aop.ElementId): aop.DossierGroup {
  if (REGULATION_B.has(id) || id[0] === 'D' || id[0] === 'E') {
    return 'regulation';
  }
  switch (id[0]) {
    case 'A':
      return 'macro';
    case 'B':
      return 'industry';
    case 'C':
      return 'company';
    default:
      return 'synthesis';
  }
}

/** The groups a "Thử lại" can name; the site read is part of the company slice. */
export function retryGroupOf(group: aop.DossierGroup): RetryGroup {
  return group === 'site' ? 'company' : group;
}

/**
 * Elements a failed read left unread: the ids the server lists, or for an older dossier every element
 * of that group that has no line. Unread is not "chưa có": the screen offers a retry, not a question.
 * The server writes a `missing` row with the reason for a listed id, so a listed id is unread unless
 * its row holds something; an id the server looked for and did not find has no failure and stays missing.
 */
export function unreadIds(
  failures: aop.DossierFailure[],
  items: aop.DossierItem[],
): Map<aop.ElementId, aop.DossierFailure> {
  const status = new Map(items.map((i) => [i.elementId, i.status]));
  const out = new Map<aop.ElementId, aop.DossierFailure>();
  for (const failure of failures) {
    const listed = failure.elementIds;
    const ids =
      listed && listed.length > 0
        ? listed.filter((id) => (status.get(id) ?? 'missing') === 'missing')
        : aop.ELEMENT_IDS.filter(
            (id) => groupOfElement(id) === retryGroupOf(failure.group) && !status.has(id),
          );
    for (const id of ids) {
      if (!out.has(id)) {
        out.set(id, failure);
      }
    }
  }
  return out;
}

export const questionKey = (q: Pick<aop.OpenQuestion, 'elementId' | 'question'>): string =>
  `${q.elementId}:${q.question}`;

/** C3, C5 and C6 come from the published reports of a listed company; the owner is never asked them. */
const LISTED_SKIP = new Set<aop.ElementId>(['C3', 'C5', 'C6']);

export interface QuestionQueue {
  /** The one question to ask now, or null. */
  current: aop.OpenQuestion | null;
  /** How many are still waiting after this one. */
  waiting: number;
  deferred: aop.OpenQuestion[];
}

/**
 * Open questions one at a time, priority 1 first and in the dossier's order within a priority. Answered,
 * deferred and unread elements are left out, and so are C3, C5, C6 for a listed company.
 */
export function questionQueue(
  questions: aop.OpenQuestion[],
  rec: Pick<ResearchRecord, 'answers' | 'deferred' | 'failures' | 'items'>,
  listed: boolean,
): QuestionQueue {
  const unread = unreadIds(rec.failures, rec.items);
  const asked = questions
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => !(listed && LISTED_SKIP.has(q.elementId)) && !unread.has(q.elementId))
    .filter(({ q }) => rec.answers[questionKey(q)] == null)
    .sort((a, b) => a.q.priority - b.q.priority || a.i - b.i)
    .map(({ q }) => q);
  const open = asked.filter((q) => !rec.deferred.includes(questionKey(q)));
  return {
    current: open[0] ?? null,
    waiting: Math.max(0, open.length - 1),
    deferred: asked.filter((q) => rec.deferred.includes(questionKey(q))),
  };
}

/** A question whose answer is one of the eight intake numbers rather than a dossier line. */
export function factOfQuestion(
  q: Pick<aop.OpenQuestion, 'elementId' | 'question'>,
): aop.FactKey | null {
  const text = q.question.toLowerCase();
  if (q.elementId === 'C3' && /người|nhân sự|lao động/.test(text)) {
    return 'staff';
  }
  if (q.elementId !== 'C6') {
    return null;
  }
  if (/lãi gộp/.test(text)) {
    return 'grossMargin';
  }
  if (/tiền mặt|tiền gửi/.test(text)) {
    return 'cash';
  }
  if (/doanh thu/.test(text)) {
    return 'revenue';
  }
  return null;
}

/** The figure label the engine reads for an owner answer (dossierbridge's label convention). */
export function answerLabel(q: Pick<aop.OpenQuestion, 'elementId' | 'unit'>): string {
  switch (q.elementId) {
    case 'D2':
      return 'Mức lỗ tối đa';
    case 'D3':
      return 'Số tháng tiền mặt tối thiểu';
    case 'D4':
      return 'Nợ vay tối đa (lần lãi trước lãi vay)';
    case 'D5':
      return 'Một khách tối đa (% doanh thu)';
    case 'C7':
      return 'Mức sử dụng công suất';
    case 'E3':
      return q.unit && /người/.test(q.unit) ? 'Số người tuyển thêm tối đa' : ELEMENT_NAMES.E3;
    default:
      return ELEMENT_NAMES[q.elementId];
  }
}

const NUMBER_RE = /-?\d+(?:[.,]\d+)*/g;

/** Vietnamese numbers: "." groups thousands and "," marks decimals ("1.200" is 1200, "1,5" is 1.5). */
function readNumber(raw: string): number | null {
  const s = raw.trim();
  let normalized = s;
  if (s.includes(',') && s.includes('.')) {
    normalized =
      s.lastIndexOf(',') > s.lastIndexOf('.')
        ? s.replace(/\./g, '').replace(',', '.')
        : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    normalized = s.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    normalized = s.replace(/\./g, '');
  }
  const n = Number(normalized);
  return s && Number.isFinite(n) ? n : null;
}

/**
 * An answer in the question's own unit: one number, or a range ("8-12", "8 đến 12", "từ 8 tới 12").
 * Returns null when no number is in the text; text-only questions keep the words and no number.
 */
export function parseAnswer(raw: string): { low: number; high: number } | null {
  const nums = (raw.match(NUMBER_RE) ?? []).map(readNumber).filter((n): n is number => n !== null);
  if (nums.length === 0) {
    return null;
  }
  if (nums.length >= 2 && /(-|~|đến|tới|den|toi)/i.test(raw)) {
    const [a, b] = nums;
    return a <= b ? { low: a, high: b } : { low: b, high: a };
  }
  return { low: nums[0], high: nums[0] };
}

const yearNow = () => String(new Date().getFullYear());

/** The owner's answer as a figure: one number, or a range kept as its two ends. */
function answerFigure(answer: OwnerAnswer): aop.DossierFigure | null {
  if (answer.low === null || answer.high === null) {
    return null;
  }
  const head = { label: answer.label, unit: answer.unit, period: yearNow() };
  return answer.low === answer.high
    ? { ...head, value: answer.low }
    : { ...head, low: answer.low, high: answer.high };
}

/** Đồng from an amount typed in tỷ or triệu. */
function toDong(v: number, unit: string): number {
  if (/tỷ/.test(unit)) {
    return v * 1e9;
  }
  return /triệu/.test(unit) ? v * 1e6 : v;
}

function answerItem(answer: OwnerAnswer): aop.DossierItem {
  const figure = answerFigure(answer);
  return {
    elementId: answer.elementId,
    status: 'owner',
    summary: `Anh/chị nói: ${answer.text}`,
    ...(figure ? { figures: [figure] } : {}),
  };
}

/** The dossier the engine reads: the research, with every owner answer as an owner line in its place. */
export function effectiveDossier(rec: ResearchRecord): aop.Dossier | null {
  if (!rec.dossier) {
    return null;
  }
  let items = rec.dossier.items;
  for (const answer of Object.values(rec.answers)) {
    if (offDossier(answer)) {
      continue;
    }
    items = upsertItem(items, answerItem(answer));
  }
  return { ...rec.dossier, items };
}

const mid = (a: OwnerAnswer): number | null =>
  a.low === null || a.high === null ? null : (a.low + a.high) / 2;

/**
 * D2 to D5 from the owner's answers, in the engine's units (đồng, tháng, lần, ratio), and the G7 level:
 * one percentage for every figure the review points watch, kept as a fraction under each assumption id.
 */
export function ownerPosture(
  rec: Pick<ResearchRecord, 'answers'>,
  watched: readonly string[] = [],
): aop.OwnerPosture {
  const out: aop.OwnerPosture = {};
  for (const answer of Object.values(rec.answers)) {
    const v = mid(answer);
    if (v === null) {
      continue;
    }
    switch (answer.elementId) {
      case 'D2':
        out.D2 = toDong(v, answer.unit);
        break;
      case 'D3':
        out.D3 = v;
        break;
      case 'D4':
        out.D4 = v;
        break;
      case 'D5':
        out.D5 = /%/.test(answer.unit) ? v / 100 : v;
        break;
      case 'G7':
        if (v > 0 && watched.length > 0) {
          const share = /%/.test(answer.unit) ? v / 100 : v;
          out.tolerances = Object.fromEntries(watched.map((id) => [id, share]));
        }
        break;
      default:
        break;
    }
  }
  return out;
}

/** Changes when the engine should take the dossier again: a new dossier or a new non-fact answer. */
export function applyKeyOf(rec: ResearchRecord): string | null {
  if (rec.status !== 'done' || !rec.dossier) {
    return null;
  }
  const answers = Object.entries(rec.answers)
    .filter(([, a]) => !offDossier(a))
    .map(([k, a]) => `${k}=${a.low ?? ''}-${a.high ?? ''}:${a.text}`)
    .sort()
    .join('|');
  return `${rec.dossier.id}|${answers}`;
}

/** A listed company or a group: its C3, C5, C6 are read from published reports, never asked. */
export function isListed(items: aop.DossierItem[], scaleKind?: string): boolean {
  if (scaleKind === 'listed') {
    return true;
  }
  const c2 = items.find((i) => i.elementId === 'C2');
  return Boolean(c2 && /niêm yết|HOSE|HNX|UPCoM/i.test(c2.summary));
}
