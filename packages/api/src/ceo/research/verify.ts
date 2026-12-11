import type { ObservedUrls } from './normalize';
import { canonUrl } from './normalize';

/** Hỏi một địa chỉ có mở được không; lỗi mạng cũng là `false`. */
export type UrlProbe = (url: string) => Promise<boolean>;

const MAX_PROBES = 16;
const PROBE_MS = 8_000;
const URL_IN_TEXT = /https?:\/\/[^\s"'<>\)\]]+/g;
const HOST_LITERAL = /^(localhost|\[.*\]|\d{1,3}(\.\d{1,3}){3})$/i;

/**
 * Bộ dò thật bằng `fetch`: HEAD, rồi GET một byte nếu máy chủ không nhận HEAD. Tệp .pdf phải trả loại tệp pdf (trang báo lỗi 200 không tính).
 * Chỉ đọc đầu phản hồi, không tải thân.
 */
export function fetchProbe(
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = PROBE_MS,
): UrlProbe {
  const call = async (url: string, init: RequestInit): Promise<Response | null> => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await fetchImpl(url, { ...init, redirect: 'follow', signal: ctl.signal });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  return async (url) => {
    let res = await call(url, { method: 'HEAD' });
    if (!res || !res.ok) res = await call(url, { method: 'GET', headers: { Range: 'bytes=0-0' } });
    if (!res || !res.ok) return false;
    void res.body?.cancel().catch(() => undefined);
    if (!/\.pdf$/i.test(new URL(url).pathname)) return true;
    return /pdf|octet-stream/i.test(res.headers.get('content-type') ?? '');
  };
}

/** Các địa chỉ http(s) có trong câu trả lời của mô hình, bỏ phần #, không trùng. */
export function citedUrls(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(URL_IN_TEXT)) {
    try {
      const u = new URL(m[0].replace(/[.,;]+$/, ''));
      u.hash = '';
      out.add(u.href);
    } catch {
      // không phải địa chỉ
    }
  }
  return [...out];
}

const baseOf = (host: string): string =>
  host
    .toLowerCase()
    .replace(/^www\./, '')
    .split('.')
    .slice(-2)
    .join('.');

export interface VerifyOutcome {
  /** Địa chỉ chưa thấy trong lượt tìm nhưng mở được trên một trang mà lượt tìm đã đến. */
  opened: string[];
  probed: number;
}

/**
 * Lượt tìm chỉ báo các trang nó mở bằng công cụ tìm; tệp PDF mô hình đọc thẳng (ví dụ báo cáo tài chính kiểm toán) không có trong danh sách đó.
 * Địa chỉ mô hình nêu mà chưa thấy được dò một lần, và chỉ khi nằm trên một tên miền lượt tìm đã đến hay chính tên miền của công ty:
 * địa chỉ bịa ra trả lỗi 404 và vẫn bị loại, tên miền lạ không bị dò.
 */
export async function verifyCited(
  text: string,
  observed: ObservedUrls,
  companyHost: string,
  probe: UrlProbe,
): Promise<VerifyOutcome> {
  const known = new Set([...observed.hosts()].map(baseOf));
  if (companyHost) known.add(baseOf(companyHost));
  const todo = citedUrls(text)
    .filter((url) => {
      const host = new URL(url).hostname;
      return (
        !HOST_LITERAL.test(host) &&
        !observed.has(url) &&
        known.has(baseOf(host)) &&
        canonUrl(url) !== null
      );
    })
    .slice(0, MAX_PROBES);
  const results = await Promise.all(todo.map((url) => probe(url).catch(() => false)));
  return { opened: todo.filter((_, at) => results[at]), probed: todo.length };
}
