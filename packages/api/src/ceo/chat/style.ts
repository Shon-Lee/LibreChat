import { foldVietnamese } from 'librechat-data-provider';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Câu mở đầu nói việc mình sắp làm thay vì trả lời: "Tôi sẽ đối chiếu hồ sơ với ...", "Tôi kiểm tra giá ... và chỉ dùng ...". */
const FILLER =
  /^(?:(?:toi|minh)\s+(?:se |dang |vua |xin |can |muon |co the )?(?:doi chieu|kiem tra|tim|tra cuu|xem|mo|doc|tong hop|phan tich|so sanh|ra soat|ra|tra|lay|tham khao|dua)\b|toi [^.]{0,120}\bchi dung du kien\b|duoi day la\b|sau day la\b|de tra loi\b|theo yeu cau\b|dua tren (?:ho so|nhung gi|cac trang)\b)/;
const MONEY = /\d[\d.,]*\s*(?:%|ty|trieu|nghin|usd|vnd|dong)\b/;

const isFiller = (sentence: string): boolean => {
  const f = fold(sentence.trim());
  return FILLER.test(f) && !MONEY.test(f);
};

/**
 * Bỏ các câu mở đầu chỉ nói việc đang làm; câu trả lời bắt đầu từ ý đầu tiên. Không bao giờ làm câu trả lời rỗng,
 * và câu nào có số tiền hay phần trăm thì ở lại (đó là nội dung).
 */
/** Tên khối của lời nhắc (PHÉP TÍNH, SO SÁNH) lọt vào ngoặc mã yếu tố: "(E1; phép tính)" thành "(E1)", "(PHÉP TÍNH)" bị bỏ. */
export function dropBlockNames(text: string): string {
  return text
    .replace(/\(([^()]*)\)/g, (all, inner: string) => {
      const kept = inner
        .replace(/\s*[;,]?\s*(?<!\p{L})(?:PHÉP TÍNH|SO SÁNH|phép tính|so sánh)(?!\p{L})/gu, '')
        .replace(/^\s*[;,]\s*/, '')
        .trim();
      return kept === inner.trim() ? all : kept ? `(${kept})` : '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:])/g, '$1');
}

export function stripFiller(answer: string): string {
  const lines = answer.split(/\r?\n/);
  const first = lines.findIndex((l) => l.trim());
  if (first < 0) return answer;
  const head = lines[first].split(/(?<=[.!?:])\s+/);
  let cut = 0;
  while (cut < head.length && isFiller(head[cut])) cut += 1;
  const rest = [...(cut < head.length ? [head.slice(cut).join(' ')] : []), ...lines.slice(first + 1)];
  // Mở đầu xong, các dòng sau cũng có thể là câu dẫn ("Dưới đây là ...:").
  while (rest.length > 1 && !rest[0].trim()) rest.shift();
  while (rest.length > 1 && isFiller(rest[0]) && rest[0].trim().endsWith(':')) rest.shift();
  const out = dropBlockNames(rest.join('\n')).trim();
  return out || answer.trim();
}

const URL_RE = 'https?:\\/\\/[^\\s)\\]>"\']+';
const CITE = new RegExp(`\\(\\s*(${URL_RE})\\s*(?:[,;]\\s*([^()]{0,40}?))?\\s*\\)|(${URL_RE})`, 'g');
const DATE = /(\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\/\d{4}|\bQ[1-4]\/\d{4}|\b20\d{2}-\d{2}(?:-\d{2})?)/;

/**
 * Một dạng trích dẫn: đường dẫn đầy đủ trong câu thành "(tên miền, ngày)", mỗi nguồn một lần trong một dòng.
 * Đường dẫn đầy đủ nằm ở `citations` của câu trả lời, không nằm trong chữ.
 */
export function shortCite(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (!/https?:\/\//.test(line)) return line;
      const lineDate = DATE.exec(line.replace(new RegExp(URL_RE, 'g'), ' '))?.[1];
      const seen = new Set<string>();
      const out = line.replace(CITE, (_all, wrapped: string | undefined, extra: string | undefined, bare: string | undefined) => {
        const url = (wrapped ?? bare ?? '').replace(/[.,;:]+$/, '');
        let host: string;
        try {
          host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
        } catch {
          return '';
        }
        if (seen.has(host + new URL(url).pathname)) return '';
        seen.add(host + new URL(url).pathname);
        const date = (extra ? DATE.exec(extra)?.[1] : undefined) ?? lineDate;
        return date ? `(${host}, ${date})` : `(${host})`;
      });
      return out
        .replace(/\(\s*\)/g, '')
        .replace(/(\S)[ \t]{2,}/g, '$1 ')
        .replace(/\s+([.,;:!?])/g, '$1')
        .replace(/[ \t]+$/g, '');
    })
    .join('\n');
}

// `\b` của JavaScript chỉ biết chữ không dấu, nên ranh giới từ tiếng Việt viết bằng \p{L}.
const IMPLICATION = /^(?:[-*•]\s*)?Với(?!\p{L})[^\n]{0,90}?,\s*[^\n]{0,60}?(?<!\p{L})nghĩa là(?!\p{L})[^\n]+(?<!\p{L})nên(?!\p{L})[^\n]+/u;

/** Dòng cuối của câu trả lời: "Với <công ty>, điều này nghĩa là ..., nên ...". */
export function implicationOf(text: string): { body: string; line: string } | undefined {
  const lines = text.trimEnd().split(/\r?\n/);
  const last = lines[lines.length - 1]?.trim() ?? '';
  return IMPLICATION.test(last) ? { body: lines.slice(0, -1).join('\n').trimEnd(), line: last.replace(/^[-*•]\s*/, '') } : undefined;
}

/** Tên ngắn để nói "Với Bình Minh": bỏ loại hình công ty ("Công ty cổ phần", "CTCP"), giữ phần tên. */
export const shortName = (name: string | undefined): string => {
  const cleaned = (name ?? '').replace(/^\s*(?:công ty\s+(?:cổ phần|tnhh|trách nhiệm hữu hạn)|công ty|ctcp|cty|tập đoàn)\s+/iu, '').trim();
  return cleaned && !/^[\w-]+(?:\.[\w-]+)+$/.test(cleaned) ? cleaned : 'công ty anh/chị';
};
