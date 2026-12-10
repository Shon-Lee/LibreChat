import { aop, foldVietnamese } from 'librechat-data-provider';
import { numbersOn } from './sources';

type Fig = aop.DossierFigure;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Số đồng trong một đơn vị tiền: tỷ đồng, triệu đồng, nghìn đồng, đồng. */
const DONG: Readonly<Record<string, number>> = { 'tỷ đồng': 1e9, 'triệu đồng': 1e6, 'nghìn đồng': 1e3, đồng: 1 };

/** Đơn vị tiền không kèm "/tháng", "/người"...: 'triệu đồng/tháng' thành 'triệu đồng'; đơn vị không phải tiền thì undefined. */
export function moneyBase(unit: string): string | undefined {
  const base = unit.split('/')[0].trim().toLowerCase();
  return base in DONG ? base : undefined;
}

/** Một số tiền đổi ra tỷ đồng, đọc theo đơn vị nó ghi ('triệu đồng/tháng' cũng được); không phải tiền thì undefined. */
export function toBillions(figure: Pick<Fig, 'value' | 'unit'>): number | undefined {
  const base = moneyBase(figure.unit);
  return base && figure.value !== undefined ? (figure.value * DONG[base]) / 1e9 : undefined;
}

/** Nhãn nói về tiền của một người hay một món: lương, thu nhập bình quân, giá vàng, giá bán lẻ. Tổng quỹ lương hay thu nhập khác của công ty thì không. */
const PERSON = /\b(luong|tien luong|tien cong|gia vang|gia ban le|don gia|gia ban)\b|\bthu nhap\b.*\b(binh quan|lao dong|nguoi|ho gia dinh)\b|\b(binh quan|lao dong|nguoi|ho gia dinh)\b.*\bthu nhap\b/;
const COMPANY_WIDE = /\b(quy luong|tong luong|tong thu nhap|chi phi luong|thu nhap khac|thu nhap tai chinh|hop nhat)\b/;
/** Nhãn nói về một đơn vị kinh doanh: mỗi cửa hàng, mỗi ghế, mỗi phòng; số này có thể lên hàng tỷ. */
const UNIT = /\b(moi|mot|tren moi|binh quan moi|\/)\s*(cua hang|diem ban|ghe|giuong|phong|xe|may|cho)\b/;

export type AmountKind = 'person' | 'unit';

export function amountKind(label: string): AmountKind | undefined {
  const f = fold(label);
  if (COMPANY_WIDE.test(f)) return undefined;
  if (PERSON.test(f)) return 'person';
  return UNIT.test(f) ? 'unit' : undefined;
}

/** Từ "/tháng", "/người", "/chỉ", "/kg" lấy từ nhãn, nếu nhãn nói; một đơn vị chỉ mang một hậu tố. */
function suffixOf(label: string): string {
  const f = fold(label);
  if (/\bchi\b/.test(f) && /\bvang\b/.test(f)) return '/chỉ';
  if (/\bkg\b|\bki lo\b/.test(f)) return '/kg';
  if (/\blit\b/.test(f)) return '/lít';
  if (/\bcua hang\b/.test(f) && UNIT.test(f)) return '/cửa hàng';
  if (/\bghe\b/.test(f) && UNIT.test(f)) return '/ghế';
  if (/\bthang\b/.test(f)) return '/tháng';
  if (/\b(nguoi|lao dong|ho gia dinh|binh quan)\b/.test(f)) return '/người';
  return '';
}

/** Một khoản theo người lớn đến cỡ của cả công ty: tháng từ 100 triệu, năm từ 1 tỷ. */
const personCeiling = (label: string): number => (/\bnam\b/.test(fold(label)) && !/\bthang\b/.test(fold(label)) ? 1e9 : 1e8);
const UNIT_CEILING = 1e8;

const round = (v: number): number => Number(v.toPrecision(10));

const STATED = /(\d[\d.,]*\d|\d)\s*(triệu đồng|triệu|nghìn đồng|nghìn|đồng)\b/gi;

