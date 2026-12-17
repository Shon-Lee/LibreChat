import { aop } from 'librechat-data-provider';
import {
  RATE_NOTE,
  RATE_UNKNOWN_NOTE,
  SHARE_NOTE,
  checkRates,
  checkShares,
  completeShares,
  keepPrecision,
} from './figure';
import { OWNER_NOTE, OWNER_ONLY, THRESHOLD_NOTE, ownerFigures } from './owner';
import { SCOPE_ELEMENTS, unstatedNote, unstatedRevenue } from './scope';
import { lateNote, lateSeries, pairNote, unpaired } from './cadence';
import { checkSourcePeriods, expiringUrl } from './sources';
import { OUTSIDE_NOTE, ownScaleFigures } from './scale';
import { UNDATED_NOTE, datedFigures } from './dated';
import { UNIT_NOTE, checkUnits } from './units';
import { parseSectionReply } from './lenient';
import { DEFAULT_AFFECTS } from './elements';

type ElementId = aop.ElementId;

const NO_SOURCE_NOTE = 'Chưa tìm được nguồn công khai kiểm chứng được cho mục này.';
const EXPIRING_NOTE =
  'Nguồn tìm được nằm ở địa chỉ có mã truy cập tạm, sẽ hết hạn nên không kiểm chứng lại được; chưa có nguồn bền cho mục này.';
const PERIOD_NOTE = (dropped: readonly aop.DossierFigure[]): string =>
  `Bỏ số kỳ ${[...new Set(dropped.map((f) => f.period))].join(', ')} vì nguồn trích ra đời trước kỳ đó (${dropped
    .map((f) => f.label)
    .slice(0, 3)
    .join('; ')}).`;
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const asString = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
const asNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** Dạng so sánh của một địa chỉ: bỏ www, bỏ dấu gạch cuối, bỏ phần #, bỏ tham số utm_. */
export function canonUrl(raw: string, withQuery = true): string | null {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    const keep = [...u.searchParams.entries()].filter(([k]) => !k.toLowerCase().startsWith('utm_'));
    const query = withQuery && keep.length ? `?${keep.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${query}`;
  } catch {
    return null;
  }
}

/** Bộ địa chỉ đã gặp, đã chuẩn hóa, để đối chiếu nguồn mô hình nêu. */
export class ObservedUrls {
  private readonly full = new Set<string>();
  private readonly bare = new Set<string>();
  constructor(urls: Iterable<string> = []) {
    this.add(urls);
  }

  add(urls: Iterable<string>): void {
    for (const url of urls) {
      const f = canonUrl(url);
      const b = canonUrl(url, false);
      if (f) this.full.add(f);
      if (b) this.bare.add(b);
    }
  }

  /** Các tên miền đã gặp. */
  hosts(): Set<string> {
    return new Set([...this.bare].map((b) => b.split('/')[0]));
  }

  has(url: string): boolean {
    const f = canonUrl(url);
    const b = canonUrl(url, false);
    return Boolean((f && this.full.has(f)) || (b && this.bare.has(b)));
  }
}

function cleanUrl(raw: string): { url: string; page?: number } {
  const u = new URL(raw);
  for (const key of [...u.searchParams.keys()])
    if (key.toLowerCase().startsWith('utm_')) u.searchParams.delete(key);
  const m = /(?:^|[#&])page=(\d{1,4})/.exec(u.hash);
  return { url: u.href, ...(m ? { page: Number(m[1]) } : {}) };
}

function cleanSources(raw: unknown, observed: ObservedUrls): aop.DossierSource[] {
  if (!Array.isArray(raw)) return [];
  const out: aop.DossierSource[] = [];
  for (const entry of raw) {
    const r = asRecord(entry);
    const url = asString(r?.url, 2000);
    if (!r || !url || !observed.has(url) || expiringUrl(url)) continue;
    let cleaned: { url: string; page?: number };
    try {
      cleaned = cleanUrl(url);
    } catch {
      continue;
    }
    const page = asNumber(r.page);
    const published = asString(r.publishedAt, 32);
    const resolvedPage = page && Number.isInteger(page) && page > 0 ? page : cleaned.page;
    out.push({
      title: asString(r.title, 300) ?? new URL(cleaned.url).hostname,
      url: cleaned.url,
      ...(resolvedPage ? { page: resolvedPage } : {}),
      ...(published && DATE.test(published) ? { publishedAt: published } : {}),
    });
  }
  const seen = new Set<string>();
  return out.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true))).slice(0, 12);
}

