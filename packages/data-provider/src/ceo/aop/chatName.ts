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

const TYPE_NOUNS =
  'quán|tiệm|cửa hàng|nhà hàng|xưởng|phòng khám|trung tâm|cơ sở|bếp|đại lý|trang trại|nhà máy|spa|salon';
const OWNING_VERBS = 'mở|có|làm|điều hành|chủ|kinh doanh|là|hiện có|mới mở|đang mở';
const ACTIVITY_VERBS = 'bán|sản xuất|gia công|kinh doanh|dạy|cung cấp|phân phối|nuôi|trồng|may';
/** Chỗ một cụm mô tả dừng lại: nơi chốn, số liệu, hoặc từ nối sang ý khác. */
const PHRASE_STOP = String.raw`(?=\s+(?:ở|tại|khu vực|cho|có|với|gồm|khoảng|doanh thu|và|nhưng|để)(?![\p{L}])|\s+\d|[,.;:!?\n]|$)`;
const ENTITY_OWNED = new RegExp(
  String.raw`(?<![\p{L}])(công ty|doanh nghiệp|xưởng|cửa hàng|tiệm|quán)\s+(?:của\s+)?(?:tôi|mình|em|chúng tôi|nhà)(?![\p{L}])`,
  'iu',
);
const PLACE_PHRASE = new RegExp(
  String.raw`(?<![\p{L}])(?:ở|tại|khu vực)\s+([\p{L}\p{N}][\p{L}\p{N} ]{1,27}?)${PHRASE_STOP}`,
  'iu',
);
/** Quán, tiệm... đứng sau một động từ sở hữu hoặc đầu câu: "mở quán cơm văn phòng". */
const TYPED_BUSINESS = new RegExp(
  String.raw`(?:^|(?<![\p{L}])(?:${OWNING_VERBS})\s+(?:một\s+|vài\s+|\d+\s+)?)(${TYPE_NOUNS})\s+(?!(?:ở|tại|có|với|và|cho|khoảng)(?![\p{L}]))([\p{L} ]{2,40}?)${PHRASE_STOP}`,
  'iu',
);
const ACTIVITY_BUSINESS = new RegExp(
  String.raw`(?<![\p{L}])(${ACTIVITY_VERBS})\s+([\p{L} ]{2,40}?)${PHRASE_STOP}`,
  'iu',
);

const titleWords = (s: string): string =>
  s
    .split(' ')
    .map((w) => (w === w.toLowerCase() ? `${w.charAt(0).toUpperCase()}${w.slice(1)}` : w))
    .join(' ');

const upperFirst = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/**
 * Tên mô tả khi lời kể không nêu tên riêng, dựng từ nghề và nơi đã kể: "Quán cơm văn phòng (Hà Nội)".
 * Chỉ trả về khi có loại hình (quán, tiệm...) hoặc một việc làm kèm nơi chốn; không bịa tên riêng.
 */
export function describeBusinessName(text: string): string | null {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) {
    return null;
  }
  const placeRaw = PLACE_PHRASE.exec(t)?.[1]?.trim();
  const place = placeRaw ? (placeRaw === placeRaw.toLowerCase() ? titleWords(placeRaw) : placeRaw) : null;
  const typed = TYPED_BUSINESS.exec(t);
  let business: string | null = null;
  if (typed && !PRONOUNS.has(typed[2].trim().split(' ')[0].toLowerCase())) {
    business = `${typed[1]} ${typed[2].trim()}`.toLowerCase();
  } else {
    // Một việc làm không kèm nơi chốn ("công ty tôi bán tiêu") chỉ là một đoạn câu kể, không đủ làm tên.
    const activity = place ? ACTIVITY_BUSINESS.exec(t) : null;
    if (activity) {
      const owner = ENTITY_OWNED.exec(t)?.[1];
      business = `${owner ? `${owner.toLowerCase()} ` : ''}${activity[1]} ${activity[2].trim()}`.toLowerCase();
    }
  }
  if (!business || business.split(' ').length > 8) {
    return null;
  }
  const named = cleanName(upperFirst(business));
  return named && (place ? `${named} (${place})` : named);
}

/**
 * Tên cho hồ sơ: tên riêng trong lời kể, rồi tên đọc từ website, rồi tên mô tả dựng từ nghề và nơi đã kể,
 * rồi tên miền; không có thì tên mặc định.
 */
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
  const described = sources.story ? describeBusinessName(sources.story) : null;
  if (described) {
    return { name: described, known: true };
  }
  const domain = sources.domain?.trim();
  if (domain) {
    return { name: domain, known: true };
  }
  return { name: DEFAULT_COMPANY_NAME, known: false };
}
