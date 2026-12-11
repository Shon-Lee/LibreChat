import { aop, foldVietnamese } from 'librechat-data-provider';
import { periodRank } from './period';
import { toBillions } from './units';

type Item = aop.DossierItem;
type Fig = aop.DossierFigure;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();
const round1 = (v: number): number => Math.round(v * 10) / 10;

export const INVENTORY_FORMULA = 'ngày tồn kho = hàng tồn kho / giá vốn x 365';
export const RECEIVABLE_FORMULA = 'ngày thu tiền = phải thu khách hàng / doanh thu thuần x 365';
const YEAR_DAYS = 365;
const MAX_FIGURES = 40;

/** Bộ số của một năm, tính ra tỷ đồng. */
interface Statement {
  revenue?: number;
  cogs?: number;
  inventory?: number;
  receivable?: number;
}
type Field = keyof Statement;

/** Nhãn nói về số đã báo cáo, không phải tỷ lệ, kế hoạch, thay đổi hay số ngày. */
const NOT_STATEMENT = /\b(du kien|ke hoach|muc tieu|tang|giam|ty le|ty suat|bien|ngay|vong quay|du phong)\b/;
const FIELDS: readonly (readonly [Field, RegExp, RegExp?])[] = [
  ['cogs', /\bgia von\b/],
  ['inventory', /\bton kho\b/],
  ['receivable', /\bphai thu\b.*\bkhach hang\b|\bkhach hang\b.*\bphai thu\b/],
  ['revenue', /\bdoanh thu thuan\b|\bdoanh thu\b/, /\b(gop|truoc giam tru|tai chinh|khac|noi bo)\b/],
];

/** Số của một năm từ các dòng đã cho; dòng hợp nhất đứng trước dòng riêng của công ty mẹ; "doanh thu thuần" đứng trước "doanh thu" chung. */
function statementOf(figures: readonly Fig[], year: string, prefix?: string): Statement {
  const out: Statement = {};
  const rank: Partial<Record<Field, number>> = {};
  for (const f of figures) {
    if (f.value === undefined || f.period.trim() !== year) continue;
    const billions = toBillions(f);
    if (billions === undefined) continue;
    let label = fold(f.label);
    if (prefix !== undefined) {
      if (!label.startsWith(`${prefix}:`)) continue;
      label = label.slice(prefix.length + 1);
    }
    if (NOT_STATEMENT.test(label)) continue;
    const hit = FIELDS.find(([, test, except]) => test.test(label) && !except?.test(label));
    if (!hit) continue;
    const field = hit[0];
    // 0 = số hợp nhất và "doanh thu thuần"; 1 = số hợp nhất khác; 2 = dòng riêng của công ty mẹ.
    const grade = (f.consolidated === false ? 2 : 0) + (field === 'revenue' && !/thuan/.test(label) ? 1 : 0);
    if (rank[field] === undefined || grade < (rank[field] as number)) {
      out[field] = billions;
      rank[field] = grade;
    }
  }
  return out;
}

export interface Days {
  inventory?: number;
  receivable?: number;
}

/** Cùng một công thức cho công ty và đối thủ: tồn kho / giá vốn x 365; phải thu khách hàng / doanh thu thuần x 365. */
export function daysOf(s: Statement): Days {
  const days: Days = {};
  if (s.inventory !== undefined && s.cogs !== undefined && s.cogs > 0) days.inventory = round1((s.inventory / s.cogs) * YEAR_DAYS);
  if (s.receivable !== undefined && s.revenue !== undefined && s.revenue > 0) days.receivable = round1((s.receivable / s.revenue) * YEAR_DAYS);
  return days;
}

/** Năm đầy đủ mới nhất có trong các số. */
function newestYear(figures: readonly Fig[]): string | undefined {
  return figures
    .map((f) => f.period.trim())
    .filter((p) => /^\d{4}$/.test(p))
    .sort((a, b) => periodRank(b) - periodRank(a))[0];
}

