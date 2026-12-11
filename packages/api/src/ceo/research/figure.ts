import { aop, foldVietnamese } from 'librechat-data-provider';
import { periodRank } from './period';

type Fig = aop.DossierFigure;
type Span = aop.FigureSpan;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/**
 * Hình dạng của một con số, theo nhân tố chung: tỷ lệ giữ cách tính và kỳ, phần trăm của một cái gì thì nói là của cái gì,
 * và số giữ đủ chữ số nguồn in. Không có tên công ty hay trang nào ở đây.
 */

/** Nhãn nói về mức tăng, giảm hay lạm phát: một tỷ lệ phải có gốc so sánh. */
const GROWTH = /\b(tang|giam|tang truong|bien dong|lam phat|thay doi|cpi|chenh lech)\b/;
/** Mỗi cách tính, theo thứ tự thử: "so với cùng kỳ" đứng trước vì số cộng dồn cũng có thể so với cùng kỳ. */
const SPANS: readonly (readonly [Span, RegExp])[] = [
  ['yoy', /\bso voi cung ky\b|\bcung ky nam (ngoai|truoc)\b|\byoy\b/],
  ['ytd', /\b(cong don|luy ke|tu dau nam|so voi (cuoi|dau) nam)\b|\bdau nam (den|toi)\b/],
  ['year', /\b(ca nam|trong nam|binh quan nam|nam \d{4})\b/],
  ['point', /\b(tai ngay|den ngay|den het|hien hanh|dang ap dung|dang ap|cuoi thang|cuoi quy|cuoi ky|thoi diem)\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b/],
];
const DAY = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;

/** Cách tính một tỷ lệ nói ra trong nhãn; không nói thì undefined. */
export function spanOf(label: string): Span | undefined {
  const text = fold(label);
  return SPANS.find(([, test]) => test.test(text))?.[0];
}

const pad = (n: string): string => n.padStart(2, '0');

export interface Checked {
  figures: Fig[];
  /** Số bị bỏ vì thiếu cách tính (tỷ lệ) hay thiếu "của cái gì" (phần trăm chia theo nhóm). */
  dropped: Fig[];
}

/**
 * Tỷ lệ giữ cách tính và kỳ. Mức tăng hay giảm mà không nói so với gì (so cùng kỳ, từ đầu năm, cả năm, tại một ngày) thì bỏ,
 * vì một con số của cách tính này không dùng được cho cách tính khác. Nhãn có ngày cụ thể thì kỳ giữ đến ngày đó ("20/11/2026"), không thu về tháng.
 */
export function checkRates(figures: readonly Fig[]): Checked {
  const kept: Fig[] = [];
  const dropped: Fig[] = [];
  for (const f of figures) {
    if (f.unit.trim() !== '%') {
      kept.push(f);
      continue;
    }
    const label = fold(f.label);
    const span = f.span ?? spanOf(f.label);
    if (GROWTH.test(label) && !span) {
      dropped.push(f);
      continue;
    }
    const day = DAY.exec(f.label);
    const dated = day ? `${pad(day[1])}/${pad(day[2])}/${day[3]}` : undefined;
    // Ngày trong nhãn mới hơn hay cùng tháng với kỳ model ghi thì kỳ giữ đến ngày: "11/2026" và "đến 20/11/2026" không phải một số đo.
    const period = dated && periodRank(dated) >= periodRank(f.period) ? dated : f.period;
    kept.push({ ...f, ...(span ? { span } : {}), ...(period !== f.period ? { period } : {}) });
  }
  return { figures: kept, dropped };
}

/** Nhãn nói về một phần: tỷ trọng, cơ cấu, chiếm, thị phần. */
const SHARE = /\b(ty trong|co cau|chiem|thi phan|phan tram cua)\b/;
/** Nhãn nói về một nhóm địa lý hay kênh: số phần trăm của nhóm đó cũng là một phần. */
const GROUP = /^(mien|vung|khu vuc|kenh)\b(\s+\S+){0,3}$/;
const NOT_SHARE = /\b(lai suat|luong|tang|giam|lam phat|cpi|bien|ty gia|thue)\b/;
/** Danh từ cho biết phần của cái gì. */
const BASE = /\b(doanh thu|loi nhuan|san luong|cua hang|diem ban|nhan vien|lao dong|khach hang|don hang|von|gia tri|thi truong|nhap khau|xuat khau|dan so|tai san|tong)\b/;

