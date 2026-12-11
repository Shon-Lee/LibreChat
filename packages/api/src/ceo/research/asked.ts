import { aop } from 'librechat-data-provider';
import type { Book } from './sources';
import { numberOnPage, numbersOn } from './sources';

type Item = aop.DossierItem;

/** Số có đơn vị tiền hay đơn vị đếm: số một chữ số, năm, ngày và mã không xét (`sourced_or_asked`). */
const WITH_UNIT = /(-?\d[\d.,]*\d|\d)\s*(nghìn tỷ|tỷ đồng|tỷ|triệu đồng|triệu|tấn|cửa hàng|điểm bán|người|nhà máy)\b/giu;
/** Yếu tố mà số trong lời do code viết từ số đã có nguồn: không xét lại. */
const CODE_WRITTEN: readonly string[] = ['C8', 'C11', 'F4', 'G5', 'G7', 'D1', 'B11'];
const ARITHMETIC = /[=×]|\bx\b|\s[-–+]\s/;

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter(Boolean);

/** Các số (làm tròn 2 chữ số) mà một dòng được phép nhắc: số trong figures, trong nhãn và kỳ, trong tên nguồn của chính nó và của các dòng ở `basis`, kể cả chữ của dòng basis. */
export function knownNumbers(item: Item, byId: ReadonlyMap<string, Item>): Set<string> {
  const out = new Set<string>();
  const add = (n: number): void => {
    out.add(String(n));
    out.add(String(Math.round(n * 100) / 100));
  };
  const take = (i: Item | undefined, withText: boolean): void => {
    for (const f of i?.figures ?? []) {
      for (const v of [f.value, f.low, f.high]) {
        if (v === undefined) continue;
        // Số ghi theo đơn vị nhỏ hơn hay lớn hơn đơn vị của figure: 15.000.000 đồng được viết "15 triệu", 7.600 tỷ được viết "7,6 nghìn tỷ".
        for (const k of [1, 1e3, 1e6, 1e9]) add(v * k);
        for (const k of [1e3, 1e6, 1e9]) add(v / k);
      }
      for (const n of numbersOn(`${f.label} ${f.period}`)) add(n);
    }
    for (const src of i?.sources ?? []) for (const n of numbersOn(src.title)) add(n);
    if (withText && i) for (const n of numbersOn(i.summary)) add(n);
  };
  take(item, false);
  for (const b of item.basis ?? []) take(byId.get(b), true);
  return out;
}

/** Số có đơn vị trong một câu mà `have` không có (và câu không viết phép tính). */
export function ungroundedIn(sentence: string, have: ReadonlySet<string>): string[] {
  if (ARITHMETIC.test(sentence)) return [];
  return [...sentence.matchAll(WITH_UNIT)].map((m) => m[1]).filter((raw) => !numbersOn(raw).some((n) => have.has(String(n)) || have.has(String(Math.round(n * 100) / 100))));
}

export const ASKED_NOTE = (cut: number): string => `${cut === 1 ? 'Một câu' : `${cut} câu`} có số chưa có nguồn riêng đã bỏ; cần hỏi chủ.`;

/** Bỏ các câu có số không có nguồn khỏi lời của dòng; trả dòng mới, hay `undefined` khi không câu nào phải bỏ. */
export function withoutUnsourced(item: Item, have: ReadonlySet<string>): Item | undefined {
  const keep: string[] = [];
  let cut = 0;
  for (const sentence of sentencesOf(item.summary)) {
    if (ungroundedIn(sentence, have).length) cut += 1;
    else keep.push(sentence);
  }
  if (!cut) return undefined;
  return { ...item, summary: `${keep.join(' ')} ${ASKED_NOTE(cut)}`.trim().slice(0, 1200) };
}

/**
 * `sourced_or_asked` cho dòng `inferred`: mỗi số có đơn vị trong lời phải có ở các dòng nêu trong `basis`. Câu có số không đâu có bị bỏ, dòng ghi lại để hỏi chủ.
 * Dòng `sourced` được kiểm theo trang nguồn trong `pagedItems`, không kiểm ở đây. Trả các dòng đã đổi.
 */
export function askedItems(items: readonly Item[]): { items: Item[]; touched: aop.ElementId[] } {
  const byId = new Map(items.map((i) => [i.elementId as string, i]));
  const out: Item[] = [];
  for (const item of items) {
    if (item.status !== 'inferred' || !item.basis?.length || CODE_WRITTEN.includes(item.elementId)) continue;
    const changed = withoutUnsourced(item, knownNumbers(item, byId));
    if (changed) out.push(changed);
  }
  return { items: out, touched: out.map((i) => i.elementId) };
}

/**
 * `sourced_or_asked` cho dòng `sourced` có dẫn trang: số có đơn vị trong lời mà `figures` không có phải thấy ở một trang của tệp được trích.
 * Chỉ bỏ câu khi đã đọc hết mọi trang của mọi tệp được trích (không trang quét, không trang hỏng) mà không thấy số; còn lại giữ nguyên vì chưa kết luận được.
 */
export async function askedPages(items: readonly Item[], book: Book): Promise<{ items: Item[]; touched: aop.ElementId[] }> {
  const byId = new Map(items.map((i) => [i.elementId as string, i]));
  const out: Item[] = [];
  for (const item of items) {
    const files = [...new Set((item.sources ?? []).filter((s) => s.page).map((s) => s.url.split('#')[0]))];
    if (item.status !== 'sourced' || !files.length || CODE_WRITTEN.includes(item.elementId)) continue;
    const have = knownNumbers(item, byId);
    const keep: string[] = [];
    let cut = 0;
    for (const sentence of sentencesOf(item.summary)) {
      let absent = false;
      for (const raw of ungroundedIn(sentence, have)) {
        const where = await Promise.all(files.map((f) => book.find(f, (text) => numberOnPage(raw, text))));
        if (where.every((w) => w === 'none')) absent = true;
      }
      if (absent) cut += 1;
      else keep.push(sentence);
    }
    if (cut) out.push({ ...item, summary: `${keep.join(' ')} ${ASKED_NOTE(cut)}`.trim().slice(0, 1200) });
  }
  return { items: out, touched: out.map((i) => i.elementId) };
}
