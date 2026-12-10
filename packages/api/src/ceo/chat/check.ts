import { aop, foldVietnamese } from 'librechat-data-provider';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

const ACRONYM = /\b(?:KPI|OKR|ROI|SWOT|TOGAF|ADR)\b/;
const EMOJI = /\p{Extended_Pictographic}/u;
const LIST_MARKER = /^\s*(?:[-*•]|\d{1,2}[.)])\s+/;

/** Câu hỏi hay câu anh/chị nói có số về chính họ: giữ lại làm dữ kiện cho lượt sau. */
const OWNER_CUE =
  /\b(that ra|sua lai|chinh lai|cua toi|cua minh|cong ty toi|cong ty minh|ben toi|ben minh|chung toi|toi co|toi dang|minh co|minh dang|nha toi|anh noi|chi noi|toi noi)\b/;

/**
 * Các câu trong lời anh/chị nói về chính công ty và có con số: nguyên văn, đã bỏ thông tin cá nhân, không trùng.
 * Câu có nhiều vế ("A là sai, thực ra B") giữ thêm từng vế có số và có dấu hiệu nói về công ty, vế sau đứng sau để lời sửa đến sau.
 */
export function ownerFactsIn(text: string): string[] {
  const out: string[] = [];
  const keep = (raw: string): boolean => {
    const s = raw.trim();
    if (s.length < 6 || s.length > 300 || !/\d/.test(s) || !OWNER_CUE.test(fold(s))) return false;
    const { cleaned } = aop.stripPersonalInfo(s);
    if (!out.includes(cleaned)) out.push(cleaned);
    return true;
  };
  for (const sentence of text.split(/(?<=[.!?\n])\s+/)) {
    if (!keep(sentence)) continue;
    const clauses = sentence.split(/[,;]\s+/).filter((c) => /\d/.test(c));
    if (clauses.length > 1) clauses.forEach(keep);
  }
  return out;
}

/** Bỏ mã yếu tố, ngày, kỳ, năm và dấu danh sách: những con số này không phải số liệu cần nguồn. */
export function stripNonFigures(sentence: string): string {
  return sentence
    .replace(LIST_MARKER, '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b[A-G]\d{1,2}\b/g, ' ')
    .replace(/\bQ[1-4]\/\d{4}\b/gi, ' ')
    .replace(/\b(?:ngày\s+)?\d{1,2}\/\d{1,2}\/\d{4}\b/gi, ' ')
    .replace(/\b(?:tháng|quý)\s+(?:\d{1,2}|I{1,3}|IV)(?:\/\d{4})?/gi, ' ')
    .replace(/\b\d{1,2}\/\d{4}\b/g, ' ')
    .replace(/\bnăm\s+\d{4}\b/gi, ' ')
    .replace(/\b(?:19|20)\d{2}(?:\s*[-–]\s*(?:19|20)?\d{2})?\b(?!\s*(?:tỷ|triệu|tấn|người|%))/g, ' ');
}

const approx = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-6);

/** Các lượng cần có nguồn trong một câu: bỏ số một chữ số không đơn vị tiền hay %. */
function quantitiesOf(sentence: string): aop.Quantity[] {
  return aop.readQuantities(stripNonFigures(sentence)).filter((q) => !((q.unit === 'none' || q.unit === 'count') && Math.abs(q.value) < 10));
}

export interface NumberBook {
  /** Giá trị thô đọc được từ các chữ nguồn. */
  raw: number[];
  /** Giá trị theo tỷ đồng của các lượng có đơn vị tiền trong chữ nguồn. */
  billions: number[];
}

/** Sổ số từ các chữ nguồn: số có nguồn, số code tính, số chủ nói. */
export function bookOf(texts: readonly string[]): NumberBook {
  const raw: number[] = [];
  const billions: number[] = [];
  for (const t of texts) {
    for (const q of aop.readQuantities(t.slice(0, 200_000))) {
      raw.push(q.value);
      if (q.billions !== null) billions.push(q.billions);
    }
  }
  return { raw, billions };
}

export type Miss = 'unsourced' | 'unit' | 'none';

/** Lượng không có trong sổ: `unit` khi số đúng mà đơn vị tiền sai (nghìn lần), `unsourced` khi không có ở đâu. */
function missOf(q: aop.Quantity, book: NumberBook): Miss {
  if (q.billions !== null) {
    if (book.billions.some((b) => approx(b, q.billions as number))) return 'none';
    return book.raw.some((r) => approx(r, q.value)) ? 'unit' : 'unsourced';
  }
  return book.raw.some((r) => approx(r, q.value)) ? 'none' : 'unsourced';
}

