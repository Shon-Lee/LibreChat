import { extractText, getDocumentProxy } from 'unpdf';

/** Per-page text of a PDF (Workers-safe pdf.js build); at most `maxPages` pages are returned. */
export async function extractPdfPages(
  data: Uint8Array,
  maxPages: number,
): Promise<{ pages: string[]; total: number }> {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  return { pages: text.slice(0, maxPages), total: totalPages };
}
