import type { FactEntry, FactKey, IntakeCompanyProfile } from './intake';
import type { CompanyResult } from './graph';
import type { CompanyT } from './schema';
import { detectIndustryFromText, parseMoneyBillions, parseVietnameseNumber } from './intake';
import { capFirst, describeCashShort, fmtMoney, fmtMonths, fmtNumber, fmtPct } from './format';
import { DEFAULT_COMPANY_NAME, extractCompanyName } from './chatName';
import { itemKey } from './core';
import { spokenToDigits } from './spoken';
import { isSiteCount, readSiteCounts, withSites } from './sites';

/** Nhãn nguồn của mọi số do anh/chị gõ đính chính trong lúc trò chuyện. */
export const CORRECTION_SOURCE = 'Anh/chị sửa';

export interface CorrectionState {
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
}

export type CorrectionField =
  | 'staff'
  | 'revenue'
  | 'industry'
  | 'channels'
  | 'customers'
  | 'location'
  | 'name'
  | 'cash'
  | 'wc'
  | 'fixedCost';

export interface CorrectionChange {
  field: CorrectionField;
  label: string;
  before: string;
  after: string;
}

export interface CorrectionResult extends CorrectionState {
  changes: CorrectionChange[];
  /** Một câu nói rõ đã đổi gì; rỗng khi không nhận ra điều gì để đổi. */
  reply: string;
}

export interface CorrectionOptions {
  /**
   * Bước tóm tắt ban đầu: mọi câu gõ vào đều là lời tả công ty, nên một câu tả hoạt động được hiểu là
   * ngành, kênh bán, nhóm khách và vùng. Ở các bước khác chỉ nhận lời sửa có từ khóa rõ ràng.
   */
  whole?: boolean;
}

const NUM = String.raw`\d+(?:[.,]\d+)*`;
const DASH = `(?:-|${String.fromCharCode(0x2013)}|${String.fromCharCode(0x2014)}|đến|tới)`;
const MONEY = String.raw`(${NUM})(?:\s*${DASH}\s*(${NUM}))?\s*(tỷ|tỉ|triệu|trieu|tr|nghìn|ngàn)(?![\p{L}])`;
const GAP = (max: number): string => String.raw`[^\d;.!?\n]{0,${max}}?`;
const VERBS = String.raw`(?:phân phối|bán sỉ|bán buôn|bán lẻ|bán|sản xuất|gia công|cung cấp|kinh doanh|nhập khẩu|thiết kế|xây dựng|trồng|chế biến|thu mua)`;
const CUE_PREFIX = /^\s*(?:sửa lại|đính chính|thực ra|thật ra|nói lại|chính xác(?: là)?|à không|không phải)\s*[:,\-]?\s*/iu;

const roundSmall = (n: number): number => Math.round(n * 1e6) / 1e6;
const vnNum = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',');

/** Tiền tính theo tỷ đồng: dưới nửa tỷ đọc theo triệu cho chủ công ty nhỏ. */
export function fmtBillions(b: number): string {
  return Math.abs(b) < 0.5 ? `${vnNum(b * 1000)} triệu` : `${vnNum(b)} tỷ`;
}

function moneyFrom(m: RegExpExecArray, at: number): number | null {
  const unit = m[at + 2];
  const lo = parseMoneyBillions(`${m[at]} ${unit}`);
  if (lo === null) {
    return null;
  }
  if (!m[at + 1]) {
    return lo;
  }
  const hi = parseMoneyBillions(`${m[at + 1]} ${unit}`);
  return hi !== null && hi >= lo ? roundSmall((lo + hi) / 2) : lo;
}

const PLACES: Array<[string, string]> = [
  ['TP HCM', String.raw`tp\.?\s*hcm|tphcm|tp\.?\s*hồ chí minh|thành phố hồ chí minh|hồ chí minh|tp\.?\s*sài gòn|sài gòn|hcm`],
  ['Hà Nội', 'hà nội'],
  ['Đà Nẵng', 'đà nẵng'],
  ['Hải Phòng', 'hải phòng'],
  ['Cần Thơ', 'cần thơ'],
  ...[
    'An Giang',
    'Bà Rịa Vũng Tàu',
    'Vũng Tàu',
    'Bắc Giang',
    'Bắc Kạn',
    'Bạc Liêu',
    'Bắc Ninh',
    'Bến Tre',
    'Bình Định',
    'Bình Dương',
    'Bình Phước',
    'Bình Thuận',
    'Cà Mau',
    'Cao Bằng',
    'Đắk Lắk',
    'Đắk Nông',
    'Điện Biên',
    'Đồng Nai',
    'Đồng Tháp',
    'Gia Lai',
    'Hà Giang',
    'Hà Nam',
    'Hà Tĩnh',
    'Hải Dương',
    'Hậu Giang',
    'Hòa Bình',
    'Hưng Yên',
    'Khánh Hòa',
    'Kiên Giang',
    'Kon Tum',
    'Lai Châu',
    'Lâm Đồng',
    'Lạng Sơn',
    'Lào Cai',
    'Long An',
    'Nam Định',
    'Nghệ An',
    'Ninh Bình',
    'Ninh Thuận',
    'Phú Thọ',
    'Phú Yên',
    'Quảng Bình',
    'Quảng Nam',
    'Quảng Ngãi',
    'Quảng Ninh',
    'Quảng Trị',
    'Sóc Trăng',
    'Sơn La',
    'Tây Ninh',
    'Thái Bình',
    'Thái Nguyên',
    'Thanh Hóa',
    'Thừa Thiên Huế',
    'Huế',
    'Tiền Giang',
    'Trà Vinh',
    'Tuyên Quang',
    'Vĩnh Long',
    'Vĩnh Phúc',
    'Yên Bái',
  ].map((p): [string, string] => [p, p.toLowerCase()]),
];

const PLACE_ALT = PLACES.map(([, alt]) => alt)
  .sort((a, b) => b.length - a.length)
  .join('|');
const PLACE_ONE = String.raw`(?<![\p{L}])(?:${PLACE_ALT})(?![\p{L}])`;
const PLACE_LIST = String.raw`(${PLACE_ONE}(?:\s*(?:,|và|\/)\s*${PLACE_ONE})*)`;

