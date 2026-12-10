import type { aop } from 'librechat-data-provider';
import type { ResearchProgress } from './client';

/** Tối đa một dòng tìm hay đọc mỗi phần trong khoảng này, để màn hình chờ không nhấp nháy. */
export const PROGRESS_GAP_MS = 2_000;
/** Số dòng tìm và đọc tối đa lưu cho một việc; quá số này thì bỏ bớt, không làm việc lưu phình ra. */
export const MAX_LIVE_STEPS = 160;
const MAX_QUERY = 120;

/** Câu hỏi sạch để hiện: bỏ địa chỉ web, gom khoảng trắng, không dài quá; nhìn giống khóa hay token thì bỏ cả câu. */
function cleanQuery(raw: string): string | null {
  const text = raw.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < 3 || /\b(sk|key|token|bearer)[-_ ]?[A-Za-z0-9._-]{12,}/i.test(text)) return null;
  return text.length > MAX_QUERY ? `${text.slice(0, MAX_QUERY - 1).trimEnd()}…` : text;
}

/** Tên tệp cuối đường dẫn đọc được như một nhan đề: "bao-cao-thuong-nien-2025.pdf" thành "bao cao thuong nien 2025". */
export function titleOf(pathname: string): string | undefined {
  const last = pathname.split('/').filter(Boolean).pop();
  if (!last) return undefined;
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // giữ nguyên tên chưa giải mã
  }
  const words = name
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /[A-Za-zÀ-ỹ]{3}/.test(words) && words.length <= 80 ? words : undefined;
}

/** Một việc của mô hình thành một dòng tiến độ tiếng Việt thường; việc không nói được thì null. Không bao giờ có tham số của địa chỉ. */
export function describeProgress(p: ResearchProgress): Pick<aop.ResearchStep, 'label' | 'phase' | 'query' | 'source'> | null {
  if (p.kind === 'search') {
    const query = cleanQuery(p.query);
    return query ? { label: `Đang tìm: ${query}`, phase: 'search', query } : null;
  }
  let url: URL;
  try {
    url = new URL(p.url);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!host) return null;
  const title = titleOf(url.pathname);
  return { label: `Đang đọc: ${title ? `${title} ` : ''}(${host})`, phase: 'read', source: { ...(title ? { title } : {}), host } };
}
