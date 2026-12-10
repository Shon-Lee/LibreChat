import { aop, foldVietnamese } from 'librechat-data-provider';

/** Công ty đang được nghiên cứu, nhận ra bằng tên miền, tên và mã chứng khoán. */
export interface SelfIdentity {
  host: string;
  names: readonly string[];
  ticker?: string;
}

const LEGAL_WORDS = /\b(cong ty|co phan|tnhh|tap doan|ctcp|cty|cp|mtv|mot thanh vien|joint stock company|jsc|corporation|corp|company|ltd|group)\b/g;
const OWN_POSITION = 'Vị trí của công ty trong ngành:';

/** Tên đã bỏ dấu, bỏ chữ chỉ loại hình công ty, tách thành các từ. */
function nameTokens(raw: string): string[] {
  const folded = foldVietnamese(raw).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(LEGAL_WORDS, ' ');
  return folded.split(' ').filter(Boolean);
}

/** `inner` nằm trọn trong `outer` theo từng từ liền nhau. */
function containsRun(outer: readonly string[], inner: readonly string[]): boolean {
  if (inner.length === 0 || inner.length > outer.length) return false;
  for (let i = 0; i + inner.length <= outer.length; i++) {
    if (inner.every((t, k) => outer[i + k] === t)) return true;
  }
  return false;
}

function hostOf(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Chữ này nói về chính công ty: tên đủ dài nằm trong chữ, hoặc mã chứng khoán đứng riêng một từ. */
export function mentionsSelf(text: string, who: SelfIdentity): boolean {
  const tokens = nameTokens(text);
  const ticker = who.ticker?.toLowerCase();
  if (ticker && ticker.length >= 3 && tokens.includes(ticker)) return true;
  return who.names.some((n) => {
    const own = nameTokens(n);
    // Tên một từ ("Hòa") quá chung để kết luận; cần ít nhất hai từ, hoặc trùng cả tên.
    return own.length >= 2 ? containsRun(tokens, own) : own.length === 1 && tokens.length === 1 && tokens[0] === own[0];
  });
}

function isSelfEntry(entry: aop.DossierEntry, who: SelfIdentity): boolean {
  if (entry.kind !== 'competitor') return false;
  const host = hostOf(entry.website);
  const own = who.host.toLowerCase().replace(/^www\./, '');
  if (host && (host === own || host.endsWith(`.${own}`) || own.endsWith(`.${host}`))) return true;
  return mentionsSelf(entry.name, who);
}

/**
 * Bỏ chính công ty khỏi danh sách đối thủ B10. Lượt ngành dùng chung giữa các công ty nên liệt kê cả đầu ngành, trong đó có thể
 * có công ty đang nghiên cứu; ở đây loại nó ra, và ghi vị trí của nó (nếu báo cáo ngành nêu) vào chữ của mục để lượt so sánh dùng.
 */
export function withoutSelf(item: aop.DossierItem, who: SelfIdentity): aop.DossierItem {
  if (item.elementId !== 'B10') return item;
  const entries = item.entries ?? [];
  const self = entries.filter((e) => isSelfEntry(e, who));
  const figures = (item.figures ?? []).filter((f) => !mentionsSelf(f.label, who));
  if (self.length === 0 && figures.length === (item.figures ?? []).length) return item;
  const position = self
    .map((e) => (e.kind === 'competitor' ? e.share?.trim() : undefined))
    .find((share): share is string => Boolean(share) && !/^chưa/i.test(share ?? ''));
  const base = item.summary.includes(OWN_POSITION) || !position ? item.summary : `${item.summary} ${OWN_POSITION} ${position}`.slice(0, 1200);
  const rest = entries.filter((e) => !isSelfEntry(e, who));
  const { figures: _figures, entries: _entries, ...bare } = item;
  return {
    ...bare,
    summary: base,
    ...(figures.length ? { figures } : {}),
    ...(rest.length ? { entries: rest } : {}),
  };
}

/** Số đối thủ khác công ty trong B10 (để kiểm tra danh sách đủ ba). */
export function competitorCount(item: aop.DossierItem | undefined): number {
  return (item?.entries ?? []).filter((e) => e.kind === 'competitor').length;
}