/** Năm đầy đủ mới nhất mà bộ số đủ để tính ít nhất một trong hai số ngày. */
function newestComplete(figures: readonly Fig[], prefix?: string): { year: string; statement: Statement; days: Days } | undefined {
  const years = [...new Set(figures.map((f) => f.period.trim()).filter((p) => /^\d{4}$/.test(p)))].sort((a, b) => periodRank(b) - periodRank(a));
  for (const year of years) {
    const statement = statementOf(figures, year, prefix);
    const days = daysOf(statement);
    if (days.inventory !== undefined || days.receivable !== undefined) return { year, statement, days };
  }
  return undefined;
}

const viNum = (v: number): string => v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });

function inputsText(s: Statement, year: string): string {
  const parts = [
    s.inventory !== undefined ? `hàng tồn kho ${viNum(s.inventory)}` : '',
    s.cogs !== undefined ? `giá vốn ${viNum(s.cogs)}` : '',
    s.receivable !== undefined ? `phải thu khách hàng ${viNum(s.receivable)}` : '',
    s.revenue !== undefined ? `doanh thu ${viNum(s.revenue)}` : '',
  ].filter(Boolean);
  return `${parts.join(', ')} (tỷ đồng, năm ${year})`;
}

/** Dòng ngày của chính công ty trong C8: nhãn không mang tên ai, đơn vị ngày, nói về tồn kho hay thu tiền, không phải chuẩn ngành. */
function ownDays(f: Fig): boolean {
  const label = fold(f.label);
  return /\bngay\b/.test(fold(f.unit)) && !label.includes(':') && /\b(ton kho|thu tien|phai thu)\b/.test(label) && !/\b(nganh|chuan|doi thu|trung vi)\b/.test(label);
}

/**
 * C8 của công ty: ngày tồn kho và ngày thu tiền do code tính từ C6 của năm đầy đủ mới nhất bằng công thức chung, thay số ngày mô hình tự viết cho công ty;
 * số so với chuẩn ngành và với đối thủ giữ nguyên. Không có C6 đủ số thì trả undefined và C8 để như mô hình viết.
 */
export function withCompanyDays(c8: Item | undefined, c6: Item | undefined): Item | undefined {
  if (!c6 || c6.status === 'missing' || !c6.sources?.length) return undefined;
  const got = newestComplete(c6.figures ?? []);
  if (!got) return undefined;
  const { year, statement, days } = got;
  const figures: Fig[] = [
    ...(days.inventory !== undefined ? [{ label: 'Ngày tồn kho', value: days.inventory, unit: 'ngày', period: year }] : []),
    ...(days.receivable !== undefined ? [{ label: 'Ngày thu tiền', value: days.receivable, unit: 'ngày', period: year }] : []),
  ];
  const formulas = [days.inventory !== undefined ? INVENTORY_FORMULA : '', days.receivable !== undefined ? RECEIVABLE_FORMULA : ''].filter(Boolean).join('; ');
  const line = `Tính từ báo cáo tài chính năm ${year} bằng công thức chung của công ty và đối thủ: ${formulas}. Số dùng: ${inputsText(statement, year)}.`;
  const usable = c8 && c8.status !== 'missing';
  const mine = usable ? (c8.figures ?? []).filter(ownDays) : [];
  const rest = usable ? (c8.figures ?? []).filter((f) => !ownDays(f)) : [];
  const unchanged = figures.every((f) => mine.some((g) => g.label === f.label && g.value === f.value && g.period === f.period)) && mine.length === figures.length;
  if (usable && unchanged) return undefined;
  const sources = usable && c8.sources?.length ? c8.sources : c6.sources.map((s) => ({ ...s }));
  // Số ngày mô hình tự viết lệch số code tính thì chữ tóm tắt của mô hình không còn đúng: thay bằng câu của code. Mô hình chưa viết số ngày nào thì giữ chữ của nó.
  const rewritten = mine.length > 0;
  const summary = usable && !rewritten ? `${line} ${c8.summary}` : line;
  return {
    elementId: 'C8',
    status: 'sourced',
    summary: summary.slice(0, 1200),
    figures: [...figures, ...rest].slice(0, MAX_FIGURES),
    sources,
    ...(usable && c8.entries?.length ? { entries: c8.entries } : {}),
    ...(c6.asOf ? { asOf: c6.asOf } : {}),
  };
}

/** Tên đối thủ lấy từ nhãn "<Tên>: <số>" của B10. */
function rivalNames(figures: readonly Fig[]): string[] {
  const names = new Set<string>();
  for (const f of figures) {
    const at = f.label.indexOf(':');
    if (at > 0) names.add(f.label.slice(0, at).trim());
  }
  return [...names];
}

