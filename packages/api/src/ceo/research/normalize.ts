import { aop } from 'librechat-data-provider';
import { parseJsonReply } from '../ai/client';
import { DEFAULT_AFFECTS } from './elements';

type ElementId = aop.ElementId;

const NO_SOURCE_NOTE = 'Chưa tìm được nguồn công khai kiểm chứng được cho mục này.';
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const asString = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
const asNumber = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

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
  has(url: string): boolean {
    const f = canonUrl(url);
    const b = canonUrl(url, false);
    return Boolean((f && this.full.has(f)) || (b && this.bare.has(b)));
  }
}

function cleanUrl(raw: string): { url: string; page?: number } {
  const u = new URL(raw);
  for (const key of [...u.searchParams.keys()]) if (key.toLowerCase().startsWith('utm_')) u.searchParams.delete(key);
  const m = /(?:^|[#&])page=(\d{1,4})/.exec(u.hash);
  return { url: u.href, ...(m ? { page: Number(m[1]) } : {}) };
}

function cleanSources(raw: unknown, observed: ObservedUrls): aop.DossierSource[] {
  if (!Array.isArray(raw)) return [];
  const out: aop.DossierSource[] = [];
  for (const entry of raw) {
    const r = asRecord(entry);
    const url = asString(r?.url, 2000);
    if (!r || !url || !observed.has(url)) continue;
    let cleaned: { url: string; page?: number };
    try {
      cleaned = cleanUrl(url);
    } catch {
      continue;
    }
    const page = asNumber(r.page);
    const published = asString(r.publishedAt, 32);
    out.push({
      title: asString(r.title, 300) ?? new URL(cleaned.url).hostname,
      url: cleaned.url,
      ...(page && Number.isInteger(page) && page > 0 ? { page } : cleaned.page ? { page: cleaned.page } : {}),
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
    const fig: aop.DossierFigure = {
      label: asString(r.label, 200) ?? '',
      unit: asString(r.unit, 40) ?? '',
      period: asString(r.period, 40) ?? '',
      ...(asNumber(r.value) !== undefined ? { value: asNumber(r.value) } : {}),
      ...(asNumber(r.low) !== undefined ? { low: asNumber(r.low) } : {}),
      ...(asNumber(r.high) !== undefined ? { high: asNumber(r.high) } : {}),
      ...(typeof r.consolidated === 'boolean' ? { consolidated: r.consolidated } : {}),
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

function cleanEntries(elementId: ElementId, raw: unknown, observed: ObservedUrls): aop.DossierEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: aop.DossierEntry[] = [];
  for (const entry of raw) {
    const r = asRecord(entry);
    if (!r) continue;
    const withKind: Record<string, unknown> = { ...r, kind: r.kind ?? ENTRY_KIND[elementId] };
    if (Array.isArray(withKind.sources)) withKind.sources = cleanSources(withKind.sources, observed);
    else if (typeof withKind.url === 'string') withKind.sources = cleanSources([{ title: withKind.name ?? withKind.title ?? withKind.number, url: withKind.url }], observed);
    if (withKind.kind === 'regulation' && typeof withKind.year === 'string') withKind.year = Number(withKind.year);
    if (withKind.kind === 'risk') {
      for (const k of ['likelihood', 'impact'] as const) {
        const v = String(withKind[k] ?? '').toLowerCase();
        withKind[k] = ({ thap: 'low', thấp: 'low', vua: 'medium', vừa: 'medium', 'trung bình': 'medium', cao: 'high' } as Record<string, string>)[v] ?? v;
      }
      withKind.polarity = withKind.polarity === 'opportunity' ? 'opportunity' : 'risk';
    }
    if (withKind.kind === 'option') {
      withKind.gains = Array.isArray(withKind.gains) ? withKind.gains : [];
      withKind.giveUps = Array.isArray(withKind.giveUps) ? withKind.giveUps : [];
      withKind.constraintChecks = Array.isArray(withKind.constraintChecks)
        ? withKind.constraintChecks.filter((c) => aop.isElementId(asRecord(c)?.elementId))
        : [];
      withKind.option = String(withKind.option ?? '').toUpperCase();
    }
    const parsed = aop.DossierEntrySchema.safeParse(withKind);
    if (parsed.success) out.push(parsed.data);
  }
  return out.slice(0, 40);
}

export interface NormalizeStats {
  accepted: number;
  /** Dòng bị bỏ vì không qua kiểm tra hình dạng. */
  dropped: number;
  /** Dòng tự nhận có nguồn nhưng không có nguồn nào đối chiếu được nên hạ xuống chưa có. */
  downgraded: number;
}

export interface NormalizedSection {
  items: aop.DossierItem[];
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
}

/**
 * Biến câu trả lời JSON của mô hình thành các dòng hợp lệ. Nguồn nào không nằm trong các địa chỉ mô hình thật sự đã gặp thì bị bỏ;
 * dòng tự nhận `sourced` mà hết nguồn thì hạ xuống `missing` và xóa số liệu; số liệu không nguồn thì bị bỏ. Dòng sai hình dạng bị bỏ.
 */
export function normalizeSection(rawText: string, options: NormalizeOptions): NormalizedSection {
  const parsed = asRecord(parseJsonReply(rawText));
  const list = parsed && Array.isArray(parsed.items) ? parsed.items : null;
  if (!parsed || !list) throw new SectionShapeError();
  const { items: _items, ...extra } = parsed;
  const allowed = new Set<string>(options.allowed);
  const seen = new Set<string>();
  const items: aop.DossierItem[] = [];
  const invalid: aop.ElementId[] = [];
  const stats: NormalizeStats = { accepted: 0, dropped: 0, downgraded: 0 };
  for (const entry of list) {
    const r = asRecord(entry);
    const id = typeof r?.elementId === 'string' ? r.elementId.trim().toUpperCase() : '';
    if (!r || !aop.isElementId(id) || !allowed.has(id) || seen.has(id)) {
      stats.dropped += 1;
      continue;
    }
    const summary = asString(r.summary, 1200);
    let status = (aop.DOSSIER_STATUSES as readonly string[]).includes(String(r.status)) ? (r.status as aop.DossierStatus) : 'missing';
    if (status === 'owner' || !summary) status = 'missing';
    const entries = cleanEntries(id, r.entries, options.observed);
    const entrySources = entries.flatMap((e) => ('sources' in e && e.sources ? e.sources : []));
    const sources = cleanSources(r.sources, options.observed);
    for (const s of entrySources) if (!sources.some((x) => x.url === s.url)) sources.push(s);
    const basis = Array.isArray(r.basis) ? r.basis.map((b) => asString(b, 2000)).filter((b): b is string => Boolean(b)).slice(0, 20) : [];
    const asOf = asString(r.asOf, 32);
    const base = { elementId: id, summary: summary ?? NO_SOURCE_NOTE } as const;
    let item: aop.DossierItem;
    if (status === 'sourced' && sources.length === 0) {
      // Tự nhận có nguồn mà không đối chiếu được: không giữ lại chữ hay số nào của dòng đó.
      stats.downgraded += 1;
      item = { ...base, status: 'missing', summary: NO_SOURCE_NOTE };
    } else if (status === 'inferred' && basis.length === 0) {
      stats.downgraded += 1;
      item = { ...base, status: 'missing', summary: NO_SOURCE_NOTE };
    } else if (status === 'missing') {
      item = { ...base, status: 'missing' };
    } else {
      const figures = sources.length ? cleanFigures(r.figures) : [];
      const affects = Array.isArray(r.affects)
        ? [...new Set(r.affects.filter((a): a is aop.AffectsLine => (aop.AFFECTS_LINES as readonly string[]).includes(String(a))))]
        : [];
      const fallbackAffects = DEFAULT_AFFECTS[id];
      item = {
        ...base,
        status,
        ...(figures.length ? { figures } : {}),
        ...(sources.length ? { sources } : {}),
        ...(status === 'inferred' ? { basis } : {}),
        ...(affects.length ? { affects } : fallbackAffects ? { affects: [...fallbackAffects] } : {}),
        ...(entries.length ? { entries } : {}),
        ...(asOf && DATE.test(asOf) ? { asOf } : {}),
        ...(options.suggestOnly?.includes(id) ? { suggested: true } : {}),
      };
    }
    if (!aop.DossierItemSchema.safeParse(item).success) {
      stats.dropped += 1;
      invalid.push(id);
      continue;
    }
    seen.add(id);
    items.push(item);
    stats.accepted += 1;
  }
  return { items, invalid, stats, extra };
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
    summary: `${base.status === 'missing' ? '' : `${base.summary} `}Với công ty này: ${extra.summary}`.trim().slice(0, 1200),
    ...(sources.length ? { sources: sources.slice(0, 12) } : {}),
    ...(base.figures || extra.figures ? { figures: [...(base.figures ?? []), ...(extra.figures ?? [])].slice(0, 40) } : {}),
    ...(base.entries || extra.entries ? { entries: [...(base.entries ?? []), ...(extra.entries ?? [])].slice(0, 40) } : {}),
    ...(base.basis || extra.basis ? { basis: [...new Set([...(base.basis ?? []), ...(extra.basis ?? [])])] } : {}),
    ...(extra.affects || base.affects ? { affects: [...new Set([...(base.affects ?? []), ...(extra.affects ?? [])])] } : {}),
    ...(extra.asOf ?? base.asOf ? { asOf: extra.asOf ?? base.asOf } : {}),
  };
}

/** Mọi chuỗi số trong một đoạn chữ, bỏ dấu phân cách, để so với bộ số có nguồn. */
export function numberTokens(text: string): string[] {
  return [...text.matchAll(/\d[\d.,]*/g)].map((m) => m[0].replace(/[.,]+$/, '').replace(/[.,]/g, ''));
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
