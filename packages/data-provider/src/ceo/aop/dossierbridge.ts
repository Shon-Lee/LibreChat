import type { BenchT, CapWindowT, CapsT, EngineQuestionT, FactT, FinYearT, PostureNoteT } from './ext';
import type { Dossier, DossierFigure, DossierItem, DossierSource, ElementId } from './dossier';
import type { AssumptionT, CompanyInput, CompanyT } from './schema';
import type { OwnerPosture } from './posture';
import type { ProvT, RangeT } from './prov';
import type { ScaleHints } from './scale';
import { inferredProv, makeRange, missingProv, ownerProv } from './prov';
import { genericStarter, withoutEstimateTag } from './generic';
import { fmtMoney, fmtNumber, fmtPct } from './format';
import { MONTHS, monthCum, splitMonth } from './core';
import { detectSector, getSector } from './sector';
import { dossierItemMap } from './dossier';
import { applyPosture, liquidCash } from './posture';
import { snap } from './preset/kit';
import { Company } from './schema';

/**
 * Từ hồ sơ nghiên cứu sang bộ máy. Một khuôn chung cho mọi quy mô: số công bố thắng số ước, mỗi giả định
 * mang mã yếu tố và nguồn của nó, và chỗ nào hồ sơ chưa có thì thành câu hỏi, không điền số.
 *
 * Quy ước nhãn số liệu (DossierFigure.label) mà hồ sơ cần theo để động cơ đọc được, không phân biệt hoa thường và dấu:
 *  - C6, mỗi năm một kỳ ("2024"): "Doanh thu", "Lợi nhuận gộp", "Lợi nhuận trước lãi vay và thuế", "Lợi nhuận sau thuế",
 *    "Chi phí lãi vay", "Nợ vay", "Vốn chủ sở hữu", "Tiền và tương đương tiền". `consolidated: false` cho số riêng công ty mẹ.
 *  - C3: nhân sự cuối kỳ ("Số nhân sự", "Nhân viên cuối năm", "Lao động toàn tập đoàn cuối năm"; người, có thể là khoảng; nhãn có tập đoàn,
 *    toàn công ty hay hợp nhất thắng nhãn của một đơn vị con), "Số nhà máy", "Số chi nhánh" (hoặc cửa hàng).
 *  - C5 và C2: dòng `segment` có `revenue` kèm đơn vị ("62.140 tỷ đồng") hoặc `share` ("45%").
 *  - C7: "Mức sử dụng công suất" (%).
 *  - C10 hay mục C bất kỳ: "Khách hàng lớn nhất" (% doanh thu).
 *  - C12: "Kế hoạch doanh thu", "Kế hoạch lợi nhuận sau thuế", kỳ là năm kế hoạch.
 *  - A và B, đơn vị "%": giá trị chạm dòng nào theo `affects` của mục và theo nhãn: "Lãi suất cho vay" (finance.interest; không lấy trần ưu tiên,
 *    lãi suất tiền gửi), "Giá nguyên liệu ... thay đổi" (cost.input), "Tăng lương" (cost.wage; không lấy số người hay tỷ lệ thiếu việc làm),
 *    "Giá điện, năng lượng thay đổi" (cost.energy), "Tỷ giá thay đổi" (finance.fx), "Giá bán ngành thay đổi" (revenue.price),
 *    "Tăng trưởng sản lượng ngành" (revenue.volume; GDP, đầu tư, bán lẻ không phải sản lượng ngành),
 *    "Thuế suất thuế thu nhập doanh nghiệp" (finance.tax; nhãn phải có cả "thuế suất" và "thu nhập doanh nghiệp", không lấy mức giảm, ưu đãi, thuế giá trị gia tăng).
 *    Tỷ trọng đi kèm: "Tỷ trọng hàng nhập khẩu trong giá vốn", "Tỷ trọng năng lượng trong giá vốn".
 *  - B3 và B7: khoảng low và high của tăng trưởng ngành là biên của kịch bản thận trọng và bứt phá.
 *  - B4: "Tỷ trọng quý 1" đến "quý 4" (hoặc "tháng 1" đến "tháng 12"), cộng lại bằng 1.
 *  - B19: "Biên lãi gộp trung vị", "Biên lãi ròng", "Nợ vay trên lãi trước lãi vay", "Nợ vay trên vốn chủ",
 *    "Số tháng tiền mặt", "Khách hàng lớn nhất".
 *  - D (chỉ mục do chủ nói thì thành mức chủ chốt): "Mức lỗ tối đa", "Số tháng tiền mặt tối thiểu", "Nợ vay tối đa (lần lãi trước lãi vay)",
 *    "Một khách tối đa (% doanh thu)".
 *  - E1: "Tiền dùng được", "Hạn mức vay còn lại", "Vốn gọi thêm". Tiền và tiền gửi có kỳ hạn của kỳ mới nhất, đặt `key` "cash" và "term_deposits":
 *    nếu kỳ đó mới hơn cuối năm của C6 thì là tiền đầu kỳ (ghi ngày số dư). E3: "Số người tuyển thêm tối đa".
 *    E5: mỗi khoảng một số liệu, low là tháng bắt đầu, high là tháng kết thúc, nhãn mở đầu "Không chi đầu tư" hoặc "Không khởi động việc mới".
 *    E9: "Số việc lớn làm ngay tối đa".
 */

export interface BridgeLine {
  elementId: ElementId | 'C' | 'D' | 'E';
  /** Chỗ trong 7 bảng mà số này đi vào. */
  target: string;
  text: string;
}

export interface DossierBridgeOptions {
  id?: string;
  /** Mức chủ đã nói cho khẩu vị rủi ro; thắng mọi gợi ý. */
  owner?: OwnerPosture;
}

export interface DossierBridgeResult {
  company: CompanyT;
  /** Từng số hồ sơ đã đổ vào đâu, và từng chỗ đã bỏ qua vì sao. */
  report: BridgeLine[];
}

// ---------------------------------------------------------------------------
// Đọc chữ và số
// ---------------------------------------------------------------------------

export const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();

/** Đổi số kèm đơn vị tiền sang đồng nguyên. Đơn vị lạ thì không đoán. */
export function moneyFactor(unit: string): number | null {
  const u = fold(unit);
  if (/nghin\s*ty/.test(u)) {
    return 1e12;
  }
  if (/trieu\s*ty/.test(u)) {
    return 1e18;
  }
  if (/^ty\b|\bty\s*(dong|vnd)?$/.test(u) || u === 'ty dong') {
    return 1e9;
  }
  if (/trieu/.test(u)) {
    return 1e6;
  }
  if (/nghin\s*(dong|vnd)?$/.test(u) || /^ngan/.test(u)) {
    return 1e3;
  }
  if (/^(dong|vnd|d)$/.test(u)) {
    return 1;
  }
  return null;
}

const isPercent = (unit: string): boolean => /%|phan tram/.test(fold(unit));