/** Số phần trăm là một phần của cái gì và ở kỳ nào: nhãn hay `of` nêu được thì giữ, không thì bỏ (một "Miền Bắc 38%" trần không nói gì). */
export function checkShares(figures: readonly Fig[]): Checked {
  const kept: Fig[] = [];
  const dropped: Fig[] = [];
  for (const f of figures) {
    const label = fold(f.label);
    const share = f.unit.trim() === '%' && !NOT_SHARE.test(label) && (SHARE.test(label) || GROUP.test(label.trim()));
    if (!share) {
      kept.push(f);
      continue;
    }
    const base = f.of ? fold(f.of) : label;
    if (!BASE.test(base) || !f.period.trim()) dropped.push(f);
    else kept.push(f);
  }
  return { figures: kept, dropped };
}

const APPROX = /\b(gan|khoang|hon|uoc|xap xi|tren|duoi|vao khoang)\b/;
const decimalsOf = (n: number): number => {
  const text = String(n);
  const at = text.indexOf('.');
  return at < 0 ? 0 : text.length - at - 1;
};
const numberOf = (raw: string): number | undefined => {
  const grouped = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw);
  const n = Number((grouped ? raw.replace(/\./g, '') : raw).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

/** Số nguồn viết (`shown`) có đủ chữ số hơn `value`: lấy số đủ chữ số, vì `value` đã bị làm tròn ("83,55%" mà value 84). */
function fullDigits(f: Fig): Fig {
  if (!f.shown || f.value === undefined) return f;
  const have = decimalsOf(f.value);
  for (const m of f.shown.matchAll(/\d[\d.,]*\d|\d/g)) {
    const n = numberOf(m[0]);
    if (n === undefined) continue;
    for (const scale of [1, 1e3, 1e6, 1e9]) {
      const c = Number((n / scale).toPrecision(12));
      if (decimalsOf(c) > have && Math.abs(c - (f.value as number)) <= 0.5 * 10 ** -have + 1e-9) return { ...f, value: c };
    }
  }
  return f;
}

/** Cùng một thước đo: nhãn bỏ các chữ "gần, khoảng, hơn", cùng đơn vị và kỳ. */
const stem = (f: Fig): string => `${fold(f.label).replace(/\(\s*(gan|khoang|hon|uoc|xap xi)\s*\)/g, '').replace(/\b(gan|khoang|hon|uoc|xap xi)\b/g, '').replace(/\s+/g, ' ').trim()}|${f.unit.toLowerCase()}|${f.period}`;
const approximate = (f: Fig): boolean => APPROX.test(fold(f.shown ?? '')) || /\(\s*(gan|khoang|hon|uoc|xap xi)\s*\)/.test(fold(f.label));

/**
 * Giữ độ chính xác nguồn in: số có `shown` đủ chữ số hơn `value` thì lấy số đủ chữ số, và một số "gần 84%" không đứng cạnh số in đủ
 * của cùng thước đo ("83,55%"): giữ số in đủ, bỏ số làm tròn. Không bao giờ tự làm tròn một số nguồn in; làm tròn chỉ khi hiển thị.
 */
export function keepPrecision(figures: readonly Fig[]): Fig[] {
  const full = figures.map(fullDigits);
  return full.filter((f) => !(approximate(f) && full.some((g) => g !== f && !approximate(g) && stem(g) === stem(f))));
}

const labels = (dropped: readonly Fig[]): string => dropped.map((f) => f.label).slice(0, 3).join('; ');
export const RATE_NOTE = (dropped: readonly Fig[]): string =>
  `Đã bỏ tỷ lệ chưa nói so với gì hay tính từ lúc nào (${labels(dropped)}): một tỷ lệ phải ghi rõ so với cùng kỳ, từ đầu năm đến ngày nào, cả năm hay tại một ngày.`;
export const SHARE_NOTE = (dropped: readonly Fig[]): string =>
  `Đã bỏ số phần trăm chưa nói là phần của cái gì (${labels(dropped)}): một tỷ trọng phải ghi là phần của doanh thu, số cửa hàng hay tổng nào, và của kỳ nào.`;

const BARE = /^\s*\d[\d.,]*\s*%\s*$/;
const YEAR_OF = /\b(20[0-4]\d|199\d)\b/;

/**
 * Một phân khúc ghi phần trăm trần ("69,6%") cạnh số doanh thu có năm ("1.200 tỷ đồng năm 2025"): phần trăm ấy là phần của doanh thu năm đó,
 * nên viết ra "69,6% doanh thu năm 2025". Không có doanh thu hay không thấy năm thì để nguyên, vì khi đó không biết là phần của cái gì.
 */
export function completeShares(entries: readonly aop.DossierEntry[]): aop.DossierEntry[] {
  return entries.map((e) => {
    if (e.kind !== 'segment' || !e.share || !BARE.test(e.share)) return e;
    const year = YEAR_OF.exec(e.revenue ?? '')?.[1];
    return year ? { ...e, share: `${e.share.trim()} doanh thu năm ${year}` } : e;
  });
}