function cleanFigures(raw: unknown): aop.DossierFigure[] {
  if (!Array.isArray(raw)) return [];
  const out: aop.DossierFigure[] = [];
  for (const entry of raw) {
    const r = asRecord(entry);
    if (!r) continue;
    const key = (aop.FIGURE_KEYS as readonly string[]).includes(String(r.key))
      ? (r.key as aop.FigureKey)
      : undefined;
    const fig: aop.DossierFigure = {
      label: asString(r.label, 200) ?? '',
      ...(key ? { key } : {}),
      unit: asString(r.unit, 40) ?? '',
      period: asString(r.period, 40) ?? '',
      ...(asNumber(r.value) !== undefined ? { value: asNumber(r.value) } : {}),
      ...(asNumber(r.low) !== undefined ? { low: asNumber(r.low) } : {}),
      ...(asNumber(r.high) !== undefined ? { high: asNumber(r.high) } : {}),
      ...(typeof r.consolidated === 'boolean' ? { consolidated: r.consolidated } : {}),
      ...((aop.FIGURE_HOWS as readonly string[]).includes(String(r.how))
        ? { how: r.how as aop.FigureHow }
        : {}),
      ...((aop.FIGURE_SPANS as readonly string[]).includes(String(r.span))
        ? { span: r.span as aop.FigureSpan }
        : {}),
      ...(asString(r.of, 200) ? { of: asString(r.of, 200) } : {}),
      ...(asString(r.shown, 80) ? { shown: asString(r.shown, 80) } : {}),
    };
    if (aop.DossierFigureSchema.safeParse(fig).success) out.push(fig);
  }
  return out.slice(0, 40);
}

const ENTRY_KIND: Partial<Record<ElementId, aop.DossierEntry['kind']>> = {
  B10: 'competitor',
  B14: 'regulation',
  B15: 'regulation',
  B18: 'regulation',
  G4: 'risk',
  F4: 'option',
  C5: 'segment',
};