/** Số trong chữ kiểu Việt: "138.855" là nghìn, "138,9" là thập phân. */
export function parseVnNumber(raw: string): number | null {
  const t = raw.trim();
  if (!/^\d[\d.,]*$/.test(t)) {
    return null;
  }
  let s = t;
  if (s.includes('.') && s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "138.855 tỷ đồng năm 2024" thành đồng. Không có đơn vị tiền thì không đọc. */
export function parseMoneyText(text: string | undefined): number | null {
  if (!text) {
    return null;
  }
  const m = /(\d[\d.,]*)\s*(nghìn tỷ|nghin ty|triệu tỷ|tỷ|ty|triệu|trieu|nghìn|nghin)\s*(đồng|dong|vnd|đ)?/i.exec(text);
  if (!m) {
    return null;
  }
  const n = parseVnNumber(m[1]);
  const f = moneyFactor(m[2]);
  return n === null || f === null ? null : Math.round(n * f);
}

/** "45%" hoặc "45,5 phần trăm" thành 0,45. */
export function parseShareText(text: string | undefined): number | null {
  if (!text) {
    return null;
  }
  const m = /(\d[\d.,]*)\s*(%|phần trăm|phan tram)/i.exec(text);
  if (!m) {
    return null;
  }
  const n = parseVnNumber(m[1]);
  return n === null || n < 0 || n > 100 ? null : n / 100;
}

const yearOf = (period: string): number | null => {
  const p = fold(period);
  if (/q\d|quy|\//.test(p)) {
    return null;
  }
  const m = /(?:^|\D)(\d{4})(?:\D|$)/.exec(p);
  return m ? Number(m[1]) : null;
};

interface Amount {
  value: number;
  range?: RangeT;
}

/** Số liệu thành số đo trong đơn vị đích: giữ khoảng nếu có, điểm giữa làm số tính. */
function amountOf(fig: DossierFigure, to: (v: number) => number | null): Amount | null {
  if (fig.value !== undefined) {
    const v = to(fig.value);
    return v === null ? null : { value: v };
  }
  if (fig.low !== undefined && fig.high !== undefined) {
    const lo = to(fig.low);
    const hi = to(fig.high);
    if (lo === null || hi === null) {
      return null;
    }
    return { value: (lo + hi) / 2, range: makeRange(lo, hi) };
  }
  return null;
}

const asMoney = (fig: DossierFigure): Amount | null => {
  const f = moneyFactor(fig.unit);
  return f === null ? null : amountOf(fig, (v) => Math.round(v * f));
};

const asRatio = (fig: DossierFigure): Amount | null => {
  if (isPercent(fig.unit)) {
    return amountOf(fig, (v) => v / 100);
  }
  return /ratio|ty le/.test(fold(fig.unit)) ? amountOf(fig, (v) => v) : null;
};

const asCount = (fig: DossierFigure): Amount | null => amountOf(fig, (v) => Math.round(v));

// ---------------------------------------------------------------------------
// Nguồn gốc từ một mục hồ sơ
// ---------------------------------------------------------------------------

const toSource = (s: DossierSource | undefined): ProvT['source'] =>
  s ? { title: s.title, url: s.url, ...(s.page ? { page: s.page } : {}) } : undefined;

export function provOf(item: DossierItem, extra?: string): ProvT {
  const cite = item.elementId;
  const basis = [extra, item.basis?.join('; ')].filter(Boolean).join('; ');
  switch (item.status) {
    case 'sourced': {
      const source = toSource(item.sources?.[0]);
      return { status: 'sourced', ...(source ? { source } : {}), ...(basis ? { basis } : {}), cite };
    }
    case 'owner':
      return { ...ownerProv(basis || undefined), cite };
    case 'inferred':
      return { ...inferredProv(basis || 'suy ra từ hồ sơ nghiên cứu', cite), ...(toSource(item.sources?.[0]) ? { source: toSource(item.sources?.[0]) } : {}) };
    default:
      return { ...missingProv(basis || undefined), cite };
  }
}

const usable = (item: DossierItem | undefined): item is DossierItem => Boolean(item) && item?.status !== 'missing';

// ---------------------------------------------------------------------------
// Báo cáo tài chính (C6)
// ---------------------------------------------------------------------------

type FinField = 'revenue' | 'grossProfit' | 'ebit' | 'net' | 'interest' | 'debt' | 'equity' | 'cash' | 'deposits';

const FIN_RULES: Array<[FinField, RegExp]> = [
  ['ebit', /truoc lai vay|ebit/],
  ['grossProfit', /loi nhuan gop|lai gop/],
  ['net', /sau thue|loi nhuan rong/],
  ['interest', /^chi phi lai|lai vay phai tra/],
  ['debt', /^(tong )?no vay|^vay va no|^no tai chinh/],
  ['equity', /von chu so huu/],
  // Tiền gửi có kỳ hạn và đầu tư giữ đến đáo hạn là số riêng; đứng trước luật "tiền" để không bị tính vào tiền mặt.
  ['deposits', /gui co ky han|nam giu den ngay dao han|dau tu (tai chinh )?ngan han/],
  ['cash', /^tien\b/],
  ['revenue', /^doanh thu/],
];

const finFieldOf = (fig: DossierFigure): FinField | null => {
  // Khóa ổn định thắng nhãn: mô hình đặt nhãn thế nào cũng không đổi nghĩa của số.
  if (fig.key === 'term_deposits') return 'deposits';
  if (fig.key === 'cash') return 'cash';
  const l = fold(fig.label);
  return FIN_RULES.find(([, re]) => re.test(l))?.[0] ?? null;
};

export function historyOf(dossier: Dossier): FinYearT[] {
  const item = dossierItemMap(dossier).get('C6');
  if (!usable(item) || !item.figures) {
    return [];
  }
  const prov = provOf(item);
  const years = new Map<number, Partial<Record<FinField, number>> & { consolidated: boolean }>();
  const hasConsolidated = new Set<number>();
  for (const fig of item.figures) {
    const y = yearOf(fig.period);
    if (y !== null && fig.consolidated !== false) {
      hasConsolidated.add(y);
    }
  }
  for (const fig of item.figures) {
    const y = yearOf(fig.period);
    const field = finFieldOf(fig);
    if (y === null || field === null || fig.value === undefined) {
      continue;
    }
    if (fig.consolidated === false && hasConsolidated.has(y)) {
      continue;
    }
    const money = asMoney(fig);
    if (!money) {
      continue;
    }
    const row = years.get(y) ?? { consolidated: fig.consolidated !== false };
    row[field] = money.value;
    years.set(y, row);
  }
  return [...years.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, row]) => ({ year, ...row, prov }) as FinYearT);
}

// ---------------------------------------------------------------------------
// Quy mô và số gốc
// ---------------------------------------------------------------------------

function figuresOf(dossier: Dossier, ids: ElementId[], label: RegExp): Array<{ item: DossierItem; fig: DossierFigure }> {
  const map = dossierItemMap(dossier);
  const out: Array<{ item: DossierItem; fig: DossierFigure }> = [];
  for (const id of ids) {
    const item = map.get(id);
    if (!usable(item)) {
      continue;
    }
    for (const fig of item.figures ?? []) {
      if (label.test(fold(fig.label))) {
        out.push({ item, fig });
      }
    }
  }
  return out;
}

/** Số mới nhất theo kỳ (năm) trong các số liệu cùng nhãn. */
function latest(found: Array<{ item: DossierItem; fig: DossierFigure }>): { item: DossierItem; fig: DossierFigure } | null {
  if (found.length === 0) {
    return null;
  }
  return [...found].sort((a, b) => (yearOf(b.fig.period) ?? 0) - (yearOf(a.fig.period) ?? 0))[0];
}

const FIND_C: ElementId[] = ['C3', 'C1', 'C2', 'C6', 'C5', 'C7', 'C4'];

const HEADCOUNT = /nhan su|nhan vien|lao dong|cbcnv|can bo cong nhan/;
// Số người nhưng không phải tổng nhân sự: đang tuyển, tỷ lệ, thu nhập, năng suất, cơ cấu.
const NOT_HEADCOUNT = /ty le|ty trong|thieu viec|that nghiep|tuyen|thu nhap|luong|doanh thu|nang suat|binh quan|bao hiem|dao tao|\bnu\b|nam gioi|nghi viec|them\b|tang\b|giam\b|trinh do|dai hoc|co cau|so voi|phan loai|chi phi|tren moi|moi lao dong/;
const GROUP_SCOPE = /tap doan|toan cong ty|hop nhat|toan he thong|toan nhom|toan bo/;
const PARENT_ONLY = /cong ty me|rieng le|rieng cong ty|chi nhanh|nha may\b/;
const PEOPLE_UNIT = /^$|nguoi|nhan su|nhan vien|lao dong|count|person/;