const RIVAL_DAYS = /^([^:]+):\s*ngay (ton kho|thu tien)/;

/**
 * B10 có số báo cáo tài chính của từng đối thủ niêm yết ("<Tên>: hàng tồn kho", "<Tên>: giá vốn"...). Code tính số ngày của đối thủ từ đó bằng đúng công thức
 * của công ty, và thay số ngày mô hình tự viết cho chính các đối thủ đó; đối thủ chưa đủ số thì giữ như mô hình viết. Không đối thủ nào đủ số thì trả undefined.
 */
export function withRivalDays(b10: Item | undefined): Item | undefined {
  if (!b10 || b10.status === 'missing') return undefined;
  const figures = b10.figures ?? [];
  const added: Fig[] = [];
  for (const name of rivalNames(figures)) {
    const got = newestComplete(figures, fold(name));
    if (!got) continue;
    if (got.days.inventory !== undefined) added.push({ label: `${name}: ngày tồn kho`, value: got.days.inventory, unit: 'ngày', period: got.year });
    if (got.days.receivable !== undefined) added.push({ label: `${name}: ngày thu tiền`, value: got.days.receivable, unit: 'ngày', period: got.year });
  }
  if (!added.length) return undefined;
  const computed = new Set(added.map((f) => fold(f.label.slice(0, f.label.indexOf(':'))).trim()));
  const kept = figures.filter((f) => !computed.has((RIVAL_DAYS.exec(fold(f.label))?.[1] ?? '').trim()));
  const next = [...added, ...kept].slice(0, MAX_FIGURES);
  const same = next.length === figures.length && next.every((f, i) => f === figures[i]);
  return same ? undefined : { ...b10, figures: next };
}

/** Số tiền của chữ doanh thu một đối thủ ("138.855 tỷ đồng năm 2024"), tính ra tỷ đồng; không đọc được thì NaN. */
export function revenueBillions(text: string | undefined): number {
  const m = /(\d[\d.,]*)\s*(nghìn tỷ|tỷ|triệu)/i.exec(text ?? '');
  if (!m) return NaN;
  const dotted = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(m[1]);
  const n = Number((dotted ? m[1].replace(/\./g, '') : m[1]).replace(',', '.'));
  const scale = /^nghìn/i.test(m[2]) ? 1000 : /^triệu/i.test(m[2]) ? 0.001 : 1;
  return n * scale;
}

/** Đối thủ xếp theo doanh thu lớn trước; bằng nhau hay không đọc được thì theo tên. Cùng dữ liệu luôn ra cùng thứ tự. */
export function orderRivals(b10: Item): Item {
  const entries = b10.entries ?? [];
  const rivals = entries.filter((e): e is aop.CompetitorEntry => e.kind === 'competitor');
  if (rivals.length < 2) return b10;
  const sorted = [...rivals].sort((a, b) => {
    const x = revenueBillions(a.revenue);
    const y = revenueBillions(b.revenue);
    const known = Number.isFinite(x) && Number.isFinite(y);
    if (known && x !== y) return y - x;
    if (Number.isFinite(x) !== Number.isFinite(y)) return Number.isFinite(x) ? -1 : 1;
    return foldVietnamese(a.name).localeCompare(foldVietnamese(b.name));
  });
  let at = 0;
  const next = entries.map((e) => (e.kind === 'competitor' ? sorted[at++] : e));
  return next.every((e, i) => e === entries[i]) ? b10 : { ...b10, entries: next };
}

/** Các dòng C8 và B10 sau khi code tính ngày và xếp đối thủ; chỉ trả dòng có đổi. */
export function daysItems(items: readonly Item[]): Item[] {
  const find = (id: string): Item | undefined => items.find((i) => i.elementId === id);
  const out: Item[] = [];
  const c8 = withCompanyDays(find('C8'), find('C6'));
  if (c8) out.push(c8);
  const b10 = find('B10');
  if (b10 && b10.status !== 'missing') {
    const timed = withRivalDays(b10) ?? b10;
    const ordered = orderRivals(timed);
    if (ordered !== b10) out.push(ordered);
  }
  return out;
}
