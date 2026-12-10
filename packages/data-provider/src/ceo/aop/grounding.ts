import type { FactKey } from './intake';
import type { AiEvidence, AiScaleHint, AiWebsiteExtraction, AiUpdate, AiUpdateKey, AiIntent } from './ai';
import { AI_FACT_KEYS, AI_INTENTS, AI_PROFILE_KEYS, AI_WEBSITE_FIELDS } from './ai';
import type { SectorId } from './sector';
import { SECTOR_IDS } from './sector';
import { ARCHETYPES } from './schema';
import { parseVietnameseNumber } from './intake';

/**
 * Kiểm "có căn cứ" cho mọi thứ mô hình trả: trích dẫn phải là chuỗi con nguyên văn của chữ nguồn, con số
 * phải đọc ra được từ chữ nguồn (kể cả cách nói tiếng Việt: "1,5 tỷ", "tám chục người", "40%").
 * Hàm thuần, không phụ thuộc mô hình hay mạng, dùng chung cho máy chủ Express và Worker.
 */

export type QuantityUnit = 'ty' | 'trieu' | 'nghin' | 'percent' | 'count' | 'none';

export interface Quantity {
  /** Số như đã đọc (28 trong "28 tỷ", 80 trong "tám chục người"). */
  value: number;
  unit: QuantityUnit;
  /** Giá trị theo tỷ đồng khi có đơn vị tiền. */
  billions: number | null;
  /** Đoạn chữ đã đọc, để dùng làm trích dẫn. */
  span: string;
  /** Có dấu "+" hoặc từ "hơn/trên/ít nhất" đứng trước: đây là mức sàn. */
  floor: boolean;
}

const MONEY_UNIT: Record<string, QuantityUnit> = {
  tỷ: 'ty',
  tỉ: 'ty',
  triệu: 'trieu',
  tr: 'trieu',
  nghìn: 'nghin',
  ngàn: 'nghin',
};
const COUNT_UNITS =
  'người|nhân viên|nhân sự|công nhân|lao động|chi nhánh|cửa hàng|xưởng|nhà máy|điểm bán|cơ sở|quán|nhà hàng|showroom|kho|xe';
const UNIT_RE = new RegExp(
  String.raw`^\s*(\+)?\s*(tỷ|tỉ|triệu|tr|nghìn|ngàn|%|phần trăm|${COUNT_UNITS})(?![\p{L}])(\s*rưỡi)?`,
  'iu',
);
const FLOOR_BEFORE = /(?:hơn|trên|ít nhất|tối thiểu|over|more than)\s*$/iu;

const DIGIT_WORDS: Record<string, number> = {
  một: 1,
  mốt: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  lăm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
  chín: 9,
};
const WORD_ALT = 'một|mốt|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười|mươi|chục|trăm|nghìn|ngàn|lẻ|linh|lăm';
const WORD_RUN_RE = new RegExp(
  String.raw`(?<![\p{L}])((?:${WORD_ALT})(?:\s+(?:${WORD_ALT}))*)(?![\p{L}])`,
  'giu',
);

/** "tám chục" 80, "hai mươi lăm" 25, "một trăm hai mươi" 120; null khi không phải số. */
export function vietnameseWordsToNumber(words: string): number | null {
  let total = 0;
  let group = 0;
  let pending = 0;
  let seen = false;
  for (const w of words.toLowerCase().split(/\s+/).filter(Boolean)) {
    seen = true;
    if (w in DIGIT_WORDS) {
      pending = DIGIT_WORDS[w];
    } else if (w === 'trăm') {
      group += (pending || 1) * 100;
      pending = 0;
    } else if (w === 'chục' || w === 'mươi') {
      group += (pending || 1) * 10;
      pending = 0;
    } else if (w === 'mười') {
      group += 10;
      pending = 0;
    } else if (w === 'nghìn' || w === 'ngàn') {
      total += (group + pending || 1) * 1000;
      group = 0;
      pending = 0;
    } else if (w !== 'lẻ' && w !== 'linh') {
      return null;
    }
  }
  const out = total + group + pending;
  return seen && out > 0 ? out : null;
}

