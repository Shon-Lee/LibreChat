import type { AiAdviseRequest } from './ai';
import type { CompanyT } from './schema';
import type { IntakeV2SessionState } from './intake';

export const ZERO_COMPANY_DRAFT_ID = '__cos_zero_company_draft__';
export const SAMPLE_PREVIEW_COMPANY_ID = 'sample-preview';

export function isZeroCompanyDraftId(id?: string | null): boolean {
  return !id || id === ZERO_COMPANY_DRAFT_ID;
}

export function isStatelessPreviewOrDraftId(id?: string | null): boolean {
  return isZeroCompanyDraftId(id) || id === SAMPLE_PREVIEW_COMPANY_ID;
}

/**
 * 9 nhóm dữ liệu cá nhân theo kiến trúc giả danh An Thái (docs/anthai/pii-audit.md):
 * thay thế bằng mã đánh số [KH_n], [SDT_n], [EMAIL_n], [CCCD_n], [MSTCN_n], [STK_n],
 * [DIACHI_n], [BSX_n], [VIN_n] trong bộ nhớ trước khi gọi dịch vụ bên ngoài và ghép ngược
 * trong phản hồi trên máy chủ; tệp nhị phân / ảnh bị giữ lại bằng FILE_WITHHELD.
 */
export type PiiKind = 'KH' | 'SDT' | 'EMAIL' | 'CCCD' | 'MSTCN' | 'STK' | 'DIACHI' | 'BSX' | 'VIN';

export const PII_KINDS: readonly PiiKind[] = [
  'KH',
  'SDT',
  'EMAIL',
  'CCCD',
  'MSTCN',
  'STK',
  'DIACHI',
  'BSX',
  'VIN',
];

export const FILE_WITHHELD =
  '[Tệp hoặc ảnh không được gửi tới dịch vụ bên ngoài vì có thể chứa dữ liệu cá nhân]';

export const MASKED_PII_REFUSAL = 'MASKED_PII_REFUSAL';

export interface PiiDirectory {
  /** Họ tên người đã biết (nhân sự, người ký, người phụ trách) để khớp cả chữ thường / không dấu. */
  names?: string[];
  /** Mã số thuế cá nhân đã biết (tách khỏi MST doanh nghiệp). */
  taxCodes?: string[];
  /** Tên doanh nghiệp / thương hiệu của chủ để không bao giờ nhận nhầm là tên người ("Tôi là Phú An"). */
  companyNames?: string[];
}

export interface PiiMasker {
  mask(text: string): string;
  maskAddress(text: string): string;
  maskTaxCode(text: string): string;
  restore(text: string): string;
  reserve(text: string): void;
  addCompanyNames(names: string[]): void;
  issuedNames(): string[];
  counts(): Partial<Record<PiiKind, number>>;
  categories(): string[];
  streamRestorer(): { push(piece: string): string; end(): string };
}

const foldedCharCache = new Map<string, string>();
function foldChar(c: string): string {
  let f = foldedCharCache.get(c);
  if (f === undefined) {
    f = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
    if (f.length !== c.length) {
      f = c;
    }
    foldedCharCache.set(c, f);
  }
  return f;
}

/** Chữ thường bỏ dấu 1-đổi-1 theo đơn vị UTF-16 để giữ nguyên vị trí cắt chuỗi trên bản NFC. */
export function foldPiiText(text: string): string {
  let out = '';
  for (const c of text) {
    out += foldChar(c);
  }
  return out;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const onlyDigits = (v: string) => v.replace(/\D/g, '');
const normalizeSpaces = (v: string) => v.trim().replace(/\s+/g, ' ');
const phoneCanonicalKey = (v: string) => '0' + onlyDigits(v).replace(/^(?:84|0)/, '');

/** "Hoà" and "Hòa" put the same tone on a different vowel of oa, oe or uy. */
const LATE_TONE_RE = /(o(?=[ae])|u(?=y))([aey])([\u0300\u0301\u0303\u0309\u0323])/g;

/** What two spellings of a name share: the same letters and the same accents, in any case. */
const piiNameKey = (name: string): string =>
  normalizeSpaces(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(LATE_TONE_RE, '$1$3$2')
    .normalize('NFC');

const PLACEHOLDER_RE = /\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]/g;
const MAX_PLACEHOLDER_LEN = 16;
const PLACEHOLDER_PREFIX_RE = /\[[A-Z_0-9]*$/;

/** Gazetteer 63 tỉnh/thành Việt Nam, quốc gia/thị trường và tên sản phẩm/thương hiệu dễ trùng họ/xưng hô. */
const GAZETTEER_AND_BRAND_TERMS: readonly string[] = [
  // Tỉnh / thành phố & địa danh phổ biến
  'Hà Nội',
  'Hồ Chí Minh',
  'TP Hồ Chí Minh',
  'TP. Hồ Chí Minh',
  'TP.HCM',
  'Hải Phòng',
  'Đà Nẵng',
  'Cần Thơ',
  'Bà Rịa',
  'Bà Rịa - Vũng Tàu',
  'Bà Rịa – Vũng Tàu',
  'Bà Rịa Vũng Tàu',
  'Bà Rịa, Vũng Tàu',
  'Vũng Tàu',
  'Bình Dương',
  'Đồng Nai',
  'Long An',
  'Tây Ninh',
  'Bình Phước',
  'Bình Thuận',
  'Ninh Thuận',
  'Phan Rang',
  'Phan Rang - Tháp Chàm',
  'Phan Rang – Tháp Chàm',
  'Phan Rang Tháp Chàm',
  'Phan Rang, Tháp Chàm',
  'Khánh Hòa',
  'Nha Trang',
  'Phú Yên',
  'Bình Định',
  'Quảng Ngãi',
  'Quảng Nam',
  'Thừa Thiên Huế',
  'Thừa Thiên - Huế',
  'Thừa Thiên – Huế',
  'Thừa Thiên, Huế',
  'Quảng Trị',
  'Quảng Bình',
  'Hà Tĩnh',
  'Nghệ An',
  'Thanh Hóa',
  'Ninh Bình',
  'Nam Định',
  'Thái Bình',
  'Hà Nam',
  'Hưng Yên',
  'Hải Dương',
  'Bắc Ninh',
  'Bắc Giang',
  'Vĩnh Phúc',
  'Phú Thọ',
  'Thái Nguyên',
  'Tuyên Quang',
  'Hà Giang',
  'Cao Bằng',
  'Bắc Kạn',
  'Lạng Sơn',
  'Quảng Ninh',
  'Lào Cai',
  'Yên Bái',
  'Điện Biên',
  'Lai Châu',
  'Sơn La',
  'Hòa Bình',
  'Kon Tum',
  'Gia Lai',
  'Đắk Lắk',
  'Buôn Ma Thuột',
  'Ban Mê Thuột',
  'Đắk Nông',
  'Lâm Đồng',
  'Đà Lạt',
  'Tiền Giang',
  'Bến Tre',
  'Trà Vinh',
  'Vĩnh Long',
  'Đồng Tháp',
  'An Giang',
  'Kiên Giang',
  'Phú Quốc',
  'Hậu Giang',
  'Sóc Trăng',
  'Bạc Liêu',
  'Cà Mau',
  'Cầu Giấy',
  'Thủ Đức',
  'Phú Nhuận',
  'Sài Gòn',
  'Bà Điểm',
  'Bà Nà',
  'Hạ Long',
  'Long Thành',
  'Đông Anh',
  'Mỹ Tho',
  'Phong Điền',
  'Lộc Ninh',
  'Dương Quang',
  'Xuân Thủy',
  'Sơn Hà',
  'Quang Trung',
  'Trần Hưng Đạo',
  'Kỳ Hòa',
  'Tây Nguyên',
  // Quốc gia / thị trường xuất nhập khẩu
  'Việt Nam',
  'Việt Đức',
  'Anh Quốc',
  'Vương quốc Anh',
  'Nước Anh',
  'Hoa Kỳ',
  'Hàn Quốc',
  'Nhật Bản',
  'Trung Quốc',
  'Đài Loan',
  'Thái Lan',
  'Ấn Độ',
  'Châu Âu',
  'Đông Nam Á',
  'Nam Á',
  'Đông Á',
  'Bắc Á',
  'Tây Âu',
  'Đông Âu',
  'Bắc Mỹ',
  'Nam Mỹ',
  'Trung Đông',
  'Đức Quốc',
  'Pháp Quốc',
  // Sản phẩm, cây trồng & thương hiệu mẫu / phổ biến
  'Trà Anh Đào',
  'Hoa Anh Đào',
  'Phú An',
  'Bao Bì Phú An',
  'Anh Ngữ Sao Mai',
  'Học viện Anh ngữ Sao Khuê',
  'Hải Âu',
  'Minh Long',
  'Hòa Phát',
  'Hoa Sen',
  'Hoa Sen Group',
  'Hoàng Anh Gia Lai',
  'Đức Giang',
  'Hưng Thịnh',
  'Thành Công',
  'Kinh Đô',
  'Bảo Minh',
  'Điện Máy Xanh',
  'Trung Nguyên',
  'Vinamilk',
  'Minh Phú',
  'Thế Giới Di Động',
  'Mai Linh',
  'Mai Linh Taxi',
  'Bảo Tín Minh Châu',
  'Bảo Việt',
  'Ken Research',
  'Vietcombank',
  'Techcombank',
  'VPBank',
  'VietinBank',
  'Agribank',
  'BIDV',
  'MBBank',
  'Sacombank',
  'ACB',
  'TPBank',
  'HDBank',
  'VIB',
];

const STATIC_ALLOW_FOLDED = new Set(
  GAZETTEER_AND_BRAND_TERMS.map((item) => normalizeSpaces(foldPiiText(item.normalize('NFC')))),
);

const COMPANY_STRIP_LEAD_RE =
  /^(?:công\s+ty(?:\s+tnhh|\s+cp|\s+cổ\s+phần)?|cty(?:\s+tnhh|\s+cp)?|ctcp|doanh\s+nghiệp|tập\s+đoàn|hộ\s+kinh\s+doanh|cửa\s+hàng|nhà\s+hàng|khách\s+sạn|xưởng(?:\s+sản\s+xuất|\s+in|\s+gỗ|\s+cơ\s+khí)?|nhà\s+máy|trung\s+tâm(?:\s+anh\s+ngữ|\s+ngoại\s+ngữ)?|học\s+viện|trường|phòng\s+khám|nhà\s+thuốc|bệnh\s+viện|tiệm|quán|chuỗi|thương\s+hiệu|đại\s+lý|cơ\s+sở|hợp\s+tác\s+xã|showroom|bao\s+bì|phở|bún|cơm|bánh|trà|cà\s+phê)\s+/iu;

function normalizeAllowedCompanyBrands(
  companyNames?: string[],
  directoryNames?: string[],
): string[] {
  const personSet = new Set(
    (directoryNames ?? [])
      .map((n) => normalizeSpaces(foldPiiText(String(n || '').normalize('NFC'))))
      .filter(Boolean),
  );
  const out: string[] = [];
  for (const raw of companyNames ?? []) {
    const clean = normalizeSpaces(String(raw || '').normalize('NFC'));
    if (!clean || clean.length < 2 || clean.length > 120 || /[\d@[\]]/.test(clean)) {
      continue;
    }
    const folded = foldPiiText(clean);
    // Nếu tên công ty không có từ dẫn thương hiệu ("Phở", "Quán", "Công ty"...) mà trùng khớp trực tiếp
    // với tên người trong danh bạ (người ký / người phụ trách), ưu tiên che tên người (MJ-2).
    if (personSet.has(folded) && !COMPANY_STRIP_LEAD_RE.test(clean)) {
      continue;
    }
    out.push(folded);
  }
  return [...new Set(out)].sort((a, b) => b.length - a.length);
}

function buildCompanyAllowSet(companyBrandsFolded: readonly string[]): Set<string> {
  const allow = new Set<string>(STATIC_ALLOW_FOLDED);
  for (const brand of companyBrandsFolded) {
    allow.add(brand);
  }
  return allow;
}

function buildCompanyBrandRegex(companyBrandsFolded: readonly string[]): RegExp | null {
  if (companyBrandsFolded.length === 0) {
    return null;
  }
  const body = companyBrandsFolded.map((k) => escapeRegex(k).replace(/ /g, '\\s+')).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, 'gu');
}

const ENTITY_OR_PLACE_PREFIX_RE =
  /(?:công\s*ty|cty|ctcp|tnhh|cổ\s*phần|doanh\s*nghiệp|hộ\s*kinh\s*doanh|cửa\s*hàng|nhà\s*hàng|khách\s*sạn|xưởng|nhà\s*máy|trung\s*tâm|học\s*viện|trường|phòng\s*khám|nhà\s*thuốc|bệnh\s*viện|showroom|tiệm(?:\s*vàng)?|quán|chuỗi|tập\s*đoàn|thương\s*hiệu|nhãn\s*hàng|nhãn\s*hiệu|hãng|đối\s*thủ|đại\s*lý|cơ\s*sở|hợp\s*tác\s*xã|phở|bún|cơm|bánh|trà|cà\s*phê|đường|phố|ngõ|hẻm|phường|xã|quận|huyện|thị\s*xã|tỉnh|thành\s*phố|tp\.?|cầu|chợ|đền|chùa|sân\s*bay|bến\s*xe|khu\s*công\s*nghiệp|kcn)\s*$/iu;

const SHOP_OR_FOOD_BEFORE_HONORIFIC_RE =
  /(?:trà|đường|phố|cầu|chợ|đền|chùa|ấp|xã|phường|huyện|tỉnh)\s*$/iu;

const ENTITY_FIRST_WORD_RE =
  /^(?:Công|Cửa|Xưởng|Trung|Nhà|Phòng|Tập|Chuỗi|Hợp|Doanh|Trường|Học|Tiệm|Quán|Bệnh|Thương|Chi|Văn\s+phòng|Ban|Bộ|Sở|Showroom|Shop|Kho|Đội|Nhóm|Khối|Hộ|Phở|Bún|Bánh|Trà|Cà|Giám\s+đốc|Tổng\s+giám\s+đốc|Phó\s+giám\s+đốc|Trưởng\s+phòng|Kế\s+toán|Thủ\s+kho|Thủ\s+quỹ|Chủ|Nhân\s+viên|Quản\s+lý|Khách(?:\s+hàng)?|Đối\s+tác|Ngân\s+hàng)(?![\p{L}])/u;

const VN_SURNAMES_DIACRITIC =
  'Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý|Đinh|Đoàn|Lâm|Mai|Trịnh|Đào|Cao|Hà|Lưu|Lương|Tạ|Châu|Tô|Thái|Kiều|Quách|Từ|Vương|Tăng|Đàm|Chu|La|Tống|Triệu|Bạch|Khương|Nghiêm';

const VN_SURNAMES_LOWER_STRICT =
  'nguyễn|trần|lê|phạm|hoàng|huỳnh|phan|vũ|võ|đặng|bùi|đỗ|ngô|dương|đinh|đoàn|trịnh|lưu|lương|kiều|quách|vương|nghiêm';

const VN_SURNAMES_ASCII_CAP =
  'Nguyen|Tran|Le|Pham|Hoang|Huynh|Phan|Vu|Vo|Dang|Bui|Do|Ho|Ngo|Duong|Ly|Dinh|Doan|Lam|Mai|Trinh|Dao|Cao|Luu|Luong|Ta|Chau|To|Thai|Kieu|Quach|Tu|Vuong|Tang';

const VN_MIDDLES_DIACRITIC =
  'Văn|Thị|Hữu|Đức|Minh|Quốc|Thanh|Ngọc|Hoàng|Xuân|Thu|Anh|Tuấn|Quang|Công|Đình|Trọng|Bá|Gia|Bảo|Khánh|Phương|Thùy|Mỹ|Kim|Hồng|Nhật|Duy|Hải|Thành|Tiến|Mạnh|Việt|Nam|Tấn|Phúc|Khắc|Sỹ|Sĩ|Đăng|Bích|Diệu|Tuyết|Lan|Thảo|Nguyên|Chí|Thế|Đắc|Vĩnh|Phước|Lộc|Tài|Trí|Tâm|Thiện|Hiếu|Nghĩa|Trung|Kiên|Cường|Dũng|Hùng|Long|Sơn|Tùng|Linh|Hương|Trang|Ngân|Nhung|Yến|Hà|Châu|Giang|Khôi|Khải|Khang|Khiêm|Phát|Quân|Quý|Thắng|Thịnh|Thuận|Toàn|Triết|Trường|Tường|Uyên|Vân|Vinh|Vũ|Lê|Nguyễn|Trần|Phạm';

const VN_MIDDLES_LOWER_STRICT =
  'văn|thị|hữu|đức|quốc|ngọc|xuân|tuấn|quang|đình|trọng|bá|gia|khánh|thùy|nhật|duy|mạnh|khắc|sỹ|bích|diệu|nguyên';

const VN_MIDDLES_ASCII_CAP =
  'Van|Thi|Huu|Duc|Minh|Quoc|Thanh|Ngoc|Hoang|Xuan|Thu|Anh|Tuan|Quang|Cong|Dinh|Trong|Ba|Gia|Bao|Khanh|Phuong|Thuy|My|Kim|Hong|Nhat|Duy|Hai|Thanh|Tien|Manh|Viet|Nam|Tan|Phuc|Khac|Sy|Dang|Bich|Dieu|Tuyet|Nguyen|Chi|The|Vinh|Phuoc';

const VN_SURNAMES_UPPER = `${VN_SURNAMES_DIACRITIC.toUpperCase()}|${VN_SURNAMES_ASCII_CAP.toUpperCase()}`;
const VN_MIDDLES_UPPER = `${VN_MIDDLES_DIACRITIC.toUpperCase()}|${VN_MIDDLES_ASCII_CAP.toUpperCase()}`;

const STANDALONE_TITLE_VN_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${VN_SURNAMES_DIACRITIC})\s+(?:${VN_MIDDLES_DIACRITIC})(?:\s+\p{Lu}\p{Ll}+){1,2}(?![\p{L}\p{N}])`,
  'gu',
);

const STANDALONE_ASCII_VN_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${VN_SURNAMES_ASCII_CAP})\s+(?:${VN_MIDDLES_ASCII_CAP})(?:\s+[A-Z][a-z]{1,9}){1,2}(?![\p{L}\p{N}])`,
  'gu',
);