/** Số nhân sự cuối kỳ mới nhất. Nhãn toàn tập đoàn, toàn công ty hay hợp nhất thắng nhãn của một đơn vị con khi cùng kỳ. */
export function headcountOf(dossier: Dossier): { item: DossierItem; fig: DossierFigure; amount: Amount } | null {
  const map = dossierItemMap(dossier);
  const found: Array<{ item: DossierItem; fig: DossierFigure; amount: Amount; rank: number; year: number; order: number }> = [];
  FIND_C.forEach((id, order) => {
    const item = map.get(id);
    if (!usable(item)) {
      return;
    }
    for (const fig of item.figures ?? []) {
      const l = fold(fig.label);
      if (!HEADCOUNT.test(l) || NOT_HEADCOUNT.test(l) || !PEOPLE_UNIT.test(fold(fig.unit)) || isPercent(fig.unit)) {
        continue;
      }
      const amount = asCount(fig);
      if (!amount || amount.value <= 0) {
        continue;
      }
      const rank = GROUP_SCOPE.test(l) ? 0 : PARENT_ONLY.test(l) ? 2 : 1;
      found.push({ item, fig, amount, rank, year: yearOf(fig.period) ?? 0, order });
    }
  });
  found.sort((a, b) => b.year - a.year || a.rank - b.rank || a.order - b.order);
  return found[0] ?? null;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Ngày cuối của kỳ ghi trong số liệu: "30/09/2026", "Q3/2026", "09/2026", "2026". Không đọc được thì không đoán. */
export function periodEnd(period: string): { time: number; text: string } | null {
  const p = fold(period);
  const mk = (y: number, m: number, d?: number): { time: number; text: string } => {
    const day = d ?? new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { time: Date.UTC(y, m - 1, day), text: `${pad2(day)}/${pad2(m)}/${y}` };
  };
  let m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(p);
  if (m) {
    return mk(Number(m[3]), Number(m[2]), Number(m[1]));
  }
  m = /q([1-4])\D{0,3}(\d{4})/.exec(p) ?? /quy\s*([1-4])\D{0,3}(\d{4})/.exec(p);
  if (m) {
    return mk(Number(m[2]), Number(m[1]) * 3);
  }
  m = /(?:^|\D)(\d{1,2})\/(\d{4})(?:\D|$)/.exec(p);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
    return mk(Number(m[2]), Number(m[1]));
  }
  m = /(?:^|\D)(\d{4})(?:\D|$)/.exec(p);
  return m ? mk(Number(m[1]), 12, 31) : null;
}

export interface LiquidNow {
  /** Đồng nguyên: tiền cộng tiền gửi có kỳ hạn của cùng một kỳ. */
  value: number;
  /** Ngày số dư, ví dụ "30/09/2026". */
  date: string;
  time: number;
  text: string;
  item: DossierItem;
}

/** Tiền dùng được mới nhất ở E1: tiền cộng tiền gửi có kỳ hạn theo `key`, cùng kỳ mới nhất. */
export function liquidNow(dossier: Dossier): LiquidNow | null {
  const map = dossierItemMap(dossier);
  const keyed = (item: DossierItem | undefined): boolean =>
    usable(item) && (item.figures ?? []).some((f) => f.value !== undefined && (f.key === 'cash' || f.key === 'term_deposits'));
  // E1 chưa có tiền có khóa thì lấy ở C6 (cùng báo cáo tài chính): đã đọc ở một mục thì mục kia không bỏ trống.
  const e1 = keyed(map.get('E1')) || !keyed(map.get('C6')) ? map.get('E1') : map.get('C6');
  if (!usable(e1)) {
    return null;
  }
  const byPeriod = new Map<string, { cash?: number; deposits?: number; end: { time: number; text: string } }>();
  for (const fig of e1.figures ?? []) {
    const field = finFieldOf(fig);
    if (field !== 'cash' && field !== 'deposits') {
      continue;
    }
    // Chỉ lấy số có khóa: nhãn "tiền" mơ hồ trong E1 có thể là số riêng lẻ hay số đã gồm tiền gửi.
    if (fig.key !== 'cash' && fig.key !== 'term_deposits') {
      continue;
    }
    const end = periodEnd(fig.period);
    const money = asMoney(fig);
    if (!end || !money || fig.value === undefined) {
      continue;
    }
    const row = byPeriod.get(end.text) ?? { end };
    row[field] = money.value;
    byPeriod.set(end.text, row);
  }
  const latestRow = [...byPeriod.values()].sort((a, b) => b.end.time - a.end.time)[0];
  if (!latestRow) {
    return null;
  }
  const value = (latestRow.cash ?? 0) + (latestRow.deposits ?? 0);
  const parts = [
    latestRow.cash !== undefined ? `tiền ${fmtMoney(latestRow.cash)}` : null,
    latestRow.deposits !== undefined ? `tiền gửi có kỳ hạn ${fmtMoney(latestRow.deposits)}` : null,
  ].filter(Boolean);
  return { value, date: latestRow.end.text, time: latestRow.end.time, text: `${parts.join(' cộng ')} tại ${latestRow.end.text}`, item: e1 };
}

function scaleHints(dossier: Dossier): ScaleHints {
  const map = dossierItemMap(dossier);
  const c1 = map.get('C1');
  const c2 = map.get('C2');
  const text = fold(`${c1?.summary ?? ''} ${c2?.summary ?? ''}`);
  const listed = usable(c1) && /niem yet|hose|hnx|upcom|co phieu/.test(text) && !/chua niem yet|khong niem yet/.test(text);
  const segs = [...(map.get('C5')?.entries ?? []), ...(map.get('C2')?.entries ?? [])].filter((e) => e.kind === 'segment');
  const group = /tap doan|cong ty me|cong ty con|thanh vien/.test(fold(c2?.summary ?? '')) || segs.length >= 2;
  const factories = latest(figuresOf(dossier, FIND_C, /^so nha may|^nha may|co so san xuat/));
  const branches = latest(figuresOf(dossier, FIND_C, /^so chi nhanh|^chi nhanh|^so cua hang|^cua hang|^so diem ban/));
  const fa = factories ? asCount(factories.fig) : null;
  const br = branches ? asCount(branches.fig) : null;
  return {
    ...(listed ? { listed: true } : {}),
    ...(group ? { group: true } : {}),
    ...(fa ? { factories: fa.value } : {}),
    ...(br ? { branches: br.value } : {}),
  };
}

// ---------------------------------------------------------------------------
// Bảng 1: mảng kinh doanh
// ---------------------------------------------------------------------------

interface Segment {
  name: string;
  revenue: number | null;
  share: number | null;
  prov: ProvT;
}

function segmentsOf(dossier: Dossier): Segment[] {
  const map = dossierItemMap(dossier);
  for (const id of ['C5', 'C2'] as const) {
    const item = map.get(id);
    if (!usable(item)) {
      continue;
    }
    const segs = (item.entries ?? []).filter((e): e is Extract<typeof e, { kind: 'segment' }> => e.kind === 'segment');
    if (segs.length === 0) {
      continue;
    }
    return segs.map((s) => ({
      name: s.name,
      revenue: parseMoneyText(s.revenue),
      share: parseShareText(s.share),
      prov: provOf({ ...item, sources: s.sources?.length ? s.sources : item.sources }),
    }));
  }
  return [];
}

// ---------------------------------------------------------------------------
// Chỉnh công ty
// ---------------------------------------------------------------------------

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface Patch {
  value?: number;
  range?: RangeT;
  worse?: 'low' | 'high';
  prov: ProvT;
  affects?: string;
  note?: string;
}

function setAssumption(c: CompanyT, id: string, patch: Patch, make?: () => AssumptionT): boolean {
  const i = c.assumptions.findIndex((a) => a.id === id);
  const base = i >= 0 ? c.assumptions[i] : make?.();
  if (!base) {
    return false;
  }
  const value = patch.value ?? base.value;
  const min = Math.min(base.min, value, patch.range?.low ?? value);
  const max = Math.max(base.max, value, patch.range?.high ?? value);
  const next: AssumptionT = {
    ...base,
    label: withoutEstimateTag(base.label),
    value,
    min,
    max,
    prov: patch.prov,
    ...(patch.range ? { range: patch.range, worse: patch.worse ?? 'low' } : {}),
    ...(patch.affects ? { affects: patch.affects } : {}),
    source: patch.prov.status === 'owner' ? 'ceo' : 'import',
  };
  if (patch.note === undefined) {
    delete next.note;
  } else {
    next.note = patch.note;
  }
  if (!patch.range) {
    delete next.range;
    delete next.worse;
  }
  if (i >= 0) {
    c.assumptions[i] = next;
  } else {
    c.assumptions.push(next);
  }
  return true;
}

