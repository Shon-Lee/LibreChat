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
  'Bà Điểm',
  'Bà Nà',
  // Quốc gia / thị trường xuất nhập khẩu
  'Việt Nam',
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
  'Thế Giới Di Động',
  'Mai Linh',
  'Mai Linh Taxi',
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
  /(?:công\s*ty|cty|ctcp|tnhh|cổ\s*phần|doanh\s*nghiệp|hộ\s*kinh\s*doanh|cửa\s*hàng|nhà\s*hàng|khách\s*sạn|xưởng|nhà\s*máy|trung\s*tâm|học\s*viện|trường|phòng\s*khám|nhà\s*thuốc|bệnh\s*viện|showroom|tiệm|quán|chuỗi|tập\s*đoàn|thương\s*hiệu|đại\s*lý|cơ\s*sở|hợp\s*tác\s*xã|phở|bún|cơm|bánh|trà|cà\s*phê|đường|phố|ngõ|hẻm|phường|xã|quận|huyện|thị\s*xã|tỉnh|thành\s*phố|tp\.?|cầu|chợ|đền|chùa|sân\s*bay|bến\s*xe|khu\s*công\s*nghiệp|kcn)\s*$/iu;

const SHOP_OR_FOOD_BEFORE_HONORIFIC_RE =
  /(?:trà|đường|phố|cầu|chợ|đền|chùa|ấp|xã|phường|huyện|tỉnh)\s*$/iu;

const ENTITY_FIRST_WORD_RE =
  /^(?:Công|Cửa|Xưởng|Trung|Nhà|Phòng|Tập|Chuỗi|Hợp|Doanh|Trường|Học|Tiệm|Quán|Bệnh|Thương|Chi|Văn\s+phòng|Ban|Bộ|Sở|Showroom|Shop|Kho|Đội|Nhóm|Khối|Hộ|Phở|Bún|Bánh|Trà|Cà|Giám\s+đốc|Tổng\s+giám\s+đốc|Kế\s+toán|Chủ|Nhân\s+viên|Quản\s+lý)(?![\p{L}])/u;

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
  /(?<![\p{L}\p{N}])((?:chủ\s+sở\s+hữu|người\s+đại\s+diện|đại\s+diện\s+pháp\s+luật|tổng\s+giám\s+đốc|phó\s+giám\s+đốc|giám\s+đốc|chủ\s+tịch|kế\s+toán\s+trưởng|quản\s+lý|người\s+liên\s+hệ|họ\s+và\s+tên|họ\s+tên|chủ\s+quán|chủ\s+xưởng|chủ\s+tiệm|founder|co-founder|ceo|cfo)\s*:\s*)((?:\p{Lu}[\p{Ll}\p{Lu}]*)(?:\s+\p{Lu}[\p{Ll}\p{Lu}]*){0,4})(?![\p{L}\p{N}])/giu;

const ROLE_OR_SELF_INTRO_NAME_RE =
  /(?<![\p{L}\p{N}])((?:[Tt]ôi\s+là|[Mm]ình\s+là|[Ee]m\s+là|[Tt]ên\s+tôi\s+là|[Tt]ên\s+là|[Gg]ặp|[Nn]hắn\s+cho|[Gg]ửi\s+cho|[Pp]hụ\s+trách\s+bởi|[Đđ]iều\s+hành\s+bởi|[Ss]áng\s+lập\s+bởi|[Ff]ounder|[Cc]o-founder|CEO|CFO|[Tt]ổng\s+giám\s+đốc|[Pp]hó\s+giám\s+đốc|[Gg]iám\s+đốc|[Cc]hủ\s+tịch|[Kk]ế\s+toán\s+trưởng)(?:\s+là)?\s+)(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){0,3})(?![\p{L}\p{N}])/gu;

const HONORIFIC_NAME_RE =
  /(?<![\p{L}\p{N}/])((?:[Ll]iên\s+hệ\s+)?(?:[Aa]nh|[Cc]hị|[Ôô]ng|[Bb]à|[Cc]ô|[Cc]hú|[Bb]ác|[Tt]hầy|[Ee]m|[Bb]ạn|[Dd]ì|[Cc]ậu)(?!\s*\/)\s+)(?!(?:chị|em|ấy|ta|nhà|mình)(?![\p{L}]))(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){0,3})(?![\p{L}\p{N}])/gu;

