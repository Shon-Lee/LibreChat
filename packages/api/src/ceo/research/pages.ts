import type { PageReader, PageText } from './sources';

const FETCH_MS = 40_000;
const MAX_BYTES = 30 * 1024 * 1024;
const MAX_PAGES = 250;
const KEEP_FILES = 6;

/** Chữ từng trang của một tệp PDF; tách ra để thử được mà không cần tệp thật. */
export type PdfPages = (data: Uint8Array, maxPages: number) => Promise<string[]>;

const pdfjsPages: PdfPages = async (data, maxPages) => {
  // pdfjs-dist chỉ có bản ESM; nạp khi cần như ceo/files.ts.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data, isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '')).join(''));
  }
  return pages;
};

/**
 * Bộ đọc trang thật cho phép kiểm `page`: tải tệp PDF (tối đa 30 MB, 40 giây), lấy chữ từng trang, nhớ vài tệp gần nhất.
 * Không tải được hay không phải PDF thì trả `null` (không kết luận gì); PDF không có chữ nào thì là bản quét.
 */
export function fetchPages(fetchImpl: typeof fetch = fetch, extract: PdfPages = pdfjsPages): PageReader {
  const cache = new Map<string, Promise<PageText>>();
  const load = async (url: string): Promise<PageText> => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), FETCH_MS);
    try {
      const res = await fetchImpl(url, { redirect: 'follow', signal: ctl.signal });
      const type = res.headers.get('content-type') ?? '';
      const length = Number(res.headers.get('content-length') ?? 0);
      if (!res.ok || length > MAX_BYTES || !(/pdf|octet-stream/i.test(type) || /\.pdf$/i.test(new URL(url).pathname))) {
        void res.body?.cancel().catch(() => undefined);
        return null;
      }
      const data = new Uint8Array(await res.arrayBuffer());
      if (data.byteLength > MAX_BYTES) return null;
      const pages = await extract(data, MAX_PAGES);
      if (!pages.some((p) => p.trim())) return { kind: 'scan' };
      return { kind: 'text', pages: pages.length, read: async (n) => pages[n - 1] ?? '' };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  return (url) => {
    const hit = cache.get(url);
    if (hit) return hit;
    const next = load(url);
    cache.set(url, next);
    if (cache.size > KEEP_FILES) cache.delete(cache.keys().next().value as string);
    return next;
  };
}