function cleanEntries(
  elementId: ElementId,
  raw: unknown,
  observed: ObservedUrls,
): aop.DossierEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: aop.DossierEntry[] = [];
  for (const entry of raw) {
    const r = asRecord(entry);
    if (!r) continue;
    const withKind: Record<string, unknown> = { ...r, kind: r.kind ?? ENTRY_KIND[elementId] };
    if (Array.isArray(withKind.sources))
      withKind.sources = cleanSources(withKind.sources, observed);
    else if (typeof withKind.url === 'string')
      withKind.sources = cleanSources(
        [{ title: withKind.name ?? withKind.title ?? withKind.number, url: withKind.url }],
        observed,
      );
    if (withKind.kind === 'regulation' && typeof withKind.year === 'string')
      withKind.year = Number(withKind.year);
    if (withKind.kind === 'risk') {
      for (const k of ['likelihood', 'impact'] as const) {
        const v = String(withKind[k] ?? '').toLowerCase();
        withKind[k] =
          (
            {
              thap: 'low',
              thấp: 'low',
              vua: 'medium',
              vừa: 'medium',
              'trung bình': 'medium',
              cao: 'high',
            } as Record<string, string>
          )[v] ?? v;
      }
      withKind.polarity = withKind.polarity === 'opportunity' ? 'opportunity' : 'risk';
      const mitigation = asString(withKind.mitigation, 400);
      if (mitigation) withKind.mitigation = mitigation;
      else delete withKind.mitigation;
    }
    if (withKind.kind === 'option') {
      withKind.gains = Array.isArray(withKind.gains) ? withKind.gains : [];
      withKind.giveUps = Array.isArray(withKind.giveUps) ? withKind.giveUps : [];
      withKind.constraintChecks = Array.isArray(withKind.constraintChecks)
        ? withKind.constraintChecks.filter((c) => aop.isElementId(asRecord(c)?.elementId))
        : [];
      withKind.option = String(withKind.option ?? '').toUpperCase();
      const kind = String(withKind.directionKind ?? '').toLowerCase();
      if ((aop.DIRECTION_KINDS as readonly string[]).includes(kind)) withKind.directionKind = kind;
      else delete withKind.directionKind;
      if (typeof withKind.direction === 'string') {
        const prefixMatch = /^([a-z_]+)\s*:\s*(.+)$/i.exec(withKind.direction.trim());
        if (prefixMatch) {
          const rawPrefix = prefixMatch[1].toLowerCase();
          if ((aop.DIRECTION_KINDS as readonly string[]).includes(rawPrefix)) {
            const viLabel = aop.DIRECTION_KIND_LABELS[rawPrefix as aop.DirectionKind];
            withKind.direction = `${viLabel}: ${prefixMatch[2].trim()}`;
          }
        }
      }
      const basis = Array.isArray(withKind.basis)
        ? withKind.basis.map((b) => String(b).trim().toUpperCase()).filter(aop.isElementId)
        : [];
      if (basis.length) withKind.basis = [...new Set(basis)].slice(0, 12);
      else delete withKind.basis;
    }
    const parsed = aop.DossierEntrySchema.safeParse(withKind);
    if (parsed.success) out.push(parsed.data);
  }
  return out.slice(0, 40);
}

/** Các loại hướng đi đã xét cho F4: mỗi loại một dòng, trùng loại thì lấy dòng đầu; dòng sai dạng bị bỏ. */
function cleanReviews(raw: unknown): aop.KindReview[] {
  if (!Array.isArray(raw)) return [];
  const out: aop.KindReview[] = [];
  for (const entry of raw.slice(0, 16)) {
    const r = asRecord(entry);
    if (!r) continue;
    const kind = String(r.directionKind ?? '')
      .trim()
      .toLowerCase();
    const basis = Array.isArray(r.basis)
      ? [
          ...new Set(r.basis.map((b) => String(b).trim().toUpperCase()).filter(aop.isElementId)),
        ].slice(0, 12)
      : [];
    const kept = r.kept === true;
    const waiting = asRecord(r.awaiting);
    const question = kept ? undefined : asString(waiting?.question, 300);
    const unit = asString(waiting?.unit, 40);
    const parsed = aop.KindReviewSchema.safeParse({
      directionKind: kind,
      kept,
      line: asString(r.line, 700),
      ...(basis.length ? { basis } : {}),
      ...(question ? { awaiting: { question, ...(unit ? { unit } : {}) } } : {}),
    });
    if (parsed.success && !out.some((x) => x.directionKind === parsed.data.directionKind))
      out.push(parsed.data);
  }
  return out;
}

const OFFICIAL_HOST = /(^|\.)(hose\.vn|hnx\.vn|hsx\.vn|ssc\.gov\.vn|vsd\.vn)$|\.gov\.vn$/;
const MIRROR_HOST =
  /(simplize|fiingroup|fpts|vietstock|cafef|vndirect|ssi\.com|tcbs|stockbiz|vnexpress|tinnhanhchungkhoan)/;

/** Nguồn trên chính trang công ty trước, rồi sở giao dịch và cơ quan nhà nước, rồi bản sao ở trang khác. Thứ tự gốc giữ nguyên trong cùng bậc. */
export function rankSources(sources: aop.DossierSource[], host?: string): aop.DossierSource[] {
  const own = host?.toLowerCase().replace(/^www\./, '');
  const rank = (s: aop.DossierSource): number => {
    const h = canonUrl(s.url, false)?.split('/')[0] ?? '';
    if (own && (h === own || h.endsWith(`.${own}`))) return 0;
    if (OFFICIAL_HOST.test(h)) return 1;
    return MIRROR_HOST.test(h) ? 3 : 2;
  };
  return sources
    .map((s, at) => ({ s, at }))
    .sort((a, b) => rank(a.s) - rank(b.s) || a.at - b.at)
    .map(({ s }) => s);
}