const FOREIGN_WORD = /cả nước|toàn ngành|toàn quốc|thị trường|trong ngành|đối thủ|thế giới|quốc gia|bình quân ngành|gdp|lạm phát|tỷ giá|lãi suất điều hành|tín dụng|đầu tư công|trong nước|\b[AB]\d{1,2}\b/i;
const OWN_WORD = /công ty (?:anh|chị|mình|tôi)|của anh|của chị|anh\/chị có|của mình/i;

export interface Sources {
  /** Chữ làm căn cứ chung: câu hỏi, lời chủ nói, phép tính, số của yếu tố công ty, trang đã đọc. */
  grounded: readonly string[];
  /** Chữ của yếu tố cả nước hay ngành hay đối thủ: số ở đây không phải quy mô của công ty. */
  market: readonly string[];
  /** Số của kỳ cũ hơn: nêu lại là sai kỳ mới nhất. */
  stale: readonly string[];
  rivals: readonly string[];
  /** Chủ hỏi về số của chính công ty mình: số của cả nước hay ngành không được trả lời thay. */
  ownQuestion: boolean;
  /** Không mở lại được trang đã trích để đối chiếu: số lấy từ web được giữ (kèm lời nói rõ là chưa kiểm), số khác vẫn bị bỏ. */
  trustWeb?: boolean;
}

export interface Checked {
  text: string;
  /** Mã kiểm làm rơi hay đổi câu: sourced_or_asked, latest, own_scale, unit. */
  codes: string[];
  dropped: number;
}

/**
 * Mọi con số trong câu trả lời phải có ở chữ nguồn (`sourced_or_asked`), đúng đơn vị (`unit`), đúng kỳ mới nhất (`latest`)
 * và một số của cả nước, ngành hay đối thủ không được đứng làm quy mô của công ty (`own_scale`). Câu vi phạm bị bỏ; không câu nào bị sửa số.
 */
export function enforce(answer: string, src: Sources): Checked {
  const book = bookOf(src.grounded);
  const market = bookOf(src.market);
  const stale = bookOf(src.stale);
  const rivals = src.rivals.map(fold).filter((r) => r.length >= 3);
  const codes = new Set<string>();
  let dropped = 0;
  const kept: string[] = [];
  for (const line of answer.split(/\r?\n/)) {
    const bullet = LIST_MARKER.exec(line)?.[0] ?? '';
    const body = line.slice(bullet.length);
    const sentences = body.split(/(?<=[.!?])\s+/).filter(Boolean);
    const out: string[] = [];
    for (const s of sentences) {
      let drop = false;
      for (const q of quantitiesOf(s)) {
        const miss = missOf(q, book);
        if (miss === 'unit') {
          codes.add('unit');
          drop = true;
        } else if (miss === 'unsourced') {
          // Số có ở sổ cả nước/ngành: hợp lệ khi câu nói rõ đó là số cả nước, ngành hay đối thủ; không thì là lấy số ngoài làm số của công ty.
          const inMarket = missOf(q, market) === 'none';
          const foreign = FOREIGN_WORD.test(s) || rivals.some((r) => fold(s).includes(r));
          if (inMarket && !OWN_WORD.test(s) && (foreign || !src.ownQuestion)) continue;
          if (!inMarket && src.trustWeb) {
            codes.add('page_unread');
            continue;
          }
          if (inMarket) codes.add('own_scale');
          else codes.add(missOf(q, stale) === 'none' ? 'latest' : 'sourced_or_asked');
          drop = true;
        }
      }
      if (ACRONYM.test(s) || EMOJI.test(s)) {
        codes.add('style');
        drop = true;
      }
      if (drop) dropped += 1;
      else out.push(s);
    }
    if (out.length) kept.push(`${bullet}${out.join(' ')}`);
  }
  return { text: kept.join('\n').trim(), codes: [...codes], dropped };
}

/** Câu trả lời còn lại có nêu ngày hay kỳ của nguồn không (kiểm `latest` cho số lấy từ web). */
export const hasDate = (text: string): boolean => /(?:\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\/\d{4}|\bQ[1-4]\/\d{4}|\bquý\s+(?:I{1,3}|IV|[1-4])|tháng\s+\d{1,2}|\bnăm\s+\d{4}|\b20\d{2}-\d{2})/i.test(text);
