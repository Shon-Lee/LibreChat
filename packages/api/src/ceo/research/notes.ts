import { aop, foldVietnamese } from 'librechat-data-provider';
import { periodKind } from './cadence';
import { periodRank } from './period';

type Item = aop.DossierItem;

/** Các yếu tố cùng đọc từ báo cáo tài chính hợp nhất và thuyết minh (phần 3 của tài liệu phương pháp). */
export const NOTES_IDS: readonly aop.ElementId[] = ['C5', 'C6', 'E1', 'E6', 'E7', 'D4', 'D5', 'D6', 'D8'];
/** Mục mà lượt đọc lại chỉ bổ sung khi còn thiếu, không đọc lại khi đã có số. */
const FILL_ONLY: readonly aop.ElementId[] = ['E1', 'E6', 'E7', 'D4', 'D5', 'D6', 'D8'];

/** Ngày chạy cách cuối quý quá 45 ngày thì số của quý đó đã phải có (`latest`). */
const LATEST_AFTER_DAYS = 45;

export interface Quarter {
  /** `periodRank` của quý: năm x 100 + tháng cuối quý. */
  rank: number;
  label: string;
}

/** Quý mới nhất mà một công ty niêm yết phải đã công bố tại ngày `now`. */
export function latestQuarter(now: Date): Quarter {
  let year = now.getUTCFullYear();
  for (let q = 4; ; q--) {
    if (q === 0) {
      q = 4;
      year -= 1;
    }
    const end = Date.UTC(year, q * 3, 0);
    if (end + LATEST_AFTER_DAYS * 86_400_000 <= now.getTime()) return { rank: year * 100 + q * 3, label: `Q${q}/${year}` };
  }
}

/** Số liệu của quý mới nhất: C6 có ít nhất một số có giá trị từ kỳ đó trở đi. */
export const hasLatest = (c6: Item | undefined, quarter: Quarter): boolean =>
  (c6?.figures ?? []).some((f) => f.value !== undefined && periodRank(f.period) >= quarter.rank);

/** Các tệp báo cáo tài chính mà các yếu tố của hàng này đã trích, không trùng, không kèm số trang. */
export function statementUrls(items: readonly Item[]): string[] {
  const urls = new Set<string>();
  for (const id of ['C6', 'C5', 'E1'] as const) {
    const item = items.find((i) => i.elementId === id);
    if (!item || item.status === 'missing') continue;
    for (const s of item.sources ?? []) urls.add(s.url.split('#')[0]);
  }
  return [...urls];
}

/** Năm của báo cáo thường niên mới nhất mà công ty niêm yết đã phải công bố tại ngày `now`: báo cáo năm Y ra trước tháng 4 năm Y+1. */
export function newestAnnualYear(now: Date): number {
  return now.getUTCMonth() >= 3 ? now.getUTCFullYear() - 1 : now.getUTCFullYear() - 2;
}

const MEASURES: readonly (readonly [string, RegExp])[] = [
  ['revenue', /doanh thu/],
  ['gross profit', /(lai|loi nhuan) gop/],
  ['profit after tax', /sau thue/],
  ['net operating cash flow', /(hoat dong kinh doanh|dong tien (thuan )?(tu )?kinh doanh)/],
];

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/**
 * Số của quý mới nhất mà C6 còn thiếu: cột của riêng quý và cột cộng dồn từ đầu năm cho doanh thu, lãi gộp, lãi sau thuế; dòng tiền kinh doanh chỉ có cột cộng dồn
 * (báo cáo lưu chuyển tiền tệ quý lũy kế). Quý I thì hai cột là một nên chỉ cần một. Trả mô tả từng số thiếu, bằng chữ cho lời nhắc.
 */
export function quarterGaps(c6: Item | undefined, quarter: Quarter): string[] {
  if (!c6 || c6.status === 'missing') return [];
  const latest = (c6.figures ?? []).filter((f) => f.value !== undefined && periodRank(f.period) >= quarter.rank);
  if (!latest.length) return [];
  const first = quarter.label.startsWith('Q1/');
  const out: string[] = [];
  for (const [name, test] of MEASURES) {
    const of = latest.filter((f) => test.test(fold(f.label)));
    const cash = name === 'net operating cash flow';
    if (!cash && !of.some((f) => periodKind(f) === 'single' || first)) out.push(`${name} of the quarter alone`);
    if ((!first || cash) && !of.some((f) => periodKind(f) === 'cumulative' || (first && cash))) out.push(`${name} year to date`);
  }
  return out;
}

/**
 * Dòng thuyết minh đã có nhưng còn mỏng: E7 không có dòng vay theo từng bên cho vay hay không có cổ tức, D6 chưa có hai số, C5 chưa có tỷ trọng từng mảng, E6 chưa có số cam kết.
 * Lượt đọc lại bổ sung phần còn thiếu, không đổi số đã có (`mergeNotes`).
 */