const ENGLISH_HONORIFIC_NAME_RE =
  /(?<![\p{L}\p{N}])((?:Mr|Mrs|Ms|Miss|Dr)\.?\s+)(\p{Lu}[\p{Ll}a-z]+(?:\s+\p{Lu}[\p{Ll}a-z]+){0,3}|[\p{Ll}a-z]{2,14})(?![\p{L}\p{N}])/giu;

const HONORIFIC_LOWER_DIACRITIC_RE =
  /(?<![\p{L}\p{N}/])((?:[Ll]iên\s+hệ\s+)?(?:[Aa]nh|[Cc]hị|[Ôô]ng|[Bb]à|[Cc]ô|[Cc]hú|[Bb]ác|[Tt]hầy|[Ee]m|[Bb]ạn|[Dd]ì|[Cc]ậu)(?!\s*\/)\s+)(\p{Ll}[\p{Ll}a-z]{1,11})(?![\p{L}\p{N}])/gu;

const HONORIFIC_LOWER_ASCII_CHI_RE =
  /(?<![\p{L}\p{N}/])((?:[Gg]oi|[Gg]ap|[Nn]han|[Hh]oi|[Bb]ao|[Ll]ien\s+he|[Cc]ho|[Bb]en)\s+(?:cho\s+)?[Cc]hi\s+|^[\s,;-]*[Cc]hi\s+)([a-z]{2,11})(?![\p{L}\p{N}])/gmu;

const LOWER_HONORIFIC_STOPWORDS = new Set<string>([
  'anh', 'chị', 'em', 'ông', 'bà', 'cô', 'chú', 'bác', 'thầy', 'dì', 'cậu', 'bạn',
  'tôi', 'mình', 'ta', 'ấy', 'đó', 'này', 'kia', 'nào', 'họ', 'nó', 'cháu', 'con', 'nhà',
  'trai', 'gái', 'rể', 'dâu', 'vợ', 'chồng', 'ruột', 'ngoại', 'nội', 'trẻ', 'bé', 'nhỏ', 'lớn', 'cả',
  'hàng', 'bè', 'đọc', 'đời', 'học', 'tình', 'ý', 'thích', 'trọng', 'dẫn', 'giải', 'âm', 'mục',
  'đọng', 'lập', 'đơn', 'giáo', 'thuốc', 'bói', 'tu', 'thợ', 'sĩ', 'sỹ', 'chủ', 'xã', 'cụ', 'ngữ',
  'là', 'có', 'đã', 'đang', 'sẽ', 'vừa', 'mới', 'còn', 'vẫn', 'chưa', 'không', 'chẳng', 'cũng',
  'rất', 'khá', 'hơi', 'quá', 'lắm', 'nhiều', 'ít', 'chỉ', 'cần', 'muốn', 'phải', 'nên', 'được', 'bị',
  'cho', 'của', 'với', 'và', 'hoặc', 'hay', 'nhưng', 'mà', 'thì', 'nếu', 'khi', 'vì', 'do', 'tại', 'ở',
  'từ', 'đến', 'tới', 'vào', 'ra', 'lên', 'xuống', 'qua', 'lại', 'về', 'đi', 'đứng', 'ngồi', 'làm',
  'tính', 'xem', 'hỏi', 'nói', 'bảo', 'kể', 'gửi', 'nhận', 'viết', 'nhập', 'xuất', 'tải', 'mở', 'đóng',
  'lưu', 'xóa', 'sửa', 'chỉnh', 'đổi', 'thay', 'thêm', 'bớt', 'chốt', 'duyệt', 'ký', 'gọi', 'nhắn',
  'báo', 'thu', 'chi', 'vay', 'trả', 'mua', 'bán', 'thuê', 'giao', 'kiểm', 'rà', 'ước', 'đoán', 'nghĩ',
  'thấy', 'biết', 'hiểu', 'nhớ', 'quên', 'thử', 'chọn', 'bấm', 'nhấn', 'kéo', 'thả', 'dán', 'chạy',
  'dừng', 'nghỉ', 'chờ', 'đợi', 'xin', 'nhờ', 'giúp', 'hỗ', 'phụ', 'đặt', 'lấy', 'đưa', 'mang', 'giữ',
  'bỏ', 'cắt', 'giảm', 'tăng', 'nâng', 'hạ', 'chia', 'gộp', 'tách', 'chuyển', 'nộp', 'rút', 'ứng',
  'hoàn', 'đền', 'bù', 'lời', 'lãi', 'lỗ', 'vốn', 'tiền', 'kho', 'xưởng', 'quán', 'tiệm', 'shop',
  'web', 'file', 'tệp', 'bảng', 'sổ', 'kế', 'nay', 'mai', 'trước', 'sau', 'bên', 'trong', 'ngoài',
  'trên', 'dưới', 'giữa', 'cạnh', 'theo', 'đúng', 'sai', 'rõ', 'kỹ', 'nhanh', 'chậm', 'sớm', 'muộn',
  'hết', 'xong', 'đủ', 'thiếu', 'thừa',
]);