const newAssumption = (id: string, label: string, unit: string, min: number, max: number): AssumptionT => ({
  id,
  label,
  unit,
  value: 0,
  min,
  max,
  source: 'preset',
});

const upsertFact = (c: CompanyT, fact: FactT): void => {
  const list = c.facts ?? [];
  const i = list.findIndex((f) => f.key === fact.key);
  if (i >= 0) {
    list[i] = fact;
  } else {
    list.push(fact);
  }
  c.facts = list;
};

/** Doanh thu tháng cao nhất của kế hoạch hiện tại, theo từng dòng hàng và mùa vụ của nó. */
function peakUse(c: CompanyT, lift: number): number {
  const uses = MONTHS.map((k) =>
    c.items.reduce((sum, it) => {
      const cum = monthCum(it.seasonShare);
      return sum + splitMonth(Math.round(it.plan.volume * lift), cum, k) * (c.capacity.usagePerUnit[it.id] ?? 0);
    }, 0),
  );
  return Math.max(...uses);
}

interface DriverRule {
  line: string;
  assumption: string;
  /** Nhãn (đã bỏ dấu) phải khớp. */
  label: RegExp;
  /** Nhãn khớp luật này thì không bao giờ lấy: số cùng từ khóa nhưng nói chuyện khác (giảm thuế, trần lãi suất ưu tiên, tỷ lệ thiếu việc làm). */
  deny: RegExp;
  unitLabel: string;
  element?: RegExp;
  worse: 'low' | 'high';
  /** Mục A (kinh tế chung) chỉ được lấy khi nhãn nói rõ là của ngành. Mục B vốn đã là của ngành. */
  industryOnlyFromA?: boolean;
  /** Mức hợp lý; ngoài khoảng này là nhầm số (ví dụ 30% giảm thuế đọc thành thuế suất). */
  sane?: [number, number];
}

const DRIVERS: DriverRule[] = [
  {
    line: 'finance.interest',
    assumption: 'interest_rate',
    label: /lai suat/,
    // Lãi suất vay thị trường; không lấy trần ưu tiên, lãi suất tiền gửi, lãi suất điều hành, tăng trưởng tín dụng.
    deny: /toi da|uu tien|tran\b|huy dong|tiet kiem|tien gui|gui\b|dieu hanh|tai cap|tai chiet|tai cap von|qua dem|trai phieu|tang truong|du no|\bgiam\b|ho tro/,
    unitLabel: 'Lãi suất vay',
    worse: 'high',
    sane: [0, 0.3],
  },
  {
    line: 'cost.input',
    assumption: 'input_cost_delta',
    label: /gia.*(nguyen|dau vao|\bthan\b|quang|phoi)|nguyen lieu|dau vao/,
    deny: /ty trong|ty le|san luong|ton kho|quang cao|phan phoi|gia ban|gia thanh/,
    unitLabel: 'Giá nguyên liệu tăng',
    worse: 'high',
  },
  {
    line: 'cost.wage',
    assumption: 'payroll_delta',
    // Mức tăng của lương, thu nhập hoặc tiền công; không phải số người, tỷ lệ thiếu việc làm hay cơ cấu lao động.
    label: /(tang|thay doi|dieu chinh|bien dong).*(luong|tien cong|nhan cong|thu nhap)|(luong|tien cong|nhan cong|thu nhap).*(tang|thay doi|dieu chinh|bien dong)/,
    deny: /ty le|ty trong|thieu viec|that nghiep|co cau|so nguoi|so lao dong|nhan su|nhan vien|dan so|dau nguoi|\bdao tao\b|tuyen|\bnu\b|gioi tinh|bao hiem|doanh thu|nang suat|tong so/,
    unitLabel: 'Chênh quỹ lương',
    worse: 'high',
    sane: [-0.5, 0.5],
  },
  {
    line: 'cost.energy',
    assumption: 'energy_cost_delta',
    label: /\bdien\b|nang luong|xang/,
    deny: /dien tich|dien thoai|dien tu|dien mat troi|ty trong|ty le|san luong|cong suat|dau tu|tieu thu dien/,
    unitLabel: 'Giá điện và năng lượng thay đổi',
    worse: 'high',
  },
  {
    line: 'finance.fx',
    assumption: 'fx_delta',
    label: /ty gia|usd/,
    deny: /kim ngach|xuat khau|nhap khau|von dau tu|\bfdi\b|ty trong|du tru|chi so gia/,
    unitLabel: 'Tỷ giá thay đổi',
    worse: 'high',
  },
  {
    line: 'revenue.price',
    assumption: 'price_delta',
    label: /gia ban/,
    deny: /dien|xang|\bgas\b|nguyen lieu|dau vao|nhap khau|dai ly|chiet khau|ty trong|ty le/,
    unitLabel: 'Chênh giá bán so với năm gốc',
    worse: 'low',
  },
  {
    line: 'revenue.volume',
    assumption: 'existing_growth_delta',
    label: /san luong|tang truong|nhu cau|tieu thu/,
    // Tăng trưởng kinh tế chung, đầu tư, bán lẻ, dân số không phải sản lượng của ngành này.
    deny: /gdp|tong san pham|dan so|von dau tu|\bfdi\b|ngan sach|xuat nhap khau|xuat khau|nhap khau|kim ngach|ban le|dich vu|tieu dung|tin dung|du no|chi so gia|\bcpi\b|tien te|lai suat|ty gia|thu nhap|lao dong|thuong mai dien tu|giai ngan/,
    unitLabel: 'Tăng trưởng sản lượng so với năm gốc',
    worse: 'low',
    industryOnlyFromA: true,
  },
  {
    line: 'finance.tax',
    assumption: 'tax_rate',
    // Thuế suất thuế thu nhập doanh nghiệp, cả hai cụm từ phải có; không lấy mức giảm, miễn, ưu đãi, hoàn, thuế giá trị gia tăng, thuế nhập khẩu, trần doanh thu để xét giảm.
    label: /(thue suat|muc thue).*(thu nhap doanh nghiep|tndn)|(thu nhap doanh nghiep|tndn).*(thue suat|muc thue)/,
    deny: /giam|mien|uu dai|hoan|gia tang|gtgt|\bvat\b|nhap khau|xuat khau|bo sung|muc 301|tieu thu dac biet|ca nhan|tran |nguong|chiu thue|cong ty me/,
    unitLabel: 'Thuế thu nhập doanh nghiệp',
    worse: 'high',
    sane: [0.05, 0.4],
  },
];

const DRIVER_ORDER: ElementId[] = ['B3', 'B5', 'B6', 'B7', 'A2', 'A3', 'A4', 'A6', 'A11', 'A5', 'A1', 'A7', 'A8', 'A9', 'A10', 'A12', 'A13', 'A14', 'A15', 'A16', 'B1', 'B2', 'B4', 'B8', 'B9', 'B10', 'B11', 'B12', 'B13', 'B14', 'B15', 'B16', 'B17', 'B18'];

interface DriverHit {
  item: DossierItem;
  fig: DossierFigure;
  amount: Amount;
}

const saneAmount = (rule: DriverRule, a: Amount): boolean => {
  if (!rule.sane) {
    return true;
  }
  const [lo, hi] = rule.sane;
  const ends = a.range ? [a.range.low, a.range.high] : [a.value];
  return ends.every((v) => v >= lo && v <= hi);
};

function findDriver(dossier: Dossier, rule: DriverRule): DriverHit | null {
  const map = dossierItemMap(dossier);
  const hits: DriverHit[] = [];
  for (const id of DRIVER_ORDER) {
    const item = map.get(id);
    if (!usable(item) || !(item.affects ?? []).includes(rule.line as never)) {
      continue;
    }
    for (const fig of item.figures ?? []) {
      const l = fold(fig.label);
      if (!rule.label.test(l) || rule.deny.test(l) || /ty trong|thang \d|quy \d/.test(l)) {
        continue;
      }
      // Tỷ lệ chưa nói kỳ ("không rõ kỳ") không đủ để so với mục tiêu: không biết so với gì nên không dùng làm số thị trường.
      if (l.includes('khong ro ky')) {
        continue;
      }
      if (rule.industryOnlyFromA && id.startsWith('A') && !/nganh/.test(l)) {
        continue;
      }
      const amount = asRatio(fig);
      if (amount && saneAmount(rule, amount)) {
        hits.push({ item, fig, amount });
      }
    }
  }
  if (hits.length === 0) {
    return null;
  }
  const dated = [...hits].sort((a, b) => (yearOf(b.fig.period) ?? 0) - (yearOf(a.fig.period) ?? 0));
  return dated.find((h) => h.item.status === 'owner') ?? dated[0];
}

