import { aop, foldVietnamese } from 'librechat-data-provider';
import type { CompanyMeta, ResearchJob, ResearchStore, SiteSeed } from './store';
import type { NormalizedSection, RejectRule, Rejection } from './normalize';
import type { ResearchClient, ResearchProgress } from './client';
import type { OwnReader, OwnSite } from './site';
import type { ResearchTuning } from './tuning';
import type { SelfIdentity } from './compete';
import type { SectionKey } from './elements';
import type { PageReader } from './sources';
import type { UrlProbe } from './verify';
import { SECTION_LABELS, companyPrompt, digestItems, industryPrompt, kindReviewText, macroPrompt, notesPrompt, pressPrompt, regulationPrompt, rejectionNote, synthesisPrompt, ownerDigest } from './prompts';
import { LATEST_NOTE, hasLatest, latestQuarter, mergeNotes, notesTargets, quarterGaps, settleSameDoc, statementUrls } from './notes';
import { MAX_LIVE_STEPS, PROGRESS_GAP_MS, describeProgress } from './progress';
import { ObservedUrls, mergeAddendum, normalizeSection } from './normalize';
import { ceilingItem, groundSynthesis, liquidityItem } from './synth';
import { buildOpenQuestions, withOwnerLines } from './questions';
import { ADDENDUM_ELEMENTS, SECTION_SLICES } from './elements';
import { competitorCount, withoutSelf } from './compete';
import { foundByPress, pressTargets } from './press';
import { SEASON_MARK, seasonItem } from './season';
import { getSafeErrorMetadata } from './safeError';
import { KIND_RULES, reviewKinds } from './kinds';
import { askedItems, askedPages } from './asked';
import { consistentItems } from './consistent';
import { Book, pagedItems } from './sources';
import { CeoAiError } from '../ai/types';
import { scopeMismatch } from './scope';
import { listingHint } from './listing';
import { unknownSpan } from './figure';
import { verifyCited } from './verify';
import { applyAssets } from './scale';
import { isQuota } from '../ai/quota';
import { slicesFor } from './tuning';
import { daysItems } from './days';
import { ownBlock } from './site';

export const WEEK_MS: number = 7 * 24 * 3_600_000;
const LEASE_MS = 90_000;
const HEARTBEAT_MS = 20_000;
const DEFAULT_CALL_MS = 170_000;
/** Lượt tổng hợp đọc cả hồ sơ rồi viết dài nên có hạn riêng (chủ chấp nhận chờ lâu để có chất lượng); lượt tìm vẫn giữ `DEFAULT_CALL_MS`. */
export const DEFAULT_SYNTHESIS_MS = 300_000;
/** Ngân sách cả việc: 15 phút. Chủ chấp nhận chờ lâu để có chất lượng; mỗi lượt gọi vẫn có hạn riêng và chỉ thử lại một lần. */
export const DEFAULT_TOTAL_MS = 900_000;
const MIN_RETRY_MS = 25_000;
/** Lần gọi đầu của một việc đi một mình tối đa chừng này để các lần song song không bị phí khi tài khoản hết số dư. */
export const QUOTA_PROBE_MS = 3_000;
/** Thời gian chừa riêng cho lượt tổng hợp: hai bước nối nhau (D1 rồi F4), mỗi bước một lượt tối đa `DEFAULT_SYNTHESIS_MS`; các lượt tìm trước dùng hết ngân sách thì vẫn đủ cho cả hai. */
const SYNTHESIS_RESERVE_MS = 620_000;
/** Danh sách đối thủ B10 cần ít nhất ngần này tên khác công ty; thiếu thì chạy thêm một lượt theo công ty. */
const MIN_COMPETITORS = 3;

export type ResearchEvent = aop.ResearchStreamEvent;

export type ResearchEmit = (event: ResearchEvent) => void;

export interface ResearchDeps {
  /** Vắng nghĩa là không có nhà cung cấp tìm web: mọi lượt báo lỗi, hồ sơ rỗng, không bịa gì. */
  client?: ResearchClient;
  store: ResearchStore;
  /** Đọc website thành hạt giống; trả null khi không đọc được. */
  readSite?: (url: string) => Promise<SiteSeed | null>;
  /** Đọc các trang của website công ty không qua mô hình (giới thiệu, hệ thống phân phối, tin mới nhất, tên miền khác của thương hiệu); vắng thì bỏ bước này. */
  readOwn?: OwnReader;
  /** Dò một địa chỉ mô hình nêu mà lượt tìm không báo đã mở; vắng thì chỉ nhận địa chỉ đã thấy. */
  verifyUrl?: UrlProbe;
  /** Mở tệp nguồn thành chữ từng trang để kiểm số có đúng trang trích (`page`); vắng thì không kiểm. */
  readPages?: PageReader;
  now?: () => Date;
  newId?: () => string;
  callTimeoutMs?: number;
  /** Hạn riêng của mỗi lượt tổng hợp; vắng thì `DEFAULT_SYNTHESIS_MS` (300 giây). */
  synthesisTimeoutMs?: number;
  totalBudgetMs?: number;
  /** Núm giảm token: cỡ lát và lời nhắc ngắn. Vắng thì chạy như mặc định. */
  tuning?: ResearchTuning;
  /** Đồng hồ mili giây cho việc hãm dòng tiến độ; vắng thì dùng giờ máy. */
  clock?: () => number;
  /** Lần gọi đầu đi một mình tối đa chừng này mili giây để biết tài khoản còn dùng được không; vắng thì `QUOTA_PROBE_MS`. */
  quotaProbeMs?: number;
  /** Danh bạ tên người và tên công ty để ẩn danh trên đường ra và giữ nguyên thương hiệu khi tìm kiếm. */
  directory?: aop.PiiDirectory;
  /** Hạn không có tiến độ trước khi xóa bảng ánh xạ PII khỏi bộ nhớ và đóng việc an toàn (m3); mặc định 30 phút. */
  maskerIdleTtlMs?: number;
}

/** m3: Sau 30 phút không có tiến độ mới, bảng ánh xạ PII của việc nghiên cứu bị xóa khỏi RAM và việc đóng an toàn (fail-closed). */
export const JOB_MASKER_IDLE_TTL_MS: number = 30 * 60_000;
const MAX_EXPIRED_JOB_IDS = 2_000;

interface JobMaskerEntry {
  masker: aop.PiiMasker;
  touchedAt: number;
  ttlMs: number;
}

class ResearchMaskerLostError extends Error {
  readonly code = 'research_masker_lost' as const;
  constructor() {
    super('research_masker_lost');
    this.name = 'ResearchMaskerLostError';
  }
}

const jobMaskers = new Map<string, JobMaskerEntry>();
const expiredMaskerJobIds = new Set<string>();

export function sweepExpiredJobMaskers(nowMs: number = Date.now()): number {
  let dropped = 0;
  for (const [id, entry] of jobMaskers.entries()) {
    if (nowMs - entry.touchedAt > entry.ttlMs) {
      jobMaskers.delete(id);
      expiredMaskerJobIds.add(id);
      while (expiredMaskerJobIds.size > MAX_EXPIRED_JOB_IDS) {
        const oldest = expiredMaskerJobIds.values().next().value;
        if (oldest === undefined) break;
        expiredMaskerJobIds.delete(oldest);
      }
      dropped += 1;
    }
  }
  return dropped;
}

// No module-level timer: Cloudflare Workers forbid timers in global scope. Expired entries are swept lazily by
// setJobMasker/getJobMasker, which every research step goes through.
function setJobMasker(
  jobId: string,
  masker: aop.PiiMasker,
  nowMs: number,
  ttlMs: number = JOB_MASKER_IDLE_TTL_MS,
): void {
  sweepExpiredJobMaskers(nowMs);
  expiredMaskerJobIds.delete(jobId);
  jobMaskers.set(jobId, { masker, touchedAt: nowMs, ttlMs });
}

function getJobMasker(jobId: string, nowMs: number, touch = false): aop.PiiMasker | null {
  sweepExpiredJobMaskers(nowMs);
  const entry = jobMaskers.get(jobId);
  if (!entry) {
    return null;
  }
  if (touch) {
    entry.touchedAt = nowMs;
  }
  return entry.masker;
}

/** Chỉ dành cho kiểm thử: kiểm tra xem bảng ánh xạ PII của một việc còn nằm trong RAM không (m3). */
export function hasJobMaskerForTest(jobId: string, nowMs: number = Date.now()): boolean {
  return getJobMasker(jobId, nowMs, false) !== null;
}

/** Dọn bảng ánh xạ giả danh trong bộ nhớ cho kiểm thử mô phỏng khởi động lại tiến trình giữa chừng (BL-1). */
export function clearJobMaskersForTest(): void {
  jobMaskers.clear();
  expiredMaskerJobIds.clear();
}

function createJobMasker(job: ResearchJob, directory?: aop.PiiDirectory): aop.PiiMasker {
  const companyNames = [
    ...(directory?.companyNames ?? []),
    ...(job.seed?.companyName ? [job.seed.companyName] : []),
    ...(job.companyMeta?.name ? [job.companyMeta.name] : []),
  ].filter(Boolean);
  const masker = aop.createPiiMasker({
    ...directory,
    companyNames,
  });
  // Pre-mask raw owner text & answers once so their token assignments stay stable across every parallel section.
  if (job.request.text) {
    masker.mask(job.request.text);
  }
  for (const ans of job.request.ownerAnswers ?? []) {
    if (ans.answer) {
      masker.mask(ans.answer);
    }
  }
  return masker;
}

export function restoreProgress(
  progress: ResearchProgress,
  masker: aop.PiiMasker,
): ResearchProgress | null {
  if (progress.kind === 'search') {
    const cleanQuery = aop.restoreCleanString(masker, progress.query);
    if (cleanQuery === null) {
      return null;
    }
    return { kind: 'search', query: cleanQuery };
  }
  if (progress.kind === 'read') {
    const cleanUrl = aop.restoreCleanString(masker, progress.url);
    if (cleanUrl === null) {
      return null;
    }
    try {
      if (aop.hasPiiPlaceholder(decodeURIComponent(cleanUrl))) {
        return null;
      }
    } catch {
      // Malformed percent encoding; cleanUrl already passed restoreCleanString.
    }
    return { kind: 'read', url: cleanUrl };
  }
  return progress;
}

function maskingResearchClient(
  client: NonNullable<ResearchDeps['client']>,
  getActiveMasker: () => aop.PiiMasker,
): NonNullable<ResearchDeps['client']> {
  return {
    async search(options) {
      const masker = getActiveMasker();
      const maskedInput = masker.mask(options.input);
      const onProgress = options.onProgress
        ? (p: ResearchProgress) => {
            const currentMasker = getActiveMasker();
            const restored = restoreProgress(p, currentMasker);
            if (restored) {
              options.onProgress?.(restored);
            }
          }
        : undefined;
      const call = await client.search({
        ...options,
        input: maskedInput,
        ...(onProgress ? { onProgress } : {}),
      });
      return {
        ...call,
        text: getActiveMasker().restore(call.text),
      };
    },
  };
}