function makeQuantity(
  value: number,
  unitText: string | undefined,
  plus: boolean,
  half: boolean,
  span: string,
  before: string,
): Quantity {
  const u = (unitText ?? '').toLowerCase();
  const v = half ? value + 0.5 : value;
  const floor = plus || FLOOR_BEFORE.test(before);
  if (u in MONEY_UNIT) {
    const unit = MONEY_UNIT[u];
    const mult = unit === 'ty' ? 1 : unit === 'trieu' ? 1e-3 : 1e-6;
    return { value: v, unit, billions: Math.round(v * mult * 1e9) / 1e9, span, floor };
  }
  if (u === '%' || u === 'phần trăm') return { value: v, unit: 'percent', billions: null, span, floor };
  if (u) return { value: v, unit: 'count', billions: null, span, floor };
  return { value: v, unit: 'none', billions: null, span, floor };
}

/** Mọi lượng có số trong một đoạn chữ, theo thứ tự xuất hiện (chữ số và số nói bằng lời). */
export function readQuantities(text: string): Quantity[] {
  const lower = String(text ?? '').toLowerCase();
  const out: Array<Quantity & { at: number }> = [];
  const digits = /\d+(?:[.,]\d+)*/g;
  let m: RegExpExecArray | null;
  while ((m = digits.exec(lower))) {
    const value = parseVietnameseNumber(m[0]);
    if (value === null) continue;
    const tail = lower.slice(m.index + m[0].length);
    const unit = UNIT_RE.exec(tail);
    const plus = /^\s*\+/.test(tail);
    const span = (unit ? lower.slice(m.index, m.index + m[0].length + unit[0].length) : m[0]).trim();
    out.push({
      ...makeQuantity(value, unit?.[2], plus || Boolean(unit?.[1]), Boolean(unit?.[3]), span, lower.slice(0, m.index)),
      at: m.index,
    });
  }
  WORD_RUN_RE.lastIndex = 0;
  while ((m = WORD_RUN_RE.exec(lower))) {
    const tail = lower.slice(m.index + m[0].length);
    const unit = UNIT_RE.exec(tail);
    if (!unit) continue;
    const value = vietnameseWordsToNumber(m[1]);
    if (value === null) continue;
    out.push({
      ...makeQuantity(value, unit[2], Boolean(unit[1]), Boolean(unit[3]), (m[0] + unit[0]).trim(), lower.slice(0, m.index)),
      at: m.index,
    });
  }
  return out.sort((a, b) => a.at - b.at).map(({ at: _at, ...q }) => q);
}

const fold = (s: string): string => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Trích dẫn nguyên văn: là chuỗi con của chữ nguồn, bỏ qua khác biệt khoảng trắng và hoa/thường. */
export function isVerbatim(source: string, quote: string): boolean {
  const q = fold(quote);
  return q.length >= 2 && fold(source).includes(q);
}

const approx = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-6);

/** Giá trị của một lượng đã đọc, quy về đơn vị của khóa số; null khi lượng không hợp khóa đó. */
export function quantityFor(key: FactKey, q: Quantity): number | null {
  switch (key) {
    case 'revenue':
    case 'cash':
    case 'wc':
    case 'fixedCost':
      return q.billions;
    case 'grossMargin':
      return q.unit === 'percent' || q.unit === 'none' ? q.value : null;
    case 'staff':
      return q.unit === 'count' || q.unit === 'none' ? Math.round(q.value) : null;
    case 'volume':
      return q.unit === 'nghin' ? q.value * 1000 : q.unit === 'none' || q.unit === 'count' ? q.value : null;
    default:
      return null;
  }
}

/** Số `value` của khóa số có đọc ra được từ chính chữ `text` không. */
export function numberIsInText(key: FactKey, value: number, text: string): boolean {
  return readQuantities(text).some((q) => {
    const v = quantityFor(key, q);
    return v !== null && approx(v, value);
  });
}

// ---------------------------------------------------------------------------
// Website
// ---------------------------------------------------------------------------