const STANDALONE_UPPER_VN_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${VN_SURNAMES_UPPER})\s+(?:${VN_MIDDLES_UPPER})(?:\s+\p{Lu}{2,9}){1,2}(?![\p{L}\p{N}])`,
  'gu',
);

const LOWER_GIVEN_STOPWORDS =
  'là|gọi|nói|đã|đang|sẽ|có|và|ở|tại|cho|của|bên|làm|đi|về|mới|cũ|báo|hỏi|xem|gửi|nhận|thu|chi|bán|mua|cần|muốn|phải|vừa|cũng|vẫn|chưa|không|rất|nhiều|ít';

const STANDALONE_LOWER_VN_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${VN_SURNAMES_LOWER_STRICT})\s+(?:${VN_MIDDLES_LOWER_STRICT})\s+(?!(?:${LOWER_GIVEN_STOPWORDS})(?![\p{L}]))\p{Ll}{2,8}(?![\p{L}\p{N}])`,
  'gu',
);

const VN_SURNAMES_ASCII_LOWER =
  'nguyen|tran|le|pham|hoang|huynh|phan|vu|vo|dang|bui|ho|ngo|duong|dinh|doan|trinh|luu|luong|kieu|quach|vuong|nghiem';

const VN_MIDDLES_ASCII_LOWER =
  'van|thi|huu|duc|minh|quoc|thanh|ngoc|hoang|xuan|thu|anh|tuan|quang|cong|dinh|trong|ba|gia|bao|khanh|phuong|thuy|my|kim|hong|nhat|duy|hai|tien|manh|viet|nam|tan|phuc|khac|sy|dang|bich|dieu|tuyet|nguyen|chi|the|vinh|phuoc';

const ASCII_LOWER_GIVEN_STOPWORDS =
  'la|goi|noi|da|dang|se|co|va|tai|cho|cua|ben|lam|di|ve|moi|cu|bao|hoi|xem|gui|nhan|thu|chi|ban|mua|can|muon|phai|vua|cung|van|chua|khong|rat|nhieu|it|truong|phan|xa|tran|su|viec|hang|tien|don|hop|dong';