const ASCII_HONORIFIC_STOPWORDS = new Set<string>([
  'anh', 'chi', 'em', 'ong', 'ba', 'co', 'chu', 'bac', 'thay', 'ban', 'toi', 'minh', 'ta', 'ay', 'do',
  'nay', 'kia', 'nao', 'ho', 'no', 'nha', 'trai', 'gai', 'hang', 'be', 'doc', 'hoc', 'ngu',
  'phi', 'tieu', 'nhanh', 'tiet', 'cuc', 'bo', 'hoi', 'vien',
  'la', 'da', 'dang', 'se', 'vua', 'moi', 'con', 'chua', 'khong', 'chang', 'cung', 'rat', 'kha', 'hoi',
  'qua', 'lam', 'nhieu', 'it', 'can', 'muon', 'phai', 'nen', 'duoc', 'bi', 'cho', 'cua', 'voi', 'va',
  'hoac', 'nhung', 'ma', 'thi', 'neu', 'khi', 'vi', 'tai', 'tu', 'den', 'vao', 'ra', 'len', 'xuong',
  'lai', 've', 'di', 'tinh', 'xem', 'noi', 'gui', 'nhan', 'viet', 'nhap', 'xuat', 'mo', 'dong', 'luu',
  'xoa', 'sua', 'chinh', 'doi', 'them', 'bot', 'chot', 'duyet', 'ky', 'goi', 'bao', 'vay', 'tra', 'mua',
  'thue', 'giao', 'kiem', 'uoc', 'doan', 'nghi', 'biet', 'hieu', 'nho', 'quen', 'chon', 'bam', 'chay',
  'xin', 'giup', 'lay', 'giu', 'giam', 'tang', 'chuyen', 'nop', 'rut', 'lo', 'von', 'tien', 'kho',
  'xuong', 'quan', 'tiem', 'shop', 'web', 'file', 'tep', 'bang', 'so', 'truoc', 'sau', 'ben', 'trong',
  'ngoai', 'tren', 'duoi', 'giua', 'canh', 'theo', 'sai', 'cham', 'som', 'muon', 'het', 'xong', 'du',
  'thieu', 'thua',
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

function buildDirectoryNameRegex(names?: string[]): RegExp | null {
  const keys = [
    ...new Set(
      (names ?? [])
        .map((n) => ({
          raw: normalizeSpaces(String(n || '').normalize('NFC')),
          folded: normalizeSpaces(foldPiiText(String(n || '').normalize('NFC'))),
        }))
        .filter(
          ({ raw, folded }) =>
            folded.length >= 2 &&
            !STATIC_ALLOW_FOLDED.has(folded) &&
            !DIRECTORY_ROLE_NOISE_RE.test(folded) &&
            (/\S\s+\S/.test(folded) ||
              (!LOWER_HONORIFIC_STOPWORDS.has(raw.toLowerCase()) &&
                !ASCII_HONORIFIC_STOPWORDS.has(folded))),
        )
        .map(({ folded }) => folded),
    ),
  ].sort((a, b) => b.length - a.length);
  if (keys.length === 0) {
    return null;
  }
  const body = keys.map((k) => escapeRegex(k).replace(/ /g, '\\s+')).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, 'gu');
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
  const dirNamesRe = buildDirectoryNameRegex(directory.names);
  const dirTaxRe = buildDirectoryTaxRegex(directory.taxCodes);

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
    if (!leadLastWord || !firstWord) {
      return false;
    }
    const twoWords = normalizeSpaces(foldPiiText(`${leadLastWord} ${firstWord}`));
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
    return found;
  }

  function reserve(text: string): void {
    for (const m of String(text || '').matchAll(PLACEHOLDER_RE)) {
      reserved.add(m[0]);
    }
  }

  function maskDirectoryNames(text: string): string {
    if (!dirNamesRe) {
      return text;
    }
    const f = foldPiiText(text);
    let out = '';
    let last = 0;
    for (const m of f.matchAll(dirNamesRe)) {
      const start = m.index ?? 0;
      const rawSlice = text.slice(start, start + m[0].length);
      const before = text.slice(Math.max(0, start - 40), start);
      if (ENTITY_OR_PLACE_PREFIX_RE.test(before) || isAllowedName(rawSlice)) {
        continue;
      }
      out += text.slice(last, start);
      out += placeholder('KH', rawSlice, normalizeSpaces(m[0]));
      last = start + m[0].length;
    }
    return out + text.slice(last);
  }

  function maskHeuristicNamesSegment(inputText: string): string {
    let text = maskDirectoryNames(inputText);

    text = text.replace(LABELED_NAME_RE, (full, lead: string, namePart: string) => {
      const trimmed = namePart.trim();
      if (!trimmed || ENTITY_FIRST_WORD_RE.test(trimmed) || isAllowedName(trimmed)) {
        return full;
      }
      return `${lead}${placeholder('KH', trimmed, normalizeSpaces(foldPiiText(trimmed)))}`;
    });

    text = text.replace(ROLE_OR_SELF_INTRO_NAME_RE, (full, lead: string, namePart: string) => {
      const trimmed = namePart.trim();
      if (!trimmed || ENTITY_FIRST_WORD_RE.test(trimmed) || isAllowedName(trimmed)) {
        return full;
      }
      return `${lead}${placeholder('KH', trimmed, normalizeSpaces(foldPiiText(trimmed)))}`;
    });

    const replaceStandalone = (matched: string, offset: number, whole: string): string => {
      if (isAllowedName(matched)) {
        return matched;
      }
      const before = whole.slice(Math.max(0, offset - 40), offset);
      if (ENTITY_OR_PLACE_PREFIX_RE.test(before)) {
        return matched;
      }
      return placeholder('KH', matched, normalizeSpaces(foldPiiText(matched)));
    };

    text = text.replace(STANDALONE_TITLE_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_ASCII_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_UPPER_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_LOWER_VN_RE, replaceStandalone);
    text = text.replace(STANDALONE_ASCII_LOWER_VN_RE, replaceStandalone);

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
        return `${lead}${placeholder('KH', nameTrimmed, normalizeSpaces(foldPiiText(nameTrimmed)))}`;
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
        return `${lead}${placeholder('KH', nameTrimmed, normalizeSpaces(foldPiiText(nameTrimmed)))}`;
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
      const lower = nameTrimmed.toLowerCase();
      const folded = normalizeSpaces(foldPiiText(nameTrimmed));
      const isAsciiWord = /^[a-z]+$/.test(lower);
      if (
        !nameTrimmed ||
        LOWER_HONORIFIC_STOPWORDS.has(lower) ||
        (isAsciiWord && ASCII_HONORIFIC_STOPWORDS.has(folded)) ||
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
      return `${lead}${placeholder('KH', nameTrimmed, folded)}`;
    };

    text = text.replace(HONORIFIC_LOWER_DIACRITIC_RE, replaceLowerHonorific);
    text = text.replace(HONORIFIC_LOWER_ASCII_CHI_RE, replaceLowerHonorific);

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
    const CHUNK_LIMIT = 4_000;
    if (normalized.length <= CHUNK_LIMIT) {
      return maskChunk(normalized);
    }
    const parts: string[] = [];
    let cursor = 0;
    while (cursor < normalized.length) {
      let end = Math.min(cursor + CHUNK_LIMIT, normalized.length);
      if (end < normalized.length) {
        const nl = normalized.lastIndexOf('\n', end);
        if (nl > cursor + CHUNK_LIMIT - 1_000) {
          end = nl + 1;
        } else {
          const sp = normalized.lastIndexOf(' ', end);
          if (sp > cursor + CHUNK_LIMIT - 500) {
            end = sp + 1;
          }
        }
      }
      parts.push(maskChunk(normalized.slice(cursor, end)));
      cursor = end;
    }
    return parts.join('');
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

/** Chốt chặn độ dài đầu vào cho các điểm gọi không giới hạn trước khi chạy `mask`. */
export const MAX_OUTBOUND_MASK_CHARS = 32_000;

export function capOutboundMaskText(
  text: string,
  maxChars: number = MAX_OUTBOUND_MASK_CHARS,
): string {
  const source = String(text ?? '');
  return source.length <= maxChars ? source : source.slice(0, maxChars);
}

/** Ghi nhật ký chỉ gồm tên điểm gọi và số lượng mỗi nhóm mã giả danh, tuyệt đối không ghi giá trị thật hay bảng ánh xạ. */
export function logScrub(call: string, masker: PiiMasker): void {
  const counts = masker.counts();
  if (Object.keys(counts).length > 0) {
    console.info(`[pii] ${call}: pseudonymized ${JSON.stringify(counts)}`);
  }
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
