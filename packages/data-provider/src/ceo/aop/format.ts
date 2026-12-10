export type MoneyUnit = 'auto' | 'ty' | 'trieu' | 'dong';

export interface MoneyOptions {
  unit?: MoneyUnit;
  digits?: number;
  /** Thêm dấu + cho số dương (dùng cho chênh lệch). */
  signed?: boolean;
  /** Từ 1.000 tỷ trở lên viết "138,9 nghìn tỷ" thay cho "138.855 tỷ". */
  compact?: boolean;
}

const groupThousands = (intPart: string): string => intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Số kiểu Việt Nam: phẩy thập phân, chấm ngăn nghìn, dấu trừ ASCII. */
export function fmtNumber(n: number, digits = 0, signed = false): string {
  if (!Number.isFinite(n)) {
    return '0';
  }
  const fixed = Math.abs(n).toFixed(digits);
  const [intPart, frac] = fixed.split('.');
  const body = groupThousands(intPart) + (frac ? ',' + frac : '');
  const isZero = Number(fixed) === 0;
  if (n < 0 && !isZero) {
    return '-' + body;
  }
  return signed && !isZero ? '+' + body : body;
}

/** Từ 1.000 tỷ trở lên số đã đủ dài: bỏ phần thập phân để đọc "138.855 tỷ" chứ không phải "138.855,0 tỷ". */
const BIG_TY = 1000;

type ConcreteUnit = Exclude<MoneyUnit, 'auto'>;

function pickUnit(abs: number, unit: MoneyUnit | undefined): ConcreteUnit {
  if (unit && unit !== 'auto') {
    return unit;
  }
  return abs >= 1e9 ? 'ty' : abs >= 1e6 ? 'trieu' : 'dong';
}

/** Một hàm tiền duy nhất: lõi là đồng nguyên, hiển thị tỷ khi từ 10^9 (F19). */
export function fmtMoney(dong: number, opts: MoneyOptions = {}): string {
  const abs = Math.abs(dong);
  let unit = pickUnit(abs, opts.unit);
  const digitsFor = (u: ConcreteUnit): number =>
    opts.digits ?? (u === 'ty' ? (abs >= BIG_TY * 1e9 ? 0 : 1) : u === 'trieu' ? 1 : 0);
  // Số khác 0 không bao giờ hiện thành "0,0 tỷ": hạ xuống đơn vị nhỏ hơn cho đến khi còn thấy số.
  const shown = (u: ConcreteUnit): number => abs / (u === 'ty' ? 1e9 : u === 'trieu' ? 1e6 : 1);
  while (abs > 0 && Number(shown(unit).toFixed(digitsFor(unit))) === 0 && unit !== 'dong') {
    unit = unit === 'ty' ? 'trieu' : 'dong';
  }
  if (opts.compact && unit === 'ty' && abs >= BIG_TY * 1e9) {
    return fmtNumber(dong / 1e12, opts.digits ?? 1, opts.signed) + ' nghìn tỷ';
  }
  if (unit === 'ty') {
    return fmtNumber(dong / 1e9, digitsFor('ty'), opts.signed) + ' tỷ';
  }
  if (unit === 'trieu') {
    return fmtNumber(dong / 1e6, digitsFor('trieu'), opts.signed) + ' triệu';
  }
  return fmtNumber(dong, opts.digits ?? 0, opts.signed) + ' đồng';
}

/** Số bỏ phần thập phân thừa: "8" chứ không phải "8,0"; "8,5" giữ nguyên. */
function fmtTrim(n: number, digits: number): string {
  const full = fmtNumber(n, digits);
  return full.includes(',') ? full.replace(/,?0+$/, '') : full;
}

/**
 * Khoảng tiền, cùng một đơn vị cho cả hai đầu: "8-12 tỷ". Anh/chị nêu khoảng thì chỗ nào cũng hiện khoảng,
 * không bao giờ thu thành một số.
 */
export function fmtMoneyRange(low: number, high: number, opts: MoneyOptions = {}): string {
  const lo = Math.min(low, high);
  const hi = Math.max(low, high);
  if (lo === hi) {
    return fmtMoney(lo, opts);
  }
  const unit = pickUnit(Math.max(Math.abs(lo), Math.abs(hi)), opts.unit);
  const div = unit === 'ty' ? 1e9 : unit === 'trieu' ? 1e6 : 1;
  const name = unit === 'ty' ? 'tỷ' : unit === 'trieu' ? 'triệu' : 'đồng';
  const digits = opts.digits ?? (unit === 'ty' && hi >= BIG_TY * 1e9 ? 0 : unit === 'dong' ? 0 : 1);
  return `${fmtTrim(lo / div, digits)}-${fmtTrim(hi / div, digits)} ${name}`;
}