const STANDALONE_ASCII_LOWER_VN_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${VN_SURNAMES_ASCII_LOWER})\s+(?:${VN_MIDDLES_ASCII_LOWER})\s+(?!(?:${ASCII_LOWER_GIVEN_STOPWORDS})(?![a-z]))[a-z]{2,9}(?![\p{L}\p{N}])`,
  'gu',
);

const LABELED_NAME_RE =
  /(?<![\p{L}\p{N}])((?:chủ\s+sở\s+hữu|người\s+đại\s+diện|đại\s+diện\s+pháp\s+luật|tổng\s+giám\s+đốc|phó\s+giám\s+đốc|giám\s+đốc|trưởng\s+phòng|chủ\s+tịch|kế\s+toán\s+trưởng|kế\s+toán|thủ\s+kho|thủ\s+quỹ|bác\s+s[ĩỹ]|dược\s+s[ĩỹ]|kỹ\s+sư|luật\s+sư|cô\s+giáo|thầy\s+giáo|bác\s+tài|quản\s+lý|người\s+liên\s+hệ|họ\s+và\s+tên|họ\s+tên|tên\s+là|tên|chủ\s+quán|chủ\s+xưởng|chủ\s+tiệm|founder|co-founder|ceo|cfo)[ \t]*:[ \t]*)((?:\p{Lu}[\p{Ll}\p{Lu}]*)(?:[ \t]+\p{Lu}[\p{Ll}\p{Lu}]*){0,4})(?![\p{L}\p{N}])/giu;

const ROLE_OR_SELF_INTRO_NAME_RE =
  /(?<![\p{L}\p{N}])((?:[Tt]ôi\s+là|[Mm]ình\s+là|[Ee]m\s+là|[Tt]ên\s+tôi\s+là|[Tt]ên\s+là|[Tt]ên|[Gg]ọi\s+cho|[Bb]áo\s+cho|[Cc]huyển\s+cho|[Nn]hắn\s+cho|[Gg]ửi\s+cho|[Nn]hờ|bảo|Bảo|[Gg]ặp|[Hh]ỏi|[Pp]hụ\s+trách\s+bởi|[Đđ]iều\s+hành\s+bởi|[Ss]áng\s+lập\s+bởi|[Ff]ounder|[Cc]o-founder|CEO|CFO|[Tt]ổng\s+giám\s+đốc|[Pp]hó\s+giám\s+đốc|[Gg]iám\s+đốc|[Tt]rưởng\s+phòng|[Cc]hủ\s+tịch|[Kk]ế\s+toán\s+trưởng|[Kk]ế\s+toán|[Tt]hủ\s+kho|[Tt]hủ\s+quỹ|[Bb]ác\s+s[ĩỹ]|[Dd]ược\s+s[ĩỹ]|[Kk]ỹ\s+sư|[Ll]uật\s+sư|[Cc]ô\s+giáo|[Tt]hầy\s+giáo|[Bb]ác\s+tài)(?:[ \t]+là)?[ \t]+)(\p{Lu}\p{Ll}+(?:[ \t]+\p{Lu}\p{Ll}+){0,3})(?![\p{L}\p{N}])/gu;

const HONORIFIC_NAME_RE =
  /(?<![\p{L}\p{N}/])((?:[Ll]iên\s+hệ\s+)?(?:[Aa]nh|[Cc]hị|[Ôô]ng|[Bb]à|[Cc]ô|[Cc]hú|[Bb]ác|[Tt]hầy|[Ee]m|[Bb]ạn|[Dd]ì|[Cc]ậu)(?!\s*\/)[ \t]+)(?!(?:chị|em|ấy|ta|nhà|mình)(?![\p{L}]))(\p{Lu}\p{Ll}+(?:[ \t]+\p{Lu}\p{Ll}+){0,3})(?![\p{L}\p{N}])/gu;

/** M3 & mn-A: Danh xưng tiếng Anh phân biệt hoa/thường để không che nhầm "MS Excel", "miss you", "dr pepper". */
const ENGLISH_HONORIFIC_NAME_RE =
  /(?<![\p{L}\p{N}])((?:Mr|Mrs|Ms|Miss|Dr|Prof)(?:\.[ \t]+|[ \t]+))(\p{Lu}[\p{Ll}a-z]+(?:[ \t]+\p{Lu}[\p{Ll}a-z]+){0,3}|[\p{Ll}a-z]{2,14})(?![\p{L}\p{N}])/gu;

const HONORIFIC_LOWER_DIACRITIC_RE =
  /(?<![\p{L}\p{N}/])((?:[Ll]iên\s+hệ\s+)?(?:[Aa]nh|[Cc]hị|[Ôô]ng|[Bb]à|[Cc]ô|[Cc]hú|[Bb]ác|[Tt]hầy|[Ee]m|[Bb]ạn|[Dd]ì|[Cc]ậu)(?!\s*\/)[ \t]+)([\p{Ll}a-z]{2,11})(?![\p{L}\p{N}])/gu;

const HONORIFIC_LOWER_ASCII_RE =
  /(?<![\p{L}\p{N}/])((?:[Ll]ien\s+he\s+)?(?:[Aa]nh|[Cc]hi|[Oo]ng|[Bb]a|[Cc]o|[Cc]hu|[Bb]ac|[Tt]hay|[Ee]m)(?!\s*\/)[ \t]+)([a-z]{2,11})(?![\p{L}\p{N}])/gu;

/** Danh sách dương ~250 tên riêng tiếng Việt phổ biến (chữ thường có dấu) cho luật danh xưng chữ thường (M3). */
const VN_GIVEN_NAME_LIST_DIACRITIC: readonly string[] = [
  'an', 'anh', 'âm', 'ân', 'bách', 'bắc', 'bảo', 'bằng', 'bình', 'bích', 'bửu',
  'cảnh', 'châu', 'chi', 'chiến', 'chính', 'chương', 'công', 'cúc', 'cường',
  'danh', 'dân', 'diễm', 'diệp', 'diệu', 'doanh', 'du', 'duẩn', 'dung', 'dũng', 'duy', 'duyên', 'dương',
  'đạt', 'đăng', 'đình', 'định', 'đoàn', 'đông', 'đức', 'được',
  'giang', 'giáp', 'giao',
  'hà', 'hải', 'hân', 'hạnh', 'hằng', 'hào', 'hậu', 'hiền', 'hiển', 'hiệp', 'hiếu', 'hoa', 'hòa', 'hoài', 'hoan', 'hoàn', 'hoàng', 'hồng', 'huệ', 'hùng', 'hưng', 'hương', 'hường', 'hữu', 'huy', 'huyền', 'huỳnh',
  'kha', 'khải', 'khang', 'khánh', 'khanh', 'khiêm', 'khoa', 'khôi', 'khương', 'kiên', 'kiệt', 'kiều', 'kim', 'kỳ',
  'lam', 'lâm', 'lan', 'lành', 'lệ', 'liêm', 'liên', 'liễu', 'linh', 'lĩnh', 'loan', 'lộc', 'lợi', 'long', 'luân', 'lực', 'lương', 'ly', 'lý',
  'mai', 'mạnh', 'mẫn', 'minh', 'mỹ',
  'nam', 'nga', 'ngà', 'ngân', 'nghi', 'nghị', 'nghĩa', 'ngọc', 'nguyên', 'nguyệt', 'nhã', 'nhàn', 'nhân', 'nhật', 'nhi', 'nhiên', 'như', 'nhung', 'ninh', 'nương',
  'oanh',
  'phi', 'phong', 'phú', 'phúc', 'phụng', 'phước', 'phương', 'phượng',
  'quân', 'quang', 'quốc', 'quý', 'quyên', 'quyến', 'quyết', 'quỳnh',
  'sang', 'sáng', 'sáu', 'sinh', 'sĩ', 'sơn', 'sỹ',
  'tài', 'tâm', 'tân', 'tấn', 'thạch', 'thái', 'thắng', 'thanh', 'thành', 'thảo', 'thế', 'thiện', 'thịnh', 'thọ', 'thoa', 'thơ', 'thu', 'thư', 'thuận', 'thuần', 'thương', 'thúy', 'thùy', 'thủy', 'thụy', 'tiên', 'tiến', 'tiệp', 'tín', 'toàn', 'toản', 'trang', 'trâm', 'trân', 'trí', 'triết', 'triều', 'trinh', 'trình', 'trọng', 'trúc', 'trung', 'trường', 'tú', 'tuấn', 'tuệ', 'tùng', 'tư', 'tươi', 'tường', 'tuyên', 'tuyết',
  'uyên',
  'vân', 'vi', 'vĩ', 'việt', 'vinh', 'vĩnh', 'vũ', 'vương', 'vượng', 'vy',
  'xuân', 'yên', 'yến',
];

const VN_GIVEN_NAMES_DIACRITIC = new Set<string>(
  VN_GIVEN_NAME_LIST_DIACRITIC.map((n) => n.normalize('NFC')),
);

const AMBIGUOUS_TWO_LETTER_ASCII = new Set(['co', 'do', 'la', 'to', 'tu', 'bo', 'mo', 'so', 'lo', 'du']);

const VN_GIVEN_NAMES_ASCII = new Set<string>(
  VN_GIVEN_NAME_LIST_DIACRITIC.map((n) => foldPiiText(n.normalize('NFC'))).filter(
    (n) => !AMBIGUOUS_TWO_LETTER_ASCII.has(n),
  ),
);

/**
 * MJ-A: Chỉ giữ các hậu tố tạo địa danh, tổ chức hoặc danh từ kinh doanh cố định, so khớp ĐÚNG dấu thanh và hoa/thường
 * (ví dụ "Hoa Kỳ" khớp "Kỳ", không bao giờ khớp động từ "ký" trong "Hoa ký hợp đồng"; "phụ" không bao giờ gộp sang "phú"/"phu").
 */
const HONORIFIC_COMPOUND_TAILS = new Map<string, ReadonlySet<string>>([
  ['nhân', new Set(['viên', 'sự', 'công', 'lực', 'khẩu', 'loại', 'dân'])],
  ['ngân', new Set(['hàng', 'sách', 'quỹ'])],
  ['công', new Set(['ty', 'nhân', 'trình', 'việc', 'nghệ', 'nợ', 'suất', 'đoàn', 'cụ', 'tác'])],
  ['bảo', new Set(['hiểm', 'hành', 'vệ', 'mật', 'trì', 'quản'])],
  ['tài', new Set(['khoản', 'chính', 'sản', 'xế', 'liệu', 'nguyên', 'năng', 'vụ'])],
  ['thành', new Set(['viên', 'phần', 'phẩm', 'phố', 'lập', 'công', 'tích', 'quả', 'tựu'])],
  ['an', new Set(['toàn', 'ninh'])],
  ['tâm', new Set(['lý', 'điểm', 'trạng'])],
  ['tiến', new Set(['độ', 'triển'])],
  ['thu', new Set(['nhập', 'hồi', 'chi', 'mua', 'ngân', 'phí', 'thuế'])],
  ['đông', new Set(['nam', 'Nam', 'Anh'])],
  ['hằng', new Set(['ngày', 'tháng', 'năm'])],
  ['hải', new Set(['quan', 'sản', 'cảng', 'phận', 'đảo', 'ngoại', 'quân', 'Phòng', 'Dương'])],
  ['lợi', new Set(['nhuận', 'ích', 'thế', 'tức', 'suất'])],
  ['hoa', new Set(['hồng', 'quả', 'màu', 'tiêu', 'Kỳ', 'Sen'])],
  ['bình', new Set(['quân', 'Dương', 'Thuận', 'Định', 'Phước'])],
  ['phong', new Set(['cách', 'bì', 'tục', 'Điền'])],
  ['tín', new Set(['dụng', 'hiệu', 'chấp', 'thác'])],
  ['nghĩa', new Set(['vụ'])],
  ['thắng', new Set(['lợi'])],
  ['hạnh', new Set(['phúc'])],
  ['phúc', new Set(['lợi'])],
  ['trung', new Set(['tâm', 'bình', 'ương', 'gian', 'Quốc'])],
  ['nhật', new Set(['Bản'])],
  ['hòa', new Set(['vốn', 'Bình', 'Phát'])],
  ['cường', new Set(['độ', 'quốc'])],
  ['thịnh', new Set(['vượng'])],
  ['phát', new Set(['triển', 'hành'])],
  ['mỹ', new Set(['phẩm', 'thuật', 'nghệ', 'Tho'])],
  ['lâm', new Set(['sản', 'nghiệp', 'Đồng'])],
  ['nam', new Set(['giới', 'Bộ', 'Định', 'Á'])],
  ['long', new Set(['An', 'Thành'])],
  ['quang', new Set(['Trung'])],
  ['quân', new Set(['đội', 'sự', 'nhân'])],
  ['văn', new Set(['phòng', 'hóa', 'bản', 'kiện', 'phẩm'])],
  ['xuân', new Set(['Thủy'])],
  ['yến', new Set(['sào'])],
  ['đức', new Set(['Giang', 'Quốc'])],
  ['định', new Set(['mức', 'kỳ', 'khoản', 'lượng'])],
  ['quyết', new Set(['toán', 'nghị'])],
  ['kim', new Set(['loại', 'ngạch'])],
  ['lan', new Set(['can'])],
  ['linh', new Set(['kiện'])],
  ['nguyên', new Set(['tắc', 'liệu', 'nhân'])],
  ['phương', new Set(['án', 'pháp', 'tiện'])],
  ['khoa', new Set(['học'])],
  ['sơn', new Set(['La', 'Hà'])],
  ['thảo', new Set(['mộc', 'dược'])],
  ['trang', new Set(['trại', 'web'])],
]);

/** Chỉ dùng khi CẢ hai từ liên tiếp đều viết không dấu ASCII ("chi nhan vien", "anh ngan hang", "van ban"). */
const ASCII_COMPOUND_TAILS = new Map<string, ReadonlySet<string>>([
  ['nhan', new Set(['vien', 'su', 'cong', 'luc', 'khau', 'loai', 'dan'])],
  ['ngan', new Set(['hang', 'sach', 'quy'])],
  ['cong', new Set(['ty', 'nhan', 'trinh', 'viec', 'nghe', 'no', 'suat', 'doan', 'cu', 'tac'])],
  ['bao', new Set(['hiem', 'hanh', 've', 'mat', 'tri', 'quan'])],
  ['tai', new Set(['khoan', 'chinh', 'san', 'xe', 'lieu', 'nguyen', 'vu'])],
  ['thanh', new Set(['vien', 'phan', 'pham', 'pho', 'lap', 'cong'])],
  ['an', new Set(['toan', 'ninh'])],
  ['tam', new Set(['ly', 'diem', 'trang'])],
  ['thu', new Set(['nhap', 'hoi'])],
  ['hai', new Set(['quan', 'san', 'cang'])],
  ['loi', new Set(['nhuan', 'ich', 'the'])],
  ['hoa', new Set(['hong', 'qua'])],
  ['binh', new Set(['quan'])],
  ['phong', new Set(['cach'])],
  ['tin', new Set(['dung', 'hieu'])],
  ['nghia', new Set(['vu'])],
  ['thang', new Set(['loi'])],
  ['hanh', new Set(['phuc'])],
  ['phuc', new Set(['loi'])],
  ['trung', new Set(['tam', 'binh', 'uong'])],
  ['cuong', new Set(['do'])],
  ['thinh', new Set(['vuong'])],
  ['phat', new Set(['trien', 'hanh'])],
  ['my', new Set(['pham', 'thuat'])],
  ['lam', new Set(['san', 'nghiep'])],
  ['van', new Set(['phong', 'hoa', 'ban', 'kien', 'pham'])],
  ['lan', new Set(['can'])],
]);

/** mn-1 & mn-B: Cặp (danh xưng + từ có dấu) là danh từ/động từ ghép cố định ("bác sĩ", "bác tài", "chú trọng", "cô giáo", "thầy giáo"...). */
const DIACRITIC_HONORIFIC_COLLISION_PAIRS = new Set<string>([
  'bác sĩ',
  'bác sỹ',
  'bác tài',
  'chú trọng',
  'anh dũng',
  'cô giáo',
  'thầy giáo',
]);

/** Cặp từ không dấu phổ biến trùng với (danh xưng không dấu + tên riêng không dấu). */
const ASCII_HONORIFIC_COLLISION_PAIRS = new Set<string>([
  'anh chi', 'ong ba', 'co chu', 'chu bac',
  'chi phi', 'chi nhanh', 'chi tiet', 'chi tieu', 'chi bo', 'chi cuc', 'chi hoi', 'chi vien',
  'co the', 'co dong', 'co quan', 'co truong', 'co khi', 'co thanh', 'co phan',
  'chu dong', 'chu quan', 'chu truong', 'chu nghia', 'chu ky', 'chu tai',
  'ba nam', 'ba thang', 'anh sang',
]);

/** ~180 tên riêng tiếng Anh / quốc tế phổ biến cho luật tên nước ngoài (M4.2). */
const EN_GIVEN_NAME_LIST_CAP: readonly string[] = [
  'Aaron', 'Adam', 'Adrian', 'Alan', 'Albert', 'Alex', 'Alexander', 'Alice', 'Amanda', 'Amber',
  'Amy', 'Andrea', 'Andrew', 'Angela', 'Anna', 'Anne', 'Anthony', 'Arthur', 'Ashley', 'Austin',
  'Barbara', 'Ben', 'Benjamin', 'Betty', 'Bill', 'Billy', 'Bob', 'Brandon', 'Brian', 'Bruce', 'Bryan',
  'Carl', 'Carol', 'Carolyn', 'Catherine', 'Charles', 'Charlotte', 'Cheryl', 'Chris', 'Christian',
  'Christina', 'Christine', 'Christopher', 'Cindy', 'Claire', 'Craig', 'Cynthia',
  'Dan', 'Daniel', 'David', 'Deborah', 'Debra', 'Dennis', 'Derek', 'Diana', 'Diane', 'Donald',
  'Donna', 'Doris', 'Dorothy', 'Douglas', 'Dylan',
  'Edward', 'Elizabeth', 'Emily', 'Emma', 'Eric', 'Ethan', 'Eugene', 'Eva', 'Evelyn',
  'Frank', 'Gabriel', 'Gary', 'George', 'Gerald', 'Gloria', 'Grace', 'Greg', 'Gregory',
  'Hannah', 'Harold', 'Harry', 'Heather', 'Helen', 'Henry',
  'Ian', 'Jack', 'Jacob', 'James', 'Jane', 'Janet', 'Janice', 'Jason', 'Jean', 'Jeff', 'Jeffrey',
  'Jennifer', 'Jeremy', 'Jerry', 'Jesse', 'Jessica', 'Jim', 'Joan', 'Joe', 'John', 'Johnny',
  'Jonathan', 'Jordan', 'Jose', 'Joseph', 'Joshua', 'Joyce', 'Juan', 'Judith', 'Judy', 'Julia',
  'Julie', 'Justin',
  'Karen', 'Kate', 'Katherine', 'Kathleen', 'Kathryn', 'Katie', 'Keith', 'Kelly', 'Ken', 'Kenneth',
  'Kevin', 'Kimberly', 'Kyle',
  'Larry', 'Laura', 'Lauren', 'Lawrence', 'Leo', 'Leonard', 'Liam', 'Linda', 'Lisa', 'Logan',
  'Lori', 'Louis', 'Lucas', 'Lucy', 'Luke',
  'Madison', 'Margaret', 'Maria', 'Marie', 'Marilyn', 'Mark', 'Martha', 'Martin', 'Mary', 'Mason',
  'Matt', 'Matthew', 'Megan', 'Melissa', 'Michael', 'Michelle', 'Mike',
  'Nancy', 'Natalie', 'Nathan', 'Nicholas', 'Nick', 'Nicole', 'Noah',
  'Olivia', 'Owen',
  'Pamela', 'Pat', 'Patricia', 'Patrick', 'Paul', 'Peter', 'Philip',
  'Rachel', 'Ralph', 'Randy', 'Raymond', 'Rebecca', 'Richard', 'Rick', 'Robert', 'Robin', 'Roger',
  'Ronald', 'Rose', 'Roy', 'Russell', 'Ruth', 'Ryan',
  'Sam', 'Samantha', 'Samuel', 'Sandra', 'Sara', 'Sarah', 'Scott', 'Sean', 'Sharon', 'Shirley',
  'Simon', 'Sophia', 'Stephanie', 'Stephen', 'Steve', 'Steven', 'Susan',
  'Taylor', 'Teresa', 'Terry', 'Theresa', 'Thomas', 'Tim', 'Timothy', 'Tom', 'Tony', 'Tyler',
  'Victoria', 'Vincent', 'Virginia',
  'Walter', 'Wayne', 'Will', 'William', 'Zachary',
];

const EN_GIVEN_NAMES_LOWER = new Set<string>(EN_GIVEN_NAME_LIST_CAP.map((n) => n.toLowerCase()));

const FOREIGN_FULL_NAME_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${EN_GIVEN_NAME_LIST_CAP.join('|')})(?:[ \t]+[A-Z][a-z]{1,18}){1,2}(?![\p{L}\p{N}])`,
  'gu',
);

