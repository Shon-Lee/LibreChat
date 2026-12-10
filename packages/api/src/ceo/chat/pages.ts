import type { PageReader } from '../research/sources';
import { decodeEntities, htmlToText } from '../ai/html';
import { findBlockedUrlHost } from '../onboard';
import { fetchPage } from '../ai/fetch';

const MAX_PAGES = 4;
const READ_MS = 15_000;
const MAX_PDF_PAGES = 40;

/** Chữ của một trang đã trích; `null` là không mở được (không kết luận gì về số). */
export type CitedReader = (url: string) => Promise<string | null>;

/**
 * Bộ đọc trang thật cho các địa chỉ web mà mô hình trích: HTML qua bộ tải có chặn địa chỉ nội bộ, PDF qua bộ đọc trang của bộ nghiên cứu.
 * Số trong câu trả lời phải thấy trên một trang đọc được.
 */
export function createCitedReader(pdf?: PageReader, fetchImpl: typeof fetch = globalThis.fetch): CitedReader {
  return async (url) => {
    try {
      if (/\.pdf$/i.test(new URL(url).pathname)) {
        const file = pdf ? await pdf(url) : null;
        if (!file || file.kind !== 'text') return null;
        const pages = await Promise.all(Array.from({ length: Math.min(file.pages, MAX_PDF_PAGES) }, (_, i) => file.read(i + 1)));
        return pages.join('\n');
      }
      const got = await fetchPage(url, { fetchImpl, blockedHost: (u) => findBlockedUrlHost(u), deadline: Date.now() + READ_MS });
      return got.ok ? htmlToText(got.html) : null;
    } catch {
      return null;
    }
  };
}

/** Chữ của các địa chỉ đã trích (tối đa 4), song song; trang không đọc được bị bỏ. */
export async function readCited(read: CitedReader, urls: readonly string[]): Promise<{ url: string; text: string }[]> {
  const got = await Promise.all(urls.slice(0, MAX_PAGES).map(async (url) => ({ url, text: await read(url).catch(() => null) })));
  return got.filter((g): g is { url: string; text: string } => Boolean(g.text));
}

const TITLE_MS = 3_000;
const TITLE_TAG = /<title[^>]*>([\s\S]*?)<\/title>/i;

/** Nhan đề trong thẻ `<title>` của một trang HTML; PDF và trang không mở được thì `null`. */
export type TitleReader = (url: string) => Promise<string | null>;

export function createTitleReader(fetchImpl: typeof fetch = globalThis.fetch): TitleReader {
  return async (url) => {
    try {
      if (/\.pdf$/i.test(new URL(url).pathname)) return null;
      const got = await fetchPage(url, { fetchImpl, blockedHost: (u) => findBlockedUrlHost(u), deadline: Date.now() + TITLE_MS });
      if (!got.ok) return null;
      const raw = TITLE_TAG.exec(got.html)?.[1];
      const title = raw ? decodeEntities(raw).replace(/\s+/g, ' ').trim() : '';
      return title.length >= 3 ? title.slice(0, 90) : null;
    } catch {
      return null;
    }
  };
}