function canonicalPlaces(list: string): string {
  const out: string[] = [];
  for (const m of list.matchAll(new RegExp(PLACE_ONE, 'giu'))) {
    const low = m[0].toLowerCase();
    const hit = PLACES.find(([, alt]) => new RegExp(`^(?:${alt})$`, 'iu').test(low));
    const name = hit ? hit[0] : capFirst(m[0]);
    if (!out.includes(name)) {
      out.push(name);
    }
  }
  return out.join(', ');
}

const PLACEHOLDER = /^(?:chưa rõ|theo mô tả ban đầu|hoạt động kinh doanh theo mô tả|sản phẩm và dịch vụ chính|khách hàng mục tiêu|bán trực tiếp cho khách hàng|việt nam$)/iu;
const shown = (s: string): string => (PLACEHOLDER.test(s.trim()) ? '' : s.trim());

/** Tên đi kèm lời nói đã nêu, đủ để câu trả lời kể được đã đổi từ gì sang gì. */
const FIELD_LABEL: Record<CorrectionField, string> = {
  staff: 'số nhân sự',
  revenue: 'doanh thu năm',
  industry: 'ngành nghề',
  channels: 'kênh bán',
  customers: 'nhóm khách',
  location: 'khu vực',
  name: 'tên công ty',
  cash: 'tiền mặt',
  wc: 'mục vốn lưu động',
  fixedCost: 'chi phí cố định mỗi tháng',
};

function wcTerms(label: string): string | null {
  const l = label.toLowerCase();
  if (/tồn kho|hàng tồn/.test(l)) {
    return String.raw`tồn kho|hàng tồn|hàng trong kho`;
  }
  if (/công nợ|phải thu|chưa thu/.test(l)) {
    return String.raw`công nợ|phải thu|khách nợ|khách còn nợ|nợ khách`;
  }
  if (/trước|thu trước/.test(l)) {
    return String.raw`thu trước|đóng trước|học phí thu trước`;
  }
  return null;
}

const HYPOTHETICAL = /(thêm|giảm|bớt|tuyển|cắt|sa thải|nếu|giả sử|thuê|tăng|hụt|mất)\s*(?:khoảng\s*)?$/iu;
const isHypothetical = (text: string, index: number): boolean =>
  HYPOTHETICAL.test(text.slice(Math.max(0, index - 14), index));

const PER_PERIOD = /^\s*(?:\/|một|mỗi|trên|\/)\s*(?:ngày|tháng|quý|tuần)/iu;

function extractStaff(text: string): number | null {
  const unit = String.raw`(?:nhân sự|nhân viên|nhân công|lao động|công nhân|cán bộ|giáo viên|thợ|đầu bếp|kỹ sư|tư vấn viên|người)(?![\p{L}])`;
  const a = new RegExp(String.raw`(${NUM})(?:\s*${DASH}\s*(${NUM}))?\s*${unit}`, 'iu').exec(text);
  const b = new RegExp(
    String.raw`(?:nhân sự|nhân viên|số người|quân số|đội ngũ)${GAP(25)}(${NUM})(?!\s*(?:%|tỷ|triệu|tr\b|nghìn))`,
    'iu',
  ).exec(text);
  const hit = a ?? b;
  if (!hit || isHypothetical(text, hit.index)) {
    return null;
  }
  const lo = parseVietnameseNumber(hit[1]);
  const hi = a && hit[2] ? parseVietnameseNumber(hit[2]) : null;
  if (lo === null) {
    return null;
  }
  const v = hi !== null && hi >= lo ? (lo + hi) / 2 : lo;
  return Math.round(v);
}

/** "mỗi tháng bán khoảng 300 triệu" hoặc "doanh thu 2 tỷ một tháng": số theo tháng, đổi sang năm bằng nhân 12. */
function extractMonthlySales(text: string): number | null {
  const perMonth = String.raw`(?:mỗi|một|hàng|1|/)\s*tháng`;
  const patterns = [
    String.raw`${perMonth}${GAP(30)}(?:bán|thu|doanh số|doanh thu)${GAP(25)}${MONEY}`,
    String.raw`(?:bán|doanh số|doanh thu|thu về)${GAP(25)}${MONEY}\s*(?:\/|một|mỗi|trên|hàng)\s*tháng`,
  ];
  for (const p of patterns) {
    const m = new RegExp(p, 'iu').exec(text);
    const v = m ? moneyFrom(m, 1) : null;
    if (v !== null && v > 0) {
      return v;
    }
  }
  return null;
}

function extractMoney(text: string, lead: string, gap = 40): number | null {
  const re = new RegExp(String.raw`(?:${lead})${GAP(gap)}${MONEY}`, 'iu');
  const m = re.exec(text);
  if (!m) {
    return null;
  }
  const end = m.index + m[0].length;
  if (PER_PERIOD.test(text.slice(end, end + 18))) {
    return null;
  }
  return moneyFrom(m, 1);
}

function extractFixedCost(text: string): number | null {
  const patterns = [
    String.raw`chi(?: phí)? (?:cố định|vận hành)(?:(?:mỗi|hàng|một) tháng)?${GAP(30)}${MONEY}`,
    String.raw`(?:chi|tốn|mất)${GAP(25)}${MONEY}\s*(?:\/|một|mỗi|trên)\s*tháng`,
    String.raw`(?:mỗi|một|hàng) tháng${GAP(30)}(?:chi|tốn|mất|hết)${GAP(25)}${MONEY}`,
    String.raw`chi (?:phí )?(?:mỗi|hàng|một) tháng${GAP(20)}${MONEY}`,
  ];
  for (const p of patterns) {
    const m = new RegExp(p, 'iu').exec(text);
    if (m) {
      const v = moneyFrom(m, 1);
      if (v !== null) {
        return v;
      }
    }
  }
  return null;
}