const VN_GIVEN_ASCII_CAP_ALL = [...VN_GIVEN_NAMES_ASCII]
  .map((n) => `${n[0].toUpperCase()}${n.slice(1)}`)
  .sort((a, b) => b.length - a.length);

const VN_GIVEN_ASCII_CAP_LEAD_BODY = VN_GIVEN_ASCII_CAP_ALL.filter((w) => w !== 'Anh')
  .map(escapeRegex)
  .join('|');
const VN_GIVEN_ASCII_CAP_ANY_BODY = VN_GIVEN_ASCII_CAP_ALL.map(escapeRegex).join('|');

/** M4.2: Họ tên người Việt viết không dấu theo trật tự phương Tây ("Tuan Nguyen", "Tuan Anh Nguyen", "Lan Tran"). */
const WESTERN_VN_NAME_RE = new RegExp(
  String.raw`(?<!\p{Lu}\p{Ll}+[ \t]+)(?<![\p{L}\p{N}])(?:${VN_GIVEN_ASCII_CAP_LEAD_BODY})(?:[ \t]+(?:${VN_GIVEN_ASCII_CAP_ANY_BODY}))?[ \t]+(?:${VN_SURNAMES_ASCII_CAP})(?![\p{L}\p{N}])`,
  'gu',
);

const ENGLISH_CUE_NAME_RE =
  /(?<![\p{L}\p{N}])((?:[Mm]y[ \t]+name[ \t]+is|[Cc]all|[Cc]ontact|[Bb]est[ \t]+regards|[Kk]ind[ \t]+regards|[Ww]arm[ \t]+regards|[Rr]egards|[Tt]hank[ \t]+you|[Tt]hanks|[Ss]incerely|[Cc]heers|[Dd]ear|[Ff]rom)(?:[ \t]*[:,][ \t]*\r?\n?[ \t]*|[ \t]+))((?:[A-Z][a-z]{1,18}\.?(?:[ \t]*:[ \t]*|[ \t]+)){0,3}[A-Z][a-z]{1,18}\.?(?:[ \t]+[A-Z][a-z]{1,18}){0,2})(?![\p{L}\p{N}])/gu;

/** Các thực thể không bao giờ là tên riêng tiếng Anh (ngày/tháng, quốc gia/thành phố, nền tảng phần mềm/thương mại, đại từ). */
const HARD_NON_PERSON_EN_LOWER = new Set<string>([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'vietnam', 'hanoi', 'saigon', 'danang', 'china', 'japan', 'korea', 'singapore', 'thailand', 'america', 'europe', 'asia',
  'excel', 'office', 'word', 'google', 'shopee', 'lazada', 'tiktok', 'facebook', 'zalo', 'misa', 'kiotviet', 'sapo',
  'samsung', 'apple', 'dell', 'hyundai', 'lotte', 'airlines',
  'us', 'me', 'you', 'all', 'everyone', 'here', 'now', 'today', 'tomorrow',
]);

/** mn-A: Danh xưng tiếng Anh (có hoặc không có dấu chấm) đứng ngay sau từ khóa cue. */
const CUE_ENGLISH_TITLE_LOWER = new Set<string>(['mr', 'mrs', 'ms', 'miss', 'dr', 'prof']);

/**
 * MJ-B: Từ chỉ chức danh / nhãn giao diện có thể đứng ngay sau cue ("Contact Person Sarah", "Call Manager David",
 * "Contact Information", "Thanks, Form"). Chỉ dùng để bóc từ dẫn đầu sau cue, KHÔNG bao giờ phủ quyết họ tên có tên đầu thuộc EN_GIVEN_NAMES_LOWER.
 */
const CUE_STRIPPABLE_LABELS_LOWER = new Set<string>([
  ...CUE_ENGLISH_TITLE_LOWER,
  'person', 'manager', 'management', 'lead', 'leader', 'team', 'customer', 'client',
  'service', 'services', 'support', 'engineer', 'sales', 'admin', 'staff', 'director',
  'officer', 'agent', 'assistant', 'representative', 'rep',
  'information', 'info', 'details', 'detail', 'form', 'page', 'number', 'phone',
  'email', 'address', 'department', 'dept', 'desk', 'center', 'centre', 'board', 'list',
]);

/** MJ-B: Chỉ miễn trừ tên không có cue khi từ kế tiếp là hậu tố pháp nhân doanh nghiệp (bỏ các danh từ sản phẩm chung). */
const CORPORATE_SUFFIX_LOWER = new Set<string>([
  'foundation', 'inc', 'ltd', 'llc', 'corp', 'corporation', 'holdings',
  'co', 'company', 'group', 'brands', 'plc', 'limited',
]);

/** MJ-B: Thương hiệu nổi tiếng trùng hình thái tên người, chỉ miễn trừ khi KHÔNG có từ khóa chỉ người đứng trước. */
const FAMOUS_PERSON_BRANDS_FOLDED = new Set<string>([
  'mary kay',
  'louis vuitton',
  'jack daniels',
  'jack daniel',
  'johnnie walker',
  'tom ford',
  'calvin klein',
  'ralph lauren',
  'hugo boss',
  'estee lauder',
  'marc jacobs',
  'michael kors',
  'tommy hilfiger',
  'martin guitar',
  'ben & jerry',
  'ben and jerry',
]);

const PERSON_CUE_PREFIX_RE =
  /(?<![\p{L}\p{N}])(?:my[ \t]+name[ \t]+is|call|contact|from[ \t]*:|best[ \t]+regards|kind[ \t]+regards|warm[ \t]+regards|regards|thank[ \t]+you|thanks|sincerely|cheers|dear)(?:[ \t]*[:,][ \t]*\r?\n?[ \t]*|[ \t]+)(?:[A-Za-z]{1,18}\.?(?:[ \t]*:[ \t]*|[ \t]+)){0,3}$/iu;

const SINGLE_WORD_COUNTRY_FOLDED = new Set<string>([
  'duc', 'my', 'phap', 'nhat', 'anh', 'nga', 'uc', 'trung', 'han', 'thai',
]);