function cleanSourceList(
  sources: readonly aop.DossierSource[] | undefined,
  masker: aop.PiiMasker,
): aop.DossierSource[] | undefined {
  if (!sources) return undefined;
  return sources.map((s) => {
    if (typeof s.title !== 'string') return s;
    const cleanTitle = aop.restoreCleanString(masker, s.title);
    return { ...s, title: cleanTitle ?? 'Nguồn tham khảo' };
  });
}

function cleanEntry(entry: aop.DossierEntry, masker: aop.PiiMasker): aop.DossierEntry | null {
  switch (entry.kind) {
    case 'competitor': {
      const name = aop.restoreCleanString(masker, entry.name);
      if (!name) return null;
      const revenue = entry.revenue ? (aop.restoreCleanString(masker, entry.revenue) ?? undefined) : undefined;
      const share = entry.share ? (aop.restoreCleanString(masker, entry.share) ?? undefined) : undefined;
      const difference = entry.difference
        ? (aop.restoreCleanString(masker, entry.difference) ?? undefined)
        : undefined;
      return {
        ...entry,
        name,
        ...(revenue !== undefined ? { revenue } : {}),
        ...(share !== undefined ? { share } : {}),
        ...(difference !== undefined ? { difference } : {}),
        ...(entry.sources ? { sources: cleanSourceList(entry.sources, masker) } : {}),
      };
    }
    case 'regulation': {
      const number = aop.restoreCleanString(masker, entry.number);
      const effect = aop.restoreCleanString(masker, entry.effect);
      if (!number || !effect) return null;
      return {
        ...entry,
        number,
        effect,
        ...(entry.sources ? { sources: cleanSourceList(entry.sources, masker) } : {}),
      };
    }
    case 'risk': {
      const title = aop.restoreCleanString(masker, entry.title);
      const why = aop.restoreCleanString(masker, entry.why);
      if (!title || !why) return null;
      const mitigation = entry.mitigation
        ? (aop.restoreCleanString(masker, entry.mitigation) ?? undefined)
        : undefined;
      return {
        ...entry,
        title,
        why,
        ...(mitigation !== undefined ? { mitigation } : {}),
        sources: cleanSourceList(entry.sources, masker) ?? entry.sources,
      };
    }
    case 'option': {
      const direction = aop.restoreCleanString(masker, entry.direction);
      const summary = aop.restoreCleanString(masker, entry.summary);
      if (!direction || !summary) return null;
      const scoreAgainstD1 = entry.scoreAgainstD1
        ? (aop.restoreCleanString(masker, entry.scoreAgainstD1) ?? undefined)
        : undefined;
      const gains = entry.gains.flatMap((g) => {
        const c = aop.restoreCleanString(masker, g);
        return c ? [c] : [];
      });
      const giveUps = entry.giveUps.flatMap((g) => {
        const c = aop.restoreCleanString(masker, g);
        return c ? [c] : [];
      });
      const constraintChecks = entry.constraintChecks.flatMap((cc) => {
        const note = aop.restoreCleanString(masker, cc.note);
        return note ? [{ ...cc, note }] : [];
      });
      return {
        ...entry,
        direction,
        summary,
        ...(scoreAgainstD1 !== undefined ? { scoreAgainstD1 } : {}),
        gains,
        giveUps,
        constraintChecks,
      };
    }
    case 'segment': {
      const name = aop.restoreCleanString(masker, entry.name);
      if (!name) return null;
      const revenue = entry.revenue ? (aop.restoreCleanString(masker, entry.revenue) ?? undefined) : undefined;
      const share = entry.share ? (aop.restoreCleanString(masker, entry.share) ?? undefined) : undefined;
      return {
        ...entry,
        name,
        ...(revenue !== undefined ? { revenue } : {}),
        ...(share !== undefined ? { share } : {}),
        ...(entry.sources ? { sources: cleanSourceList(entry.sources, masker) } : {}),
      };
    }
  }
}

function cleanKindReview(review: aop.KindReview, masker: aop.PiiMasker): aop.KindReview | null {
  const line = aop.restoreCleanString(masker, review.line);
  if (!line) return null;
  let awaiting = review.awaiting;
  if (awaiting) {
    const q = aop.restoreCleanString(masker, awaiting.question);
    const u = awaiting.unit !== undefined ? aop.restoreCleanString(masker, awaiting.unit) : undefined;
    if (!q || (awaiting.unit !== undefined && u === null)) {
      return null;
    }
    awaiting = { question: q, ...(u ? { unit: u } : {}) };
  }
  return {
    ...review,
    line,
    ...(awaiting ? { awaiting } : {}),
  };
}