/** Ngày cuối kỳ của "2024", "2024-05" hay "2024-05-17"; không đọc được thì null. */
function endOfPeriod(date: string | undefined): number | null {
  if (!date || !DATE.test(date)) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (m === undefined) return Date.UTC(y, 11, 31);
  if (d === undefined) return Date.UTC(y, m, 0);
  return Date.UTC(y, m - 1, d);
}

/** Các mục nói về luật hay hồ sơ pháp lý còn hiệu lực: nguồn cũ vẫn đúng hôm nay. */
const NO_AGING: readonly ElementId[] = ['B14', 'B15', 'B18', 'C1', 'A16'];
export const STALE_MONTHS = 24;

/** Chữ nói về thị phần, xuất khẩu, quy mô hay đại hội: năm trong chữ đó là năm của sự việc. */
const DATED_TOPIC =
  /thị phần|xuất khẩu|\bchiếm\b|công suất|nhân viên|nhân sự|lao động|sản lượng|đại hội|cổ tức|doanh thu/i;
/** Mục nói về danh tính hay lịch sử: một năm cũ ở đó (năm lập) không làm dữ kiện thành cũ. */
const NO_TEXT_AGING: readonly ElementId[] = ['C1', 'C2', 'C13', 'F2', 'F12'];

/** Năm mới nhất mà chữ tóm tắt và kỳ của các số nhắc tới; không có thì null. */
function newestYearMentioned(
  summary: string,
  figures: readonly aop.DossierFigure[],
): number | null {
  const years = [...summary.matchAll(/(?<![\d./])(19|20)\d{2}(?![\d])/g)].map((m) => Number(m[0]));
  for (const f of figures)
    for (const m of f.period.matchAll(/(19|20)\d{2}/g)) years.push(Number(m[0]));
  return years.length ? Math.max(...years) : null;
}

/**
 * Nguồn mới nhất (lấy sớm hơn của `asOf` và ngày công bố mới nhất) đã quá hai năm so với hôm nay. Khi nguồn không ghi ngày nào,
 * năm mới nhất mà chính chữ tóm tắt và các số nhắc tới thay cho ngày: một thị phần "năm 2003" là dữ kiện của năm 2003.
 */
function isStale(
  asOf: string | undefined,
  sources: readonly aop.DossierSource[],
  id: ElementId,
  now: Date,
  summary = '',
  figures: readonly aop.DossierFigure[] = [],
): boolean {
  if (NO_AGING.includes(id)) return false;
  const published = sources
    .map((s) => endOfPeriod(s.publishedAt))
    .filter((t): t is number => t !== null);
  const dates = [endOfPeriod(asOf), published.length ? Math.max(...published) : null].filter(
    (t): t is number => t !== null,
  );
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - STALE_MONTHS);
  if (dates.length === 0) {
    const year = newestYearMentioned(summary, figures);
    return (
      year !== null &&
      !NO_TEXT_AGING.includes(id) &&
      DATED_TOPIC.test(summary) &&
      Date.UTC(year, 11, 31) < cutoff.getTime()
    );
  }
  return Math.min(...dates) < cutoff.getTime();
}

function agedFields(
  summary: string,
  sources: readonly aop.DossierSource[],
  asOf: string | undefined,
  now: Date,
  mentioned: number | null = null,
): { status: 'inferred'; summary: string; basis: string[] } {
  const year = (
    asOf ??
    sources.map((s) => s.publishedAt).find(Boolean) ??
    (mentioned ? String(mentioned) : '')
  ).slice(0, 4);
  const note = `Nguồn mới nhất${year ? ` là của năm ${year}` : ''}, đã hơn 2 năm tính đến ${now.toISOString().slice(0, 10)}, nên đây là dữ kiện của năm ${year || 'cũ'}, không phải hiện trạng: cần anh/chị xác nhận còn đúng không.`;
  return {
    status: 'inferred',
    summary: `${note} ${summary}`.slice(0, 1200),
    basis: sources.map((s) => s.url).slice(0, 20),
  };
}