function shareOf(dossier: Dossier, re: RegExp): DriverHit | null {
  const found = figuresOf(dossier, ['A4', 'A6', 'B5', 'C7', 'C4', 'B6'], re)
    .map(({ item, fig }) => ({ item, fig, amount: asRatio(fig) }))
    .filter((h): h is DriverHit => h.amount !== null);
  return found[0] ?? null;
}

function seasonOf(dossier: Dossier): { shares: number[]; item: DossierItem } | null {
  const item = dossierItemMap(dossier).get('B4');
  if (!usable(item) || !item.figures) {
    return null;
  }
  for (const [re, n] of [
    [/thang (\d{1,2})/, 12],
    [/quy (\d)/, 4],
  ] as const) {
    const parts: number[] = new Array(n).fill(NaN);
    for (const fig of item.figures) {
      const m = re.exec(fold(fig.label));
      const r = asRatio(fig);
      if (m && r && Number(m[1]) >= 1 && Number(m[1]) <= n) {
        parts[Number(m[1]) - 1] = r.value;
      }
    }
    if (parts.every((v) => Number.isFinite(v)) && parts.some((v) => v > 0)) {
      const total = parts.reduce((s, v) => s + v, 0);
      const shares = parts.map((v) => Math.round((v / total) * 10000) / 10000);
      shares[n - 1] = Math.round((1 - shares.slice(0, -1).reduce((s, v) => s + v, 0)) * 10000) / 10000;
      return { shares, item };
    }
  }
  return null;
}

const BENCH_RULES: Array<[BenchT['key'], RegExp, 'ratio' | 'times' | 'months']> = [
  ['gross_margin', /bien.*gop|lai gop/, 'ratio'],
  ['net_margin', /bien.*(rong|sau thue)/, 'ratio'],
  ['debt_ebit', /no.*(ebit|truoc lai)/, 'times'],
  ['debt_equity', /no.*von chu/, 'times'],
  ['cash_months', /thang.*tien|tien.*thang/, 'months'],
  ['top_client', /khach.*lon nhat|top.*khach/, 'ratio'],
];