export interface GroundedWebsite {
  name: string | null;
  sectorId: SectorId | null;
  archetype: AiWebsiteExtraction['archetype'];
  industry: string | null;
  products: string[];
  channels: string | null;
  customers: string | null;
  location: string | null;
  scaleHints: AiScaleHint[];
  evidence: AiEvidence[];
}

const SCALE_KINDS = ['staff', 'branches', 'factories', 'stores', 'years'];
const FLOOR_RE = /\d\s*\+|(?:hơn|trên|ít nhất|tối thiểu|over|more than)\s*\d/iu;

/**
 * Giữ lại từ kết quả thô của mô hình chỉ những gì có căn cứ trên trang: mục không có trích dẫn nguyên văn
 * bị bỏ, con số quy mô không đọc ra được từ chính trích dẫn bị bỏ, "130+" giữ là mức sàn.
 * Trả null khi mô hình trả sai dạng hẳn (để rơi về bộ đọc theo luật).
 */
export function groundWebsiteExtraction(raw: unknown, pageText: string): GroundedWebsite | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max: number): string | null =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

  const evidence: AiEvidence[] = [];
  const quoted = new Map<string, string>();
  for (const e of Array.isArray(r.evidence) ? r.evidence : []) {
    const field = str((e as AiEvidence)?.field, 40);
    const quote = str((e as AiEvidence)?.quote, 400);
    if (!field || !quote || !isVerbatim(pageText, quote)) continue;
    evidence.push({ field, quote });
    if (!quoted.has(field)) quoted.set(field, quote);
  }
  const backed = (field: string): boolean => quoted.has(field);

  const name = str(r.name, 160);
  const groundedName = name && backed('name') && isVerbatim(pageText, name) ? name : null;
  const sector = str(r.sectorId, 40);
  const sectorId =
    sector && (SECTOR_IDS as readonly string[]).includes(sector) && backed('sectorId')
      ? (sector as SectorId)
      : null;
  const arch = str(r.archetype, 40);
  const archetype =
    arch && (ARCHETYPES as readonly string[]).includes(arch) && backed('archetype')
      ? (arch as GroundedWebsite['archetype'])
      : null;
  const text = (field: string, max: number): string | null => {
    const v = str(r[field], max);
    return v && backed(field) ? v : null;
  };
  const products = (Array.isArray(r.products) ? r.products : [])
    .map((p) => str(p, 120))
    .filter((p): p is string => Boolean(p))
    .slice(0, 12);

  const scaleHints: AiScaleHint[] = [];
  for (const h of Array.isArray(r.scaleHints) ? r.scaleHints : []) {
    const hint = h as Partial<AiScaleHint>;
    const quote = str(hint?.quote, 400);
    if (!quote || !SCALE_KINDS.includes(String(hint?.kind)) || typeof hint?.value !== 'number') continue;
    if (!isVerbatim(pageText, quote)) continue;
    const inQuote = readQuantities(quote);
    if (!inQuote.some((q) => approx(q.value, hint.value as number))) continue;
    scaleHints.push({
      kind: hint.kind as AiScaleHint['kind'],
      value: Math.round(hint.value),
      floor: Boolean(hint.floor) || FLOOR_RE.test(quote),
      quote,
    });
  }

  const grounded: GroundedWebsite = {
    name: groundedName,
    sectorId,
    archetype,
    industry: text('industry', 200),
    products: backed('products') ? products : [],
    channels: text('channels', 300),
    customers: text('customers', 300),
    location: text('location', 160),
    scaleHints: scaleHints.slice(0, 8),
    evidence: evidence.filter((e) => (AI_WEBSITE_FIELDS as readonly string[]).includes(e.field) || SCALE_KINDS.includes(e.field)),
  };
  const anything =
    grounded.name || grounded.industry || grounded.products.length || grounded.sectorId || grounded.scaleHints.length;
  return anything ? grounded : null;
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export interface GroundedUnderstanding {
  intent: AiIntent;
  updates: AiUpdate[];
  question?: string;
}