/** Tệp nhị phân dạng data URI, thẻ ảnh hoặc tên tệp ảnh cá nhân. Giữ nguyên logo.svg công khai. */
const INLINE_FILE_OR_IMAGE_RE =
  /<img\b[^>]{0,2000}>|!\[[^\]]{0,240}\]\([^)]{1,1000}\)|data:(?:image|application|audio|video)\/[a-z0-9.+-]{1,64};base64,[a-z0-9+/=\s]{1,200000}|\bhttps?:\/\/[^\s"'<>]{1,500}\.(?:jpg|jpeg|png|webp|gif|heic|avif)(?:\?[^\s"'<>]{0,300})?|\b(?:[\w.-]{1,60}\/){0,8}(?:avatar|chan-dung|portrait|selfie|cccd|cmnd)[\w-]{0,60}\.svg\b|\b(?:[\w.-]{1,60}\/){0,8}[\w-]{1,120}\.(?:jpg|jpeg|png|webp|gif|heic|avif)\b/giu;

const EMAIL_RE =
  /(?<![\p{L}\p{N}._%+-])(?:mailto:)?[\p{L}\p{N}._%+-]{1,120}@[\p{L}\p{N}-]{1,120}(?:\.[\p{L}\p{N}-]{1,63})*\.[\p{L}]{2,24}/gu;

const ADDRESS_RE =
  /(?<![\p{L}\p{N}])((?:địa\s+chỉ|đ\/c|số\s+nhà)(?![\p{L}\p{N}])[\s:.-]*)([^\n;|"[\]]{1,220}?[\p{L}\p{N}])(?=\.(?:\s|$)|[\n;|"[\]]|$)/giu;

const BANK_ACCOUNT_RE =
  /(?<![\p{L}\p{N}])((?:số\s+tài\s+khoản|tài\s+khoản|số\s*tk|stk|tk)(?![\p{L}\p{N}])[^\p{N}\n[]{0,30}?)(\d(?:[ .-]?\d){5,18})(?!\d)/giu;

const LABELED_PERSONAL_TAX_RE =
  /(?<![\p{L}\p{N}])((?:mst|mã\s+số\s+thuế)\s+cá\s+nhân(?![\p{L}\p{N}])[\s:.-]*)(\d{10,13}(?:-\d{3})?)(?!\d)/giu;

const LABELED_ID_CARD_RE =
  /(?<![\p{L}\p{N}])((?:số\s+)?(?:cccd|cmnd|căn\s+cước(?:\s+công\s+dân)?|chứng\s+minh(?:\s+nhân\s+dân|\s+thư)?)(?![\p{L}\p{N}])[\s:.-]*)(\d(?:[ .-]?\d){8,11})(?!\d)/giu;

/** CCCD 12 chữ số của Việt Nam luôn mở đầu bằng mã tỉnh/quốc gia 0xx; tránh nuốt số tiền 100..999 tỷ viết nguyên đồng. */
const CCCD_STANDALONE_RE =
  /(?<![\d.])(?:0\d{11}|0\d{2}(?: \d{3}){3}|0\d{3}(?: \d{4}){2})(?![\d.])/g;

const CHASSIS_RE =
  /(?<![\p{L}\p{N}])((?:số\s+khung|số\s+máy|số\s+vin|vin|chassis)(?![\p{L}\p{N}])[\s:.#-]*)([A-Za-z0-9][A-Za-z0-9-]{5,19}[A-Za-z0-9])(?![A-Za-z0-9])/giu;

const VIN_RE =
  /(?<![A-Za-z0-9])(?=[A-HJ-NPR-Z0-9]{0,16}\d)(?=[A-HJ-NPR-Z0-9]{0,16}[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}(?![A-Za-z0-9])/g;

const PLATE_RE =
  /(?<![\p{L}\p{N}])\d{2}[ -]?[A-Z]{1,2}\d?[ .-]?(?:\d{3}\.\d{2}|\d{4,5})(?![\p{L}\p{N}])/gu;

/**
 * Điện thoại VN chuẩn:
 * - Di động 10 số: đầu 0 / 84 / +84 / (+84) + 3|5|7|8|9 + 8 chữ số (hoặc (09x) ...)
 * - Cố định 11 số: đầu 0 / 84 / +84 / (+84) + 2 + 9 chữ số, hoặc (024)/(028)/(02xx) + 7..8 chữ số
 */
const PHONE_RE =
  /(?<![\p{N}+])(?:(?:\(\+84\)[ .-]?|\+?84[ .-]?|0[ .-]?)(?:[35789](?:[ .-]?\d){8}|2(?:[ .-]?\d){9})|\(0[35789]\d\)[ .-]?\d(?:[ .-]?\d){6}|\(02\d{1,2}\)[ .-]?\d(?:[ .-]?\d){6,7})(?!\d)/gu;

const COMPANY_TAX_CODE_LEAD_RE =
  /(?:mst|mã\s+số\s+thuế)(?!\s+cá\s+nhân)(?:\s+(?:công\s+ty|cty|doanh\s+nghiệp|dn|khách\s+hàng))?["'\s:.-]*$/iu;

const PHONE_KEYWORD_LEAD_RE =
  /(?:sđt|điện\s*thoại|hotline|di\s*động|zalo|viber|tel|phone|mobile|gọi|liên\s*hệ)\s*[:.-]?\s*$/iu;

const MONEY_LABEL_LEAD_RE =
  /(?:doanh\s*thu|tiền\s*mặt|tiền\s*két|chi\s*phí|tài\s*sản|lợi\s*nhuận|lãi\s*ròng|lãi\s*gộp|lãi|lỗ|vốn|giá\s*vốn|giá\s*bán|đơn\s*giá|giá|lương|công\s*nợ|dư\s*nợ|nợ|ngân\s*sách|hạn\s*mức|tổng\s*cộng|số\s*tiền|thuế|khấu\s*hao)\s*[:=]?\s*$/iu;

const MONEY_UNIT_TAIL_RE = /^\s*(?:đ|đồng|vnđ|vnd|usd|tỷ|tỉ|triệu|nghìn|ngàn|%)(?![\p{L}])/iu;

/** Chuỗi phân nhóm nghìn bằng dấu chấm (ví dụ 84.000.000.000, 84.123.456.789, 0.912.345.678) là tiền/số lượng, không phải SĐT. */
const THOUSAND_DOT_GROUPS_RE = /^\d{1,3}(?:\.\d{3}){2,}$/;

function isMoneyContext(matched: string, offset: number, whole: string): boolean {
  if (THOUSAND_DOT_GROUPS_RE.test(matched.trim())) {
    return true;
  }
  const after = whole.slice(offset + matched.length, offset + matched.length + 16);
  if (MONEY_UNIT_TAIL_RE.test(after)) {
    return true;
  }
  const before = whole.slice(Math.max(0, offset - 32), offset);
  if (PHONE_KEYWORD_LEAD_RE.test(before)) {
    return false;
  }
  const lastClause = before.split(/[,;.\n()]/).pop() ?? before;
  return MONEY_LABEL_LEAD_RE.test(lastClause);
}

const DIRECTORY_ROLE_NOISE_RE =
  /^(?:phu\s+trach(?:\s+bo\s+phan)?|ban\s+dieu\s+hanh|ke\s+toan(?:\s+truong)?|giam\s+doc|tong\s+giam\s+doc|quan\s+ly|nhan\s+vien|bo\s+phan|chu\s+tich|chu\s+so\s+huu)$/;

function hasCompoundBusinessTail(firstWord: string, afterText: string): boolean {
  const m = /^[ \t]+([\p{L}A-Za-z]{1,14})(?![\p{L}\p{N}])/u.exec(afterText);
  if (!m) {
    return false;
  }
  const nextWord = m[1];
  const firstLower = firstWord.toLowerCase();
  const exactTails = HONORIFIC_COMPOUND_TAILS.get(firstLower);
  if (exactTails?.has(nextWord)) {
    return true;
  }
  if (/^[A-Za-z]+$/.test(firstWord) && /^[A-Za-z]+$/.test(nextWord)) {
    const asciiTails = ASCII_COMPOUND_TAILS.get(firstLower);
    if (asciiTails?.has(nextWord.toLowerCase())) {
      return true;
    }
  }
  return false;
}

interface NameTrieNode {
  key?: string;
  next?: Map<string, NameTrieNode>;
}

interface WordNameIndex {
  root: Map<string, NameTrieNode>;
  punctRe: RegExp | null;
  /** The names with punctuation in them, to confirm the accents of what `punctRe` found. */
  punctKeys: Set<string>;
}

const PURE_WORD_TOKENS_RE = /^[\p{L}\p{N}_]+(?:\s+[\p{L}\p{N}_]+)*$/u;
const SCAN_WORD_TOKEN_RE = /[\p{L}\p{N}_]+/gu;

/**
 * mn-6: Biên dịch tập tên đã chuẩn hóa thành cây tiền tố theo từ (Word-Trie) một lần cho mỗi phiên bản tập tên,
 * giúp tra cứu 3.000+ tên trên văn bản 100k ký tự trong thời gian tuyến tính O(|text|) mà không áp trần số lượng tên.
 */
function buildWordNameIndex(nameKeys: Iterable<string>): WordNameIndex {
  const root = new Map<string, NameTrieNode>();
  const punctKeys: string[] = [];
  for (const key of nameKeys) {
    if (!key) continue;
    if (PURE_WORD_TOKENS_RE.test(key)) {
      const parts = key.split(/\s+/);
      let map = root;
      let node: NameTrieNode | undefined;
      for (const p of parts) {
        node = map.get(p);
        if (!node) {
          node = {};
          map.set(p, node);
        }
        if (!node.next) {
          node.next = new Map<string, NameTrieNode>();
        }
        map = node.next;
      }
      if (node) {
        node.key = key;
      }
    } else {
      punctKeys.push(key);
    }
  }
  let punctRe: RegExp | null = null;
  if (punctKeys.length > 0) {
    punctKeys.sort((a, b) => b.length - a.length);
    const folded = [...new Set(punctKeys.map(foldPiiText))];
    const body = folded.map((k) => escapeRegex(k).replace(/ /g, '\\s+')).join('|');
    punctRe = new RegExp(`(?<![\\p{L}\\p{N}_\\[])(?:${body})(?![\\p{L}\\p{N}_\\]])`, 'gu');
  }
  return { root, punctRe, punctKeys: new Set(punctKeys) };
}

function buildDirectoryNameIndex(names?: string[]): WordNameIndex | null {
  const keys = [
    ...new Set(
      (names ?? [])
        .map((n) => piiNameKey(String(n || '')))
        .filter((key) => {
          const folded = foldPiiText(key);
          return (
            folded.length >= 2 &&
            !STATIC_ALLOW_FOLDED.has(folded) &&
            !DIRECTORY_ROLE_NOISE_RE.test(folded)
          );
        }),
    ),
  ];
  if (keys.length === 0) {
    return null;
  }
  return buildWordNameIndex(keys);
}

function buildDirectoryTaxRegex(codes?: string[]): RegExp | null {
  const keys = [...new Set((codes ?? []).map(onlyDigits).filter((c) => c.length >= 10))];
  return keys.length ? new RegExp(`(?<!\\d)(?:${keys.join('|')})(?:-\\d{3})?(?!\\d)`, 'g') : null;
}

export function createPiiMasker(directory: PiiDirectory = {}): PiiMasker {
  const byValue = new Map<string, string>();
  const originals = new Map<string, string>();
  const counts = Object.fromEntries(PII_KINDS.map((k) => [k, 0])) as Record<PiiKind, number>;
  const issued = { ...counts };
  const reserved = new Set<string>();
  let withheldFiles = 0;

  const rawCompanyNames: string[] = [...(directory.companyNames ?? [])];
  let companyBrandsFolded = normalizeAllowedCompanyBrands(rawCompanyNames, directory.names);
  let allowSet = buildCompanyAllowSet(companyBrandsFolded);
  let companyBrandRe = buildCompanyBrandRegex(companyBrandsFolded);
  const dirNameIndex = buildDirectoryNameIndex(directory.names);
  const dirTaxRe = buildDirectoryTaxRegex(directory.taxCodes);

  /** M1 & mn-6: Tập giá trị KH đã phát của riêng masker này, biên dịch Word-Trie theo phiên bản tập tên. */
  const rawIssuedKhNames = new Set<string>();
  const knownKhKeys = new Set<string>();
  let knownKhIndex: WordNameIndex | null = null;
  let knownKhVersion = 0;
  let compiledKnownKhVersion = -1;

  function addKnownKh(key: string): void {
    if (!knownKhKeys.has(key)) {
      knownKhKeys.add(key);
      knownKhVersion += 1;
    }
  }

  function recordKnownKhName(rawName: string): void {
    const clean = normalizeSpaces(String(rawName || '').normalize('NFC'));
    if (!clean || clean.length < 2 || /^\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]$/.test(clean)) {
      return;
    }
    rawIssuedKhNames.add(clean);
    const fullFolded = normalizeSpaces(foldPiiText(clean));
    if (fullFolded.length >= 2 && !STATIC_ALLOW_FOLDED.has(fullFolded) && !DIRECTORY_ROLE_NOISE_RE.test(fullFolded)) {
      addKnownKh(piiNameKey(clean));
    }
    const words = clean.split(/\s+/);
    if (words.length >= 2) {
      const lastWord = words[words.length - 1];
      const lastFolded = normalizeSpaces(foldPiiText(lastWord));
      if (lastWord.length >= 3 && lastFolded.length >= 3 && !STATIC_ALLOW_FOLDED.has(lastFolded)) {
        addKnownKh(piiNameKey(lastWord));
      }
    }
  }

  // Nạp cả từ cuối >= 3 chữ cái của các họ tên nhiều từ trong danh bạ (ví dụ "Trần Văn Sáu" -> "Sáu").
  for (const dirName of directory.names ?? []) {
    const clean = normalizeSpaces(String(dirName || '').normalize('NFC'));
    if (/\S\s+\S/.test(clean)) {
      const words = clean.split(/\s+/);
      const lastWord = words[words.length - 1];
      const lastFolded = normalizeSpaces(foldPiiText(lastWord));
      if (lastWord.length >= 3 && lastFolded.length >= 3 && !STATIC_ALLOW_FOLDED.has(lastFolded)) {
        addKnownKh(piiNameKey(lastWord));
      }
    }
  }

  function getKnownKhNameIndex(): WordNameIndex | null {
    if (knownKhKeys.size === 0) {
      return null;
    }
    if (!knownKhIndex || compiledKnownKhVersion !== knownKhVersion) {
      knownKhIndex = buildWordNameIndex(knownKhKeys);
      compiledKnownKhVersion = knownKhVersion;
    }
    return knownKhIndex;
  }

  function addCompanyNames(names: string[]): void {
    let added = false;
    for (const n of names) {
      if (n && n.trim()) {
        rawCompanyNames.push(n);
        added = true;
      }
    }
    if (added) {
      companyBrandsFolded = normalizeAllowedCompanyBrands(rawCompanyNames, directory.names);
      allowSet = buildCompanyAllowSet(companyBrandsFolded);
      companyBrandRe = buildCompanyBrandRegex(companyBrandsFolded);
    }
  }

  const isAllowedName = (candidate: string): boolean => {
    const norm = normalizeSpaces(foldPiiText(candidate.normalize('NFC')));
    return !norm || allowSet.has(norm);
  };

  const hasStaticGazetteerPrefix = (honorificLead: string, namePart: string): boolean => {
    const leadLastWord = normalizeSpaces(honorificLead).split(' ').pop() ?? '';
    const firstWord = normalizeSpaces(namePart).split(' ')[0] ?? '';
    if (!leadLastWord || !firstWord || !/^\p{Lu}/u.test(leadLastWord)) {
      return false;
    }
    const twoWords = normalizeSpaces(foldPiiText(`${leadLastWord} ${firstWord}`));
    // M3: "Anh Quốc Việt" (2+ từ sau "Anh") là họ tên người, không phải quốc gia "Anh Quốc".
    if (twoWords === 'anh quoc' && /\S\s+\S/.test(normalizeSpaces(namePart))) {
      return false;
    }
    return STATIC_ALLOW_FOLDED.has(twoWords);
  };

  function placeholder(kind: PiiKind, original: string, key: string): string {
    const id = `${kind}:${key}`;
    let found = byValue.get(id);
    if (!found) {
      do {
        issued[kind] += 1;
        found = `[${kind}_${issued[kind]}]`;
      } while (reserved.has(found));
      counts[kind] += 1;
      byValue.set(id, found);
      originals.set(found, original);
    }
    if (kind === 'KH') {
      recordKnownKhName(original);
    }
    return found;
  }

  function reserve(text: string): void {
    for (const m of String(text || '').matchAll(PLACEHOLDER_RE)) {
      reserved.add(m[0]);
    }
  }

  function shouldSkipSingleOrMultiMatch(
    text: string,
    start: number,
    end: number,
    rawSlice: string,
    nameKey: string,
    isSingleWord: boolean,
  ): boolean {
    const before = text.slice(Math.max(0, start - 40), start);
    if (ENTITY_OR_PLACE_PREFIX_RE.test(before) || isAllowedName(rawSlice)) {
      return true;
    }
    if (!isSingleWord) {
      return false;
    }
    // M2 & MJ-1: Với tên 1 từ (danh bạ 1 từ hoặc từ cuối họ tên), chỉ khớp dạng viết hoa đầu từ
    // và bỏ qua khi từ đó nằm trong địa danh, từ ghép kinh doanh hoặc thương hiệu ("Việt Nam", "Đông Nam Á", "Hải quan", "Hoa Sen Group"...).
    if (!/^\p{Lu}/u.test(rawSlice)) {
      return true;
    }
    const after = text.slice(end, end + 32);
    if (hasCompoundBusinessTail(rawSlice, after)) {
      return true;
    }
    if (SINGLE_WORD_COUNTRY_FOLDED.has(foldPiiText(nameKey))) {
      if (
        /\(\s*$/.test(before) &&
        /^\s*\)/.test(after)
      ) {
        return true;
      }
      if (
        /(?:sang|tại|từ|đi|ở|thị\s+trường|nước|hàng|nhập\s+từ|xuất\s+sang)[ \t]+$/iu.test(before) ||
        /^[ \t]+(?:xuất\s+khẩu|nhập\s+khẩu)(?![\p{L}\p{N}])/iu.test(after)
      ) {
        return true;
      }
    }
    const prevCaps = /(?:(\p{Lu}\p{Ll}*)[ \t]+)?(\p{Lu}\p{Ll}*)[ \t]+$/u.exec(before);
    const prev2 = prevCaps?.[1] ?? '';
    const prev1 = prevCaps?.[2] ?? '';
    const nextCaps = /^[ \t]+(\p{Lu}[\p{Ll}A-Za-z]*)(?:[ \t]+(\p{Lu}[\p{Ll}A-Za-z]*))?(?![\p{L}\p{N}])/u.exec(after);
    const next1 = nextCaps?.[1] ?? '';
    const next2 = nextCaps?.[2] ?? '';
    if (prev1 && isAllowedName(`${prev1} ${rawSlice}`)) {
      return true;
    }
    if (next1 && isAllowedName(`${rawSlice} ${next1}`)) {
      return true;
    }
    if (prev1 && next1 && isAllowedName(`${prev1} ${rawSlice} ${next1}`)) {
      return true;
    }
    if (prev2 && prev1 && isAllowedName(`${prev2} ${prev1} ${rawSlice}`)) {
      return true;
    }
    if (next1 && next2 && isAllowedName(`${rawSlice} ${next1} ${next2}`)) {
      return true;
    }
    if (
      !PERSON_CUE_PREFIX_RE.test(before) &&
      ((next1 && CORPORATE_SUFFIX_LOWER.has(next1.toLowerCase())) ||
        (next2 && CORPORATE_SUFFIX_LOWER.has(next2.toLowerCase())))
    ) {
      return true;
    }
    if (prev1 && hasCompoundBusinessTail(prev1, ` ${rawSlice}`)) {
      return true;
    }
    return false;
  }

  function maskIndexedNames(text: string, index: WordNameIndex | null): string {
    if (!index || (index.root.size === 0 && !index.punctRe)) {
      return text;
    }
    let current = text;
    if (index.root.size > 0) {
      const tokens: Array<{ w: string; start: number; end: number }> = [];
      for (const m of current.matchAll(SCAN_WORD_TOKEN_RE)) {
        const start = m.index ?? 0;
        tokens.push({ w: piiNameKey(m[0]), start, end: start + m[0].length });
      }
      if (tokens.length > 0) {
        let out = '';
        let last = 0;
        let i = 0;
        while (i < tokens.length) {
          const t0 = tokens[i];
          if (t0.start > 0 && current.charCodeAt(t0.start - 1) === 91 /* '[' */) {
            i += 1;
            continue;
          }
          let node = index.root.get(t0.w);
          if (!node) {
            i += 1;
            continue;
          }
          let bestEndIdx = -1;
          let bestKey = '';
          let j = i;
          for (;;) {
            if (
              node.key !== undefined &&
              current.charCodeAt(tokens[j].end) !== 93 /* ']' */
            ) {
              bestEndIdx = j;
              bestKey = node.key;
            }
            if (!node.next || j + 1 >= tokens.length) {
              break;
            }
            const gapStart = tokens[j].end;
            const gapEnd = tokens[j + 1].start;
            let whitespaceOnly = gapEnd > gapStart;
            for (let c = gapStart; c < gapEnd; c += 1) {
              const ch = current.charCodeAt(c);
              if (ch !== 32 && ch !== 9 && ch !== 10 && ch !== 13) {
                whitespaceOnly = false;
                break;
              }
            }
            if (!whitespaceOnly) {
              break;
            }
            const nextNode = node.next.get(tokens[j + 1].w);
            if (!nextNode) {
              break;
            }
            node = nextNode;
            j += 1;
          }
          if (bestEndIdx === -1) {
            i += 1;
            continue;
          }
          const start = t0.start;
          const end = tokens[bestEndIdx].end;
          const rawSlice = current.slice(start, end);
          const isSingleWord = bestEndIdx === i;
          if (shouldSkipSingleOrMultiMatch(current, start, end, rawSlice, bestKey, isSingleWord)) {
            i = bestEndIdx + 1;
            continue;
          }
          out += current.slice(last, start);
          out += placeholder('KH', rawSlice, bestKey);
          last = end;
          i = bestEndIdx + 1;
        }
        if (last > 0) {
          current = out + current.slice(last);
        }
      }
    }
    if (index.punctRe) {
      const f = foldPiiText(current);
      let out = '';
      let last = 0;
      for (const m of f.matchAll(index.punctRe)) {
        const start = m.index ?? 0;
        const end = start + m[0].length;
        const rawSlice = current.slice(start, end);
        const key = piiNameKey(rawSlice);
        if (!index.punctKeys.has(key)) {
          continue;
        }
        const isSingleWord = !/\S\s+\S/.test(rawSlice);
        if (shouldSkipSingleOrMultiMatch(current, start, end, rawSlice, key, isSingleWord)) {
          continue;
        }
        out += current.slice(last, start);
        out += placeholder('KH', rawSlice, key);
        last = end;
      }
      if (last > 0) {
        current = out + current.slice(last);
      }
    }
    return current;
  }

  function maskDirectoryNames(text: string): string {
    return maskIndexedNames(text, dirNameIndex);
  }

  function sweepIssuedNames(text: string): string {
    return maskIndexedNames(text, getKnownKhNameIndex());
  }

  function maskHeuristicNamesSegment(inputText: string): string {
    let text = maskDirectoryNames(inputText);

    text = text.replace(LABELED_NAME_RE, (full, lead: string, namePart: string) => {
      const trimmed = namePart.trim();
      if (!trimmed || ENTITY_FIRST_WORD_RE.test(trimmed) || isAllowedName(trimmed)) {
        return full;
      }
      return `${lead}${placeholder('KH', trimmed, piiNameKey(trimmed))}`;
    });

    text = text.replace(
      ROLE_OR_SELF_INTRO_NAME_RE,
      (full, lead: string, namePart: string, offset: number, whole: string) => {
        const trimmed = namePart.trim();
        const fullTrimmed = normalizeSpaces(full);
        if (
          !trimmed ||
          ENTITY_FIRST_WORD_RE.test(trimmed) ||
          isAllowedName(trimmed) ||
          isAllowedName(fullTrimmed)
        ) {
          return full;
        }
        const before = whole.slice(Math.max(0, offset - 40), offset);
        if (ENTITY_OR_PLACE_PREFIX_RE.test(before)) {
          return full;
        }
        // "Bảo" viết hoa giữa câu hoặc sau dấu hai chấm hay theo sau bởi >= 3 từ hoa thường là đầu tên thương hiệu ("Bảo Tín Minh Châu", "Bảo Việt").
        if (
          lead.trim() === 'Bảo' &&
          (!/^(?:\s*|[\s\S]*[.!?\n]\s*)$/.test(before) || trimmed.split(/\s+/).length >= 3)
        ) {
          return full;
        }
        return `${lead}${placeholder('KH', trimmed, piiNameKey(trimmed))}`;
      },
    );

    const hasFollowingCorporateSuffix = (afterSlice: string): boolean => {
      const nextWordMatch = /^[ \t]+([A-Za-z]{2,20})(?![\p{L}\p{N}])/u.exec(afterSlice);
      return Boolean(
        nextWordMatch && CORPORATE_SUFFIX_LOWER.has(nextWordMatch[1].toLowerCase()),
      );
    };

    const isFamousPersonBrandWithoutCue = (
      words: readonly string[],
      beforeSlice: string,
    ): boolean => {
      if (words.length >= 2) {
        const firstTwo = `${foldPiiText(words[0])} ${foldPiiText(words[1])}`;
        if (FAMOUS_PERSON_BRANDS_FOLDED.has(firstTwo)) {
          return true;
        }
      }
      if (
        words.length >= 1 &&
        words[0].toLowerCase() === 'jerry' &&
        /\bben[ \t]*(?:&|and)[ \t]*$/iu.test(beforeSlice)
      ) {
        return true;
      }
      return false;
    };

    const replaceStandalone = (matched: string, offset: number, whole: string): string => {
      if (isAllowedName(matched)) {
        return matched;
      }
      const words = matched.trim().split(/\s+/);
      if (words.some((w) => HARD_NON_PERSON_EN_LOWER.has(w.toLowerCase()))) {
        return matched;
      }
      const before = whole.slice(Math.max(0, offset - 56), offset);
      if (ENTITY_OR_PLACE_PREFIX_RE.test(before)) {
        return matched;
      }
      const hasCue = PERSON_CUE_PREFIX_RE.test(before);
      if (!hasCue) {
        const lastLower = words[words.length - 1].toLowerCase();
        const after = whole.slice(offset + matched.length, offset + matched.length + 28);
        if (CORPORATE_SUFFIX_LOWER.has(lastLower) || hasFollowingCorporateSuffix(after)) {
          return matched;
        }
        if (isFamousPersonBrandWithoutCue(words, before)) {
          return matched;
        }
      }
      return placeholder('KH', matched, piiNameKey(matched));
    };

    text = text.replace(STANDALONE_TITLE_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_ASCII_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_UPPER_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_LOWER_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_ASCII_LOWER_VN_RE, replaceStandalone);

    text = text.replace(
      ENGLISH_CUE_NAME_RE,
      (full, lead: string, namePart: string) => {
        let currentLead = lead;
        let rest = namePart;
        let strippedHonorificTitle = false;

        for (;;) {
          const tokMatch = /^([A-Z][a-z]{1,18})(\.?)(?:([ \t]*:[ \t]*|[ \t]+)|$)/.exec(rest);
          if (!tokMatch) {
            break;
          }
          const wordLower = tokMatch[1].toLowerCase();
          const hasDot = tokMatch[2] === '.';
          const sep = tokMatch[3] ?? '';
          const isTitle = CUE_ENGLISH_TITLE_LOWER.has(wordLower);
          const isStrippableLabel =
            !EN_GIVEN_NAMES_LOWER.has(wordLower) &&
            CUE_STRIPPABLE_LABELS_LOWER.has(wordLower);
          if (!hasDot && !isTitle && !isStrippableLabel) {
            break;
          }
          if (isTitle) {
            strippedHonorificTitle = true;
          }
          currentLead += tokMatch[0];
          rest = rest.slice(tokMatch[0].length);
          if (!sep) {
            break;
          }
        }

        let trimmed = rest.trim().replace(/\.$/, '');
        if (!trimmed || isAllowedName(trimmed) || ENTITY_FIRST_WORD_RE.test(trimmed)) {
          return full;
        }
        let words = trimmed.split(/\s+/);
        if (words.some((w) => HARD_NON_PERSON_EN_LOWER.has(w.toLowerCase()))) {
          return full;
        }

        let trailingSuffix = '';
        if (
          strippedHonorificTitle &&
          words.length >= 2 &&
          !EN_GIVEN_NAMES_LOWER.has(words[0].toLowerCase()) &&
          CUE_STRIPPABLE_LABELS_LOWER.has(words[words.length - 1].toLowerCase())
        ) {
          const tailRe = /([ \t]+[A-Z][a-z]{1,18})$/.exec(trimmed);
          if (tailRe) {
            trailingSuffix = tailRe[1];
            trimmed = trimmed.slice(0, trimmed.length - tailRe[1].length);
            words = trimmed.split(/\s+/);
          }
        }

        const cueBaseLower = lead.trim().replace(/[:,]\s*$/, '').toLowerCase();
        const cueHasColon = lead.includes(':');
        if (cueBaseLower === 'from' && !cueHasColon && words.length === 1) {
          const wLower = words[0].toLowerCase();
          const wFolded = foldPiiText(wLower);
          if (
            !EN_GIVEN_NAMES_LOWER.has(wLower) &&
            !VN_GIVEN_NAMES_DIACRITIC.has(wLower) &&
            !VN_GIVEN_NAMES_ASCII.has(wFolded)
          ) {
            return full;
          }
        }
        return `${currentLead}${placeholder('KH', trimmed, piiNameKey(trimmed))}${trailingSuffix}`;
      },
    );

    text = text.replace(FOREIGN_FULL_NAME_RE, replaceStandalone);
    text = text.replace(WESTERN_VN_NAME_RE, replaceStandalone);

    text = text.replace(
      ENGLISH_HONORIFIC_NAME_RE,
      (full, lead: string, namePart: string) => {
        const nameTrimmed = namePart.trim();
        if (
          !nameTrimmed ||
          isAllowedName(nameTrimmed) ||
          ENTITY_FIRST_WORD_RE.test(nameTrimmed)
        ) {
          return full;
        }
        if (!/^\p{Lu}/u.test(nameTrimmed)) {
          const lower = nameTrimmed.toLowerCase();
          const folded = foldPiiText(lower);
          if (
            !VN_GIVEN_NAMES_DIACRITIC.has(lower) &&
            !VN_GIVEN_NAMES_ASCII.has(folded) &&
            !EN_GIVEN_NAMES_LOWER.has(lower)
          ) {
            return full;
          }
        }
        return `${lead}${placeholder('KH', nameTrimmed, piiNameKey(nameTrimmed))}`;
      },
    );

    text = text.replace(
      HONORIFIC_NAME_RE,
      (full, lead: string, namePart: string, offset: number, whole: string) => {
        const fullTrimmed = normalizeSpaces(full);
        const nameTrimmed = namePart.trim();
        if (
          !nameTrimmed ||
          isAllowedName(fullTrimmed) ||
          isAllowedName(nameTrimmed) ||
          hasStaticGazetteerPrefix(lead, nameTrimmed) ||
          ENTITY_FIRST_WORD_RE.test(nameTrimmed)
        ) {
          return full;
        }
        const before = whole.slice(Math.max(0, offset - 28), offset);
        if (SHOP_OR_FOOD_BEFORE_HONORIFIC_RE.test(before)) {
          return full;
        }
        // "Trà Anh Đào" hoặc họ tên có đệm "Anh": chữ "Anh" đứng ngay sau một từ viết hoa không phải xưng hô.
        if (/^\s*Anh\s+$/u.test(lead) && /\p{Lu}\p{Ll}+\s*$/u.test(before)) {
          return full;
        }
        return `${lead}${placeholder('KH', nameTrimmed, piiNameKey(nameTrimmed))}`;
      },
    );

    const replaceLowerHonorific = (
      full: string,
      lead: string,
      namePart: string,
      offset: number,
      whole: string,
    ): string => {
      const nameTrimmed = namePart.trim();
      if (!nameTrimmed) {
        return full;
      }
      const lower = nameTrimmed.toLowerCase();
      const folded = normalizeSpaces(foldPiiText(nameTrimmed));
      const isAsciiWord = /^[a-z]+$/.test(lower);
      const isPositiveGivenName = isAsciiWord
        ? VN_GIVEN_NAMES_ASCII.has(folded)
        : VN_GIVEN_NAMES_DIACRITIC.has(lower);
      if (!isPositiveGivenName) {
        return full;
      }
      const leadLastLower = (normalizeSpaces(lead).split(' ').pop() ?? '').toLowerCase();
      const leadLastFolded = foldPiiText(leadLastLower);
      if (DIACRITIC_HONORIFIC_COLLISION_PAIRS.has(`${leadLastLower} ${lower}`)) {
        return full;
      }
      if (isAsciiWord && ASCII_HONORIFIC_COLLISION_PAIRS.has(`${leadLastFolded} ${folded}`)) {
        return full;
      }
      const afterText = whole.slice(offset + full.length, offset + full.length + 20);
      if (
        leadLastLower === 'anh' &&
        lower === 'hùng' &&
        /^[ \t]+dân(?![\p{L}\p{N}])/iu.test(afterText)
      ) {
        return full;
      }
      if (hasCompoundBusinessTail(nameTrimmed, afterText)) {
        return full;
      }
      if (
        isAllowedName(normalizeSpaces(full)) ||
        isAllowedName(nameTrimmed) ||
        hasStaticGazetteerPrefix(lead, nameTrimmed)
      ) {
        return full;
      }
      const before = whole.slice(Math.max(0, offset - 28), offset);
      if (SHOP_OR_FOOD_BEFORE_HONORIFIC_RE.test(before)) {
        return full;
      }
      return `${lead}${placeholder('KH', nameTrimmed, piiNameKey(nameTrimmed))}`;
    };

    text = text.replace(HONORIFIC_LOWER_DIACRITIC_RE, replaceLowerHonorific);
    text = text.replace(HONORIFIC_LOWER_ASCII_RE, replaceLowerHonorific);

    // M1: Quét lại toàn bộ tên người (và từ cuối >= 3 chữ cái của họ tên nhiều từ) mà masker này đã phát.
    text = sweepIssuedNames(text);

    return text;
  }

  function maskHeuristicNames(inputText: string): string {
    if (!companyBrandRe) {
      return maskHeuristicNamesSegment(inputText);
    }
    const folded = foldPiiText(inputText);
    let out = '';
    let last = 0;
    for (const m of folded.matchAll(companyBrandRe)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (start > last) {
        out += maskHeuristicNamesSegment(inputText.slice(last, start));
      }
      out += inputText.slice(start, end);
      last = end;
    }
    if (last < inputText.length) {
      out += maskHeuristicNamesSegment(inputText.slice(last));
    }
    return out;
  }

  function maskCccd(text: string): string {
    const afterLabeled = text.replace(
      LABELED_ID_CARD_RE,
      (_m, lead: string, idDigits: string) =>
        `${lead}${placeholder('CCCD', idDigits, onlyDigits(idDigits))}`,
    );
    return afterLabeled.replace(CCCD_STANDALONE_RE, (matched, offset: number, whole: string) => {
      if (isMoneyContext(matched, offset, whole)) {
        return matched;
      }
      return placeholder('CCCD', matched, onlyDigits(matched));
    });
  }

  function maskTaxCodes(text: string): string {
    const withLabeled = text.replace(
      LABELED_PERSONAL_TAX_RE,
      (_m, lead: string, code: string) => `${lead}${placeholder('MSTCN', code, onlyDigits(code))}`,
    );
    return dirTaxRe
      ? withLabeled.replace(dirTaxRe, (m) => placeholder('MSTCN', m, onlyDigits(m)))
      : withLabeled;
  }

  function maskChunk(chunk: string): string {
    let text = chunk;

    if (INLINE_FILE_OR_IMAGE_RE.test(text)) {
      INLINE_FILE_OR_IMAGE_RE.lastIndex = 0;
      withheldFiles += 1;
      text = text.replace(INLINE_FILE_OR_IMAGE_RE, FILE_WITHHELD);
    }

    text = text.replace(EMAIL_RE, (m) => {
      const cleanEmail = m.replace(/^mailto:/i, '');
      const tok = placeholder('EMAIL', cleanEmail, cleanEmail.toLowerCase());
      return /^mailto:/i.test(m) ? `mailto:${tok}` : tok;
    });

    text = text.replace(
      BANK_ACCOUNT_RE,
      (_m, lead: string, account: string) =>
        `${lead}${placeholder('STK', account, onlyDigits(account))}`,
    );

    text = maskTaxCodes(text);
    text = maskCccd(text);

    text = text.replace(ADDRESS_RE, (_m, lead: string, address: string) => {
      const trimmed = address.trim();
      if (!trimmed || /^\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]$/.test(trimmed)) {
        return _m;
      }
      return `${lead}${placeholder('DIACHI', trimmed, normalizeSpaces(foldPiiText(trimmed)))}`;
    });

    text = text.replace(
      CHASSIS_RE,
      (_m, lead: string, id: string) => `${lead}${placeholder('VIN', id, id.toUpperCase())}`,
    );
    text = text.replace(VIN_RE, (m) => placeholder('VIN', m, m));
    text = text.replace(PLATE_RE, (m) => placeholder('BSX', m, m.replace(/[^0-9A-Z]/g, '')));

    text = text.replace(PHONE_RE, (m, offset: number, whole: string) => {
      const before = whole.slice(Math.max(0, offset - 28), offset);
      if (COMPANY_TAX_CODE_LEAD_RE.test(before)) {
        return m;
      }
      if (isMoneyContext(m, offset, whole)) {
        return m;
      }
      return placeholder('SDT', m, phoneCanonicalKey(m));
    });

    text = maskHeuristicNames(text);
    return text;
  }

  function mask(raw: string): string {
    const source = String(raw ?? '');
    if (!source) {
      return source;
    }
    const normalized = source.normalize('NFC');
    reserve(normalized);
    // B1: Không cắt khúc 4.000 ký tự để không bao giờ lộ PII nằm vắt qua mép cắt; các bộ lượng từ giới hạn đã xử lý 100k ký tự < 0.25s.
    return maskChunk(normalized);
  }

  function maskAddress(text: string): string {
    const value = String(text ?? '')
      .normalize('NFC')
      .trim();
    return value ? placeholder('DIACHI', value, normalizeSpaces(foldPiiText(value))) : text;
  }

  function maskTaxCode(text: string): string {
    return maskCccd(maskTaxCodes(String(text ?? '').normalize('NFC')));
  }

  function restore(text: string): string {
    return String(text ?? '').replace(PLACEHOLDER_RE, (m) => originals.get(m) ?? m);
  }

  function streamRestorer() {
    let held = '';
    return {
      push(piece: string): string {
        const combined = held + piece;
        const start = combined.lastIndexOf('[');
        const tail = start === -1 ? '' : combined.slice(start);
        held = tail.length <= MAX_PLACEHOLDER_LEN && PLACEHOLDER_PREFIX_RE.test(tail) ? tail : '';
        return restore(held ? combined.slice(0, start) : combined);
      },
      end(): string {
        const rest = restore(held);
        held = '';
        return rest;
      },
    };
  }

  function activeCounts(): Partial<Record<PiiKind, number>> {
    return Object.fromEntries(PII_KINDS.filter((k) => counts[k] > 0).map((k) => [k, counts[k]]));
  }

  function categories(): string[] {
    const cats: string[] = [];
    if (withheldFiles > 0) {
      cats.push('hình ảnh cá nhân');
    }
    if (counts.EMAIL > 0) {
      cats.push('email cá nhân');
    }
    if (counts.SDT > 0) {
      cats.push('số điện thoại');
    }
    if (counts.KH > 0) {
      cats.push('tên cá nhân');
    }
    if (counts.CCCD > 0 || counts.MSTCN > 0) {
      cats.push('số định danh cá nhân');
    }
    if (counts.STK > 0) {
      cats.push('tài khoản ngân hàng');
    }
    if (counts.DIACHI > 0) {
      cats.push('địa chỉ cá nhân');
    }
    if (counts.BSX > 0 || counts.VIN > 0) {
      cats.push('biển số / số khung');
    }
    return cats;
  }

  return {
    mask,
    maskAddress,
    maskTaxCode,
    restore,
    reserve,
    addCompanyNames,
    issuedNames: () => [...rawIssuedKhNames],
    counts: activeCounts,
    categories,
    streamRestorer,
  };
}

const KEEP_KEYS = new Set([
  'type',
  'role',
  'toolCallId',
  'toolName',
  'id',
  'kind',
  'skill',
  'action',
]);
const KEEP_OBJECT_KEYS = new Set(['providerOptions', 'providerMetadata']);
const TAX_CODE_KEY_NAMES = new Set(['mst', 'masothue', 'taxcode', 'companytaxcode']);

const plainKeyName = (name: unknown): string =>
  typeof name === 'string' ? foldPiiText(name).replace(/[^a-z0-9]/g, '') : '';
const isTaxCodeKey = (name: unknown): boolean => TAX_CODE_KEY_NAMES.has(plainKeyName(name));
const isAddressKey = (name: unknown): boolean =>
  /^(?!email).*(?:diachi|address)/.test(plainKeyName(name));

export function maskStrings(
  value: unknown,
  fn: (text: string) => string,
  special: { taxCode?: (text: string) => string; address?: (text: string) => string } = {},
): unknown {
  if (typeof value === 'string') {
    return fn(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => maskStrings(item, fn, special));
  }
  if (value === null || typeof value !== 'object' || value.constructor !== Object) {
    return value;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.mediaType === 'string' && 'data' in record) {
    return { type: 'text', text: FILE_WITHHELD };
  }
  const named = record.name;
  const taxCode = special.taxCode ?? ((text: string) => text);
  const address = special.address ?? fn;
  let fieldFn: ((text: string) => string) | null = null;
  if (isTaxCodeKey(named)) {
    fieldFn = taxCode;
  } else if (isAddressKey(named)) {
    fieldFn = address;
  }
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => {
      if (KEEP_KEYS.has(key) || KEEP_OBJECT_KEYS.has(key)) {
        return [key, item];
      }
      let keyFn: ((text: string) => string) | null = null;
      if (isTaxCodeKey(key)) {
        keyFn = taxCode;
      } else if (isAddressKey(key)) {
        keyFn = address;
      } else if (key === 'value') {
        keyFn = fieldFn;
      }
      return [key, keyFn ? maskStrings(item, keyFn) : maskStrings(item, fn, special)];
    }),
  );
}

export const maskValue = <T>(masker: PiiMasker, value: T): T =>
  maskStrings(value, masker.mask, {
    taxCode: masker.maskTaxCode,
    address: masker.maskAddress,
  }) as T;

export const restoreValue = <T>(masker: PiiMasker, value: T): T =>
  maskStrings(value, masker.restore, {
    taxCode: masker.restore,
    address: masker.restore,
  }) as T;

const SINGLE_PLACEHOLDER_TEST_RE = /\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]/;

/** Kiểm tra chuỗi còn chứa mã giả danh [KH_n]/[SDT_n]/... hay FILE_WITHHELD không (dùng cho fail-closed). */
export function hasPiiPlaceholder(text: string): boolean {
  if (!text) {
    return false;
  }
  return SINGLE_PLACEHOLDER_TEST_RE.test(text) || text.includes(FILE_WITHHELD);
}

/**
 * Ghép ngược mã giả danh trên chuỗi do mô hình sinh ra; nếu vẫn sót mã giả danh không khôi phục được
 * (hoặc mã lạ từ ngữ cảnh khác), trả về `null` để điểm gọi bỏ trường đó (fail closed).
 */
export function restoreCleanString(
  masker: PiiMasker,
  text: string | null | undefined,
): string | null {
  if (typeof text !== 'string') {
    return null;
  }
  const restored = masker.restore(text);
  return hasPiiPlaceholder(restored) ? null : restored;
}

export const PROVIDER_TRUNCATION_MARKER = ' [... nội dung đã lược bớt do vượt giới hạn độ dài]';

/**
 * Cắt văn bản theo giới hạn của nhà cung cấp AI (m4) kèm dấu hiệu rõ ràng để mô hình và người dùng biết văn bản đã bị cắt;
 * không áp trần 32.000 ký tự khi che PII.
 */
export function truncateWithMarker(
  text: string,
  maxChars: number,
  marker: string = PROVIDER_TRUNCATION_MARKER,
): string {
  const source = String(text ?? '');
  if (source.length <= maxChars) {
    return source;
  }
  if (maxChars <= marker.length) {
    return source.slice(0, Math.max(0, maxChars));
  }
  return `${source.slice(0, maxChars - marker.length).trimEnd()}${marker}`;
}

/**
 * M1: Chạy lượt nhận diện tên người trên các văn bản đã lưu của công ty (như yêu cầu nghiên cứu gốc và câu trả lời của chủ),
 * bỏ văn bản đầu ra và chỉ giữ lại danh sách tên riêng (seed values) để nạp vào danh bạ cho masker của lượt chat mới.
 * Mã giả danh [KH_n] không bao giờ truyền từ masker này sang masker khác.
 */
export function extractNamesFromTexts(
  texts: readonly (string | null | undefined)[],
  directory?: PiiDirectory,
): string[] {
  const valid = texts.filter((t): t is string => typeof t === 'string' && t.trim().length > 0);
  if (valid.length === 0) {
    return [];
  }
  const probe = createPiiMasker(directory);
  for (const t of valid) {
    probe.mask(t);
  }
  return probe.issuedNames();
}

/** Ghi nhật ký chỉ gồm tên điểm gọi và số lượng mỗi nhóm mã giả danh, tuyệt đối không ghi giá trị thật hay bảng ánh xạ. */
export function logScrub(call: string, masker: PiiMasker): void {
  const counts = masker.counts();
  if (Object.keys(counts).length > 0) {
    console.info(`[pii] ${call}: pseudonymized ${JSON.stringify(counts)}`);
  }
}

const LEAD_SPLIT_RE = /[,;/&+()]|\s+(?:và|-|\u2013|\u2014)\s+/u;
const LEAD_HONORIFICS = new Set(['anh', 'chị', 'ông', 'bà', 'cô', 'chú', 'bác', 'em']);
const CAPITALIZED_RE = /^\p{Lu}/u;

function capitalizedRun(words: string[]): string[] {
  const end = words.findIndex((word) => !CAPITALIZED_RE.test(word));
  return end === -1 ? words : words.slice(0, end);
}

/** A lead as written, plus the name behind "anh"/"chị" and the given name people use alone. */
function namesOfLead(lead: string): string[] {
  const words = lead.split(/\s+/);
  const honorific = words.findIndex((word) => LEAD_HONORIFICS.has(word.toLowerCase()));
  if (honorific === -1) {
    const run = capitalizedRun(words);
    return run.length > 1 ? [lead, run[run.length - 1]] : [lead];
  }
  const rest = words.slice(honorific + 1);
  const run = words.length === 2 ? rest : capitalizedRun(rest);
  return run.length ? [lead, run.join(' '), run[run.length - 1]] : [lead];
}

/** Names from the leads an owner typed, for PiiDirectory. One box may name two people. */
export function namesOfLeads(leads: Record<string, string> = {}): string[] {
  const names = Object.values(leads).flatMap((lead) =>
    lead
      .normalize('NFC')
      .split(LEAD_SPLIT_RE)
      .map((part) => part.trim())
      .filter(Boolean)
      .flatMap(namesOfLead),
  );
  return [...new Set(names)];
}

/** Trích danh sách tên người đã biết từ bản ghi công ty (người ký, người nhận việc) để nạp cho PiiDirectory khi gọi AI. */
export function extractKnownDirectoryFromCompany(company?: CompanyT | null): PiiDirectory {
  if (!company) {
    return {};
  }
  const names: string[] = [];
  if (company.signedAopSnapshot?.signedBy) {
    names.push(company.signedAopSnapshot.signedBy);
  }
  for (const snap of company.signedAopHistory ?? []) {
    if (snap.signedBy) {
      names.push(snap.signedBy);
    }
  }
  for (const task of company.memory?.tasks ?? []) {
    if (task.assignee) {
      names.push(task.assignee);
    }
  }
  return {
    names,
    companyNames: company.name ? [company.name] : [],
  };
}

/**
 * Hàm tiện ích một lượt (dùng cho trình đọc HTML trang công khai và các điểm lọc không cần ghép ngược):
 * trả về văn bản đã thay bằng mã giả danh [KH_1], [SDT_1], [EMAIL_1]... và danh sách nhóm dữ liệu đã che.
 */
export function stripPersonalInfo(
  raw: string,
  directory?: PiiDirectory,
): { cleaned: string; strippedCategories: string[] } {
  const text = String(raw ?? '');
  if (!text) {
    return { cleaned: '', strippedCategories: [] };
  }
  const masker = createPiiMasker(directory);
  const cleaned = masker
    .mask(text)
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return {
    cleaned,
    strippedCategories: masker.categories(),
  };
}

export function sanitizeAiAdviseRequest(
  req: AiAdviseRequest,
  masker: PiiMasker = createPiiMasker(),
): AiAdviseRequest {
  return {
    question: masker.mask(req.question) || '[KH_1]',
    context: {
      numbers: req.context.numbers.map((n) => ({
        label: masker.mask(n.label),
        text: n.text,
      })),
      trace: req.context.trace.map((line) => masker.mask(line)),
      sources: req.context.sources.map((line) => masker.mask(line)),
    },
  };
}

export function sanitizeAdviseBody(raw: unknown, masker: PiiMasker = createPiiMasker()): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const body = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...body };
  if (typeof body.question === 'string' && body.question.trim()) {
    out.question = masker.mask(body.question) || '[KH_1]';
  }
  if (Array.isArray(body.history)) {
    out.history = body.history.map((turn) =>
      turn && typeof turn === 'object' && typeof (turn as { text?: unknown }).text === 'string'
        ? {
            ...(turn as Record<string, unknown>),
            text: masker.mask((turn as { text: string }).text),
          }
        : turn,
    );
  }
  if (Array.isArray(body.facts)) {
    out.facts = body.facts.map((item) =>
      typeof item === 'string' && item.trim() ? masker.mask(item) : item,
    );
  }
  return out;
}