export function thinNotes(item: Item | undefined): boolean {
  if (!item || item.status === 'missing') return false;
  const figures = item.figures ?? [];
  switch (item.elementId) {
    case 'E7':
      return !figures.some((f) => /^vay /.test(fold(f.label))) || !figures.some((f) => /co tuc/.test(fold(f.label)));
    case 'D6':
      return figures.length < 2;
    case 'C5': {
      const segments = (item.entries ?? []).filter((e): e is aop.SegmentEntry => e.kind === 'segment');
      return segments.length === 0 || segments.some((e) => !e.share);
    }
    case 'E6':
      return figures.length === 0;
    default:
      return false;
  }
}

/** Yếu tố nào của hàng phải đọc lại: dòng vắng, dòng thuyết minh còn mỏng, hay C6 chưa có quý mới nhất hoặc còn thiếu cột của quý. */
export function notesTargets(items: readonly Item[], quarter: Quarter): aop.ElementId[] {
  const by = new Map(items.map((i) => [i.elementId, i]));
  return NOTES_IDS.filter((id) => {
    const item = by.get(id);
    if (!item || item.status === 'missing') return true;
    if (id === 'C6') return !hasLatest(item, quarter) || quarterGaps(item, quarter).length > 0;
    return thinNotes(item);
  });
}

const figKey = (f: aop.DossierFigure): string => `${f.label.toLowerCase()}|${f.period}|${f.value ?? `${f.low}-${f.high}`}`;
const srcKey = (s: aop.DossierSource): string => `${s.url.split('#')[0]}|${s.page ?? ''}`;

/** Ghép dòng mới đọc vào dòng đã có: dòng vắng được thay, dòng đã có số được bổ sung số mới và nguồn mới, không bỏ số cũ. */
export function mergeNotes(base: Item | undefined, extra: Item): Item {
  const usable = (i: Item | undefined): boolean => !!i && i.status !== 'missing';
  if (!base) return extra;
  if (!usable(extra)) return usable(base) || !/^Đã đọc/.test(extra.summary) ? base : extra;
  if (!usable(base)) return extra;
  const have = new Set((base.figures ?? []).map(figKey));
  const fresh = (extra.figures ?? []).filter((f) => !have.has(figKey(f)));
  const sources = [...(base.sources ?? [])];
  for (const s of extra.sources ?? []) if (!sources.some((x) => srcKey(x) === srcKey(s))) sources.push(s);
  const names = new Set((base.entries ?? []).map((e) => (e.kind === 'segment' ? e.name.toLowerCase() : '')));
  const entries = [...(base.entries ?? []), ...(extra.entries ?? []).filter((e) => e.kind !== 'segment' || !names.has(e.name.toLowerCase()))];
  if (!fresh.length && entries.length === (base.entries ?? []).length) return base;
  return {
    ...base,
    summary: `${base.summary} ${extra.summary}`.slice(0, 1200),
    figures: [...(base.figures ?? []), ...fresh],
    sources,
    ...(entries.length ? { entries } : {}),
    ...(extra.asOf && (!base.asOf || extra.asOf > base.asOf) ? { asOf: extra.asOf } : {}),
  };
}

export const SAME_DOC_NOTE = 'Báo cáo tài chính đã mở ở mục C6 có thể chứa mục này nhưng lần đọc này chưa lấy được; bấm chạy lại phần này.';
export const LATEST_NOTE = (label: string): string => `Chưa lấy được số của quý mới nhất đã công bố (${label}); số hiện có dừng ở kỳ cũ hơn.`;

/**
 * Sau lượt đọc lại: yếu tố trong hàng vẫn `missing` mà báo cáo đã mở (`same_doc`). Câu "Đã đọc <mục> của <tài liệu>, không có" là câu trả lời hợp lệ;
 * câu chung thì bị thay bằng câu nói là chưa đọc được. Trả các yếu tố đó để ghi vào danh sách chưa đọc được, và các dòng đã sửa.
 */
export function settleSameDoc(items: readonly Item[]): { fixed: Item[]; unread: aop.ElementId[] } {
  const opened = statementUrls(items).length > 0;
  const fixed: Item[] = [];
  const unread: aop.ElementId[] = [];
  if (!opened) return { fixed, unread };
  for (const id of FILL_ONLY) {
    const item = items.find((i) => i.elementId === id);
    if (item && item.status !== 'missing') continue;
    if (item && /^Đã đọc/.test(item.summary)) continue;
    unread.push(id);
    fixed.push({ elementId: id, status: 'missing', summary: SAME_DOC_NOTE });
  }
  return { fixed, unread };
}
