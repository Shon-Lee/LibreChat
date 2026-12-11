import { parseJsonReply } from '../ai/client';
import { CeoAiError } from '../ai/types';

const quote = (text: string, at: number): number => {
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === '"') return i;
  }
  return -1;
};

/** Cuối của đối tượng hay mảng bắt đầu tại `at` (dấu ngoặc cân bằng, bỏ qua chữ trong chuỗi); -1 khi bị cắt giữa chừng. */
function closing(text: string, at: number): number {
  const open = text[at];
  const stop = open === '{' ? '}' : ']';
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      i = quote(text, i);
      if (i < 0) return -1;
    } else if (c === open) depth += 1;
    else if (c === stop && --depth === 0) return i;
  }
  return -1;
}

/** Dấu phẩy thừa trước `}` hay `]`, ngoài chuỗi. */
function withoutTrailingCommas(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const end = quote(text, i);
      if (end < 0) return out + text.slice(i);
      out += text.slice(i, end + 1);
      i = end;
    } else if (c === ',' && /^\s*[}\]]/.test(text.slice(i + 1, i + 40))) continue;
    else out += c;
  }
  return out;
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(withoutTrailingCommas(text));
    } catch {
      return undefined;
    }
  }
}

const isItem = (v: unknown): boolean => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && typeof (v as { elementId?: unknown }).elementId === 'string';

/** Một mảng mục đứng một mình, hay một mục đứng một mình, được coi là `{ items }`; dạng khác giữ nguyên. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.some(isItem) ? { items: value } : value;
  return isItem(value) ? { items: [value] } : value;
}

/** Các đối tượng có `elementId` nằm trong phần `items`, mỗi đối tượng nguyên vẹn một mình; chữ lạc giữa chúng (thẻ gọi công cụ, câu dẫn) bị bỏ qua. */
function salvageItems(text: string): unknown[] {
  const head = /"items"\s*:\s*\[/.exec(text);
  const from = head ? head.index + head[0].length : 0;
  const out: unknown[] = [];
  let at = text.indexOf('{', from);
  while (at >= 0) {
    const end = closing(text, at);
    if (end < 0) break;
    const value = tryParse(text.slice(at, end + 1)) as Record<string, unknown> | undefined;
    if (value && typeof value === 'object' && typeof value.elementId === 'string') {
      out.push(value);
      at = text.indexOf('{', end + 1);
    } else at = text.indexOf('{', at + 1);
  }
  return out;
}

/** Đối tượng `company` đi kèm `items`, nếu còn đọc được. */
function salvageCompany(text: string): unknown {
  const head = /"company"\s*:\s*\{/.exec(text);
  if (!head) return undefined;
  const at = head.index + head[0].length - 1;
  const end = closing(text, at);
  return end < 0 ? undefined : tryParse(text.slice(at, end + 1));
}

/**
 * Đọc câu trả lời của một lượt tìm. Dạng chuẩn (một đối tượng, có thể trong khung mã hay sau một câu dẫn) đọc như `parseJsonReply`. Ngoài ra nhận:
 * dấu phẩy thừa; một mảng đứng một mình (coi là `items`); và câu trả lời có chữ lạc hay bị cắt giữa chừng thì lấy từng mục còn nguyên vẹn,
 * mục hỏng bị bỏ chứ không làm hỏng cả phần. Mục lấy ra vẫn qua mọi quy tắc của `normalizeSection`.
 */
export function parseSectionReply(raw: string): unknown {
  try {
    return shape(parseJsonReply(raw));
  } catch (error) {
    const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const whole = shape(tryParse(text) ?? tryParse(text.slice(Math.max(0, text.indexOf('{')), text.lastIndexOf('}') + 1)));
    if (whole && typeof whole === 'object' && !Array.isArray(whole)) return whole;
    const list = shape(tryParse(text.slice(Math.max(0, text.indexOf('[')), text.lastIndexOf(']') + 1)));
    if (list && typeof list === 'object' && !Array.isArray(list)) return list;
    const items = salvageItems(text);
    if (items.length === 0) throw error instanceof CeoAiError ? error : new CeoAiError('CEO_AI_INVALID', 'bad json');
    const company = salvageCompany(text);
    return { items, ...(company && typeof company === 'object' ? { company } : {}) };
  }
}