/** Đơn vị mà lời tóm tắt ghi cho đúng con số này ("5,31 triệu đồng"); không có thì undefined. */
function statedUnit(value: number, summary: string): string | undefined {
  const decimals = (String(value).split('.')[1] ?? '').length;
  const half = 0.5 * 10 ** -decimals;
  for (const m of summary.matchAll(STATED)) {
    if (!numbersOn(m[1]).some((n) => Math.abs(n - value) <= half + 1e-9)) continue;
    const word = m[2].toLowerCase();
    return word.startsWith('triệu') ? 'triệu đồng' : word.startsWith('nghìn') ? 'nghìn đồng' : 'đồng';
  }
  return undefined;
}

export interface UnitVerdict {
  figures: Fig[];
  /** Số đổi sang đơn vị tự nhiên, hay đơn vị lấy lại từ chữ nguồn. */
  converted: Fig[];
  /** Số theo người hay theo món mà đơn vị ghi lên cỡ của cả công ty và chữ nguồn không nói đơn vị: bỏ. */
  dropped: Fig[];
}

/**
 * Số tiền theo người hay theo món giữ đơn vị tự nhiên của nó ("triệu đồng/tháng", "đồng/chỉ"), không ép về tỷ đồng;
 * chỉ tổng của công ty, ngành, nền kinh tế mới là tỷ đồng. Số theo người mà cỡ bằng một công ty (lương tháng từ 0,1 tỷ) là đơn vị sai:
 * lấy lại đơn vị từ chữ nguồn trong `summary` nếu chữ đó ghi đúng con số này, không thì bỏ số.
 */
export function checkUnits(figures: readonly Fig[], summary: string): UnitVerdict {
  const out: Fig[] = [];
  const converted: Fig[] = [];
  const dropped: Fig[] = [];
  for (const fig of figures) {
    const kind = amountKind(fig.label);
    const base = moneyBase(fig.unit);
    if (!kind || !base || (fig.value === undefined && fig.low === undefined)) {
      out.push(fig);
      continue;
    }
    const scale = DONG[base];
    const suffix = fig.unit.includes('/') ? fig.unit.slice(fig.unit.indexOf('/')) : suffixOf(fig.label);
    const peak = Math.abs(fig.value ?? fig.high ?? fig.low ?? 0) * scale;
    const ceiling = kind === 'person' ? personCeiling(fig.label) : UNIT_CEILING;
    if (peak >= ceiling) {
      // Một món có thể lên hàng tỷ (chi phí một cửa hàng); một người thì không.
      if (kind === 'unit') {
        out.push(fig);
        continue;
      }
      const stated = fig.value !== undefined ? statedUnit(fig.value, summary) : undefined;
      if (!stated) {
        dropped.push(fig);
        continue;
      }
      const fixed = { ...fig, unit: `${stated}${suffix}` };
      converted.push(fixed);
      out.push(fixed);
      continue;
    }
    // Cả khoảng thấp-cao đi cùng đơn vị với số chính; đơn vị chọn theo số lớn nhất.
    const dong = peak >= 1e6 ? 1e6 : 1;
    const to = (v: number): number => round((v * scale) / dong);
    const fixed: Fig = {
      ...fig,
      unit: `${dong === 1e6 ? 'triệu đồng' : 'đồng'}${suffix}`,
      ...(fig.value !== undefined ? { value: to(fig.value) } : {}),
      ...(fig.low !== undefined ? { low: to(fig.low) } : {}),
      ...(fig.high !== undefined ? { high: to(fig.high) } : {}),
    };
    if (fixed.unit !== fig.unit || fixed.value !== fig.value) converted.push(fixed);
    out.push(fixed);
  }
  return { figures: out, converted, dropped };
}

/** Câu ghi vào dòng khi một số theo người bị bỏ vì đơn vị. */
export const UNIT_NOTE = (dropped: readonly Fig[]): string =>
  `Đã bỏ ${dropped.map((f) => `"${f.label}"`).join(', ')}: số theo người hay theo món mà đơn vị ghi lên cỡ của cả công ty, và nguồn không ghi đơn vị nào khớp.`;