/**
 * Giả danh dữ liệu cá nhân trên yêu cầu nghiên cứu web (`text` và `ownerAnswers[].answer`) trước khi
 * tạo job hoặc đưa vào lời nhắc / tìm kiếm bên ngoài.
 */
export function pseudonymizeResearchRequest<
  T extends {
    text?: string;
    ownerAnswers?: Array<{ directionKind: string; answer: string }>;
  },
>(req: T, directory?: PiiDirectory): { request: T; masker: PiiMasker } {
  const masker = createPiiMasker(directory);
  const next: T = {
    ...req,
    ...(typeof req.text === 'string' ? { text: masker.mask(req.text) } : {}),
    ...(Array.isArray(req.ownerAnswers)
      ? {
          ownerAnswers: req.ownerAnswers.map((item) => ({
            ...item,
            answer: typeof item.answer === 'string' ? masker.mask(item.answer) : item.answer,
          })),
        }
      : {}),
  };
  return { request: next, masker };
}

/** Giữ tương thích chữ ký cũ nhưng không còn lược dữ liệu trên bản ghi lưu của chính người dùng. */
export function sanitizeIntakeV2Session(session: IntakeV2SessionState): IntakeV2SessionState {
  return session;
}

/** Giữ tương thích chữ ký cũ nhưng không còn lược dữ liệu trên bản ghi lưu của chính người dùng. */
export function sanitizeCompanyPii(company: CompanyT): CompanyT {
  return company;
}