const NUMERIC_KEYS = new Set<string>(AI_FACT_KEYS.filter((k) => k !== 'name'));
const PROFILE_KEYS = new Set<string>(AI_PROFILE_KEYS);

/**
 * Giữ lại các `updates` có căn cứ trong câu anh/chị gõ: khóa phải biết, trích dẫn nguyên văn, số phải đọc ra
 * được từ câu gõ (đúng đơn vị của ô). Khóa chữ phải có trích dẫn nguyên văn; tên công ty phải xuất hiện trong câu.
 */
export function groundUnderstanding(raw: unknown, userText: string): GroundedUnderstanding | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const intent: AiIntent = (AI_INTENTS as readonly string[]).includes(String(r.intent))
    ? (r.intent as AiIntent)
    : 'other';
  const byKey = new Map<string, AiUpdate>();
  for (const u of Array.isArray(r.updates) ? r.updates : []) {
    const upd = u as Partial<AiUpdate>;
    const key = String(upd?.key ?? '');
    const quote = typeof upd?.quote === 'string' ? upd.quote.trim() : '';
    if (!quote || !isVerbatim(userText, quote)) continue;
    if (NUMERIC_KEYS.has(key)) {
      const value = typeof upd.value === 'string' ? Number(upd.value.replace(',', '.')) : upd.value;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
      const stated = numberIsInText(key as FactKey, value, quote) || numberIsInText(key as FactKey, value, userText);
      // Doanh thu năm = số bán mỗi tháng nhân 12; chỉ nhận khi câu trích nói "tháng" và có con số tháng đó.
      const fromMonthly =
        key === 'revenue' && /tháng/i.test(quote) && numberIsInText('revenue' as FactKey, Math.round((value / 12) * 1e6) / 1e6, quote);
      if (!stated && !fromMonthly) continue;
      if (key === 'grossMargin' && value > 100) continue;
      byKey.set(key, { key: key as AiUpdateKey, value: key === 'staff' ? Math.round(value) : value, quote });
    } else if (PROFILE_KEYS.has(key) || key === 'name') {
      const value = typeof upd.value === 'string' ? upd.value.trim().slice(0, 160) : '';
      if (!value) continue;
      if (key === 'name' && !isVerbatim(userText, value)) continue;
      if (key === 'sectorId' && !(SECTOR_IDS as readonly string[]).includes(value)) continue;
      byKey.set(key, { key: key as AiUpdateKey, value, quote });
    }
  }
  const updates = [...byKey.values()];
  const question = typeof r.question === 'string' && r.question.trim() ? r.question.trim().slice(0, 400) : undefined;
  return { intent: intent === 'question' ? 'question' : intent, updates: intent === 'question' ? [] : updates, ...(question ? { question } : {}) };
}

// ---------------------------------------------------------------------------
// Advice
// ---------------------------------------------------------------------------

const LIST_MARKER = /^\s*(?:[-*•]|\d{1,2}[.)])\s+/gm;

/** Mọi số (chữ số) trong một đoạn chữ, kể cả dạng quy đổi tiền: "450 triệu" cũng cho 0,45 (tỷ). */
export function numbersOf(text: string): number[] {
  const out: number[] = [];
  for (const q of readQuantities(text)) {
    out.push(q.value);
    if (q.billions !== null) {
      out.push(q.billions, Math.round(q.billions * 1000 * 1e6) / 1e6);
    }
  }
  return out;
}

/** Các con số trong `answer` không có mặt trong bất kỳ chữ nào của bộ số (rỗng nghĩa là khớp hết). */
export function ungroundedNumbers(answer: string, contextTexts: readonly string[]): number[] {
  const allowed = contextTexts.flatMap((t) => numbersOf(t));
  const body = answer.replace(LIST_MARKER, '');
  const bad: number[] = [];
  for (const q of readQuantities(body)) {
    const candidates = [q.value, ...(q.billions !== null ? [q.billions, q.billions * 1000] : [])];
    if (!candidates.some((c) => allowed.some((a) => approx(a, c)))) bad.push(q.value);
  }
  return bad;
}