/** Khoảng số không có đơn vị tiền: "8-12 người". */
export function fmtCountRange(low: number, high: number, unitName = ''): string {
  const body = low === high ? fmtNumber(low) : `${fmtNumber(Math.min(low, high))}-${fmtNumber(Math.max(low, high))}`;
  return unitName ? `${body} ${unitName}` : body;
}

export function fmtMonths(months: number, digits = 1): string {
  return fmtNumber(months, digits) + ' tháng';
}

/**
 * Số tháng tiền đủ chi, khi là một số tháng thật. Số dư âm không phải là số tháng nên không in
 * "-0,2 tháng": nói thẳng là đã hết tiền.
 */
export function fmtRunway(months: number, digits = 1): string {
  return months < 0 ? 'Hết tiền' : fmtMonths(months, digits);
}

/** Cụm từ về thời gian tiền đủ chi và tiền cuối năm, viết thường, không dấu chấm cuối. */
export function describeCashRunway(
  runwayMonths: number,
  firstShortMonth: number,
  endCash: number,
  lowestWord = 'đủ chi thấp nhất',
): string {
  const end = endCash < 0 ? `cuối năm thiếu ${fmtMoney(-endCash)}` : `cuối năm còn ${fmtMoney(endCash)}`;
  if (runwayMonths >= 0) {
    return `tiền ${lowestWord} ${fmtMonths(runwayMonths)}, ${end}`;
  }
  return `${describeCashShort(firstShortMonth)}, ${end}`;
}

/** Tiền xuống dưới 0 từ tháng nào, viết thường, không dấu chấm cuối. */
export function describeCashShort(firstShortMonth: number): string {
  return firstShortMonth <= 1
    ? 'kế hoạch đã thiếu tiền ngay từ tháng 1'
    : `tiền hết ở tháng ${firstShortMonth}`;
}

/** Tỷ lệ 0 đến 1 hiển thị phần trăm. */
export function fmtPct(ratio: number, digits = 1, signed = false): string {
  return fmtNumber(ratio * 100, digits, signed) + '%';
}

/** Viết hoa chữ cái đầu câu tiếng Việt. */
export function capFirst(text: string): string {
  if (!text) {
    return text;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Chuyển ngày ISO (YYYY-MM-DD hoặc chuỗi ISO đầy đủ) sang DD/MM/YYYY cho chủ doanh nghiệp dễ đọc. */
export function fmtDateVN(raw: string | undefined | null): string {
  if (!raw) {
    return 'Chưa có hạn hợp lệ';
  }
  const trimmed = raw.trim();
  const validDirect = parseValidDateVN(trimmed);
  if (validDirect) {
    return validDirect;
  }
  const isoTimestamp = /^(\d{4}-\d{2}-\d{2})T/.exec(trimmed);
  if (isoTimestamp) {
    const validIso = parseValidDateVN(isoTimestamp[1]);
    if (validIso) {
      return validIso;
    }
  }
  return 'Chưa có hạn hợp lệ';
}

/** Kiểm tra chuỗi ngày DD/MM/YYYY hợp lệ có đủ 4 chữ số năm. */
export function parseValidDateVN(raw: string | undefined | null): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  let dd = 0;
  let mm = 0;
  let yyyy = 0;
  const vnMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (vnMatch) {
    dd = Number(vnMatch[1]);
    mm = Number(vnMatch[2]);
    yyyy = Number(vnMatch[3]);
  } else if (isoMatch) {
    yyyy = Number(isoMatch[1]);
    mm = Number(isoMatch[2]);
    dd = Number(isoMatch[3]);
  } else {
    return null;
  }
  if (yyyy < 1990 || yyyy > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yyyy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) {
    return null;
  }
  return `${String(dd).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${yyyy}`;
}

export type ValueUnit = 'dong' | 'ratio' | 'month' | 'day' | 'flag' | 'count' | 'unit' | string;

/** Định dạng theo đơn vị của nút. */
export function fmtByUnit(value: number, unit: ValueUnit, signed = false): string {
  switch (unit) {
    case 'dong':
    case 'đồng':
      return fmtMoney(value, { signed });
    case 'ratio':
    case '%':
      return fmtPct(value, 1, signed);
    case 'month':
    case 'months':
    case 'tháng':
      return (signed && value > 0 ? '+' : '') + fmtMonths(value);
    case 'day':
    case 'ngày':
      return fmtNumber(value, 0, signed) + ' ngày';
    case 'flag':
      return value ? 'có' : 'không';
    case 'x':
      return fmtNumber(value, 2, signed) + 'x';
    default:
      return fmtNumber(value, Number.isInteger(value) ? 0 : 2, signed);
  }
}
