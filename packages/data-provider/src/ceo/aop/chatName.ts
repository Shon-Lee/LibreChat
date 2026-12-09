/** Tên mặc định khi chưa biết tên riêng: hỏi lại anh/chị khi cần, không lấy một đoạn câu giới thiệu làm tên. */
export const DEFAULT_COMPANY_NAME = 'Công ty của anh/chị';

const HEAD_NOUNS = [
  'Công ty trách nhiệm hữu hạn',
  'Công ty cổ phần',
  'Công ty TNHH',
  'Công ty CP',
  'Công ty',
  'Doanh nghiệp tư nhân',
  'Doanh nghiệp',
  'Hợp tác xã',
  'Cơ sở',
  'Xưởng',
  'Xí nghiệp',
  'Nhà máy',
  'Trung tâm',
  'Cửa hàng',
  'Nhà hàng',
  'Phòng khám',
  'Quán',
  'Tiệm',
  'Chuỗi',
  'Trường',
  'Tập đoàn',
];

const PRONOUNS = new Set(
  ['tôi', 'chúng', 'chị', 'anh', 'em', 'mình', 'nhà', 'bên', 'ở', 'tại', 'có', 'là', 'hiện', 'năm', 'thực'].map(
    (w) => w.toLowerCase(),
  ),
);

/** Câu mở đầu bằng động từ hoạt động là lời tả, không phải tên ("Nuôi tôm Cà Mau", "Bán đồ gia dụng"). */
const ACTIVITY_START = new Set(
  ['nuôi', 'trồng', 'bán', 'sản', 'gia', 'kinh', 'phân', 'dạy', 'làm', 'cung', 'mở', 'may', 'thiết', 'xây', 'nhập', 'thu', 'chế', 'đào', 'dịch', 'vận', 'tôi', 'chúng', 'nhà'].map(
    (w) => w.toLowerCase(),
  ),
);

/** Từ mở đầu phần mô tả hoạt động: tên riêng thường đứng trước các từ này. */
const SEGMENT_END =
  /[,.;:!?\n]|\s(?:ở|tại|chuyên|bán|kinh doanh|làm|sản xuất|gia công|phân phối|có|là|khoảng|hiện|đang|cung cấp|nhận|thiết kế|may|trồng|dạy|đào tạo|do|với|nằm|thuộc|hoạt động)(?=\s|$)/iu;

const isUpperInitial = (word: string): boolean => /^[\p{Lu}]/u.test(word);
const isProperWord = (word: string): boolean => /^[\p{Lu}\p{N}]/u.test(word);

function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, ' ').replace(/^[\s"'“‘(]+|[\s"'”’),;:.\-]+$/gu, '').trim();
  if (name.length < 3 || name.length > 60) {
    return null;
  }
  return name;
}

/** Tên đứng ngay sau một danh từ chỉ loại hình: "Công ty Hoàng Long", "Trung tâm Bồi dưỡng Minh Tâm". */
function nameAfterHeadNoun(text: string): string | null {
  const anyCase = (h: string): string =>
    `[${h.charAt(0).toUpperCase()}${h.charAt(0).toLowerCase()}]${h.slice(1).replace(/\s+/g, String.raw`\s+`)}`;
  const heads = HEAD_NOUNS.map(anyCase).join('|');
  const re = new RegExp(String.raw`(?<![\p{L}])(${heads})\s+(?=\S)`, 'u');
  const m = re.exec(text);
  if (!m) {
    return null;
  }
  const rest = text.slice(m.index + m[0].length);
  const end = SEGMENT_END.exec(rest);
  const words = (end ? rest.slice(0, end.index) : rest).trim().split(/\s+/).filter(Boolean);
  while (words.length > 0 && !isProperWord(words[words.length - 1])) {
    words.pop();
  }
  if (words.length === 0 || words.length > 6 || !isUpperInitial(words[0]) || PRONOUNS.has(words[0].toLowerCase())) {
    return null;
  }
  const head = m[1].replace(/\s+/g, ' ');
  return cleanName(`${head.charAt(0).toUpperCase()}${head.slice(1)} ${words.join(' ')}`);
}

/** Đoạn đầu câu giới thiệu ("SBS HOUSE ở Đà Nẵng, ...", "Cơ khí Minh Hùng ở Hải Phòng, ..."): tên riêng đứng trước nơi chốn hoặc động từ. */
function nameFromLeadingSegment(text: string): string | null {
  const trimmed = text.trim();
  const end = SEGMENT_END.exec(trimmed);
  const segment = (end ? trimmed.slice(0, end.index) : trimmed).trim();
  const words = segment.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 7) {
    return null;
  }
  if (!isUpperInitial(words[0]) || PRONOUNS.has(words[0].toLowerCase()) || ACTIVITY_START.has(words[0].toLowerCase())) {
    return null;
  }
  const last = words[words.length - 1];
  if (!isProperWord(last)) {
    return null;
  }
  if (words.length === 1) {
    return /^[\p{Lu}\p{N}&.]{3,}$/u.test(words[0]) ? cleanName(words[0]) : null;
  }
  if (words.some((w) => /^\d+$/.test(w))) {
    return null;
  }
  return cleanName(words.join(' '));
}

/**
 * Tên riêng trong câu giới thiệu: "Công ty X", "Xưởng Y", "Trung tâm Z", hoặc cụm tên đứng đầu câu.
 * Không đoán: câu chỉ tả hoạt động ("Công ty tôi phân phối hàng tiêu dùng...") trả về null.
 */
export function extractCompanyName(text: string): string | null {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) {
    return null;
  }
  return nameAfterHeadNoun(t) ?? nameFromLeadingSegment(t);
}

/** Tên cho hồ sơ: tên riêng trong lời kể, rồi tên đọc từ website, rồi tên miền; không có thì tên mặc định. */
export function deriveCompanyName(sources: {
  story?: string;
  websiteName?: string;
  domain?: string;
}): { name: string; known: boolean } {
  const fromStory = sources.story ? extractCompanyName(sources.story) : null;
  if (fromStory) {
    return { name: fromStory, known: true };
  }
  const site = sources.websiteName?.trim();
  if (site) {
    return { name: site, known: true };
  }
  const domain = sources.domain?.trim();
  if (domain) {
    return { name: domain, known: true };
  }
  return { name: DEFAULT_COMPANY_NAME, known: false };
}