export interface NormalizeStats {
  accepted: number;
  /** Dòng `sourced` mà nguồn mới nhất đã quá 2 năm nên hạ xuống `inferred`. */
  aged: number;
  /** Dòng rủi ro của G4 bỏ vì không có cách giảm. */
  noMitigation: number;
  /** Dòng bị bỏ vì không qua kiểm tra hình dạng. */
  dropped: number;
  /** Dòng tự nhận có nguồn nhưng không có nguồn nào đối chiếu được nên hạ xuống chưa có. */
  downgraded: number;
}

/** Quy tắc đã loại một mục; mã ổn định để ghi nhật ký và để nhắc mô hình ở lần thử lại, không chứa nội dung. */
export const REJECT_RULES = [
  'shape',
  'no_source',
  'no_basis',
  'no_mitigation',
  'no_direction_kind',
  'unknown_basis',
  'missing_option',
  'duplicate_kind',
  'too_few_directions',
  'tactic',
  'no_stake',
  'macro_stake',
  'total_stake',
  'no_d1_link',
  'needs_capital',
  'streamline_cost_only',
  'old_year',
  'unknown_with_figure',
  'ok_on_first_step',
  'kinds_skipped',
  'too_few_rules',
  'no_watch_figure',
  'absent',
  'call_failed',
  // Mã phép kiểm của tài liệu phương pháp 87 yếu tố: ổn định trong nhật ký để biết mỗi lần chạy trượt phép nào.
  'page',
  'source_period',
  'latest',
  'scope',
  'unit',
  'own_scale',
  // Công ty chưa niêm yết: lợi ích của hướng đi chỉ có số của thị trường hay của cả sàn, chưa có số của riêng công ty.
  'market_scale',
  'consistent',
  'after_period',
  'sourced_or_asked',
  'same_doc',
  'owner_call',
  // Số lấy từ trang không ghi ngày (tuyển dụng, liệt kê) mang kỳ "không rõ ngày", không đặt kỳ cho số.
  'undated',
  // Tỷ lệ không nói so với gì hay từ lúc nào; phần trăm không nói là phần của cái gì.
  'rate_span',
  'share_base',
] as const;
export type RejectRule = (typeof REJECT_RULES)[number];

export interface Rejection {
  elementId: aop.ElementId;
  rule: RejectRule;
}

export interface NormalizedSection {
  items: aop.DossierItem[];
  /** Mục bị loại hay hạ xuống `missing`, kèm quy tắc; để ghi nhật ký và thử lại có lý do. */
  rejected: Rejection[];
  /** Yếu tố thuộc lượt này mà mô hình trả về sai dạng nên bị bỏ: chưa đọc được, không phải không tìm thấy. */
  invalid: aop.ElementId[];
  stats: NormalizeStats;
  /** Phần ngoài `items` mô hình trả về (ví dụ thông tin công ty), nguyên dạng chưa tin. */
  extra: Record<string, unknown>;
}

export interface NormalizeOptions {
  /** Các mã lượt này được phép trả; mã khác bị bỏ. */
  allowed: readonly ElementId[];
  observed: ObservedUrls;
  /** Mã luôn đánh dấu là gợi ý chưa được chủ xác nhận. */
  suggestOnly?: readonly ElementId[];
  /** Hôm nay, để xét nguồn cũ; vắng thì lấy giờ hiện tại. */
  now?: Date;
  /** Tên miền của công ty: nguồn trên chính trang của công ty xếp trước bản sao ở trang khác. */
  host?: string;
}