function extractNameFromCorrection(text: string): string | null {
  const stop = String.raw`([^,.;\n]+?)(?=\s*(?:[,.;\n]|\s(?:ở|tại)\s|\skhoảng\s+\d|\s(?:và|với)\s+\d|$))`;
  const patterns = [
    String.raw`(?:đổi|sửa|đặt)\s+tên(?:\s+(?:công ty|doanh nghiệp|cửa hàng|xưởng|quán|tiệm))?\s*(?:thành|là)\s*${stop}`,
    String.raw`tên\s+(?:công ty|doanh nghiệp|cửa hàng|xưởng|quán|tiệm|thương hiệu)(?:\s+(?:của\s+)?(?:tôi|mình|em|chị|anh|chúng tôi))?\s*(?:là|:)\s*${stop}`,
    String.raw`(?:công ty|doanh nghiệp|cửa hàng|xưởng|quán|tiệm)\s+(?:của\s+)?(?:tôi|mình|em|chị|anh|chúng tôi)\s+tên\s+(?:là\s+)?${stop}`,
  ];
  for (const p of patterns) {
    const m = new RegExp(p, 'iu').exec(text);
    const name = m?.[1]?.trim().replace(/^["'“‘]+|["'”’]+$/gu, '');
    if (name && name.length >= 2 && name.length <= 60) {
      return name;
    }
  }
  return null;
}

function extractLocation(text: string, whole: boolean): string | null {
  const explicit = new RegExp(
    String.raw`(?:khu vực|vùng|địa bàn|địa điểm|trụ sở|địa chỉ)(?:\s+hoạt động)?\s*(?:là|:|ở|tại)?\s*${PLACE_LIST}`,
    'iu',
  ).exec(text);
  if (explicit) {
    return canonicalPlaces(explicit[1]);
  }
  const explicitFree = /(?:khu vực|vùng|địa bàn|địa điểm|trụ sở)(?:\s+hoạt động)?\s*(?:là|:)\s*([^,.;\n]+)/iu.exec(
    text,
  );
  if (explicitFree?.[1].trim()) {
    const free = explicitFree[1].trim();
    return canonicalPlaces(free) || capFirst(free);
  }
  const moved = new RegExp(String.raw`chuyển\s+(?:ra|vào|sang|về|lên|xuống)\s+${PLACE_LIST}`, 'iu').exec(text);
  if (moved) {
    return canonicalPlaces(moved[1]);
  }
  const cue = new RegExp(
    String.raw`(?:công ty|xưởng|cửa hàng|quán|cơ sở|nhà máy|văn phòng|tiệm)[^;.!?\n]{0,40}?(?<![\p{L}])(?:ở|tại)\s+${PLACE_LIST}`,
    'iu',
  ).exec(text);
  if (cue) {
    return canonicalPlaces(cue[1]);
  }
  if (whole) {
    const any = new RegExp(String.raw`(?<![\p{L}])(?:ở|tại|quanh|trên địa bàn)\s+${PLACE_LIST}`, 'iu').exec(text);
    if (any) {
      return canonicalPlaces(any[1]);
    }
  }
  return null;
}

function extractCustomers(text: string, describing: boolean): string | null {
  const explicit = /(?:nhóm khách|khách hàng|khách)(?:\s+(?:chính|chủ yếu|mục tiêu))?\s*(?:là|:|gồm)\s*([^.;\n]+?)(?=,\s*(?:có|với)\s|[.;\n]|$)/iu.exec(
    text,
  );
  if (explicit?.[1].trim()) {
    return capFirst(explicit[1].trim());
  }
  if (!describing) {
    return null;
  }
  const m = new RegExp(
    String.raw`(?:${VERBS}|làm|nhận|giao)[^.;\n]*?\scho\s+(?:các\s+)?(.+?)(?=\s+(?:ở|tại|trên địa bàn|khu vực)\s|,\s*(?:có|với|và có)\s|[.;\n]|$)`,
    'iu',
  ).exec(text);
  const who = m?.[1]?.trim();
  return who && who.length >= 3 && who.length <= 80 ? capFirst(who) : null;
}

function extractProducts(text: string): string | null {
  const m = new RegExp(
    String.raw`${VERBS}\s+(.+?)(?=\s+cho\s|\s+(?:ở|tại)\s|[.;\n]|,\s*(?:có|với)\s|$)`,
    'iu',
  ).exec(text);
  const what = m?.[1]?.trim();
  return what && what.length >= 3 && what.length <= 80 ? capFirst(what) : null;
}

function extractChannels(text: string, customers: string | null): string | null {
  const explicit = /kênh(?:\s+bán)?(?:\s+hàng)?\s*(?:là|:)\s*([^.;\n]+?)(?=[.;\n]|$)/iu.exec(text);
  if (explicit?.[1].trim()) {
    return capFirst(explicit[1].trim());
  }
  const lower = text.toLowerCase();
  const truck = /(đội xe|xe giao|xe tải riêng)/.test(lower) ? ', giao bằng đội xe riêng' : '';
  if (/(phân phối|bán sỉ|bán buôn|đại lý|nhà phân phối)/.test(lower)) {
    const to = customers ? ` cho ${customers.charAt(0).toLowerCase()}${customers.slice(1)}` : ' cho điểm bán';
    return `Phân phối sỉ${to}${truck}`;
  }
  const online = ['facebook', 'zalo', 'shopee', 'lazada', 'tiktok', 'website', 'online']
    .filter((w) => lower.includes(w))
    .map(capFirst);
  const store = /(cửa hàng|quầy|tiệm)/.test(lower);
  if (online.length > 0) {
    return store
      ? `Bán tại cửa hàng và nhận đơn online (${online.join(', ')})${truck}`
      : `Bán online (${online.join(', ')})${truck}`;
  }
  if (/xuất khẩu/.test(lower)) {
    return `Xuất khẩu${truck}`;
  }
  if (/(bán lẻ)/.test(lower) && store) {
    return `Bán trực tiếp tại cửa hàng${truck}`;
  }
  return null;
}

/** Câu nói về tiền ("bán được tầm 28 tỷ") hay về khách ("khách chính là ...") không phải là ngành nghề. */
const NOT_INDUSTRY = new RegExp(
  String.raw`${MONEY}|\d[\d.,]*\s*%|\d[\d.,]*\s*(?:người|nhân sự|nhân viên|nhân công|lao động|công nhân|cán bộ|giáo viên|thợ|đầu bếp|kỹ sư|tư vấn viên)(?![\p{L}])|khách(?:\s+hàng)?\s+(?:chính|chủ yếu|là|của)|chủ yếu\s+cho|doanh thu|doanh số`,
  'iu',
);
function industryClauses(body: string): string {
  return body
    .split(/(?<=[,;.])\s+/u)
    .filter((c) => !NOT_INDUSTRY.test(c))
    .join(' ');
}

/** Phần nói về việc công ty làm: từ động từ hoạt động đầu tiên đến trước "cho ...", nơi chốn hoặc hết câu. */
function industryText(text: string): string {
  const body = text.replace(CUE_PREFIX, '').replace(/\s+/g, ' ').trim();
  const verb = new RegExp(
    String.raw`(?<![\p{L}])(${VERBS}[^.;\n]*?)(?=\s+cho\s|\s+(?:ở|tại)\s|,\s*(?:có|với|khoảng|làm công trình)\s|[.;\n]|$)`,
    'iu',
  ).exec(body);
  const clause = verb
    ? verb[1]
    : (body.split(/[,.;\n]/u)[0] ?? '').replace(new RegExp(String.raw`\s+(?:ở|tại)\s+${PLACE_LIST}.*$`, 'iu'), '');
  return capFirst(clause.replace(/[\s,;.]+$/u, '').trim()).slice(0, 160);
}

const isPlaceholderName = (state: CorrectionState): boolean => {
  const v = state.facts.name.value;
  const cur = typeof v === 'string' ? v.trim() : '';
  return (
    !cur ||
    cur === DEFAULT_COMPANY_NAME ||
    /^Doanh nghiệp của anh\/chị$/u.test(cur) ||
    /Từ lời kể|Từ địa chỉ web/u.test(state.facts.name.source)
  );
};

const showFact = (key: FactKey, v: FactEntry['value'], unit?: string): string => {
  if (v === null || v === '') {
    return '';
  }
  if (typeof v === 'string') {
    return v;
  }
  if (key === 'staff') {
    return `${fmtNumber(v, 0)} người`;
  }
  return fmtBillions(v) + (key === 'fixedCost' ? ' mỗi tháng' : unit ?? '');
};

function joinList(items: string[]): string {
  if (items.length <= 1) {
    return items.join('');
  }
  return `${items.slice(0, -1).join(', ')} và ${items[items.length - 1]}`;
}

/** Điều chưa xảy ra mà chủ muốn biết hệ quả: "nếu", "giả sử", "mở thêm", "thêm ... thì". */
const WHAT_IF = new RegExp(
  String.raw`(?<![\p{L}])(?:nếu|giả sử|giả như|giả dụ|lỡ như|trường hợp|(?<!(?:đã|vừa|mới)\s)mở thêm)(?![\p{L}])|(?<![\p{L}])thêm(?![\p{L}])[^.?!;\n]*(?<![\p{L}])thì(?![\p{L}])`,
  'iu',
);
/** Một câu hỏi: dấu hỏi cuối câu, hay các cách hỏi quen của chủ công ty. */
const ASKS = new RegExp(
  String.raw`\?\s*$|(?<![\p{L}])(?:có đủ không|đủ không|có nên|nên không|bao nhiêu|được không|thì sao|thế nào|ra sao|có kịp|nổi không|bao lâu|khi nào)(?![\p{L}])|(?<![\p{L}])có(?![\p{L}])[^.?!;\n]*(?<![\p{L}])(?:không|chưa)\s*[.!]*\s*$`,
  'iu',
);
/** Mở đầu một lời khẳng định điều đang đúng hôm nay, đứng trước câu hỏi trong cùng một câu. */
const ASSERTS = new RegExp(
  String.raw`^\s*(?:thực ra|thật ra|đúng là|đúng ra|sửa(?: lại)?|đính chính|nói lại|chính xác(?: là)?|(?:công ty|xưởng|bên)\s*(?:tôi|em|mình|ta)?\s*(?:đang |hiện )?có|hiện(?: tại| nay| giờ)?\s*(?:đang )?có|năm (?:ngoái|rồi|trước|qua)\s*(?:đã )?(?:bán|đạt|lãi|lỗ)|doanh thu năm (?:ngoái|rồi|trước|qua))(?![\p{L}])|(?<![\p{L}])đổi thành(?![\p{L}])`,
  'iu',
);
const THEN = /(?<![\p{L}])thì(?![\p{L}])/iu;

export interface OwnerMessage {
  /** Điều chủ khẳng định đang đúng hôm nay: đọc như lời đính chính hồ sơ. */
  assertion: string;
  /** Điều chủ hỏi: gửi quân sư; con số trong phần này là của câu hỏi, không phải dữ kiện mới. */
  question: string;
  /** Câu hỏi giả định ("nếu", "giả sử", "mở thêm", "... thì ..."): luật không có số để tự trả lời. */
  whatIf: boolean;
}

/**
 * Tách một câu gõ tay thành phần khẳng định và phần hỏi. Một câu không hỏi gì là lời khẳng định, kể cả
 * câu ra lệnh đổi giả định ("thu tiền 45 ngày", "tăng giá 5%"). Một câu có hỏi hay có giả định là câu
 * hỏi, trừ các vế đứng trước có từ khẳng định rõ ("Công ty có 5 cửa hàng, nếu mở thêm 3 thì sao?"): vế
 * đó vẫn là lời đính chính.
 */
export function splitOwnerMessage(rawText: string): OwnerMessage {
  const text = String(rawText ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const assertion: string[] = [];
  const question: string[] = [];
  for (const sentence of text.split(/(?<=[?!;])\s*|(?<=\.)\s+/u)) {
    const s = sentence.trim();
    if (!s) {
      continue;
    }
    if (!ASKS.test(s) && !WHAT_IF.test(s)) {
      assertion.push(s);
      continue;
    }
    const clauses = s.split(/\s*,\s*/u);
    const at = clauses.findIndex(
      (c, i) => WHAT_IF.test(c) || ASKS.test(i === clauses.length - 1 ? c : c.replace(/\?/gu, '')),
    );
    if (at > 0 && ASSERTS.test(clauses[0])) {
      assertion.push(clauses.slice(0, at).join(', '));
      question.push(clauses.slice(at).join(', '));
    } else {
      question.push(s);
    }
  }
  const asked = question.join(' ');
  return {
    assertion: assertion.join(' '),
    question: asked,
    whatIf: asked !== '' && (WHAT_IF.test(asked) || THEN.test(asked)),
  };
}

/**
 * Đọc một câu gõ tay như lời đính chính hồ sơ: số người, doanh thu, ngành, kênh bán, nhóm khách, vùng,
 * tên công ty, tiền mặt, công nợ (hoặc tồn kho), chi phí cố định mỗi tháng. Trả về hồ sơ đã sửa và một câu
 * nói rõ đã đổi gì. Mục nào anh/chị đã nói thì có giá trị trong hồ sơ nên không bị hỏi lại. Ngoài bước tóm
 * tắt ban đầu, chỉ phần khẳng định của câu được đọc (`splitOwnerMessage`): "nếu mở thêm 10 cửa hàng" không
 * phải là công ty có 10 cửa hàng.
 */
export function parseCorrection(
  rawText: string,
  current: CorrectionState,
  options: CorrectionOptions = {},
): CorrectionResult {
  const whole = options.whole === true;
  // Số trong câu hỏi hay câu giả định là của câu hỏi: chỉ phần khẳng định sửa hồ sơ.
  const said = whole ? String(rawText ?? '') : splitOwnerMessage(String(rawText ?? '')).assertion;
  const text = spokenToDigits(said).replace(/\s+/g, ' ').trim();
  const profile: IntakeCompanyProfile = { ...current.profile };
  const facts: Record<FactKey, FactEntry> = { ...current.facts };
  const changes: CorrectionChange[] = [];
  const none = (): CorrectionResult => ({ profile: current.profile, facts: current.facts, changes: [], reply: '' });
  if (!text) {
    return none();
  }
  const cued = CUE_PREFIX.test(text);
  const body = text.replace(CUE_PREFIX, '');

  const setFact = (key: FactKey, field: CorrectionField, value: number | string, label?: string): void => {
    const prev = facts[key];
    const same = prev.value === value && !/Ước|Mô phỏng|mẫu/iu.test(prev.source);
    if (same) {
      return;
    }
    changes.push({
      field,
      label: label ?? FIELD_LABEL[field],
      before: showFact(key, prev.value),
      after: showFact(key, value),
    });
    facts[key] = { ...prev, value, source: CORRECTION_SOURCE };
  };

  const staff = extractStaff(body);
  if (staff !== null && staff >= 0 && staff < 1e6) {
    setFact('staff', 'staff', staff);
  }
  // "mỗi tháng bán 300 triệu" là số theo tháng: đọc trước, vì "bán được 300 triệu" đứng một mình là doanh thu cả năm.
  const monthlySales = extractMonthlySales(body);
  const revenue =
    monthlySales !== null
      ? null
      : (extractMoney(body, 'doanh thu|doanh số|bán được|bán ra', 40) ??
        (() => {
          const m = new RegExp(String.raw`${MONEY}\s*doanh thu`, 'iu').exec(body);
          return m ? moneyFrom(m, 1) : null;
        })());
  if (revenue !== null && revenue > 0) {
    setFact('revenue', 'revenue', revenue);
  }
  if (monthlySales !== null) {
    setFact('revenue', 'revenue', Math.round(monthlySales * 12 * 1000) / 1000);
    facts.revenue = {
      ...facts.revenue,
      source: `${CORRECTION_SOURCE} (nói ${fmtBillions(monthlySales)} mỗi tháng, nhân 12 tháng thành doanh thu năm)`,
    };
  }
  const cash = extractMoney(body, String.raw`tiền mặt|tiền trong (?:két|tài khoản|ngân hàng)|số dư (?:tiền|tài khoản)`, 40);
  if (cash !== null) {
    setFact('cash', 'cash', cash);
  }
  const terms = wcTerms(profile.wcLabel);
  const wc = terms ? extractMoney(body, terms, 30) : null;
  if (wc !== null) {
    setFact('wc', 'wc', wc, profile.wcLabel.toLowerCase());
  }
  const fixed = extractFixedCost(body);
  if (fixed !== null && fixed > 0) {
    setFact('fixedCost', 'fixedCost', fixed);
  }

  const fieldsHit = changes.length;

  const explicitName = extractNameFromCorrection(body);
  const leadName = whole || cued ? extractCompanyName(body) : null;
  const nextName = explicitName ?? (leadName && isPlaceholderName(current) ? leadName : null);
  if (nextName) {
    const prevName = typeof facts.name.value === 'string' ? facts.name.value : profile.name;
    if (nextName !== prevName.trim()) {
      changes.push({
        field: 'name',
        label: FIELD_LABEL.name,
        before: isPlaceholderName(current) ? '' : prevName,
        after: nextName,
      });
      facts.name = { ...facts.name, value: nextName, source: CORRECTION_SOURCE };
      profile.name = nextName;
    }
  }

  const location = extractLocation(body, whole);
  if (location && !isSiteCount(location) && location !== profile.location.trim()) {
    changes.push({ field: 'location', label: FIELD_LABEL.location, before: shown(profile.location), after: location });
    profile.location = location;
  }

  const statesBusiness =
    !/\?\s*$/u.test(body) &&
    new RegExp(String.raw`^\s*(?:(?:công ty|xưởng|bên|chúng)\s*(?:tôi|em|mình|ta)?\s*)?${VERBS}\s+\S+.*\scho\s`, 'iu').test(body);
  const describing =
    new RegExp(VERBS, 'iu').test(body) &&
    (whole || cued || statesBusiness || (!/\?\s*$|làm gì/iu.test(body) && /(ngành|lĩnh vực|làm|chuyển)/iu.test(body)));
  const customers = extractCustomers(body, describing);
  if (customers && customers !== profile.customers.trim()) {
    changes.push({ field: 'customers', label: FIELD_LABEL.customers, before: shown(profile.customers), after: customers });
    profile.customers = customers;
  }
  const told = describing || /kênh/iu.test(body) ? extractChannels(body, customers) : null;
  const sites = readSiteCounts(body);
  const channels = sites ? withSites(told ?? profile.channels, sites) : told;
  if (channels && channels !== profile.channels.trim()) {
    changes.push({ field: 'channels', label: FIELD_LABEL.channels, before: shown(profile.channels), after: channels });
    profile.channels = channels;
  }

  const explicitIndustry = /(?:ngành(?:\s+nghề)?|lĩnh vực)\s*(?:là|:)\s*([^,.;\n]+)/iu.exec(body)?.[1]?.trim();
  const nextIndustry = explicitIndustry
    ? capFirst(explicitIndustry)
    : describing || (whole && fieldsHit === 0 && changes.length === 0)
      ? industryText(industryClauses(body))
      : '';
  if (nextIndustry && nextIndustry !== profile.industry.trim()) {
    changes.push({
      field: 'industry',
      label: FIELD_LABEL.industry,
      before: shown(profile.industry),
      after: nextIndustry,
    });
    profile.industry = nextIndustry;
    const products = extractProducts(body);
    if (products && !/^và\s/iu.test(products)) {
      profile.products = products;
    }
    const byIndustry = detectIndustryFromText(nextIndustry.toLowerCase());
    const detected = byIndustry.matched ? byIndustry : detectIndustryFromText(body.toLowerCase());
    if (detected.matched) {
      profile.archetype = detected.archetype;
      profile.unitName = detected.unitName;
      profile.wcLabel = detected.wcLabel;
      facts.wc = { ...facts.wc, label: detected.wcLabel };
      facts.volume = { ...facts.volume, unit: detected.unitName };
    }
  }

  if (changes.length === 0) {
    return none();
  }
  profile.unreachableUrl = false;
  const parts = changes.map((c) => {
    const verb = c.before ? `${c.label} từ ${c.before} thành ${c.after}` : `${c.label} thành ${c.after}`;
    return verb;
  });
  return {
    profile,
    facts,
    changes,
    reply: `Đã đổi ${joinList(parts)}, và các câu hỏi cùng các bảng phía sau dùng ngay thông tin này, không hỏi lại.`,
  };
}

// ---------------------------------------------------------------------------
// Trả lời đúng câu hỏi "vì sao, từ đâu, tính thế nào"
// ---------------------------------------------------------------------------

export interface QuestionAnswer {
  /** false khi chưa hiểu câu hỏi: câu trả lời nói thẳng điều đó và gợi ý vài câu hỏi hỏi được. */
  understood: boolean;
  topic: string;
  text: string;
}

const ASKING =
  /(vì sao|tại sao|do đâu|từ đâu|ở đâu|lấy đâu|lấy từ|là gì|nghĩa là|tính (?:thế nào|ra sao|kiểu gì|như thế nào|sao|kiểu nào|cách nào)|cách tính|công thức|cấu thành|gồm (?:những )?(?:gì|khoản nào)|bao gồm|giải thích|nguồn|căn cứ|dựa (?:vào|trên)|do (?:khoản|cái) nào|ra sao|thế nào|kiểu gì|sao lại|sao mà|đâu ra)/iu;
const GOAL_SEEK =
  /(bao nhiêu ngày|mấy ngày|bao lâu|trả chậm|trả sau|xem bảng|mở bảng|giữ mức|trả tiền trong bao nhiêu|thu tiền trong bao nhiêu|tối đa mấy ngày|bứt phá|thận trọng|kịch bản|ưu tiên|trọng tâm|thu tiền \d|thu nợ \d|ngưỡng tiền|giá bán|khách cũ|giá giấy|mở (?:thêm )?công suất|dò ngược)/iu;
const QUESTION_LIKE =
  /(\?|^\s*(?:vì sao|tại sao|làm sao|làm thế nào|bao nhiêu|có nên|nên|sao|thế nào|cái nào|khoản nào)\b|nên làm gì|làm gì|được không|có được không|thì sao)/iu;

/** Mở đầu câu trả lời chung của khung chat khi không có lệnh nào khớp: đọc lại bộ số đang mở. */
export const SUMMARY_READBACK_PREFIX = 'Theo đúng bộ số đang mở trên';

export const SUGGESTED_QUESTIONS = [
  'Lỗ tính thế nào?',
  'Khấu hao và lãi vay lấy từ đâu?',
  'Số này lấy ở đâu?',
] as const;

type Source = FactEntry['source'];

const isEstimateText = (s: Source): boolean => /Ước|Mô phỏng|mẫu/iu.test(s);

/** Nguồn của một số, nói theo cách chủ doanh nghiệp hiểu: anh/chị nói, ước theo ngành, hoặc từ file. */
export function describeSource(source: string | undefined): string {
  const s = (source ?? '').trim();
  if (!s) {
    return 'theo mô hình công ty đang mở';
  }
  if (isEstimateText(s)) {
    return 'số ước theo ngành, chưa phải số anh/chị khai';
  }
  if (/Anh\/chị|lời kể/iu.test(s)) {
    return 'anh/chị đã nói';
  }
  if (/tệp|file|bảng tính|sổ sách|import|csv|xlsx/iu.test(s)) {
    return 'từ file anh/chị gửi';
  }
  if (/website|địa chỉ web|công khai/iu.test(s)) {
    return 'từ website công khai';
  }
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function assumptionSource(a: CompanyT['assumptions'][number] | undefined): string {
  if (!a) {
    return 'theo mô hình công ty đang mở';
  }
  if (a.note && /Chưa tính/iu.test(a.note)) {
    return 'chưa tính, vì anh/chị chưa khai khoản này';
  }
  if (a.note && isEstimateText(a.note)) {
    return 'số ước theo ngành, chưa phải số anh/chị khai';
  }
  switch (a.source) {
    case 'import':
      return 'từ file hoặc số anh/chị đã nhập';
    case 'ceo':
      return 'anh/chị tự đặt';
    case 'derived':
      return 'tính ra từ các số khác';
    default:
      return 'số mẫu của ngành, anh/chị chưa khai';
  }
}

const dongText = (d: number): string => fmtMoney(Math.round(d), { digits: Math.abs(d) >= 1e9 ? 1 : 0 });

function annual(result: CompanyResult, id: string): number {
  if (result.has(id)) {
    return result.get(id);
  }
  let sum = 0;
  let seen = false;
  for (let k = 1; k <= 12; k++) {
    const m = `${id}.month.${k}`;
    if (result.has(m)) {
      sum += result.get(m);
      seen = true;
    }
  }
  return seen ? sum : 0;
}

interface Ledger {
  revenue: number;
  cogs: number;
  gross: number;
  opex: number;
  dep: number;
  other: number;
  ebit: number;
  interest: number;
  tax: number;
  net: number;
}

function ledger(result: CompanyResult): Ledger {
  const g = (id: string): number => annual(result, id);
  return {
    revenue: g('pl.revenue'),
    cogs: g('pl.cogs'),
    gross: g('pl.gross'),
    opex: g('pl.opex'),
    dep: g('pl.depreciation'),
    other: g('pl.otherIncome'),
    ebit: g('pl.ebit'),
    interest: g('pl.interest'),
    tax: g('pl.tax'),
    net: g('pl.net'),
  };
}

const findA = (company: CompanyT, id: string) => company.assumptions.find((a) => a.id === id);

function answerNet(company: CompanyT, result: CompanyResult, facts?: Record<FactKey, FactEntry>): string {
  const l = ledger(result);
  const loss = l.net < 0;
  const head = `${loss ? 'Lỗ ròng' : 'Lãi ròng'} cả năm là ${dongText(Math.abs(l.net))}. Cách tính từ trên xuống: doanh thu ${dongText(l.revenue)} trừ giá vốn ${dongText(l.cogs)} ra lãi gộp ${dongText(l.gross)}; trừ chi phí vận hành ${dongText(l.opex)}, trừ khấu hao ${dongText(l.dep)}${l.other !== 0 ? `, cộng thu nhập khác ${dongText(l.other)}` : ''} ra lợi nhuận trước lãi và thuế ${dongText(l.ebit)}; trừ lãi vay ${dongText(l.interest)} và thuế ${dongText(l.tax)} ra ${loss ? 'số lỗ' : 'lãi ròng'} ${dongText(Math.abs(l.net))}.`;
  const sources = `Nguồn từng số: doanh thu ${describeSource(facts?.revenue.source)}; giá vốn tính từ tỷ lệ lãi gộp (${describeSource(facts?.grossMargin.source)}); chi phí vận hành gồm chi cố định (${describeSource(facts?.fixedCost.source)}) và lương theo số nhân sự (${describeSource(facts?.staff.source)}); khấu hao (${assumptionSource(findA(company, 'depreciation_annual'))}); lãi vay (${assumptionSource(findA(company, 'debt_balance'))}).`;
  const drags: Array<[string, number, string]> = [
    ['giá vốn', l.cogs, describeSource(facts?.grossMargin.source)],
    ['chi phí vận hành', l.opex, describeSource(facts?.fixedCost.source)],
    ['khấu hao', l.dep, assumptionSource(findA(company, 'depreciation_annual'))],
    ['lãi vay', l.interest, assumptionSource(findA(company, 'debt_balance'))],
  ];
  const guessed = drags.filter(([, v, src]) => v > 0 && /ước|mẫu|chưa tính/iu.test(src));
  const pool = guessed.length > 0 ? guessed : drags.filter(([, v]) => v > 0);
  const top = [...pool].sort((a, b) => b[1] - a[1])[0];
  const first = top
    ? ` Nên xem trước ${top[0]} (${dongText(top[1])}, ${top[2]}): đổi bằng số thật của anh/chị thì kết quả đổi theo ngay.`
    : '';
  return `${head} ${sources}${first}`;
}

function answerDepInterest(company: CompanyT, result: CompanyResult, wantDep: boolean, wantInt: boolean): string {
  const l = ledger(result);
  const out: string[] = [];
  if (wantDep) {
    const base = findA(company, 'depreciation_annual');
    const life = findA(company, 'capex_life_years');
    const baseVal = base ? base.value : 0;
    const added = Math.max(0, l.dep - baseVal);
    out.push(
      `Khấu hao ${dongText(l.dep)} một năm gồm khấu hao tài sản hiện có ${dongText(baseVal)} (${assumptionSource(base)}) và khấu hao đầu tư mới trong năm ${dongText(added)} (tiền chi đầu tư chia cho ${life ? fmtNumber(life.value, 0) : 'số'} năm sử dụng).`,
    );
  }
  if (wantInt) {
    const debt = findA(company, 'debt_balance');
    const rate = findA(company, 'interest_rate');
    out.push(
      `Lãi vay ${dongText(l.interest)} một năm bằng dư nợ vay ${dongText(debt ? debt.value : 0)} (${assumptionSource(debt)}) nhân lãi suất ${rate ? fmtPct(rate.value, 1) : 'theo mô hình'} (${assumptionSource(rate)}).`,
    );
  }
  const unclaimed =
    (wantDep && assumptionSource(findA(company, 'depreciation_annual')).includes('mẫu')) ||
    (wantInt && assumptionSource(findA(company, 'debt_balance')).includes('mẫu'));
  out.push(
    unclaimed
      ? 'Anh/chị chưa khai tài sản hay khoản vay nào, nên các số này là số mẫu của ngành chứ chưa phải số của công ty. Nếu thực tế khác, anh/chị sửa ô "Khấu hao tài sản hiện có" hoặc "Dư nợ vay" trong phần giả định, hoặc gửi file sổ sách để tôi đọc số thật.'
      : 'Nếu thực tế khác, anh/chị sửa ô giả định tương ứng hoặc gửi file sổ sách để tôi đọc số thật.',
  );
  return out.join(' ');
}

function answerRevenue(company: CompanyT, result: CompanyResult, facts?: Record<FactKey, FactEntry>): string {
  const l = ledger(result);
  const rows = company.items
    .map((it) => ({ name: it.name, v: annual(result, `item.${itemKey(it.id)}.revenue`) }))
    .filter((r) => r.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 3);
  const list =
    rows.length > 0 ? ` Ba dòng lớn nhất: ${rows.map((r) => `${r.name} ${dongText(r.v)}`).join(', ')}.` : '';
  return `Doanh thu cả năm ${dongText(l.revenue)} bằng tổng sản lượng từng mặt hàng nhân giá bán thực nhận.${list} Số tổng lấy từ ${describeSource(facts?.revenue.source)}.`;
}

function answerGross(result: CompanyResult, facts?: Record<FactKey, FactEntry>): string {
  const l = ledger(result);
  const pct = l.revenue > 0 ? fmtPct(l.gross / l.revenue, 1) : 'chưa tính được';
  return `Giá vốn ${dongText(l.cogs)} là phần doanh thu dành cho nguyên vật liệu hoặc tiền nhập hàng; lãi gộp ${dongText(l.gross)} bằng doanh thu trừ giá vốn, tức ${pct} doanh thu. Tỷ lệ lãi gộp lấy từ ${describeSource(facts?.grossMargin.source)}.`;
}

function answerOpex(result: CompanyResult, facts?: Record<FactKey, FactEntry>): string {
  const l = ledger(result);
  let budget = 0;
  let payroll = 0;
  for (let k = 1; k <= 12; k++) {
    budget += result.has(`budget.opex.month.${k}`) ? result.get(`budget.opex.month.${k}`) : 0;
    payroll += result.has(`staff.payroll.month.${k}`) ? result.get(`staff.payroll.month.${k}`) : 0;
  }
  const split =
    budget > 0 || payroll > 0
      ? ` gồm chi cố định theo ngân sách ${dongText(budget)} (${describeSource(facts?.fixedCost.source)}) và lương ${dongText(payroll)} (theo số nhân sự: ${describeSource(facts?.staff.source)})`
      : '';
  return `Chi phí vận hành cả năm ${dongText(l.opex)}${split}.`;
}

function answerCash(company: CompanyT, result: CompanyResult, facts?: Record<FactKey, FactEntry>): string {
  const open = findA(company, 'opening_cash');
  const end = result.has('cash.end') ? result.get('cash.end') : 0;
  const net = result.has('cash.netAnnual') ? result.get('cash.netAnnual') : 0;
  const run = result.has('cash.minRunwayMonths') ? result.get('cash.minRunwayMonths') : 0;
  return `Tiền mặt cuối năm ${end < 0 ? `thiếu ${dongText(-end)}` : dongText(end)} bằng tiền đầu năm ${dongText(open ? open.value : 0)} (${describeSource(facts?.cash.source)}) cộng dòng tiền ròng cả năm ${dongText(net)}. ${run >= 0 ? `Tháng thấp nhất tiền chỉ đủ chi ${fmtMonths(run)}.` : `${capFirst(describeCashShort(result.has('cash.firstShortMonth') ? result.get('cash.firstShortMonth') : 0))}.`}`;
}

function answerTax(company: CompanyT, result: CompanyResult): string {
  const l = ledger(result);
  const rate = findA(company, 'tax_rate');
  return `Thuế ${dongText(l.tax)} bằng thuế suất ${rate ? fmtPct(rate.value, 0) : 'theo mô hình'} nhân phần lãi còn lại sau lãi vay (lợi nhuận trước lãi và thuế ${dongText(l.ebit)} trừ lãi vay ${dongText(l.interest)}); nếu không có lãi thì thuế bằng 0.`;
}

function answerSources(company: CompanyT, facts?: Record<FactKey, FactEntry>): string {
  const lines: string[] = [];
  if (facts) {
    const keys: FactKey[] = ['revenue', 'grossMargin', 'fixedCost', 'cash', 'wc', 'staff', 'volume'];
    for (const k of keys) {
      const f = facts[k];
      if (f.value === null || f.value === '') {
        continue;
      }
      lines.push(`${f.label.toLowerCase()}: ${describeSource(f.source)}`);
    }
  }
  const dep = assumptionSource(findA(company, 'depreciation_annual'));
  const debt = assumptionSource(findA(company, 'debt_balance'));
  lines.push(`khấu hao: ${dep}`, `dư nợ vay và lãi vay: ${debt}`);
  return `Nguồn từng số hiện có: ${lines.join('; ')}. Số nào ghi "số ước theo ngành" là tôi tạm ước để có bảng xem; anh/chị gõ số thật (ví dụ "doanh thu 85 tỷ", "chi mỗi tháng 80 triệu") là tôi đổi ngay.`;
}

function unknownAnswer(): QuestionAnswer {
  return {
    understood: false,
    topic: 'unknown',
    text: `Tôi chưa hiểu câu hỏi này. Anh/chị thử hỏi một trong các câu như: "${SUGGESTED_QUESTIONS[0]}", "${SUGGESTED_QUESTIONS[1]}" hoặc "${SUGGESTED_QUESTIONS[2]}".`,
  };
}

/**
 * Trả lời câu hỏi "vì sao, từ đâu, tính thế nào" về một khoản trong bảng bằng các khoản cấu thành, cách tính
 * và nguồn của từng số (anh/chị nói, ước theo ngành, hoặc từ file); không đọc lại phần tổng kết.
 * Trả null khi câu gõ không phải câu hỏi loại này (để chỗ khác xử lý); trả `understood: false` khi là câu hỏi
 * nhưng chưa hiểu, kèm vài câu gợi ý.
 */
export function answerQuestion(
  rawText: string,
  company: CompanyT,
  result: CompanyResult,
  facts?: Record<FactKey, FactEntry>,
): QuestionAnswer | null {
  const text = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!text || GOAL_SEEK.test(text)) {
    return null;
  }
  const lower = text.toLowerCase();
  const asking = ASKING.test(lower);
  const wantDep = /khấu hao/.test(lower);
  const wantInt = /(lãi vay|tiền lãi|lãi suất|nợ vay|khoản vay)/.test(lower);
  if (asking && (wantDep || wantInt)) {
    return { understood: true, topic: 'dep-interest', text: answerDepInterest(company, result, wantDep, wantInt) };
  }
  if (asking && /(số này|con số|các số|những số|số liệu).*(đâu|nguồn|từ|căn cứ|lấy)|(lấy|nguồn).*(số|con số)/.test(lower)) {
    return { understood: true, topic: 'sources', text: answerSources(company, facts) };
  }
  if (asking && /(lỗ|lãi ròng|lợi nhuận|âm\b|thua|lãi lỗ)/.test(lower)) {
    return { understood: true, topic: 'net', text: answerNet(company, result, facts) };
  }
  if (asking && /doanh thu/.test(lower)) {
    return { understood: true, topic: 'revenue', text: answerRevenue(company, result, facts) };
  }
  if (asking && /(giá vốn|lãi gộp|biên)/.test(lower)) {
    return { understood: true, topic: 'gross', text: answerGross(result, facts) };
  }
  if (asking && /(chi phí|lương|mặt bằng)/.test(lower)) {
    return { understood: true, topic: 'opex', text: answerOpex(result, facts) };
  }
  if (asking && /(tiền mặt|dòng tiền|đủ chi|hết tiền)/.test(lower)) {
    return { understood: true, topic: 'cash', text: answerCash(company, result, facts) };
  }
  if (asking && /thuế/.test(lower)) {
    return { understood: true, topic: 'tax', text: answerTax(company, result) };
  }
  if (asking && /(số này|con số|số liệu|nguồn)/.test(lower)) {
    return { understood: true, topic: 'sources', text: answerSources(company, facts) };
  }
  return QUESTION_LIKE.test(text) ? unknownAnswer() : null;
}
