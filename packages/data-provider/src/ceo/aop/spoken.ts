/**
 * Số nói bằng lời trong tiếng Việt ("hai mươi tám tỷ", "tám chục người"), dùng chung cho luật đọc lời kể
 * và cho kiểm "có căn cứ". Hàm thuần, không phụ thuộc gì khác.
 */

export const COUNT_UNITS =
  'người|nhân viên|nhân sự|công nhân|lao động|chi nhánh|cửa hàng|xưởng|nhà máy|điểm bán|cơ sở|quán|nhà hàng|showroom|kho|xe';
export const UNIT_RE = new RegExp(
  String.raw`^\s*(\+)?\s*(tỷ|tỉ|triệu|tr|nghìn|ngàn|%|phần trăm|${COUNT_UNITS})(?![\p{L}])(\s*rưỡi)?`,
  'iu',
);
const DIGIT_WORDS: Record<string, number> = {
  một: 1,
  mốt: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  lăm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
  chín: 9,
};
const WORD_ALT = 'một|mốt|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười|mươi|chục|trăm|nghìn|ngàn|lẻ|linh|lăm';
export const WORD_RUN_RE = new RegExp(
  String.raw`(?<![\p{L}])((?:${WORD_ALT})(?:\s+(?:${WORD_ALT}))*)(?![\p{L}])`,
  'giu',
);

/** "tám chục" 80, "hai mươi lăm" 25, "một trăm hai mươi" 120; null khi không phải số. */
export function vietnameseWordsToNumber(words: string): number | null {
  let total = 0;
  let group = 0;
  let pending = 0;
  let seen = false;
  for (const w of words.toLowerCase().split(/\s+/).filter(Boolean)) {
    seen = true;
    if (w in DIGIT_WORDS) {
      pending = DIGIT_WORDS[w];
    } else if (w === 'trăm') {
      group += (pending || 1) * 100;
      pending = 0;
    } else if (w === 'chục' || w === 'mươi') {
      group += (pending || 1) * 10;
      pending = 0;
    } else if (w === 'mười') {
      group += 10;
      pending = 0;
    } else if (w === 'nghìn' || w === 'ngàn') {
      total += (group + pending || 1) * 1000;
      group = 0;
      pending = 0;
    } else if (w !== 'lẻ' && w !== 'linh') {
      return null;
    }
  }
  const out = total + group + pending;
  return seen && out > 0 ? out : null;
}


/** Thay mỗi số nói bằng lời đứng ngay trước một đơn vị (tỷ, triệu, người, %...) bằng chữ số: "hai mươi tám tỷ" thành "28 tỷ". */
export function spokenToDigits(text: string): string {
  return String(text ?? '').replace(WORD_RUN_RE, (run: string, words: string, offset: number, whole: string) => {
    if (!UNIT_RE.test(whole.slice(offset + run.length))) return run;
    const value = vietnameseWordsToNumber(words);
    return value === null ? run : String(value);
  });
}