function restoreCleanItem(item: aop.DossierItem, masker: aop.PiiMasker): aop.DossierItem {
  const summary = aop.restoreCleanString(masker, item.summary);
  if (!summary) {
    return { elementId: item.elementId, status: 'missing', summary: NOTHING_FOUND };
  }
  const figures = item.figures?.flatMap((f) => {
    const label = aop.restoreCleanString(masker, f.label);
    const unit = f.unit !== undefined ? aop.restoreCleanString(masker, f.unit) : undefined;
    if (!label || (f.unit !== undefined && unit === null)) return [];
    return [{ ...f, label, ...(unit !== undefined && unit !== null ? { unit } : {}) }];
  });
  const sources = cleanSourceList(item.sources, masker);
  const basis = item.basis?.flatMap((b) => {
    if (/^https?:\/\//i.test(b)) return [b];
    const clean = aop.restoreCleanString(masker, b);
    return clean ? [clean] : [];
  });
  if (item.status === 'inferred' && (!basis || basis.length === 0)) {
    return { elementId: item.elementId, status: 'missing', summary: NOTHING_FOUND };
  }
  const entries = item.entries?.flatMap((e) => {
    const clean = cleanEntry(e, masker);
    return clean ? [clean] : [];
  });
  const kindsConsidered = item.kindsConsidered?.flatMap((kr) => {
    const clean = cleanKindReview(kr, masker);
    return clean ? [clean] : [];
  });
  return {
    ...item,
    summary,
    ...(figures ? { figures } : {}),
    ...(sources ? { sources } : {}),
    ...(basis ? { basis } : {}),
    ...(entries ? { entries } : {}),
    ...(kindsConsidered ? { kindsConsidered } : {}),
  };
}

function restoreCleanCompanyMeta(meta: CompanyMeta, masker: aop.PiiMasker): CompanyMeta {
  const name = meta.name ? (aop.restoreCleanString(masker, meta.name) ?? undefined) : undefined;
  const industryLabel = meta.industryLabel
    ? (aop.restoreCleanString(masker, meta.industryLabel) ?? undefined)
    : undefined;
  const vsic = meta.vsic ? (aop.restoreCleanString(masker, meta.vsic) ?? undefined) : undefined;
  const out: CompanyMeta = {
    ...(name ? { name } : {}),
    ...(industryLabel ? { industryLabel } : {}),
    ...(meta.archetype ? { archetype: meta.archetype } : {}),
    ...(vsic ? { vsic } : {}),
    ...(meta.listed !== undefined ? { listed: meta.listed } : {}),
    ...(meta.ticker ? { ticker: meta.ticker } : {}),
  };
  return out;
}

export interface ResearchScope {
  userId: string;
  companyId: string;
}

/** Công ty đang nghiên cứu, để không liệt kê nó là đối thủ của chính nó. */
function selfOf(state: Pick<RunState, 'seed' | 'company' | 'job'>): SelfIdentity {
  const names = [state.company?.name, state.job.companyMeta?.name, state.seed?.companyName].filter(
    (n): n is string => Boolean(n?.trim()),
  );
  const ticker = state.company?.ticker ?? state.job.companyMeta?.ticker;
  return { host: state.job.host, names, ...(ticker ? { ticker } : {}) };
}

const NOTHING_FOUND = 'Chưa tìm thấy dữ kiện công khai cho mục này.';
const ALL_FAILED =
  'Chưa tìm kiếm được trên web lúc này nên hồ sơ chưa có dòng nào đáng tin. Anh/chị thử lại sau ít phút.';
/** Lượt tìm lỗi không phải "không công khai": dòng này nói đúng việc đó và mời thử lại. */
const SECTION_FAILED: Record<SectionKey, string> = {
  macro: 'Chưa đọc được số liệu kinh tế vĩ mô lần này, thử lại.',
  industry: 'Chưa đọc được thông tin ngành lần này, thử lại.',
  company: 'Chưa đọc được thông tin công ty lần này, thử lại.',
  regulation: 'Chưa đọc được quy định và rủi ro lần này, thử lại.',
  synthesis: 'Chưa kịp tổng hợp tầm nhìn và hướng đi lần này, bấm chạy lại phần này.',
};
const FINANCIALS_FAILED = 'Chưa đọc được báo cáo tài chính lần này, thử lại.';
const LISTED_LOOKED =
  'Đã tìm trong báo cáo thường niên, báo cáo tài chính và trang sở giao dịch chứng khoán nhưng chưa thấy mục này.';
/** Số người, cơ cấu doanh thu, số liệu tài chính: công ty niêm yết đã công bố nên không hỏi chủ. */
const PUBLIC_FIGURES: readonly aop.ElementId[] = ['C3', 'C5', 'C6'];
/** Số tiền chỉ chủ của công ty chưa niêm yết biết: tiền dùng được, nợ vay, cam kết, điều kiện vay. */
const OWNER_FIGURES: readonly aop.ElementId[] = ['E1', 'D4', 'E6', 'E7'];
/** Các mục lấy từ báo cáo tài chính: bị hạ vì nguồn không đối chiếu được thì ghi chưa đọc được. */
const STATEMENT_ELEMENTS: readonly aop.ElementId[] = ['C5', 'C6', 'E1'];

function failureFor(key: SectionKey, ids: readonly aop.ElementId[]): aop.DossierFailure {
  const financial = key === 'company' && ids.some((id) => PUBLIC_FIGURES.includes(id));
  return {
    group: key,
    message: financial ? FINANCIALS_FAILED : SECTION_FAILED[key],
    elementIds: [...ids],
  };
}

function groupIds(key: SectionKey): aop.ElementId[] {
  return SECTION_SLICES[key]
    .flat()
    .filter((id) => !(key === 'regulation' && ADDENDUM_ELEMENTS.includes(id)));
}

/** Tuần ISO của một ngày, dạng "2026-W50": khóa bộ nhớ chung cho phần vĩ mô. */
export function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Tuần của số vĩ mô dùng chung tính theo giờ Việt Nam (UTC+7): tuần mới bắt đầu sáng thứ hai ở Việt Nam, không phải 7 giờ sau đó. */
export function vnWeekKey(date: Date): string {
  return isoWeekKey(new Date(date.getTime() + 7 * 3_600_000));
}

const INDUSTRY_NOISE = /\b(nganh|linh vuc|cong ty|tap doan|cung cap|kinh doanh)\b/g;
/** Khóa ngành đã chuẩn hóa: bỏ dấu, chữ thường, bỏ chữ đệm; hai cách viết cùng một ngành ra cùng một khóa. */
export function industryKey(label: string): string {
  const folded = foldVietnamese(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(INDUSTRY_NOISE, ' ');
  return folded.split(' ').filter(Boolean).join(' ') || 'chua ro';
}

export function normalizeHost(raw: string): string | null {
  const withProto = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  try {
    const host = new URL(withProto).hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host : null;
  } catch {
    return null;
  }
}

function textHost(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return `ban-nhap-${h.toString(36)}`;
}

function newJobId(): string {
  return `rs_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export type StartOutcome = { ok: true; job: ResearchJob } | { ok: false; code: 'CEO_INVALID' };

function requestHost(request: aop.ResearchRequest): string | null {
  const url = request.url?.trim();
  const text = request.text?.trim();
  return url ? normalizeHost(url) : text ? textHost(text) : null;
}

/** Tạo việc mới cho một yêu cầu; chưa chạy. */
export function createJob(
  deps: ResearchDeps,
  scope: ResearchScope,
  request: aop.ResearchRequest,
): StartOutcome {
  const url = request.url?.trim();
  const text = request.text?.trim();
  const host = requestHost(request);
  if (!host) return { ok: false, code: 'CEO_INVALID' };
  const now = (deps.now ?? (() => new Date()))().getTime();
  return {
    ok: true,
    job: {
      id: (deps.newId ?? newJobId)(),
      userId: scope.userId,
      companyId: scope.companyId,
      host,
      status: 'running',
      request: {
        ...(url ? { url } : {}),
        ...(text ? { text } : {}),
        ...(request.refresh ? { refresh: true } : {}),
        ...(request.retry?.length ? { retry: [...request.retry] } : {}),
        ...(request.jobId ? { jobId: request.jobId } : {}),
        ...(request.ownerAnswers?.length
          ? { ownerAnswers: request.ownerAnswers.map((a) => ({ ...a })) }
          : {}),
      },
      steps: [],
      items: [],
      failures: [],
      sectionsDone: [],
      cached: {},
      createdAt: now,
      updatedAt: now,
      leaseUntil: now + LEASE_MS,
    },
  };
}

interface RunState {
  job: ResearchJob;
  emit: ResearchEmit;
  seed?: SiteSeed;
  /** Các trang website công ty động cơ đã mở; vắng khi không có địa chỉ hay không đọc được. */
  own?: OwnSite;
  company?: CompanyMeta;
  addenda: Map<aop.ElementId, aop.DossierItem>;
  deadline: number;
  /** Ghi một dòng tiến độ của việc này: lưu, phát đi và tính tiến độ chung. */
  step: StepFn;
  /** Việc mô hình đang làm lúc lượt còn chạy (tìm, đọc); bị hãm theo từng phần. */
  live: (section: SectionKey, progress: ResearchProgress) => void;
  /** `hit` bật khi nhà cung cấp từ chối vì tài khoản: các lần gọi sau không gửi đi. */
  quota: { hit: boolean };
  masker: aop.PiiMasker;
}

type StepInput = string | aop.ResearchStep;
type StepFn = (input: StepInput) => Promise<void>;

/** Mỗi phần có tên trong câu "Xong phần ...". */
const SECTION_NAMES: Readonly<Record<SectionKey, string>> = {
  macro: 'vĩ mô',
  industry: 'ngành',
  company: 'công ty',
  regulation: 'quy định và rủi ro',
  synthesis: 'tổng hợp',
};

/** Câu báo xong một phần: số yếu tố tìm được và số còn chưa đọc được. */
function doneLabel(key: SectionKey, found: number, unread: number): string {
  const left = unread > 0 ? `, còn ${unread} mục chưa đọc được` : '';
  return `Xong phần ${SECTION_NAMES[key]}: tìm được ${found} mục${left}`;
}

function elementOrder(a: aop.DossierItem, b: aop.DossierItem): number {
  return aop.ELEMENT_IDS.indexOf(a.elementId) - aop.ELEMENT_IDS.indexOf(b.elementId);
}

/** Làm hoặc làm tiếp một việc đến khi xong; mỗi lượt xong được lưu và phát đi ngay. */
export async function executeJob(
  given: ResearchDeps,
  job: ResearchJob,
  emit: ResearchEmit,
): Promise<void> {
  const clock = given.clock ?? Date.now;
  const ttlMs = given.maskerIdleTtlMs ?? JOB_MASKER_IDLE_TTL_MS;
  let masker = getJobMasker(job.id, clock(), false);
  if (!masker) {
    const probeMasker = createJobMasker(job, given.directory);
    const resumedMidJob =
      job.sectionsDone.length > 0 || job.items.length > 0 || job.steps.length > 0;
    const jobHasPiiOrTokens =
      Object.keys(probeMasker.counts()).length > 0 ||
      aop.hasPiiPlaceholder(JSON.stringify({ items: job.items, steps: job.steps, meta: job.companyMeta }));
    if (expiredMaskerJobIds.has(job.id) || (resumedMidJob && jobHasPiiOrTokens)) {
      // Tiến trình khởi động lại giữa chừng hoặc hết hạn TTL 30 phút làm mất bảng ánh xạ của job có PII/token: fail-closed kèm mã research_masker_lost (m1, m3).
      job.status = 'error';
      job.errorCode = 'research_masker_lost';
      job.errorMessage =
        'Phiên nghiên cứu bị gián đoạn hoặc quá hạn chờ trên máy chủ. Anh/chị vui lòng bấm chạy lại.';
      emit({ type: 'error', code: job.errorCode, message: job.errorMessage });
      await given.store.saveJob(job).catch(() => undefined);
      return;
    }
    masker = probeMasker;
    setJobMasker(job.id, masker, clock(), ttlMs);
  }
  const activeMasker = masker;
  const requireActiveMasker = (touch = false): aop.PiiMasker => {
    const found = getJobMasker(job.id, clock(), touch);
    if (!found) {
      throw new ResearchMaskerLostError();
    }
    return found;
  };
  // Nhà cung cấp từ chối vì tài khoản (hết số dư, hạn mức, khóa): lần gọi đầu báo, các lần sau không gọi nữa; phần đã xong giữ nguyên.
  const quota = { hit: false };
  const deps: ResearchDeps = given.client
    ? {
        ...given,
        client: quotaGuard(
          maskingResearchClient(given.client, () => requireActiveMasker(false)),
          quota,
          given.quotaProbeMs ?? QUOTA_PROBE_MS,
        ),
      }
    : given;
  const now = deps.now ?? (() => new Date());
  const commit = async (): Promise<void> => {
    job.updatedAt = Date.now();
    job.leaseUntil = Date.now() + LEASE_MS;
    await deps.store.saveJob(job);
  };
  // Việc lưu trước khi có `stepEvents`: dựng lại cho đủ dòng, để hai mảng luôn cùng thứ tự và cùng số dòng.
  job.stepEvents = job.steps.map((label, at) => job.stepEvents?.[at] ?? { label });
  const record = (input: StepInput): aop.ResearchStep => {
    const currentMasker = requireActiveMasker(true);
    const base = typeof input === 'string' ? { label: input } : input;
    const cleanLabel =
      aop.restoreCleanString(currentMasker, base.label) ?? 'Đang tra cứu dữ liệu công khai';
    const entry: aop.ResearchStep = {
      ...base,
      label: cleanLabel,
      landed: job.items.length,
      total: aop.ELEMENT_IDS.length,
    };
    job.steps.push(entry.label);
    (job.stepEvents ??= []).push(entry);
    emit({ type: 'step', ...entry });
    return entry;
  };
  const step: StepFn = async (input) => {
    record(input);
    await commit();
  };
  const lastLive = new Map<SectionKey, number>();
  let liveSteps = 0;
  let lastLiveSave = 0;
  const live = (section: SectionKey, progress: ResearchProgress): void => {
    const at = clock();
    if (liveSteps >= MAX_LIVE_STEPS || at - (lastLive.get(section) ?? -Infinity) < PROGRESS_GAP_MS)
      return;
    const told = describeProgress(progress);
    if (!told) return;
    lastLive.set(section, at);
    liveSteps += 1;
    record({ ...told, section });
    // Lưu gọn để người nối lại giữa chừng thấy dòng mới; không lưu mỗi dòng.
    if (at - lastLiveSave >= 3_000) {
      lastLiveSave = at;
      void commit().catch(() => undefined);
    }
  };
  const state: RunState = {
    job,
    emit,
    company: job.companyMeta,
    addenda: new Map(),
    deadline: Date.now() + (deps.totalBudgetMs ?? DEFAULT_TOTAL_MS),
    step,
    live,
    quota,
    masker: activeMasker,
  };
  const timer = setInterval(() => void commit().catch(() => undefined), HEARTBEAT_MS);
  (timer as { unref?: () => void }).unref?.();
  const land = async (items: readonly aop.DossierItem[]): Promise<void> => {
    const currentMasker = requireActiveMasker(true);
    for (const rawItem of items) {
      const item = restoreCleanItem(rawItem, currentMasker);
      const at = job.items.findIndex((i) => i.elementId === item.elementId);
      if (at >= 0) job.items[at] = item;
      else job.items.push(item);
      emit({ type: 'item', item });
    }
    await commit();
  };

  try {
    await commit();
    // Phần vĩ mô không cần biết công ty nên chạy song song với việc đọc website.
    const macro = runSection(deps, state, 'macro', now(), step, land);
    const ownRead = readOwn(deps, state, step);
    if (!job.seed && !state.seed) {
      const [seed, own] = await Promise.all([readSeed(deps, job, step), ownRead]);
      state.own = own;
      state.seed = job.seed = seed ?? undefined;
      if (state.seed?.companyName) {
        activeMasker.addCompanyNames([state.seed.companyName]);
      }
      await commit();
    } else {
      state.seed = job.seed;
      state.own = await ownRead;
      if (state.seed?.companyName) {
        activeMasker.addCompanyNames([state.seed.companyName]);
      }
    }
    const rest = (['industry', 'company', 'regulation'] as const).map((key) =>
      runSection(deps, state, key, now(), step, land),
    );
    await Promise.all([macro, ...rest]);
    await readNotes(deps, state, now(), land, step);
    await pressPass(deps, state, now(), land, step);
    await checkPageFigures(deps, state, land, step);
    const inferred = askedItems(job.items);
    for (const id of inferred.touched)
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research item rejected',
          section: 'company',
          elementId: id,
          rule: 'sourced_or_asked',
          attempt: 1,
        }),
      );
    if (inferred.items.length) await land(inferred.items);

    // Tên công ty chỉ biết chắc sau lượt tìm công ty: đối chiếu lại đối thủ B10 lần cuối trước khi tổng hợp.
    const who = selfOf(state);
    const b10 = job.items.find((i) => i.elementId === 'B10');
    const b10Own = b10 ? withoutSelf(b10, who) : null;
    if (b10 && b10Own && b10Own !== b10) await land([b10Own]);
    await moreCompetitors(deps, state, job.items.find((i) => i.elementId === 'B10'), b10, now(), land, step);
    // Ngày tồn kho, ngày thu tiền của công ty và của đối thủ: code tính bằng một công thức; đối thủ xếp theo doanh thu, cùng dữ liệu cùng thứ tự.
    const timed = daysItems(job.items);
    if (timed.length) await land(timed);
    // Mùa vụ của chính công ty (B4): bốn quý liền nhau có doanh thu thuần riêng lẻ ở C6, code tính tỷ trọng từng quý.
    const season = seasonItem(job.items);
    const b4 = job.items.find((i) => i.elementId === 'B4');
    if (season && !b4?.summary.includes(SEASON_MARK)) await land([b4 ? mergeAddendum(b4, season) : season]);

    // Phần riêng của công ty trong A15, A16 nhập vào dòng chung sau khi cả hai lượt đã xong.
    const merged: aop.DossierItem[] = [];
    for (const [id, extra] of state.addenda) {
      const base = job.items.find((i) => i.elementId === id);
      merged.push(base ? mergeAddendum(base, extra) : extra);
    }
    if (merged.length) await land(merged);

    const real = job.items.filter((i) => i.status !== 'missing');
    if (real.length === 0 && job.failures.length >= 3) {
      await finishError(deps, job, state, emit, commit);
      return;
    }
    if (!job.sectionsDone.includes('synthesis') && !quota.hit) {
      // E1 chưa có số tiền mà C6 đã đọc tiền và tiền gửi có kỳ hạn: dựng E1 từ C6 trước khi tổng hợp, để trần tiền tới mọi dòng kiểm E1 của F4.
      const liquid = liquidityItem(job.items);
      if (liquid) {
        await land([liquid]);
        job.failures = job.failures.flatMap((f) => {
          const left = f.elementIds?.filter((id) => id !== 'E1');
          return !f.elementIds || left?.length ? [left ? { ...f, elementIds: left } : f] : [];
        });
      }
      // Trần tiền (cổ tức đã duyệt sau ngày khóa sổ, vay ngắn hạn) do code viết vào E1: người đọc E1 thấy cùng con số F4 dùng.
      const withCeiling = ceilingItem(job.items);
      if (withCeiling) await land([withCeiling]);
      // `consistent`: cùng một số đếm (cửa hàng, người, nhà máy) ở cùng kỳ phải khớp giữa các yếu tố; chỗ lệch được ghi ở cả hai dòng trước khi tổng hợp.
      const same = consistentItems(job.items);
      for (const c of same.conflicts)
        console.error(
          JSON.stringify({
            level: 'warn',
            msg: 'research item rejected',
            section: 'company',
            elementId: c.a.id,
            rule: 'consistent',
            attempt: 1,
          }),
        );
      if (same.items.length) await land(same.items);
      const haveBase = job.items.some(
        (i) =>
          i.status !== 'missing' && (i.elementId.startsWith('C') || i.elementId.startsWith('B')),
      );
      if (haveBase) {
        state.deadline = Math.max(state.deadline, Date.now() + SYNTHESIS_RESERVE_MS);
        await runSection(deps, state, 'synthesis', now(), step, land);
      } else {
        const message = 'Chưa đủ dữ kiện về công ty và ngành để soạn tầm nhìn và hướng đi.';
        job.failures.push({ group: 'synthesis', message, elementIds: groupIds('synthesis') });
        await step({ label: message, section: 'synthesis', phase: 'failed' });
      }
    }
    if (quota.hit) await settleQuota(job, state, step);
    await finishDone(job, state, emit, commit, now());
  } catch (error) {
    job.status = 'error';
    if (error instanceof ResearchMaskerLostError) {
      job.errorCode = 'research_masker_lost';
      job.errorMessage =
        'Phiên nghiên cứu quá hạn chờ trên máy chủ nên bảng ẩn danh tạm thời đã đóng. Anh/chị vui lòng bấm chạy lại.';
      emit({ type: 'error', code: job.errorCode, message: job.errorMessage });
    } else {
      job.errorMessage = 'Việc nghiên cứu bị gián đoạn. Anh/chị thử lại.';
      console.error(
        JSON.stringify({ level: 'error', msg: 'research crashed', ...getSafeErrorMetadata(error) }),
      );
      emit({ type: 'error', message: job.errorMessage });
    }
    await deps.store.saveJob(job).catch(() => undefined);
  } finally {
    clearInterval(timer);
    aop.logScrub('ceo_research', activeMasker);
    if (job.status === 'done' || job.status === 'error') {
      jobMaskers.delete(job.id);
      expiredMaskerJobIds.delete(job.id);
    }
  }
}

/**
 * Bọc bộ tìm: lần gọi đầu đi một mình tối đa `probeMs` (lỗi tài khoản như hết số dư về trong chớp mắt), các lần song song chờ nó.
 * Nhà cung cấp từ chối vì tài khoản thì các lần gọi sau báo lỗi ngay, không gửi đi. Lần đầu còn chạy lâu thì các lần sau đi tiếp, không chờ thêm.
 */
function quotaGuard(
  client: NonNullable<ResearchDeps['client']>,
  quota: { hit: boolean },
  probeMs: number,
): NonNullable<ResearchDeps['client']> {
  let first: Promise<unknown> | undefined;
  const send: NonNullable<ResearchDeps['client']>['search'] = async (options) => {
    try {
      return await client.search(options);
    } catch (error) {
      if (isQuota(error)) quota.hit = true;
      throw error;
    }
  };
  return {
    async search(options) {
      if (quota.hit) throw new CeoAiError('CEO_AI_QUOTA', 'stopped');
      if (!first) {
        const call = send(options);
        first = call.catch(() => undefined);
        return call;
      }
      if (probeMs > 0) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          first,
          new Promise((resolve) => (timer = setTimeout(resolve, probeMs))),
        ]);
        clearTimeout(timer);
      }
      if (quota.hit) throw new CeoAiError('CEO_AI_QUOTA', 'stopped');
      return send(options);
    },
  };
}

/**
 * Dịch vụ AI tạm dừng giữa việc: mỗi nhóm chưa chạy xong mang đúng một câu lý do và mã `CEO_AI_QUOTA`; nhóm tổng hợp chưa chạy cũng có dòng này.
 * Các yếu tố đã xong giữ nguyên; yếu tố của nhóm chưa chạy là `missing` mang câu đó, không bao giờ thành câu hỏi cho chủ.
 */
async function settleQuota(job: ResearchJob, state: RunState, step: StepFn): Promise<void> {
  const groups = new Set<SectionKey>(
    job.failures.flatMap((f) => (f.group in SECTION_SLICES ? [f.group as SectionKey] : [])),
  );
  if (!job.sectionsDone.includes('synthesis')) groups.add('synthesis');
  job.failures = job.failures.filter((f) => !(f.group in SECTION_SLICES));
  for (const group of groups) {
    const have = new Set(job.items.filter((i) => i.status !== 'missing').map((i) => i.elementId));
    const ids = groupIds(group).filter((id) => !have.has(id) || group === 'synthesis');
    if (ids.length)
      job.failures.push({
        group,
        message: aop.AI_QUOTA_REASON,
        elementIds: ids,
        code: aop.AI_QUOTA_CODE,
      });
  }
  state.company = state.company ?? job.companyMeta;
  await step({ label: aop.AI_QUOTA_REASON, phase: 'failed' });
}

/**
 * Danh sách đối thủ dùng chung theo ngành, sau khi bỏ chính công ty có thể chỉ còn một hai tên. Khi đó chạy thêm một lượt ngắn
 * theo công ty này để có ít nhất ba đối thủ khác nó; lượt chung vẫn lưu nguyên cho công ty khác dùng.
 */
async function moreCompetitors(
  deps: ResearchDeps,
  state: RunState,
  now: aop.DossierItem | undefined,
  before: aop.DossierItem | undefined,
  at: Date,
  land: (items: readonly aop.DossierItem[]) => Promise<void>,
  step: StepFn,
): Promise<void> {
  if (
    !deps.client ||
    !now ||
    !before ||
    (before.entries ?? []).filter((e) => e.kind === 'competitor').length === 0
  )
    return;
  if (competitorCount(now) >= MIN_COMPETITORS) return;
  const who = selfOf(state);
  const name = who.names[0] ?? state.job.host;
  await step({
    label: `Đang tìm thêm đối thủ trực tiếp của ${name}`,
    section: 'industry',
    phase: 'start',
  });
  const extra = await attempt(deps, state, 'industry', at, ['B10'], name);
  const own = extra?.items.find((i) => i.elementId === 'B10');
  const cleaned = own ? withoutSelf(own, who) : null;
  if (!cleaned || competitorCount(cleaned) <= competitorCount(now)) {
    await step({
      label: 'Chưa tìm thêm được đối thủ; giữ danh sách đã có',
      section: 'industry',
      phase: 'failed',
    });
    return;
  }
  await land([cleaned]);
  await step({
    label: `Xong phần đối thủ: ${competitorCount(cleaned)} đối thủ`,
    section: 'industry',
    phase: 'done',
    count: competitorCount(cleaned),
  });
}

/**
 * Một lần đọc lại báo cáo tài chính hợp nhất và thuyết minh mà lượt công ty đã mở (`same_doc`), cho công ty niêm yết: C5, C6 (quý mới nhất, `latest`),
 * E1, E6, E7, D4, D5, D6, D8 được điền từ cùng tài liệu. Yếu tố vẫn vắng thì hoặc có câu "đã đọc <mục>, không có", hoặc được ghi là chưa đọc được để thử lại.
 */
/** `page`: mỗi số có dẫn trang phải có trên trang đó; sửa trang liền kề, bỏ số không thấy ở đâu trong tệp, bản quét thì ghi chú. */
async function checkPageFigures(
  deps: ResearchDeps,
  state: RunState,
  land: (items: readonly aop.DossierItem[]) => Promise<void>,
  step: StepFn,
): Promise<void> {
  if (!deps.readPages || state.deadline - Date.now() < MIN_RETRY_MS) return;
  try {
    await step('Đang đối chiếu số với trang đã trích');
    const book = new Book(deps.readPages);
    const paged = await pagedItems(state.job.items, book);
    for (const id of paged.dropped)
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research item rejected',
          section: 'company',
          elementId: id,
          rule: 'page',
          attempt: 1,
        }),
      );
    if (paged.items.length) await land(paged.items);
    const asked = await askedPages(state.job.items, book);
    for (const id of asked.touched)
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research item rejected',
          section: 'company',
          elementId: id,
          rule: 'sourced_or_asked',
          attempt: 1,
        }),
      );
    if (asked.items.length) await land(asked.items);
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'research page check failed',
        name: error instanceof Error ? error.name : 'unknown',
      }),
    );
  }
}

async function readNotes(
  deps: ResearchDeps,
  state: RunState,
  at: Date,
  land: (items: readonly aop.DossierItem[]) => Promise<void>,
  step: StepFn,
): Promise<void> {
  const { job } = state;
  if (!deps.client || !isListedCompany(state.company ?? job.companyMeta, job.items)) return;
  // Làm lại một nhóm khác thì không đọc lại thuyết minh: chỉ nhóm quy định mới có việc này.
  if (job.request.retry && !job.request.retry.includes('regulation')) return;
  const quarter = latestQuarter(at);
  const ids = notesTargets(job.items, quarter);
  const left = state.deadline - Date.now();
  if (ids.length && left > MIN_RETRY_MS) {
    await step('Đang đọc thuyết minh báo cáo tài chính đã mở');
    const input = notesPrompt(at, job.host, statementUrls(job.items), ids, quarter.label, deps.tuning?.lean === true, quarterGaps(job.items.find((i) => i.elementId === 'C6'), quarter));
    try {
      const call = await deps.client.search({
        input,
        timeoutMs: Math.max(5_000, Math.min(deps.callTimeoutMs ?? DEFAULT_CALL_MS, left)),
        effort: 'low',
        onProgress: (p) => state.live('regulation', p),
      });
      const observed = new ObservedUrls(call.observedUrls);
      observed.add(job.items.flatMap((i) => (i.sources ?? []).map((s) => s.url)));
      if (deps.verifyUrl)
        observed.add((await verifyCited(call.text, observed, job.host, deps.verifyUrl)).opened);
      const result = normalizeSection(call.text, {
        allowed: ids,
        observed,
        now: at,
        host: job.host,
      });
      logRejected('regulation', result, 1);
      const merged = result.items.map((extra) =>
        mergeNotes(
          job.items.find((i) => i.elementId === extra.elementId),
          extra,
        ),
      );
      if (merged.length) await land(merged);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research notes failed',
          name: error instanceof Error ? error.name : 'unknown',
        }),
      );
    }
  }
  const settled = settleSameDoc(job.items);
  if (settled.unread.length) {
    for (const id of settled.unread)
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research item rejected',
          section: 'regulation',
          elementId: id,
          rule: 'same_doc',
          attempt: 1,
        }),
      );
    await land(settled.fixed);
    job.failures.push({
      group: 'regulation',
      message: settled.fixed[0].summary,
      elementIds: settled.unread,
    });
  }
  const c6 = job.items.find((i) => i.elementId === 'C6');
  if (
    c6 &&
    c6.status !== 'missing' &&
    !hasLatest(c6, quarter) &&
    !c6.summary.includes(LATEST_NOTE(quarter.label))
  ) {
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'research item rejected',
        section: 'company',
        elementId: 'C6',
        rule: 'latest',
        attempt: 1,
      }),
    );
    await land([{ ...c6, summary: `${c6.summary} ${LATEST_NOTE(quarter.label)}`.slice(0, 1200) }]);
  }
}

/**
 * Công ty chưa niêm yết mà hơn một phần ba yếu tố còn vắng sau lượt đầu: một lượt tìm thứ hai ở báo chí, hội chợ, hồ sơ xuất khẩu, tin tuyển dụng, đăng ký kinh doanh
 * và công bố trái phiếu. Chỉ dòng đang vắng được thay; dòng đã có không đổi. Hết thời gian hay lượt lỗi thì hồ sơ giữ nguyên.
 */
async function pressPass(deps: ResearchDeps, state: RunState, at: Date, land: (items: readonly aop.DossierItem[]) => Promise<void>, step: StepFn): Promise<void> {
  const { job } = state;
  if (!deps.client || isListedCompany(state.company ?? job.companyMeta, job.items) || state.quota.hit) return;
  if (job.request.retry && !job.request.retry.includes('company') && !job.request.retry.includes('regulation')) return;
  const ids = pressTargets(job.items);
  const left = state.deadline - Date.now();
  if (!ids.length || left <= MIN_RETRY_MS) return;
  await step({ label: 'Đang tìm lần hai ở báo chí, hội chợ, hồ sơ xuất khẩu và tin tuyển dụng', section: 'company', phase: 'start' });
  try {
    const input = pressPrompt(at, job.host, state.seed, job.request.text, ids, deps.tuning?.lean === true, listingHint(state.company ?? job.companyMeta, state.seed, job.request.text) === true ? '' : ownBlock(state.own));
    const call = await deps.client.search({ input, timeoutMs: Math.max(5_000, Math.min(deps.callTimeoutMs ?? DEFAULT_CALL_MS, left)), effort: 'low', onProgress: (p) => state.live('company', p) });
    const observed = new ObservedUrls(call.observedUrls);
    if (state.own) observed.add(state.own.opened);
    if (deps.verifyUrl) observed.add((await verifyCited(call.text, observed, job.host, deps.verifyUrl)).opened);
    const result = normalizeSection(call.text, { allowed: ids, observed, now: at, host: job.host });
    logRejected('company', result, 1);
    const found = result.items.flatMap((extra) => {
      const hit = foundByPress(job.items.find((i) => i.elementId === extra.elementId), extra);
      return hit ? [hit] : [];
    });
    if (found.length) {
      await land(found);
      const got = new Set(found.map((i) => i.elementId));
      job.failures = job.failures.flatMap((f) => {
        const left = f.elementIds?.filter((id) => !got.has(id));
        return !f.elementIds || left?.length ? [left ? { ...f, elementIds: left } : f] : [];
      });
    }
    await step({ label: `Xong lượt tìm lần hai: thêm ${found.length} mục`, section: 'company', phase: 'done', count: found.length });
  } catch (error) {
    console.error(JSON.stringify({ level: 'warn', msg: 'research press pass failed', name: error instanceof Error ? error.name : 'unknown' }));
    await step({ label: 'Chưa tìm thêm được ở lượt hai; giữ nguyên kết quả đã có', section: 'company', phase: 'failed' });
  }
}

/** Số trang website công ty động cơ tự mở mặc định, và thời gian tối đa cho bước đó. */
export const OWN_PAGES = 14;
const OWN_MS = 45_000;

/**
 * Bước không dùng mô hình, chạy trước nhóm công ty: mở trang giới thiệu, hệ thống phân phối, tin mới nhất và các tên miền khác của thương hiệu bằng bộ đọc trang của động cơ.
 * Chỉ cần khi nhóm công ty chạy; lỗi hay không có trang thì nhóm chạy như trước, không ghi lỗi (website đã có dòng báo ở bước đọc hạt giống).
 */
async function readOwn(deps: ResearchDeps, state: RunState, step: StepFn): Promise<OwnSite | undefined> {
  const url = state.job.request.url;
  const pages = deps.tuning?.ownPages ?? OWN_PAGES;
  if (!url || !deps.readOwn || !deps.client || pages <= 0) return undefined;
  const retry = state.job.request.retry;
  if (retry && !retry.includes('company')) return undefined;
  await step({ label: 'Đang đọc trang giới thiệu, hệ thống phân phối và tin mới nhất trên website', section: 'site', phase: 'start' });
  try {
    const site = await deps.readOwn(url, { maxPages: pages, deadline: Date.now() + OWN_MS, readPages: deps.readPages });
    if (site && site.pages.length) {
      await step({ label: `Đã đọc ${site.pages.length} trang riêng của website`, section: 'site', phase: 'done', count: site.pages.length });
      return site;
    }
  } catch {
    // nhóm công ty chạy như trước
  }
  await step({ label: 'Chưa đọc thêm được trang nào của website; việc tìm dựa vào tìm kiếm web', section: 'site', phase: 'failed' });
  return undefined;
}

async function readSeed(deps: ResearchDeps, job: ResearchJob, step: StepFn): Promise<SiteSeed | null> {
  const url = job.request.url;
  if (!url || !deps.readSite) return null;
  await step({ label: 'Đang đọc website của công ty', section: 'site', phase: 'start' });
  try {
    const seed = await deps.readSite(url);
    if (seed) {
      await step({
        label: `Đã đọc website: ${seed.pagesRead.length} trang`,
        section: 'site',
        phase: 'done',
        count: seed.pagesRead.length,
      });
      return seed;
    }
  } catch {
    // rơi xuống ghi lỗi bên dưới
  }
  const message = 'Chưa đọc được website của công ty; việc tìm dựa vào tên miền.';
  job.failures.push({ group: 'site', message });
  await step({ label: message, section: 'site', phase: 'failed' });
  return null;
}

function sectionCacheKey(key: SectionKey, state: RunState, now: Date): string | null {
  switch (key) {
    case 'macro':
      return `macro:${vnWeekKey(now)}`;
    case 'industry':
      return `industry:${industryKey(state.seed?.industryLabel ?? '')}`;
    case 'company':
    case 'regulation':
      return `${key}:${state.job.host}`;
    default:
      return null;
  }
}

async function runSection(
  deps: ResearchDeps,
  state: RunState,
  key: SectionKey,
  now: Date,
  step: StepFn,
  land: (items: readonly aop.DossierItem[]) => Promise<void>,
): Promise<void> {
  const { job } = state;
  if (job.sectionsDone.includes(key)) return;
  const cacheKey = sectionCacheKey(key, state, now);
  // Lượt ngành không có nhãn ngành thì không dùng chung được: khóa theo tên miền.
  const useKey =
    key === 'industry' && cacheKey === 'industry:chua ro' ? `industry:host:${job.host}` : cacheKey;
  const retrying = job.request.retry?.includes(key) ?? false;
  const fresh =
    retrying ||
    (job.request.refresh && key !== 'macro' && key !== 'industry') ||
    (key === 'macro' && deps.tuning?.refreshMacro === true);
  if (useKey && !fresh) {
    const hit = await deps.store.getCache(useKey, WEEK_MS).catch(() => null);
    if (hit?.length) {
      if (key === 'macro' || key === 'industry' || key === 'company') job.cached[key] = true;
      await accept(state, key, hit, land);
      await step({
        label:
          key === 'macro'
            ? 'Đã có số liệu vĩ mô tuần này, dùng lại'
            : key === 'industry'
              ? 'Đã có thông tin ngành tuần này, dùng lại'
              : `${SECTION_LABELS[key]} (đã có từ lần trước)`,
        section: key,
        phase: 'done',
        count: hit.filter((i) => i.status !== 'missing').length,
      });
      return;
    }
  }
  if (!deps.client) {
    job.failures.push(failureFor(key, groupIds(key)));
    await step({ label: SECTION_FAILED[key], section: key, phase: 'failed' });
    return;
  }
  await step({ label: SECTION_LABELS[key], section: key, phase: 'start' });
  const all = slicesFor(key, deps.tuning);
  // Làm lại một nhóm: chỉ chạy các lát còn dòng vắng; không có dòng vắng thì làm mới cả nhóm.
  const have = new Set(job.items.map((i) => i.elementId));
  const pending = retrying ? all.filter((ids) => ids.some((id) => !have.has(id))) : all;
  const slices = pending.length ? pending : all;
  const partial = slices.length < all.length;
  const results = await runSlices(deps, state, key, now, slices);
  const items: aop.DossierItem[] = [];
  const unread: aop.ElementId[] = [];
  const meta: CompanyMeta = {};
  results.forEach((result, at) => {
    const skipId = (id: aop.ElementId): boolean =>
      key === 'regulation' && ADDENDUM_ELEMENTS.includes(id);
    if (!result) {
      const lost = slices[at].filter((id) => !skipId(id));
      unread.push(...lost);
      for (const id of lost)
        console.error(
          JSON.stringify({
            level: 'warn',
            msg: 'research item rejected',
            section: key,
            elementId: id,
            rule: 'call_failed',
            attempt: 0,
          }),
        );
      return;
    }
    if (key === 'company') {
      const parsedMeta = restoreCleanCompanyMeta(parseCompanyMeta(result.extra), state.masker);
      Object.assign(meta, { ...parsedMeta, ...meta });
    }
    // Mô hình nói đã đọc báo cáo tài chính mà nguồn không đối chiếu được: chưa đọc được để thử lại, không phải "công ty không công bố".
    const unverified = result.rejected
      .filter((r) => r.rule === 'no_source' && STATEMENT_ELEMENTS.includes(r.elementId))
      .map((r) => r.elementId);
    unread.push(...[...result.invalid, ...unverified].filter((id) => !skipId(id)));
    const hold = [
      ...(key === 'regulation' ? ADDENDUM_ELEMENTS : []),
      ...result.invalid,
      ...unverified,
    ];
    const kept = result.items
      .filter((i) => !unverified.includes(i.elementId))
      .map((i) => restoreCleanItem(i, state.masker));
    const synthesisItems = result.items.map((i) => restoreCleanItem(i, state.masker));
    items.push(...(key === 'synthesis' ? synthesisItems : fillMissing(kept, slices[at], hold)));
  });
  if (Object.keys(meta).length) {
    state.job.companyMeta = state.company = { ...state.company, ...meta };
    if (meta.name) {
      state.masker.addCompanyNames([meta.name]);
    }
  }
  if (unread.length) job.failures.push(failureFor(key, unread));
  if (results.every((r) => !r)) {
    await step({ label: SECTION_FAILED[key], section: key, phase: 'failed' });
    return;
  }
  items.sort(elementOrder);
  const allOk = unread.length === 0 && !partial;
  if (useKey && allOk && key !== 'synthesis')
    await deps.store.putCache(useKey, items).catch(() => undefined);
  await accept(state, key, items, land);
  await step({
    label: doneLabel(key, items.filter((i) => i.status !== 'missing').length, unread.length),
    section: key,
    phase: 'done',
    count: items.filter((i) => i.status !== 'missing').length,
  });
}

/**
 * Các lát của một nhóm chạy song song. Riêng nhóm tổng hợp, lát có D1 chạy trước: hướng đi (F4) phải phục vụ mục tiêu số 1,
 * nên lát chứa F4 nhận kết quả D1 (nếu đạt) vào dữ liệu đầu vào và vào bước kiểm.
 */
async function runSlices(
  deps: ResearchDeps,
  state: RunState,
  key: SectionKey,
  now: Date,
  slices: readonly (readonly aop.ElementId[])[],
): Promise<(NormalizedSection | null)[]> {
  const lead =
    key === 'synthesis' ? slices.flatMap((ids, at) => (ids.includes('D1') ? [at] : [])) : [];
  if (!lead.length || lead.length === slices.length)
    return Promise.all(slices.map((ids) => attempt(deps, state, key, now, ids)));
  const results: (NormalizedSection | null)[] = slices.map(() => null);
  await Promise.all(
    lead.map(async (at) => (results[at] = await attempt(deps, state, key, now, slices[at]))),
  );
  const goals = lead.flatMap((at) => results[at]?.items ?? []);
  await Promise.all(
    slices.map(async (ids, at) =>
      lead.includes(at)
        ? undefined
        : (results[at] = await attempt(deps, state, key, now, ids, undefined, goals)),
    ),
  );
  return results;
}

async function accept(
  state: RunState,
  key: SectionKey,
  shared: readonly aop.DossierItem[],
  land: (i: readonly aop.DossierItem[]) => Promise<void>,
): Promise<void> {
  // Lượt ngành dùng chung giữa các công ty; phần đối thủ được đối chiếu với công ty này trước khi vào hồ sơ.
  const items = key === 'industry' ? shared.map((i) => withoutSelf(i, selfOf(state))) : shared;
  const direct =
    key === 'regulation' ? items.filter((i) => !ADDENDUM_ELEMENTS.includes(i.elementId)) : items;
  if (key === 'regulation')
    for (const i of items)
      if (ADDENDUM_ELEMENTS.includes(i.elementId)) state.addenda.set(i.elementId, i);
  await land(direct);
  state.job.sectionsDone.push(key);
}

function fillMissing(
  items: aop.DossierItem[],
  ids: readonly aop.ElementId[],
  skip: readonly aop.ElementId[],
): aop.DossierItem[] {
  const have = new Set(items.map((i) => i.elementId));
  const filler = ids
    .filter((id) => !have.has(id) && !skip.includes(id))
    .map((id): aop.DossierItem => ({ elementId: id, status: 'missing', summary: NOTHING_FOUND }));
  return [...items, ...filler].sort(elementOrder);
}

function parseCompanyMeta(extra: Record<string, unknown>): CompanyMeta {
  const c =
    extra.company && typeof extra.company === 'object'
      ? (extra.company as Record<string, unknown>)
      : null;
  if (!c) return {};
  const str = (v: unknown, max: number) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
  const archetype = aop.Archetype.safeParse(c.archetype);
  const tickerRaw = str(c.ticker, 12)?.toUpperCase();
  const ticker = tickerRaw && /^[A-Z0-9]{2,10}$/.test(tickerRaw) ? tickerRaw : undefined;
  const listed = typeof c.listed === 'boolean' ? c.listed : ticker ? true : undefined;
  const meta: CompanyMeta = {
    name: str(c.name, 300),
    industryLabel: str(c.industryLabel, 200),
    ...(archetype.success ? { archetype: archetype.data } : {}),
    vsic: str(c.vsic, 20),
    ...(listed === undefined ? {} : { listed }),
    ticker,
  };
  return Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined)) as CompanyMeta;
}

const LISTED_TEXT = /niem yet|ma chung khoan|\b(hose|hnx|upcom)\b/;
const NOT_LISTED_TEXT = /(chua|khong|phi) (duoc )?niem yet|chua len san/;

/** Công ty (hay tập đoàn mẹ) niêm yết: theo lượt tìm công ty, hoặc theo dòng C2 khi lượt đó không nêu rõ. */
export function isListedCompany(
  company: CompanyMeta | undefined,
  items: readonly aop.DossierItem[],
): boolean {
  if (company?.listed === true || company?.ticker) return true;
  const c2 = items.find((i) => i.elementId === 'C2');
  if (!c2 || c2.status === 'missing') return false;
  const text = foldVietnamese(c2.summary).toLowerCase();
  return LISTED_TEXT.test(text) && !NOT_LISTED_TEXT.test(text);
}

/** Một lượt gọi, thử lại một lần nếu còn đủ thời gian; thất bại thì trả null. */
async function attempt(
  deps: ResearchDeps,
  state: RunState,
  key: SectionKey,
  now: Date,
  ids: readonly aop.ElementId[],
  rival?: string,
  lead: readonly aop.DossierItem[] = [],
): Promise<NormalizedSection | null> {
  const client = deps.client;
  if (!client) return null;
  const { job } = state;
  const seed = state.seed;
  const industryLabel = state.company?.industryLabel ?? seed?.industryLabel ?? '';
  const archetype = state.company?.archetype ?? seed?.archetype ?? 'trade_retail';
  const lean = deps.tuning?.lean === true;
  let input: string;
  let digest = '';
  // Mục đã chạy ở bước trước của cùng nhóm (D1 cho F4) cùng các mục đã vào hồ sơ.
  const known = lead.length
    ? [...job.items.filter((i) => !lead.some((l) => l.elementId === i.elementId)), ...lead]
    : job.items;
  const owner = job.request.ownerAnswers ?? [];
  const ownerText = owner.map((a) => a.answer).join(' ');
  const unlisted = !isListedCompany(state.company ?? job.companyMeta, job.items);
  const listing = listingHint(state.company ?? job.companyMeta, seed, job.request.text);
  // Công ty niêm yết lấy số từ báo cáo thường niên, không từ trang web riêng; còn lại (chưa niêm yết hay chưa rõ) nhận chữ của các trang đã mở.
  const own = listing === true ? '' : ownBlock(state.own);
  // Câu hỏi của một mục lát nghiên cứu, dựng lại được cho lượt hỏi lại với chỉ những mục cần hỏi.
  const ask = (want: readonly aop.ElementId[]): string => {
    switch (key) {
      case 'macro':
        return macroPrompt(now, want, lean);
      case 'industry':
        return industryPrompt(now, industryLabel || 'ngành của công ty có tên miền ' + job.host, archetype, want, lean, rival);
      case 'company':
        return companyPrompt(now, job.host, seed, job.request.text, want, lean, listing, own);
      case 'regulation':
        return regulationPrompt(now, job.host, seed, industryLabel, want, lean, listing);
      default:
        return '';
    }
  };
  if (key === 'synthesis') {
    digest = [digestItems(known), scopeMismatch(known), ownerDigest(owner)].filter(Boolean).join('\n\n');
    input = synthesisPrompt(now, job.host, seed, digest, lean, ids, '', 'all', '', unlisted);
  } else input = ask(ids);
  const synthesis = key === 'synthesis';
  const callMs = synthesis
    ? (deps.synthesisTimeoutMs ?? DEFAULT_SYNTHESIS_MS)
    : (deps.callTimeoutMs ?? DEFAULT_CALL_MS);
  // Lượt tổng hợp mà F1 hay F4 bị loại: giữ kết quả lần đầu để ghép với lần thử lại, và nếu lần hai hỏng thì vẫn còn phần đã đạt.
  let first: NormalizedSection | null = null;
  let askIds = ids;
  // F4 tách hai lượt: lượt đầu xét chín loại, lượt sau viết phương án cho loại đã giữ. Lượt đầu hỏng thì F4 chưa đọc được, các mục khác của lát vẫn chạy.
  const split = synthesis && ids.includes('F4') && deps.tuning?.splitKinds !== false;
  let reviews: aop.KindReview[] | undefined;
  let lostF4 = false;
  const kindsRun = {
    client,
    now,
    host: job.host,
    seed,
    digest,
    lean,
    own: synthesis && unlisted,
    known: known.flatMap((i) => (i.sources ?? []).map((s) => s.url)),
    deadline: state.deadline,
    callMs,
    minMs: MIN_RETRY_MS,
    onProgress: (progress: ResearchProgress) => state.live(key, progress),
  };
  const out = (r: NormalizedSection | null): NormalizedSection | null =>
    lostF4 && r && !r.invalid.includes('F4') ? { ...r, invalid: [...r.invalid, 'F4'] } : r;
  if (split) {
    reviews = await reviewKinds(kindsRun);
    if (reviews) input = synthesisPrompt(now, job.host, seed, digest, lean, ids, '', 'options', kindReviewText(reviews), unlisted);
    else {
      lostF4 = true;
      askIds = ids.filter((id) => id !== 'F4');
      if (!askIds.length) return out(null);
      input = synthesisPrompt(now, job.host, seed, digest, lean, askIds, '', 'all', '', unlisted);
    }
  }
  for (let tryNo = 0; tryNo < 2; tryNo++) {
    const left = state.deadline - Date.now();
    if (tryNo > 0 && left < MIN_RETRY_MS) return out(first ? settleRetry(first) : null);
    try {
      const call = await client.search({
        input,
        timeoutMs: Math.max(5_000, Math.min(callMs, left)),
        effort: synthesis ? 'medium' : 'low',
        onProgress: (progress) => state.live(key, progress),
      });
      const observed = new ObservedUrls(call.observedUrls);
      if (synthesis) observed.add(known.flatMap((i) => (i.sources ?? []).map((s) => s.url)));
      if (state.own) observed.add(state.own.opened);
      if (deps.verifyUrl) {
        const { opened, probed } = await verifyCited(call.text, observed, job.host, deps.verifyUrl);
        observed.add(opened);
        if (probed)
          console.error(
            JSON.stringify({
              level: 'info',
              msg: 'research sources probed',
              section: key,
              probed,
              opened: opened.length,
            }),
          );
      }
      const result = normalizeSection(call.text, {
        allowed: askIds,
        observed,
        suggestOnly: synthesis ? ['D1', 'F1'] : [],
        now,
        host: job.host,
      });
      if (synthesis) {
        // Dòng xét loại là của lượt một; lượt phương án chỉ viết phương án.
        const f4 = result.items.findIndex((i) => i.elementId === 'F4' && i.status !== 'missing');
        if (reviews && f4 >= 0) result.items[f4] = { ...result.items[f4], kindsConsidered: reviews };
        groundSynthesis(result, digest, known, ownerText, unlisted);
        noteAbsent(result, askIds);
      }
      logRejected(key, result, tryNo + 1);
      if (result.stats.accepted === 0 && !first)
        throw new CeoAiError('CEO_AI_INVALID', 'no usable item');
      const merged: NormalizedSection = first ? mergeRetry(first, result, askIds) : result;
      const bad = synthesis
        ? retryIdsOf(merged, ids)
        : ids.filter((id) => (key === 'macro' && lateIdsOf(merged, [id]).length > 0) || spanIdsOf(merged, [id]).length > 0);
      if (!bad.length || tryNo > 0) return out(synthesis ? settleRetry(merged) : merged);
      // Bị loại vì quy tắc, không phải vì lỗi mạng: hỏi lại một lần, nêu rõ quy tắc nào hỏng.
      first = merged;
      askIds = bad;
      const why = merged.rejected.filter((r) => bad.includes(r.elementId));
      if (!synthesis) {
        input = `${ask(bad)}

${rejectionNote(why)}`;
        continue;
      }
      const again = reviews && bad.includes('F4');
      if (again) {
        // Số lợi ích hỏng ở dòng xét loại thì hỏi lại lượt xét loại trước, rồi viết lại phương án theo các loại mới.
        const kindsWhy = why.filter((r) => r.elementId === 'F4' && KIND_RULES.includes(r.rule));
        if (kindsWhy.length)
          reviews = (await reviewKinds(kindsRun, rejectionNote(kindsWhy))) ?? reviews;
      }
      const optionsWhy = again ? why.filter((r) => r.elementId !== 'F4' || !KIND_RULES.includes(r.rule)) : why;
      input = synthesisPrompt(now, job.host, seed, digest, lean, bad, optionsWhy.length ? rejectionNote(optionsWhy) : '', again ? 'options' : 'all', reviews ? kindReviewText(reviews) : '', unlisted);
    } catch (error) {
      if (!(error instanceof Error)) return out(first ? settleRetry(first) : null);
      if (isQuota(error) || /http (400|401|402|403|404)/.test(error.message)) {
        // Lỗi khóa, hạn mức hay yêu cầu sai: thử lại lần hai cũng cho kết quả đó.
        console.error(
          JSON.stringify({
            level: 'warn',
            msg: 'research section refused',
            section: key,
            ...getSafeErrorMetadata(error),
          }),
        );
        return out(first ? settleRetry(first) : null);
      }
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research section failed',
          section: key,
          attempt: tryNo + 1,
          code: error instanceof CeoAiError ? error.code : undefined,
          ...getSafeErrorMetadata(error),
        }),
      );
      if (first) return out(settleRetry(first));
    }
  }
  return null;
}

/** Mục tổng hợp mà mất thì phần tầm nhìn và hướng đi không còn dùng được. */
const RETRY_ON_REJECT: readonly aop.ElementId[] = ['F4', 'F1'];

/** Mục mô hình không trả về cũng là một lần bị loại: ghi `absent` để hỏi lại. */
function noteAbsent(result: NormalizedSection, asked: readonly aop.ElementId[]): void {
  for (const id of asked) {
    if (!RETRY_ON_REJECT.includes(id)) continue;
    const there = result.items.some((i) => i.elementId === id);
    if (!there && !result.invalid.includes(id) && !result.rejected.some((r) => r.elementId === id))
      result.rejected.push({ elementId: id, rule: 'absent' });
  }
}

/** Chỉ ghi nhật ký, không loại mục: F4 còn một hướng dùng được thì giữ, không tốn thêm một lượt gọi. */
const SOFT_RULES: readonly RejectRule[] = [
  'rate_span',
  'too_few_directions',
  'kinds_skipped',
  'ok_on_first_step',
];
const hard = (r: Rejection): boolean => !SOFT_RULES.includes(r.rule);

/** Dòng vĩ mô mà kỳ mới nhất cũ hơn nhịp của chuỗi (`latest`): hỏi lại một lần để lấy kỳ mới hơn. */
function lateIdsOf(result: NormalizedSection, ids: readonly aop.ElementId[]): aop.ElementId[] {
  return ids.filter((id) => result.rejected.some((r) => r.elementId === id && r.rule === 'latest'));
}

/** Dòng còn tỷ lệ tăng trưởng chưa nói kỳ và là số duy nhất của thước đo: hỏi lại một lần để lấy kỳ; vẫn trần thì giữ, ghi "không rõ kỳ". */
function spanIdsOf(result: NormalizedSection, ids: readonly aop.ElementId[]): aop.ElementId[] {
  return ids.filter((id) => result.items.some((i) => i.elementId === id && (i.figures ?? []).some(unknownSpan)));
}

/** F1 hay F4 của lượt này bị loại vì một quy tắc cứng. */
function retryIdsOf(result: NormalizedSection, ids: readonly aop.ElementId[]): aop.ElementId[] {
  return RETRY_ON_REJECT.filter(
    (id) => ids.includes(id) && result.rejected.some((r) => r.elementId === id && hard(r)),
  );
}

/** Ghép lần thử lại vào lần đầu: với mỗi mục hỏi lại, lấy bản lần hai nếu dùng được và không kém bản lần đầu. */
function mergeRetry(
  first: NormalizedSection,
  second: NormalizedSection,
  asked: readonly aop.ElementId[],
): NormalizedSection {
  const items = first.items.filter((i) => !asked.includes(i.elementId));
  const invalid = first.invalid.filter((id) => !asked.includes(id));
  const rejected = first.rejected.filter((r) => !asked.includes(r.elementId));
  for (const id of asked) {
    const before = first.items.find((i) => i.elementId === id);
    const after = second.items.find((i) => i.elementId === id);
    const usable = (i: aop.DossierItem | undefined): i is aop.DossierItem =>
      !!i && i.status !== 'missing';
    const afterClean = !second.rejected.some((r) => r.elementId === id && hard(r));
    const pickAfter = usable(after) && (!usable(before) || afterClean);
    const chosen = pickAfter ? after : usable(before) ? before : (after ?? before);
    if (chosen) items.push(chosen);
    const why = second.rejected.filter((r) => r.elementId === id);
    if (pickAfter) rejected.push(...why.filter((r) => !hard(r)));
    else rejected.push(...(why.length ? why : first.rejected.filter((r) => r.elementId === id)));
    if (!usable(chosen) && (second.invalid.includes(id) || first.invalid.includes(id) || !chosen))
      invalid.push(id);
  }
  items.sort(elementOrder);
  return {
    ...first,
    items,
    invalid: [...new Set(invalid)],
    rejected,
    stats: { ...first.stats, accepted: items.length },
  };
}

/**
 * Lần cuối, F1 hay F4 vẫn bị loại: không đặt gì thay vào. Dòng đã hạ thành `missing` được bỏ để hồ sơ ghi
 * "chưa đọc được, thử lại"; F4 còn một hướng dùng được thì giữ.
 */
function settleRetry(result: NormalizedSection): NormalizedSection {
  const items = [...result.items];
  const invalid = [...result.invalid];
  for (const id of RETRY_ON_REJECT) {
    const hit = result.rejected.filter((r) => r.elementId === id && hard(r));
    if (!hit.length) continue;
    const at = items.findIndex((i) => i.elementId === id);
    const dead = at < 0 || items[at].status === 'missing';
    if (at >= 0 && dead) items.splice(at, 1);
    if (dead && !invalid.includes(id)) invalid.push(id);
  }
  return { ...result, items, invalid, stats: { ...result.stats, accepted: items.length } };
}

/** Một dòng nhật ký cho mỗi mục bị loại: mã mục, quy tắc, lần thử; không có chữ hay số của mục. */
function logRejected(section: SectionKey, result: NormalizedSection, attempt: number): void {
  for (const r of result.rejected)
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'research item rejected',
        section,
        elementId: r.elementId,
        rule: r.rule,
        attempt,
      }),
    );
}

async function finishError(
  deps: ResearchDeps,
  job: ResearchJob,
  state: RunState,
  emit: ResearchEmit,
  commit: () => Promise<void>,
): Promise<void> {
  job.status = 'error';
  if (state.quota.hit) {
    await settleQuota(job, state, state.step);
    job.errorMessage = aop.AI_QUOTA_REASON;
    job.errorCode = aop.AI_QUOTA_CODE;
  } else job.errorMessage = ALL_FAILED;
  job.dossier = assemble(job, state, (deps.now ?? (() => new Date()))());
  await commit();
  emit({
    type: 'error',
    message: job.errorMessage,
    ...(job.errorCode ? { code: job.errorCode } : {}),
  });
}

async function finishDone(
  job: ResearchJob,
  state: RunState,
  emit: ResearchEmit,
  commit: () => Promise<void>,
  now: Date,
): Promise<void> {
  job.dossier = assemble(job, state, now);
  job.status = 'done';
  await commit();
  emit({ type: 'done', dossier: job.dossier });
}

/**
 * Các yếu tố chưa đọc được: lượt tìm của nhóm đó lỗi nên chúng vắng trong hồ sơ, không phải "không tìm thấy".
 * Dòng lỗi từ bản cũ không ghi yếu tố thì coi cả nhóm là chưa đọc.
 */
function unreadIds(failures: readonly aop.DossierFailure[]): Set<aop.ElementId> {
  const out = new Set<aop.ElementId>();
  for (const f of failures) {
    if (f.elementIds) f.elementIds.forEach((id) => out.add(id));
    else if (f.group in SECTION_SLICES)
      groupIds(f.group as SectionKey).forEach((id) => out.add(id));
  }
  return out;
}

/** Lý do chưa đọc được của từng yếu tố: câu của dòng lỗi nhóm đó; lỗi cũ không ghi yếu tố thì câu chung của cả nhóm. */
function unreadReasons(failures: readonly aop.DossierFailure[]): Map<aop.ElementId, string> {
  const out = new Map<aop.ElementId, string>();
  for (const f of failures) {
    const ids = f.elementIds ?? (f.group in SECTION_SLICES ? groupIds(f.group as SectionKey) : []);
    for (const id of ids) out.set(id, f.message);
  }
  return out;
}

/**
 * Ráp hồ sơ từ các dòng đã có: luôn đủ 87 yếu tố. Yếu tố chưa đọc được (lượt của nhóm lỗi) và chưa có giá trị cũ thì ghi `missing`
 * kèm lý do để màn hình nói "bấm chạy lại phần này"; dòng lỗi vẫn ghi nhóm và các yếu tố đó. Yếu tố đã tìm mà không thấy cũng ghi `missing`.
 */
export function assemble(
  job: ResearchJob,
  state: Pick<RunState, 'seed' | 'company'> & { masker?: aop.PiiMasker },
  now: Date,
): aop.Dossier {
  const cleanStr = (val: string | undefined, fallback: string): string => {
    if (!val) return fallback;
    if (state.masker) {
      return aop.restoreCleanString(state.masker, val) ?? fallback;
    }
    return aop.hasPiiPlaceholder(val) ? fallback : val;
  };
  const have = new Map(
    job.items.map((raw) => [
      raw.elementId,
      state.masker ? restoreCleanItem(raw, state.masker) : raw,
    ]),
  );
  const unread = unreadIds(job.failures);
  const reasons = unreadReasons(job.failures);
  const listed = isListedCompany(state.company ?? job.companyMeta, job.items);
  const filled = aop.ELEMENT_IDS.flatMap((id): aop.DossierItem[] => {
    const hit = have.get(id);
    const publicFigure = listed && PUBLIC_FIGURES.includes(id);
    if (hit) {
      if (publicFigure && hit.status === 'missing' && !hit.summary.includes(LISTED_LOOKED))
        return [{ ...hit, summary: `${hit.summary} ${LISTED_LOOKED}`.slice(0, 1200) }];
      return [hit];
    }
    if (unread.has(id))
      return [
        {
          elementId: id,
          status: 'missing',
          summary: cleanStr(reasons.get(id), NOTHING_FOUND).slice(0, 1200),
        },
      ];
    return [
      { elementId: id, status: 'missing', summary: publicFigure ? LISTED_LOOKED : NOTHING_FOUND },
    ];
  });
  // Số tiền ở G4, C7, E2 lớn hơn ba lần tổng tài sản ở C6 không phải quy mô của công ty.
  const dossierItems = applyAssets(filled);
  const company = state.company ?? job.companyMeta;
  // Công ty chưa niêm yết không có báo cáo công khai: số tiền dùng được, nợ vay, cam kết và điều kiện vay chỉ chủ biết, nên câu hỏi
  // vẫn hỏi dù lượt đọc hỏng, và luôn nằm trong tám câu.
  const unlisted = !listed && (company?.listed === false || !unread.has('C2'));
  const skip = new Set([...unread].filter((id) => !(unlisted && OWNER_FIGURES.includes(id))));
  if (listed || unread.has('C2')) for (const id of PUBLIC_FIGURES) skip.add(id);
  // Yếu tố còn thiếu mà chủ trả lời được: dòng của nó nói "Anh/chị cho biết ..." khi câu hỏi của nó thật sự được hỏi.
  const openQuestions = buildOpenQuestions(dossierItems, skip, listed, unlisted ? OWNER_FIGURES : []);
  const seed = state.seed ?? job.seed;
  const companyName = cleanStr(company?.name ?? seed?.companyName, job.host);
  const industryLabel = cleanStr(company?.industryLabel ?? seed?.industryLabel, 'Chưa rõ ngành');
  const vsic = company?.vsic ? cleanStr(company.vsic, '') : '';
  return {
    id: job.id,
    host: job.host,
    companyName,
    industry: {
      label: industryLabel,
      archetype: company?.archetype ?? seed?.archetype ?? 'trade_retail',
      ...(vsic ? { vsic } : {}),
    },
    createdAt: new Date(job.createdAt || now.getTime()).toISOString(),
    items: withOwnerLines(dossierItems, openQuestions),
    openQuestions,
    failures: job.failures,
    cached: job.cached,
  };
}

/** Việc trước làm nền cho `retry`: theo `jobId`, hoặc việc đã kết thúc gần nhất của công ty và tên miền này. */
async function retryBase(
  deps: ResearchDeps,
  scope: ResearchScope,
  request: aop.ResearchRequest,
): Promise<ResearchJob | null> {
  const wanted = request.jobId
    ? await deps.store.getJob(scope, request.jobId).catch(() => null)
    : null;
  if (request.jobId) return wanted && wanted.status !== 'running' ? wanted : null;
  const host = requestHost(request);
  return host ? deps.store.findLatestJob(scope, host).catch(() => null) : null;
}

/** Việc làm lại: giữ nguyên dòng, hạt giống và lỗi của các nhóm không làm lại; chỉ các nhóm được nêu còn phải chạy. */
function inheritFrom(
  job: ResearchJob,
  base: ResearchJob,
  retry: readonly aop.ResearchRetryGroup[],
): void {
  job.seed = base.seed;
  job.companyMeta = base.companyMeta;
  job.items = structuredClone(base.items);
  job.failures = base.failures.filter(
    (f) => f.group !== 'site' && !retry.includes(f.group as aop.ResearchRetryGroup),
  );
  job.cached = Object.fromEntries(
    Object.entries(base.cached).filter(([k]) => !retry.includes(k as aop.ResearchRetryGroup)),
  );
  job.sectionsDone = aop.RESEARCH_RETRY_GROUPS.filter((k) => !retry.includes(k));
}

/** Chạy một yêu cầu mới từ đầu; nếu cùng công ty đang có việc cùng tên miền còn chạy thì nối vào đó. */
export async function startResearch(
  deps: ResearchDeps,
  scope: ResearchScope,
  request: aop.ResearchRequest,
  emit: ResearchEmit,
): Promise<'started' | 'attached' | 'invalid'> {
  const retry = request.retry?.length ? request.retry : undefined;
  const base = retry ? await retryBase(deps, scope, request) : null;
  // Chỉ có `jobId` và `retry`: địa chỉ lấy từ việc trước; lưu nguyên văn câu chữ của chủ trong job.request.
  const effective: aop.ResearchRequest =
    base && !request.url && !request.text
      ? { ...request, url: base.request.url, text: base.request.text }
      : request;
  const created = createJob(deps, scope, effective);
  if (!created.ok) return 'invalid';
  if (retry && base && base.host === created.job.host) inheritFrom(created.job, base, retry);
  const now = (deps.now ?? (() => new Date()))().getTime();
  const active = request.refresh
    ? null
    : await deps.store.findActiveJob(scope, created.job.host, now).catch(() => null);
  if (active) {
    emit({ type: 'job', jobId: active.id });
    await attachResearch(deps, scope, active.id, emit, () => false);
    return 'attached';
  }
  const clockNow = (deps.clock ?? Date.now)();
  setJobMasker(
    created.job.id,
    createJobMasker(created.job, deps.directory),
    clockNow,
    deps.maskerIdleTtlMs ?? JOB_MASKER_IDLE_TTL_MS,
  );
  emit({ type: 'job', jobId: created.job.id });
  await executeJob(deps, created.job, emit);
  return 'started';
}

export type AttachOutcome = 'ok' | 'notfound';

/**
 * Nối vào một việc đã có: phát lại các bước và dòng đã lưu, rồi theo dõi cho tới khi xong.
 * Nếu việc bị bỏ dở (hết hạn giữ chỗ), người nối vào nhận làm tiếp những lượt còn thiếu.
 */
export async function attachResearch(
  deps: ResearchDeps,
  scope: ResearchScope,
  jobId: string,
  emit: ResearchEmit,
  isClosed: () => boolean,
  pollMs = 1500,
): Promise<AttachOutcome> {
  let job = await deps.store.getJob(scope, jobId);
  if (!job) return 'notfound';
  let sentSteps = 0;
  let sentItems = 0;
  const flush = (j: ResearchJob): void => {
    for (; sentSteps < j.steps.length; sentSteps++)
      emit({ type: 'step', ...(j.stepEvents?.[sentSteps] ?? {}), label: j.steps[sentSteps] });
    for (; sentItems < j.items.length; sentItems++)
      emit({ type: 'item', item: j.items[sentItems] });
  };
  for (;;) {
    flush(job);
    if (job.status === 'done' && job.dossier) {
      emit({ type: 'done', dossier: job.dossier });
      return 'ok';
    }
    if (job.status === 'error') {
      emit({
        type: 'error',
        message: job.errorMessage ?? ALL_FAILED,
        ...(job.errorCode ? { code: job.errorCode } : {}),
      });
      return 'ok';
    }
    if (isClosed()) return 'ok';
    if (job.leaseUntil < Date.now()) {
      const won = await deps.store.claimJob(scope, jobId, job.leaseUntil, Date.now() + LEASE_MS);
      if (won) {
        job.leaseUntil = Date.now() + LEASE_MS;
        // Các lượt đã xong không chạy lại; phần mới phát thẳng cho người nối vào.
        await executeJob(deps, job, emit);
        return 'ok';
      }
    }
    await new Promise((r) => setTimeout(r, pollMs));
    const next = await deps.store.getJob(scope, jobId);
    if (!next) return 'notfound';
    job = next;
  }
}

/** Ảnh chụp hiện tại của một việc, cho đường GET thường. */
export function snapshotJob(job: ResearchJob): aop.ResearchJobSnapshot {
  return {
    id: job.id,
    host: job.host,
    status: job.status,
    steps: job.steps,
    ...(job.stepEvents?.length ? { stepEvents: job.stepEvents } : {}),
    items: job.items,
    failures: job.failures,
    ...(job.dossier ? { dossier: job.dossier } : {}),
    ...(job.errorMessage ? { errorMessage: job.errorMessage, message: job.errorMessage } : {}),
    ...(job.errorCode ? { errorCode: job.errorCode } : {}),
  };
}