function benchmarksOf(dossier: Dossier): BenchT[] {
  const item = dossierItemMap(dossier).get('B19');
  if (!usable(item)) {
    return [];
  }
  const out: BenchT[] = [];
  for (const fig of item.figures ?? []) {
    const l = fold(fig.label);
    const rule = BENCH_RULES.find(([, re]) => re.test(l));
    if (!rule || out.some((b) => b.key === rule[0])) {
      continue;
    }
    const amount = rule[2] === 'ratio' ? asRatio(fig) : amountOf(fig, (v) => v);
    if (!amount) {
      continue;
    }
    out.push({
      key: rule[0],
      label: fig.label,
      value: amount.value,
      unit: rule[2] === 'ratio' ? 'ratio' : rule[2] === 'months' ? 'tháng' : 'lần',
      prov: provOf(item, `${fig.period}`),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// D và E
// ---------------------------------------------------------------------------

function ownerPostureOf(dossier: Dossier, owner: OwnerPosture | undefined): OwnerPosture {
  const map = dossierItemMap(dossier);
  const out: OwnerPosture = { ...(owner ?? {}) };
  const take = (id: ElementId, re: RegExp, key: 'D2' | 'D3' | 'D4' | 'D5', conv: (f: DossierFigure) => Amount | null): void => {
    const item = map.get(id);
    if (!usable(item) || item.status !== 'owner' || out[key] !== undefined) {
      return;
    }
    const fig = (item.figures ?? []).find((f) => re.test(fold(f.label)));
    const a = fig ? conv(fig) : null;
    if (a) {
      out[key] = a.value;
    }
  };
  take('D2', /lo toi da|chiu lo|lo/, 'D2', asMoney);
  take('D3', /thang|tien/, 'D3', (f) => amountOf(f, (v) => v));
  take('D4', /no|lan/, 'D4', (f) => amountOf(f, (v) => v));
  take('D5', /khach|tap trung/, 'D5', asRatio);
  const notes: PostureNoteT[] = [...(out.notes ?? [])];
  for (const id of ['D1', 'D6', 'D7', 'D8', 'D9', 'D10'] as const) {
    const item = map.get(id);
    if (usable(item)) {
      const tag = item.status === 'owner' ? '' : ' (gợi ý)';
      notes.push({ id, label: `Khẩu vị ${id}${tag}`, text: item.summary, prov: provOf(item) });
    }
  }
  out.notes = notes;
  return out;
}

function capsOf(dossier: Dossier, report: BridgeLine[]): CapsT | undefined {
  const map = dossierItemMap(dossier);
  const caps: CapsT = { windows: [] };
  let any = false;
  const e1 = map.get('E1');
  if (usable(e1)) {
    const pick = (re: RegExp): number | null => {
      const f = (e1.figures ?? []).find((x) => re.test(fold(x.label)));
      const m = f ? asMoney(f) : null;
      return m ? m.value : null;
    };
    const usableAll = pick(/tien dung duoc|von dung duoc/);
    const cashOnly = pick(/tien mat|tuong duong tien/);
    // Tiền gửi có kỳ hạn ghi riêng cộng vào tiền mặt; số "tiền dùng được" đã tổng thì không cộng lần nữa.
    const heldAsTerm = (e1.figures ?? [])
      .filter((x) => x.key === 'term_deposits' || /gui co ky han|dau tu ngan han/.test(fold(x.label)))
      .filter((x) => !/trong so du/.test(fold(x.label)))
      .map((x) => asMoney(x))
      .reduce((sum, m) => sum + (m ? m.value : 0), 0);
    const cash = usableAll ?? (cashOnly !== null || heldAsTerm > 0 ? (cashOnly ?? 0) + heldAsTerm : null);
    const loan = pick(/han muc vay|vay con lai/);
    const equity = pick(/goi them von|von goi/);
    if (cash !== null || loan !== null || equity !== null) {
      caps.capital = { usableCash: cash ?? 0, loanHeadroom: loan ?? 0, equityCall: equity ?? 0, prov: provOf(e1) };
      any = true;
      report.push({ elementId: 'E1', target: 'Bảng 6', text: `trần vốn: tiền ${fmtMoney(cash ?? 0)}, hạn mức vay ${fmtMoney(loan ?? 0)}` });
    }
  }
  const e3 = map.get('E3');
  if (usable(e3)) {
    const f = (e3.figures ?? []).find((x) => /tuyen|them/.test(fold(x.label)));
    const a = f ? asCount(f) : null;
    if (a) {
      caps.hiring = { maxNewHires: Math.max(0, a.value), prov: provOf(e3) };
      any = true;
      report.push({ elementId: 'E3', target: 'Bảng 5', text: `trần tuyển thêm ${fmtNumber(a.value)} người` });
    }
  }
  const e5 = map.get('E5');
  if (usable(e5)) {
    (e5.figures ?? []).forEach((f, i) => {
      if (f.low === undefined || f.high === undefined) {
        return;
      }
      const spend = /chi dau tu|khong chi/.test(fold(f.label));
      const w: CapWindowT = {
        id: `e5-${i + 1}`,
        label: f.label.replace(/^không (chi đầu tư|khởi động việc mới)\s*[:,-]?\s*/i, '').trim() || f.label,
        startMonth: clamp(Math.round(f.low), 1, 12),
        endMonth: clamp(Math.round(f.high), 1, 12),
        forbids: spend ? 'spend' : 'launch',
      };
      caps.windows.push(w);
      any = true;
      report.push({ elementId: 'E5', target: 'Bảng 4', text: `khung ${w.label}: tháng ${w.startMonth} đến ${w.endMonth}` });
    });
  }
  const e9 = map.get('E9');
  if (usable(e9)) {
    const f = (e9.figures ?? []).find((x) => /toi da|lam ngay|viec lon/.test(fold(x.label)));
    const a = f ? asCount(f) : null;
    if (a) {
      caps.initiatives = { max: Math.max(0, a.value), nowMonths: 3, prov: provOf(e9) };
      any = true;
      report.push({ elementId: 'E9', target: 'Bảng 4', text: `tối đa ${a.value} việc lớn làm ngay` });
    }
  }
  return any ? caps : undefined;
}

// ---------------------------------------------------------------------------
// Cầu nối
// ---------------------------------------------------------------------------

export function companyFromDossier(dossier: Dossier, opts: DossierBridgeOptions = {}): DossierBridgeResult {
  const report: BridgeLine[] = [];
  const map = dossierItemMap(dossier);
  const archetype = dossier.industry.archetype;
  const hints = scaleHints(dossier);
  const history = historyOf(dossier);
  const lastYear = [...history].reverse().find((y) => typeof y.revenue === 'number') ?? null;

  // Doanh thu: số công bố thắng. C6 trước, rồi mọi số "Doanh thu" kỳ năm trong nhóm C.
  const revFound = latest(figuresOf(dossier, ['C6', 'C1', 'C2', 'C3', 'C5', 'C4'], /^doanh thu\b/).filter((h) => yearOf(h.fig.period) !== null && h.fig.consolidated !== false));
  const revAmount = lastYear?.revenue !== undefined ? ({ value: lastYear.revenue } as Amount) : revFound ? asMoney(revFound.fig) : null;
  const revProv = lastYear ? lastYear.prov : revFound ? provOf(revFound.item) : undefined;
  const revYear = lastYear?.year ?? (revFound ? yearOf(revFound.fig.period) : null);

  const staffFound = headcountOf(dossier);
  const staffAmount = staffFound ? staffFound.amount : null;

  const gm =
    lastYear && lastYear.revenue && lastYear.grossProfit !== undefined && lastYear.revenue > 0
      ? (lastYear.grossProfit / lastYear.revenue) * 100
      : null;

  const sectorId = detectSector(dossier.industry.label)?.id;
  const company = genericStarter(archetype, {
    id: opts.id ?? `research-${dossier.id}`,
    name: dossier.companyName,
    sector: sectorId,
    revenueTy: revAmount ? revAmount.value / 1e9 : null,
    grossMarginPct: gm,
    headcount: staffAmount ? staffAmount.value : null,
    scale: hints,
    ...(revProv ? { revenueProv: revProv } : {}),
    ...(staffFound ? { headcountProv: provOf(staffFound.item) } : {}),
  });
  const c: CompanyT = { ...company, assumptions: [...company.assumptions], facts: [...(company.facts ?? [])] };
  const sector = getSector(c.sector, archetype);
  const revenue = Math.round((revAmount?.value ?? c.facts?.find((f) => f.key === 'revenue')?.value ?? 0) as number);

  if (revAmount) {
    const prev = c.facts?.find((f) => f.key === 'revenue');
    upsertFact(c, {
      key: 'revenue',
      label: revYear ? `Doanh thu năm ${revYear}` : 'Doanh thu năm gốc',
      unit: 'dong',
      value: Math.round(revAmount.value),
      ...(revAmount.range ? { range: revAmount.range } : {}),
      prov: revProv ?? prev?.prov ?? missingProv(),
    });
    report.push({
      elementId: 'C',
      target: 'Bảng 2',
      text: `doanh thu ${fmtMoney(Math.round(revAmount.value))}${revYear ? ` năm ${revYear}` : ''} lấy từ số công bố, không ước`,
    });
  }
  if (staffAmount) {
    upsertFact(c, {
      key: 'staff',
      label: 'Số nhân sự',
      unit: 'count',
      value: staffAmount.value,
      ...(staffAmount.range ? { range: staffAmount.range } : {}),
      prov: provOf((staffFound as NonNullable<typeof staffFound>).item),
    });
    report.push({ elementId: 'C3', target: 'Bảng 5', text: `${fmtNumber(staffAmount.value)} nhân sự lấy từ số công bố` });
  }
  if (history.length > 0) {
    c.history = history;
    report.push({ elementId: 'C6', target: 'Bảng 6', text: `báo cáo tài chính ${history.length} năm (${history[0].year} đến ${history[history.length - 1].year})` });
  }
  c.benchmarks = benchmarksOf(dossier);

  // Biên lãi gộp và chi phí cố định tính từ số báo cáo, ghi rõ cách tính.
  if (lastYear && gm !== null) {
    upsertFact(c, {
      key: 'gross_margin',
      label: 'Biên lãi gộp',
      unit: 'ratio',
      value: Math.round(gm * 100) / 10000,
      prov: { ...inferredProv(`lãi gộp chia doanh thu năm ${lastYear.year}`, 'C6'), ...(lastYear.prov.source ? { source: lastYear.prov.source } : {}) },
    });
    report.push({ elementId: 'C6', target: 'Bảng 1', text: `biên lãi gộp ${fmtPct(gm / 100, 1)} tính từ lãi gộp chia doanh thu năm ${lastYear.year}` });
  }

  // Bảng 1: mảng kinh doanh.
  const segs = segmentsOf(dossier);
  const total = Math.round(revenue);
  const grossMargin = clamp(gm !== null ? gm / 100 : sector.grossMargin / 100, 0.01, 0.88);
  const season = seasonOf(dossier);
  const seasonShare = season ? season.shares : c.items[0].seasonShare;
  const makeItem = (id: string, name: string, rev: number): CompanyInput['items'][number] => {
    const volume = Math.max(12, Math.round(rev / sector.unitPrice));
    const net = rev / volume;
    const list = Math.max(1, Math.round(net));
    const shot = snap(volume, list, 0, 0, net * (1 - grossMargin));
    return {
      id,
      name,
      group: name,
      unitLabel: sector.itemUnit,
      isNew: false,
      base: shot,
      plan: shot,
      seasonShare,
    } as CompanyInput['items'][number];
  };
  const disclosed = segs
    .map((s) => ({ ...s, amount: s.revenue ?? (s.share !== null && total > 0 ? Math.round(s.share * total) : null) }))
    .filter((s): s is typeof s & { amount: number } => s.amount !== null && s.amount > 0);
  const large = c.scale?.kind !== 'private';
  const questions: EngineQuestionT[] = [...(c.questions ?? [])];
  let specs: Array<{ id: string; name: string; revenue: number }> | null = null;
  if (disclosed.length > 0 && total > 0) {
    const sum = disclosed.reduce((s, x) => s + x.amount, 0);
    const scaleDown = sum > total * 1.02 ? total / sum : 1;
    specs = disclosed.map((s, i) => {
      const rev = Math.round(s.amount * scaleDown);
      const derived = s.revenue === null || scaleDown !== 1;
      upsertFact(c, {
        key: `segment.${i + 1}`,
        label: `Doanh thu mảng ${s.name}`,
        unit: 'dong',
        value: rev,
        prov:
          derived
            ? { ...inferredProv(scaleDown !== 1 ? `công bố ${fmtMoney(s.amount)}, quy về doanh thu hợp nhất theo tỷ lệ vì cộng các mảng lớn hơn tổng` : `tỷ trọng công bố ${fmtPct(s.share ?? 0, 0)} nhân doanh thu hợp nhất`, s.prov.cite), ...(s.prov.source ? { source: s.prov.source } : {}) }
            : s.prov,
      });
      return { id: `S${String(i + 1).padStart(2, '0')}`, name: s.name, revenue: rev };
    });
    const rest = total - specs.reduce((s, x) => s + x.revenue, 0);
    if (rest > total * 0.01) {
      upsertFact(c, {
        key: 'segment.other',
        label: 'Doanh thu các mảng còn lại',
        unit: 'dong',
        value: rest,
        prov: inferredProv('doanh thu hợp nhất trừ các mảng đã công bố', 'C5'),
      });
      specs.push({ id: `S${String(specs.length + 1).padStart(2, '0')}`, name: 'Các mảng còn lại', revenue: rest });
    }
    report.push({ elementId: 'C5', target: 'Bảng 1', text: `${disclosed.length} mảng kinh doanh có doanh thu công bố, mỗi mảng một dòng` });
  } else if (large && total > 0) {
    specs = [{ id: 'S01', name: 'Toàn công ty (hợp nhất)', revenue: total }];
    questions.push({
      id: 'q-segments',
      elementId: 'C5',
      question: `Doanh thu từng mảng của ${dossier.companyName} là bao nhiêu? Anh/chị có thể nói một khoảng cho mỗi mảng.`,
      why: 'Hồ sơ chưa có doanh thu theo mảng nên Bảng 1 chỉ có một dòng hợp nhất, em chưa chia số cho từng mảng.',
      acceptsRange: true,
    });
    report.push({ elementId: 'C5', target: 'Bảng 1', text: 'chưa có doanh thu theo mảng: một dòng hợp nhất và một câu hỏi, không chia số' });
  }
  if (specs) {
    const usage: Record<string, number> = {};
    const items = specs.map((s) => makeItem(s.id, s.name, s.revenue));
    for (const it of items) {
      usage[it.id] = Math.round(sector.capacity.usage * Math.min(1, it.base.netPrice / sector.unitPrice) * 10000) / 10000;
    }
    c.items = items as CompanyT['items'];
    c.capacity = { ...c.capacity, usagePerUnit: usage };
    c.market = { ...c.market, offer: [{ id: 'of1', name: items[0].name, itemIds: [items[0].id] }] };
    // Các nút theo kênh trỏ vào hai dòng hàng cũ: bỏ đi và đo tập trung theo khách lớn nhất.
    const channelGone = c.derived.some((d) => d.id.startsWith('channel.'));
    c.derived = c.derived.filter((d) => !d.id.startsWith('channel.') && d.id !== 'conc.topChannel');
    if (channelGone || c.thresholds.some((t) => t.nodeId === 'conc.topChannel')) {
      if (!c.derived.some((d) => d.id === 'conc.topClient')) {
        c.derived.push({ id: 'conc.topClient', label: `Một ${sector.customer} lớn nhất / tổng doanh thu`, unit: 'ratio', op: 'ratio', args: ['top_client_revenue', 'pl.revenue'] });
      }
      c.thresholds = c.thresholds.map((t) =>
        t.nodeId === 'conc.topChannel'
          ? { ...t, nodeId: 'conc.topClient', label: `Một ${sector.customer} lớn nhất / tổng doanh thu`, unmeasured: large }
          : t,
      ) as CompanyT['thresholds'];
    }
  }

  // Mùa vụ (B4).
  if (season) {
    c.items = c.items.map((it) => ({ ...it, seasonShare: season.shares }));
    upsertFact(c, {
      key: 'season',
      label: 'Mùa vụ: phần doanh thu của kỳ cao nhất',
      unit: 'ratio',
      value: Math.max(...season.shares),
      prov: provOf(season.item),
    });
    report.push({ elementId: 'B4', target: 'Bảng 4', text: `hình mùa vụ ${season.shares.length === 12 ? '12 tháng' : '4 quý'} từ hồ sơ` });
  }

  // Giả định từ A và B qua dòng ảnh hưởng.
  for (const rule of DRIVERS) {
    const hit = findDriver(dossier, rule);
    if (!hit) {
      continue;
    }
    const make = (): AssumptionT => newAssumption(rule.assumption, rule.unitLabel, 'ratio', -0.5, 0.5);
    const range = hit.amount.range;
    const prov = provOf(hit.item, hit.fig.period);
    const ok = setAssumption(
      c,
      rule.assumption,
      {
        value: hit.amount.value,
        ...(range ? { range, worse: rule.worse === 'high' ? 'high' : 'low' } : {}),
        prov,
        affects: rule.line,
      },
      make,
    );
    if (ok) {
      report.push({
        elementId: hit.item.elementId,
        target: rule.line,
        text: `${rule.unitLabel} ${range ? `${fmtPct(range.low, 1)} đến ${fmtPct(range.high, 1)}` : fmtPct(hit.amount.value, 1)} (${hit.fig.period})`,
      });
    }
  }

  // Tỷ trọng đi kèm tỷ giá và năng lượng: thiếu thì tỷ giá, năng lượng chưa chạm vào giá vốn và hỏi chủ.
  for (const [delta, share, label, re, line] of [
    ['fx_delta', 'fx_import_share', 'Tỷ trọng hàng nhập trong giá vốn', /ty trong.*(nhap|ngoai te)/, 'finance.fx'],
    ['energy_cost_delta', 'energy_cost_share', 'Tỷ trọng năng lượng trong giá vốn', /ty trong.*(nang luong|dien)/, 'cost.energy'],
  ] as const) {
    if (!c.assumptions.some((a) => a.id === delta)) {
      continue;
    }
    const hit = shareOf(dossier, re);
    const make = (): AssumptionT => newAssumption(share, label, 'ratio', 0, 1);
    if (hit) {
      setAssumption(c, share, { value: clamp(hit.amount.value, 0, 1), prov: provOf(hit.item), affects: line }, make);
    } else {
      setAssumption(c, share, { value: 0, prov: missingProv('hồ sơ chưa có tỷ trọng này nên tác động chưa tính vào giá vốn'), affects: line }, make);
      questions.push({
        id: `q-${share}`,
        question: `${label} của ${dossier.companyName} khoảng bao nhiêu phần trăm? Anh/chị có thể nói một khoảng.`,
        why: `Tác động của ${line === 'finance.fx' ? 'tỷ giá' : 'giá năng lượng'} chưa tính vào giá vốn khi chưa có tỷ trọng này.`,
        acceptsRange: true,
      });
    }
  }

  // Bảng 6: vay, tiền, lãi vay thực của công ty. Số công bố thắng số thị trường.
  if (lastYear) {
    if (lastYear.debt !== undefined) {
      setAssumption(c, 'debt_balance', { value: lastYear.debt, prov: lastYear.prov, affects: 'finance.interest' });
    }
    const liquid = liquidCash(lastYear);
    if (liquid !== undefined) {
      // Tiền gửi có kỳ hạn là tiền công ty có: đếm cùng tiền mặt, không để số tiền bị hiểu là nhỏ đi nhiều lần.
      setAssumption(c, 'opening_cash', { value: liquid, prov: lastYear.prov, note: `Số dư cuối năm ${lastYear.year} (31/12/${lastYear.year}), báo cáo tài chính C6` });
    }
    if (lastYear.interest !== undefined && lastYear.debt !== undefined && lastYear.debt > 0) {
      const implied = lastYear.interest / lastYear.debt;
      if (implied > 0 && implied <= 0.3) {
        const market = c.assumptions.find((a) => a.id === 'interest_rate');
        const marketProv = market?.prov;
        setAssumption(c, 'interest_rate', {
          value: Math.round(implied * 10000) / 10000,
          ...(market?.range ? { range: market.range, worse: 'high' as const } : {}),
          prov: { ...inferredProv(`chi phí lãi vay chia nợ vay năm ${lastYear.year}${marketProv?.status === 'sourced' ? `; lãi suất thị trường ở mục ${marketProv.cite ?? 'A3'}` : ''}`, 'C6'), ...(lastYear.prov.source ? { source: lastYear.prov.source } : {}) },
          affects: 'finance.interest',
        });
      }
    }
    if (lastYear.grossProfit !== undefined && lastYear.ebit !== undefined && lastYear.grossProfit >= lastYear.ebit) {
      // Chi phí vận hành cố định = lãi gộp trừ lãi trước lãi vay và thuế; phần ngoài lương và ngân sách được bù bằng điều chỉnh chi phí.
      const target = lastYear.grossProfit - lastYear.ebit;
      const staffOpex = c.staff.filter((d) => d.costBucket === 'opex').reduce((s, d) => s + d.headcountBase * d.monthlyCostPerHead * 12, 0);
      const rest = target - staffOpex;
      const shares = [0.45, 0.35, 0.2];
      c.budget = c.budget.map((b, i) => ({ ...b, amount: Math.max(1, Math.round(Math.max(rest, 0) * (shares[i] ?? 0))) }));
      const budgetSum = c.budget.reduce((s, b) => s + b.amount, 0);
      const adjust = Math.round(target - staffOpex - budgetSum);
      if (adjust !== 0) {
        setAssumption(c, 'opex_adjustment', {
          value: adjust,
          prov: { ...inferredProv(`khớp chi phí vận hành cố định ${fmtMoney(target)} (lãi gộp trừ lãi trước lãi vay và thuế năm ${lastYear.year}) với quỹ lương và ngân sách`, 'C6'), ...(lastYear.prov.source ? { source: lastYear.prov.source } : {}) },
        });
      }
      upsertFact(c, {
        key: 'fixed_cost',
        label: 'Chi phí vận hành cố định',
        unit: 'dong',
        value: target,
        prov: { ...inferredProv(`lãi gộp trừ lãi trước lãi vay và thuế năm ${lastYear.year}`, 'C6'), ...(lastYear.prov.source ? { source: lastYear.prov.source } : {}) },
      });
      report.push({ elementId: 'C6', target: 'Bảng 5', text: `chi phí vận hành cố định ${fmtMoney(target)}, tính từ lãi gộp trừ lãi trước lãi vay và thuế năm ${lastYear.year}` });
    }
  }

  // Tiền đầu kỳ: số dư E1 mới hơn cuối năm của C6 thì lấy số mới, ghi rõ ngày.
  const now = liquidNow(dossier);
  if (now && (!lastYear || now.time > Date.UTC(lastYear.year, 11, 31))) {
    setAssumption(
      c,
      'opening_cash',
      { value: now.value, prov: provOf(now.item, `số dư ${now.text}`), note: `Số dư ${now.date}: ${now.text.replace(/ tại .*$/, '')} (${now.item.elementId})` },
      () => newAssumption('opening_cash', 'Tiền mặt đầu năm', 'dong', 0, Math.max(now.value * 4, 1)),
    );
    report.push({ elementId: now.item.elementId, target: 'Bảng 6', text: `tiền đầu kỳ ${fmtMoney(now.value)} tại ${now.date} (${now.text.replace(/ tại .*$/, '')}), mới hơn cuối năm C6` });
  }

  // Khách hàng lớn nhất (nếu công bố) thì đo được ngưỡng tập trung.
  const topFound = latest(figuresOf(dossier, ['C10', 'C9', 'C8', 'C11', 'C4', 'C5', 'C2'], /khach hang lon nhat|khach lon nhat/));
  const topRatio = topFound ? asRatio(topFound.fig) : null;
  if (topFound && topRatio && total > 0) {
    setAssumption(c, 'top_client_revenue', { value: Math.round(topRatio.value * total), prov: provOf(topFound.item) });
    c.thresholds = c.thresholds.map((t) => (t.nodeId === 'conc.topClient' ? { ...t, unmeasured: false } : t)) as CompanyT['thresholds'];
    report.push({ elementId: topFound.item.elementId, target: 'Bảng 7', text: `khách lớn nhất ${fmtPct(topRatio.value, 1)} doanh thu` });
  }

  // Bảng 3: công suất theo mức sử dụng công bố (C7).
  const util = latest(figuresOf(dossier, ['C7'], /su dung cong suat|hieu suat|cong suat/));
  const utilAmount = util ? asRatio(util.fig) : null;
  if (util && utilAmount && utilAmount.value > 0 && utilAmount.value <= 1) {
    const growth = c.assumptions.find((a) => a.id === 'existing_growth_delta')?.value ?? 0;
    const peakBase = peakUse(c, 1);
    const ceiling = Math.max(10, Math.round(peakBase / utilAmount.value));
    c.capacity = { ...c.capacity, ceilingPerPeriod: ceiling, expandOptions: c.capacity.expandOptions.map((o) => ({ ...o, addCeiling: Math.max(1, Math.round(ceiling * 0.2)) })) };
    upsertFact(c, {
      key: 'capacity_use',
      label: 'Mức sử dụng công suất',
      unit: 'ratio',
      value: utilAmount.value,
      ...(utilAmount.range ? { range: utilAmount.range } : {}),
      prov: provOf(util.item, util.fig.period),
    });
    report.push({
      elementId: 'C7',
      target: 'Bảng 3',
      text: `trần công suất đặt để tháng cao điểm năm gốc dùng ${fmtPct(utilAmount.value, 0)}${growth ? `, tăng trưởng ${fmtPct(growth, 1)} thử vào trần đó` : ''}`,
    });
  } else {
    questions.push({
      id: 'q-capacity',
      elementId: 'C7',
      question: 'Công suất hiện đang dùng khoảng bao nhiêu phần trăm?',
      why: 'Chưa có mức sử dụng công suất thật nên trần ở Bảng 3 là số làm việc của nhóm ngành.',
      acceptsRange: true,
    });
  }

  // Bảng 2: kế hoạch công ty đã công bố (C12).
  const planRev = latest(figuresOf(dossier, ['C12'], /ke hoach.*doanh thu|doanh thu.*ke hoach|muc tieu doanh thu/));
  const planNet = latest(figuresOf(dossier, ['C12'], /ke hoach.*loi nhuan|loi nhuan.*ke hoach|muc tieu loi nhuan/));
  const planItem = map.get('C12');
  if (usable(planItem) && (planRev || planNet)) {
    const year = yearOf((planRev ?? (planNet as NonNullable<typeof planNet>)).fig.period);
    const rev = planRev ? asMoney(planRev.fig) : null;
    const net = planNet ? asMoney(planNet.fig) : null;
    if (year !== null) {
      c.published = {
        year,
        label: planItem.summary,
        ...(rev ? { revenue: Math.round(rev.value) } : {}),
        ...(net ? { net: Math.round(net.value) } : {}),
        prov: provOf(planItem),
      };
      report.push({ elementId: 'C12', target: 'Bảng 2', text: `kế hoạch công bố năm ${year}${rev ? `: doanh thu ${fmtMoney(Math.round(rev.value))}` : ''}, đặt cạnh kế hoạch của bộ máy` });
    }
  }

  // Bảng 3: biên kịch bản từ khoảng tăng trưởng ngành (B3, rồi B7). Kịch bản chỉ ghi đè khi không có khoảng.
  const grow = c.assumptions.find((a) => a.id === 'existing_growth_delta');
  if (grow?.range) {
    c.scenarios = c.scenarios.map((s) => {
      const { existing_growth_delta: _drop, ...rest } = s.overrides as Record<string, number>;
      return { ...s, overrides: rest };
    });
    report.push({ elementId: 'B3', target: 'Bảng 3', text: `kịch bản thận trọng và bứt phá lấy hai đầu khoảng ${fmtPct(grow.range.low, 1)} và ${fmtPct(grow.range.high, 1)}` });
  }

  // Câu hỏi còn mở của hồ sơ.
  dossier.openQuestions.forEach((q, i) => {
    const { explain, example, computes } = q;
    questions.push({
      id: `q-${q.elementId}-${i + 1}`,
      elementId: q.elementId,
      question: q.question,
      why: q.why,
      ...(explain ? { explain } : {}),
      ...(example ? { example } : {}),
      ...(computes ? { computes } : {}),
      acceptsRange: q.acceptsRange,
    });
  });
  c.questions = questions;

  // Ràng buộc cứng (E) và khẩu vị (D).
  const caps = capsOf(dossier, report);
  if (caps) {
    c.caps = caps;
  }
  const withPosture = applyPosture(c, ownerPostureOf(dossier, opts.owner));
  report.push({ elementId: 'D', target: 'Bảng 7', text: `${withPosture.posture?.items.length ?? 0} mức khẩu vị rủi ro, ${withPosture.posture?.items.filter((i) => i.suggested).length ?? 0} mức là gợi ý` });

  return { company: Company.parse(withPosture), report };
}