/**
 * Biến câu trả lời JSON của mô hình thành các dòng hợp lệ. Nguồn nào không nằm trong các địa chỉ mô hình thật sự đã gặp thì bị bỏ;
 * dòng tự nhận `sourced` mà hết nguồn thì hạ xuống `missing` và xóa số liệu; số liệu không nguồn thì bị bỏ. Dòng sai hình dạng bị bỏ.
 */
export function normalizeSection(rawText: string, options: NormalizeOptions): NormalizedSection {
  const parsed = asRecord(parseSectionReply(rawText));
  const list = parsed && Array.isArray(parsed.items) ? parsed.items : null;
  if (!parsed || !list) throw new SectionShapeError();
  const { items: _items, ...extra } = parsed;
  const allowed = new Set<string>(options.allowed);
  const seen = new Set<string>();
  const items: aop.DossierItem[] = [];
  const invalid: aop.ElementId[] = [];
  const rejected: Rejection[] = [];
  const stats: NormalizeStats = {
    accepted: 0,
    aged: 0,
    noMitigation: 0,
    dropped: 0,
    downgraded: 0,
  };
  const now = options.now ?? new Date();
  for (const entry of list) {
    const r = asRecord(entry);
    const id = typeof r?.elementId === 'string' ? r.elementId.trim().toUpperCase() : '';
    if (!r || !aop.isElementId(id) || !allowed.has(id) || seen.has(id)) {
      stats.dropped += 1;
      continue;
    }
    const summary = asString(r.summary, 1200);
    let status = (aop.DOSSIER_STATUSES as readonly string[]).includes(String(r.status))
      ? (r.status as aop.DossierStatus)
      : 'missing';
    if (status === 'owner' || !summary) status = 'missing';
    // Lựa chọn của chủ không bao giờ là dữ kiện có nguồn: có căn cứ thì chỉ là gợi ý (`suggested`), không thì chưa ghi gì.
    const ownerCall = OWNER_ONLY.includes(id);
    let ownerNote = '';
    if (ownerCall && status === 'sourced') {
      rejected.push({ elementId: id, rule: 'owner_call' });
      status = Array.isArray(r.basis) && r.basis.length > 0 ? 'inferred' : 'missing';
      if (status === 'missing') ownerNote = OWNER_NOTE;
    }
    let entries = completeShares(cleanEntries(id, r.entries, options.observed));
    const reviews = id === 'F4' ? cleanReviews(r.kindsConsidered) : [];
    if (id === 'G4') {
      // Mỗi dòng rủi ro phải có cách giảm; dòng thiếu thì bỏ, và không còn dòng nào thì cả mục chưa đọc được.
      const before = entries.length;
      entries = entries.filter((e) => e.kind !== 'risk' || Boolean(e.mitigation));
      stats.noMitigation += before - entries.length;
      if (before > 0 && entries.length === 0) {
        stats.dropped += 1;
        invalid.push(id);
        rejected.push({ elementId: id, rule: 'no_mitigation' });
        continue;
      }
    }
    const entrySources = entries.flatMap((e) => ('sources' in e && e.sources ? e.sources : []));
    const sources = rankSources(cleanSources(r.sources, options.observed), options.host);
    for (const s of entrySources) if (!sources.some((x) => x.url === s.url)) sources.push(s);
    const expired =
      Array.isArray(r.sources) &&
      r.sources.some(
        (x) => typeof asRecord(x)?.url === 'string' && expiringUrl(String(asRecord(x)?.url)),
      );
    const basis = Array.isArray(r.basis)
      ? r.basis
          .map((b) => asString(b, 2000))
          .filter((b): b is string => Boolean(b))
          .slice(0, 20)
      : [];
    const asOf = asString(r.asOf, 32);
    const base = { elementId: id, summary: summary ?? NO_SOURCE_NOTE } as const;
    let item: aop.DossierItem;
    if (status === 'sourced' && sources.length === 0) {
      // Tự nhận có nguồn mà không đối chiếu được: không giữ lại chữ hay số nào của dòng đó.
      stats.downgraded += 1;
      rejected.push({ elementId: id, rule: expired ? 'page' : 'no_source' });
      item = { ...base, status: 'missing', summary: expired ? EXPIRING_NOTE : NO_SOURCE_NOTE };
    } else if (status === 'inferred' && basis.length === 0) {
      stats.downgraded += 1;
      rejected.push({ elementId: id, rule: 'no_basis' });
      item = { ...base, status: 'missing', summary: NO_SOURCE_NOTE };
    } else if (status === 'missing') {
      item = { ...base, ...(ownerNote ? { summary: ownerNote } : {}), status: 'missing' };
    } else {
      const units = checkUnits(sources.length ? cleanFigures(r.figures) : [], summary ?? '');
      if (units.converted.length || units.dropped.length)
        rejected.push({ elementId: id, rule: 'unit' });
      const rated = checkRates(units.figures);
      const shared = checkShares(rated.figures);
      const checked = checkSourcePeriods(keepPrecision(shared.figures), sources, id);
      if (rated.dropped.length || rated.bare.length)
        rejected.push({ elementId: id, rule: 'rate_span' });
      if (shared.dropped.length) rejected.push({ elementId: id, rule: 'share_base' });
      const owned = ownerFigures(id, checked.kept);
      if (owned.dropped.length) rejected.push({ elementId: id, rule: 'owner_call' });
      const scaled = ownScaleFigures(id, owned.figures);
      if (scaled.dropped.length) rejected.push({ elementId: id, rule: 'own_scale' });
      const dated = datedFigures(scaled.figures, sources);
      const figures = dated.figures;
      // Chỉ số bị bỏ mới là bị loại: một số không rõ ngày mà không có số có ngày nào thay thì được giữ, kèm kỳ "không rõ ngày".
      if (dated.beaten.length) rejected.push({ elementId: id, rule: 'undated' });
      if (checked.dropped.length) rejected.push({ elementId: id, rule: 'source_period' });
      const affects = Array.isArray(r.affects)
        ? [
            ...new Set(
              r.affects.filter((a): a is aop.AffectsLine =>
                (aop.AFFECTS_LINES as readonly string[]).includes(String(a)),
              ),
            ),
          ]
        : [];
      const fallbackAffects = DEFAULT_AFFECTS[id];
      const aged = status === 'sourced' && isStale(asOf, sources, id, now, summary ?? '', figures);
      if (aged) stats.aged += 1;
      const aging = aged
        ? agedFields(
            summary ?? NO_SOURCE_NOTE,
            sources,
            asOf,
            now,
            newestYearMentioned(summary ?? '', figures),
          )
        : { status, summary: summary ?? NO_SOURCE_NOTE };
      const late =
        !aged && figures.length + (asOf ? 1 : 0) > 0
          ? lateSeries(
              {
                elementId: id,
                status,
                summary: '',
                figures,
                ...(asOf ? { asOf } : {}),
              } as aop.DossierItem,
              now,
            )
          : undefined;
      const missingPair =
        status === 'sourced'
          ? unpaired({ elementId: id, status, summary: '', figures } as aop.DossierItem)
          : undefined;
      if (late || missingPair) rejected.push({ elementId: id, rule: 'latest' });
      const unstated = SCOPE_ELEMENTS.includes(id) ? unstatedRevenue(figures) : [];
      if (unstated.length) rejected.push({ elementId: id, rule: 'scope' });
      const notes = [
        owned.dropped.length ? THRESHOLD_NOTE(owned.dropped) : '',
        scaled.dropped.length ? OUTSIDE_NOTE(scaled.dropped) : '',
        dated.undated.length ? UNDATED_NOTE : '',
        late ? lateNote(late) : '',
        missingPair ? pairNote(missingPair) : '',
        checked.dropped.length ? PERIOD_NOTE(checked.dropped) : '',
        units.dropped.length ? UNIT_NOTE(units.dropped) : '',
        rated.dropped.length ? RATE_NOTE(rated.dropped) : '',
        rated.bare.length ? RATE_UNKNOWN_NOTE(rated.bare) : '',
        shared.dropped.length ? SHARE_NOTE(shared.dropped) : '',
        unstated.length ? unstatedNote(unstated) : '',
      ].filter(Boolean);
      let resolvedAffects: typeof affects | undefined;
      if (affects.length) {
        resolvedAffects = affects;
      } else if (fallbackAffects) {
        resolvedAffects = [...fallbackAffects];
      }
      item = {
        ...base,
        ...aging,
        ...(notes.length ? { summary: `${notes.join(' ')} ${aging.summary}`.slice(0, 1200) } : {}),
        ...(figures.length ? { figures } : {}),
        ...(sources.length ? { sources } : {}),
        ...(status === 'inferred' ? { basis } : {}),
        ...(resolvedAffects ? { affects: resolvedAffects } : {}),
        ...(entries.length ? { entries } : {}),
        ...(id === 'F4' && reviews.length ? { kindsConsidered: reviews } : {}),
        ...(asOf && DATE.test(asOf) ? { asOf } : {}),
        ...(options.suggestOnly?.includes(id) || (ownerCall && status === 'inferred')
          ? { suggested: true }
          : {}),
      };
    }
    if (!aop.DossierItemSchema.safeParse(item).success) {
      stats.dropped += 1;
      invalid.push(id);
      rejected.push({ elementId: id, rule: 'shape' });
      continue;
    }
    seen.add(id);
    items.push(item);
    stats.accepted += 1;
  }
  return { items, rejected, invalid, stats, extra };
}

export class SectionShapeError extends Error {
  constructor() {
    super('section reply has no items list');
    this.name = 'SectionShapeError';
  }
}

/** Một dòng bổ sung (phần riêng của công ty) nhập vào dòng chung cùng mã: chữ nối, nguồn và entries gộp. */
export function mergeAddendum(base: aop.DossierItem, extra: aop.DossierItem): aop.DossierItem {
  if (extra.status === 'missing') return base;
  const sources = [...(base.sources ?? [])];
  for (const s of extra.sources ?? []) if (!sources.some((x) => x.url === s.url)) sources.push(s);
  return {
    ...base,
    status: base.status === 'missing' ? extra.status : base.status,
    summary:
      `${base.status === 'missing' ? '' : `${base.summary} `}Với công ty này: ${extra.summary}`
        .trim()
        .slice(0, 1200),
    ...(sources.length ? { sources: sources.slice(0, 12) } : {}),
    ...(base.figures || extra.figures
      ? { figures: [...(base.figures ?? []), ...(extra.figures ?? [])].slice(0, 40) }
      : {}),
    ...(base.entries || extra.entries
      ? { entries: [...(base.entries ?? []), ...(extra.entries ?? [])].slice(0, 40) }
      : {}),
    ...(base.basis || extra.basis
      ? { basis: [...new Set([...(base.basis ?? []), ...(extra.basis ?? [])])] }
      : {}),
    ...(extra.affects || base.affects
      ? { affects: [...new Set([...(base.affects ?? []), ...(extra.affects ?? [])])] }
      : {}),
    ...((extra.asOf ?? base.asOf) ? { asOf: extra.asOf ?? base.asOf } : {}),
  };
}

/** Mọi chuỗi số trong một đoạn chữ, bỏ dấu phân cách, để so với bộ số có nguồn. */
export function numberTokens(text: string): string[] {
  return [...text.matchAll(/\d[\d.,]*/g)].map((m) =>
    m[0].replace(/[.,]+$/, '').replace(/[.,]/g, ''),
  );
}

/** true khi mọi con số trong `text` có mặt trong `corpus` (tách theo cùng cách). */
export function numbersGrounded(text: string, corpus: string): boolean {
  const known = new Set(numberTokens(corpus));
  return numberTokens(text).every((n) => n.length < 2 || known.has(n));
}

export function isRecent(date: string | undefined, now: Date, months: number): boolean {
  if (!date || !DATE.test(date)) return false;
  const [y, m = '12', d = '28'] = date.split('-');
  const t = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return t >= cutoff.getTime();
}
