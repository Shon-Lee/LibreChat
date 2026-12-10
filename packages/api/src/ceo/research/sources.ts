import { aop } from 'librechat-data-provider';
import { periodRank } from './period';

type Fig = aop.DossierFigure;
type Src = aop.DossierSource;

const TEMP_PARAM = /^(token|jwt|expires|expire|signature|x-amz-signature|x-amz-expires|x-goog-signature|sig|access_token|sas|se)$/i;
const JWT_SEGMENT = /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/;

/**
 * `page`: đường dẫn mang mã truy cập tạm (tham số `token`, `jwt`, `Expires`, `Signature`, hay một JWT nằm trong đường dẫn) sẽ hết hạn;
 * chủ mở lại sẽ gặp lỗi 404, nên không phải nguồn kiểm chứng được.
 */
export function expiringUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if ([...u.searchParams.keys()].some((k) => TEMP_PARAM.test(k))) return true;
    return JWT_SEGMENT.test(decodeURIComponent(u.pathname));
  } catch {
    return false;
  }
}

const ANNUAL = /thuong[-_ ]?nien|annual[-_ ]?report|\bar[-_]?20\d\d|bctn/i;
/** Báo cáo thường niên ra đời vào quý 2 của năm sau (tháng 4 là mốc muộn thường gặp của hạn công bố). */
const ANNUAL_MONTH = 4;

/** Tháng phát hành của nguồn dạng năm x 100 + tháng: `publishedAt`, hay đọc từ tên tệp (báo cáo quý, báo cáo thường niên); 0 khi không biết. */
export function publishedRank(source: Src): number {
  const at = /^(\d{4})(?:-(\d{2}))?/.exec(source.publishedAt ?? '');
  if (at) return Number(at[1]) * 100 + (at[2] ? Number(at[2]) : 12);
  const name = decodeURIComponent(source.url.split('#')[0].split('?')[0]).toLowerCase();
  const quarter = /(?:quy|q)[-_ ]?([1-4])[-_ ]?(20\d\d)|(20\d\d)[-_ ]?q([1-4])/.exec(name);
  if (quarter) {
    const q = Number(quarter[1] ?? quarter[4]);
    const year = Number(quarter[2] ?? quarter[3]);
    return year * 100 + q * 3 + 1;
  }
  const year = /(20\d\d)/.exec(name.split('/').pop() ?? '');
  return year && ANNUAL.test(name) ? (Number(year[1]) + 1) * 100 + ANNUAL_MONTH : 0;
}

/** Kỳ dạng quý hay tháng ("Q3/2026", "10/2026"): kỳ cả năm ("2026") có thể là kế hoạch nên không xét. */
const shortPeriod = (period: string): boolean => /^(Q[1-4]|\d{1,2})\/\d{4}$/i.test(period.trim());

/**
 * Yếu tố nói về số đã báo cáo của một kỳ đã qua (báo cáo tài chính, số đối thủ); kỳ của các yếu tố quy định (lương tối thiểu, thuế suất) là kỳ có hiệu lực nên có thể ở tương lai so với văn bản.
 */
export const REPORTED: readonly string[] = ['B10', 'B19', 'C5', 'C6', 'C12', 'D4', 'D5', 'D6', 'D8', 'E1', 'E6', 'E7', 'E8'];

/**
 * `source_period`: nguồn không thể ra đời trước kỳ của con số. Số kỳ quý hay tháng mà không nguồn nào của dòng ra đời sau cuối kỳ đó thì bị bỏ.
 * Nguồn không rõ ngày thì không bác số nào (chưa biết thì không kết luận). Trả số còn lại và các số đã bỏ.
 */
export function checkSourcePeriods(figures: readonly Fig[], sources: readonly Src[], id?: string): { kept: Fig[]; dropped: Fig[] } {
  if (id !== undefined && !REPORTED.includes(id)) return { kept: [...figures], dropped: [] };
  const published = sources.map(publishedRank);
  if (!sources.length || published.some((p) => p === 0)) return { kept: [...figures], dropped: [] };
  const kept: Fig[] = [];
  const dropped: Fig[] = [];
  for (const f of figures) {
    const end = shortPeriod(f.period) ? periodRank(f.period) : 0;
    (end > 0 && published.every((p) => p < end) ? dropped : kept).push(f);
  }
  return { kept, dropped };
}

/** Các chuỗi số có trong một đoạn chữ, đọc theo cả hai cách viết (1.324,8 kiểu Việt và 1,324.8 kiểu Anh). */
export function numbersOn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/-?\d[\d.,]*\d|-?\d/g)) {
    const raw = m[0];
    const vi = Number(raw.replace(/\./g, '').replace(',', '.'));
    const en = Number(raw.replace(/,/g, ''));
    if (Number.isFinite(vi)) out.push(vi);
    if (Number.isFinite(en) && en !== vi) out.push(en);
  }
  return out;
}

/** Một chuỗi số viết trong lời (như "15,1" hay "1.324,8") có trên trang, theo cả hai cách đọc dấu; so chính xác đến chữ số cuối đã viết. */
export function numberOnPage(raw: string, pageText: string): boolean {
  const wanted = numbersOn(raw);
  const decimals = Math.max(...wanted.map(decimalsOf));
  const half = 0.5 * 10 ** -decimals;
  return numbersOn(pageText).some((t) => wanted.some((w) => Math.abs(t - w) <= half + 1e-9));
}

const decimalsOf = (v: number): number => (String(v).split('.')[1] ?? '').length;

/** Hệ số đổi từ đơn vị đã ghi sang đơn vị có thể thấy trên trang: tỷ đồng thì tỷ, triệu đồng, đồng. */
const SCALES: Readonly<Record<string, readonly number[]>> = { 'tỷ đồng': [1, 1e3, 1e9], 'triệu đồng': [1, 1e3, 1e6], 'nghìn đồng': [1, 1e3] };

/**
 * `page`: con số có trên trang. Tìm theo mọi cách viết (theo đơn vị đã ghi, theo triệu đồng, theo đồng; dấu chấm hay dấu phẩy);
 * sai không quá nửa đơn vị của chữ số cuối đã ghi.
 */
export function figureOnPage(fig: Fig, pageText: string): boolean {
  if (fig.value === undefined) return true;
  const scales = SCALES[fig.unit.split('/')[0].trim()] ?? [1];
  const half = 0.5 * 10 ** -decimalsOf(fig.value);
  const tokens = numbersOn(pageText);
  return scales.some((k) => tokens.some((t) => Math.abs(t - fig.value! * k) <= half * k + 1e-9 * k));
}

export type PageText = { kind: 'text'; pages: number; read: (page: number) => Promise<string> } | { kind: 'scan' } | null;
/** Mở một tệp nguồn thành chữ từng trang; `null` là không mở được (không kết luận gì), `scan` là bản quét không có lớp chữ. */
export type PageReader = (url: string) => Promise<PageText>;

export const SCAN_NOTE = 'bản quét, chưa kiểm số trên trang';

const NUMBER_TOKEN = /^-?\(?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?\)?$|^-?\d+(?:[.,]\d+)?%?$/;
const WORD_TOKEN = /^[\p{L}\p{M}]+[.,:;]?$/u;

/**
 * Lớp chữ hỏng (chữ nhận dạng sai, như "Vay vd ng thu€ tdi chinh ngdn h4n"): trang không có số nào đọc được, hay quá nhiều chữ lẫn chữ số hoặc ký hiệu lạ.
 * Trang như vậy được coi là bản quét: không kiểm số trên trang, không bác số.
 */
export function garbled(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length < 5) return true;
  const numbers = tokens.filter((t) => NUMBER_TOKEN.test(t) && t.replace(/\D/g, '').length >= 3).length;
  if (numbers < 2) return true;
  const mixed = tokens.filter((t) => !NUMBER_TOKEN.test(t) && !WORD_TOKEN.test(t) && /[\p{L}]/u.test(t) && /[\d\p{S}]/u.test(t)).length;
  return mixed / tokens.length > 0.12;
}

export interface PageVerdict {
  figures: Fig[];
  sources: Src[];
  dropped: Fig[];
  corrected: number;
  /** Số con số nằm trên trang không có lớp chữ dùng được (bản quét hay lớp chữ hỏng): giữ nguyên và báo `SCAN_NOTE`. */
  unchecked: number;
  /** Số không có ở tệp đã trích nhưng có ở một tệp khác mà lần chạy đã mở: nguồn được chuyển sang tệp đó. */
  recited: { figure: Fig; title: string; page: number }[];
}

type PageState = { text: string } | 'scan' | 'unreadable';

/** Các tệp đã mở và chữ từng trang của chúng, nhớ lại để một lượt kiểm không mở một tệp hai lần. */
export class Book {
  private readonly files = new Map<string, PageText>();
  private readonly pages = new Map<string, PageState>();
  private readonly titles = new Map<string, string>();
  constructor(private readonly reader: PageReader) {}

  /** Tên hiển thị của một tệp, lấy từ các nguồn đã trích trong hồ sơ, để ghi lại nguồn khi một số được chuyển sang tệp khác. */
  name(url: string, title: string): void {
    const key = url.split('#')[0];
    if (!this.titles.has(key)) this.titles.set(key, title);
  }

  title(url: string): string | undefined {
    return this.titles.get(url.split('#')[0]);
  }

  /** Các tệp có lớp chữ mà lần chạy này đã mở (ngoài các tệp được nêu), để tìm nguồn thật của một số trích sai tệp. */
  opened(except: readonly string[]): string[] {
    const skip = new Set(except.map((u) => u.split('#')[0]));
    return [...this.files].filter(([url, f]) => f?.kind === 'text' && !skip.has(url)).map(([url]) => url);
  }

  async file(url: string): Promise<PageText> {
    const key = url.split('#')[0];
    if (!this.files.has(key)) this.files.set(key, await this.reader(key).catch(() => null));
    return this.files.get(key) ?? null;
  }

  async page(url: string, page: number): Promise<PageState> {
    const key = `${url.split('#')[0]}#${page}`;
    const cached = this.pages.get(key);
    if (cached) return cached;
    const file = await this.file(url);
    let state: PageState = 'unreadable';
    if (file?.kind === 'scan') state = 'scan';
    else if (file?.kind === 'text' && page >= 1 && page <= file.pages) {
      const text = await file.read(page).catch(() => null);
      state = text === null ? 'unreadable' : garbled(text) ? 'scan' : { text };
    }
    this.pages.set(key, state);
    return state;
  }

  /** Trang đầu tiên của tệp có số này; `none` khi đọc hết mà không có; `unknown` khi còn trang hỏng hay chưa đọc được nên chưa kết luận. */
  async find(url: string, has: (text: string) => boolean): Promise<number | 'none' | 'unknown'> {
    const file = await this.file(url);
    if (file?.kind !== 'text') return 'unknown';
    let blind = false;
    for (let p = 1; p <= file.pages; p++) {
      const state = await this.page(url, p);
      if (typeof state === 'string') blind = true;
      else if (has(state.text)) return p;
    }
    return blind ? 'unknown' : 'none';
  }
}

/**
 * `page` cho một dòng: mỗi số phải có trên đúng trang được trích. Thấy ở trang liền kề (±1) thì sửa số trang; không thấy ở trang nào của tệp thì bỏ số.
 * Tệp không mở được thì giữ nguyên; trang quét hay lớp chữ hỏng thì giữ số và đếm vào `unchecked`; còn trang hỏng trong tệp thì không kết luận "không có ở trang nào".
 */
export async function checkPages(figures: readonly Fig[], sources: readonly Src[], readerOrBook: PageReader | Book): Promise<PageVerdict> {
  const out: PageVerdict = { figures: [...figures], sources: sources.map((s) => ({ ...s })), dropped: [], corrected: 0, unchecked: 0, recited: [] };
  const book = readerOrBook instanceof Book ? readerOrBook : new Book(readerOrBook);
  const fileOf = (url: string): Promise<PageText> => book.file(url);
  const pageOf = (url: string, page: number): Promise<PageState> => book.page(url, page);
  const cited = out.sources.filter((s) => s.page);
  if (!cited.length) return out;
  const kept: Fig[] = [];
  for (const fig of figures) {
    if (fig.value === undefined) {
      kept.push(fig);
      continue;
    }
    let found = false;
    let blind = false;
    for (const s of cited) {
      const here = await pageOf(s.url, s.page as number);
      if (here === 'unreadable') continue;
      if (here === 'scan') {
        blind = true;
        continue;
      }
      if (figureOnPage(fig, here.text)) {
        found = true;
        break;
      }
    }
    if (!found && !blind) {
      for (const s of cited) {
        for (const p of [(s.page as number) - 1, (s.page as number) + 1]) {
          const near = await pageOf(s.url, p);
          if (near === 'scan') blind = true;
          if (typeof near !== 'string' && figureOnPage(fig, near.text)) {
            const at = out.sources.findIndex((x) => x.url === s.url && x.page === s.page);
            out.sources[at] = { ...out.sources[at], page: p, url: `${s.url.split('#')[0]}#page=${p}` };
            out.corrected += 1;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }
    if (!found && !blind) {
      // Không có ở trang trích lẫn trang liền kề: chỉ bỏ khi đọc hết tệp mà không trang nào có (không còn trang hỏng hay chưa đọc được).
      let conclusive = true;
      for (const s of cited) {
        const file = await fileOf(s.url);
        if (file?.kind !== 'text') {
          conclusive = false;
          continue;
        }
        for (let p = 1; p <= file.pages && !found; p++) {
          const state = await pageOf(s.url, p);
          if (state === 'scan' || state === 'unreadable') conclusive = false;
          else if (figureOnPage(fig, state.text)) {
            found = true;
            const at = out.sources.findIndex((x) => x.url === s.url && x.page === s.page);
            out.sources[at] = { ...out.sources[at], page: p, url: `${s.url.split('#')[0]}#page=${p}` };
            out.corrected += 1;
          }
        }
        if (found) break;
      }
      if (!found && conclusive) {
        // Số in ở tệp khác mà lần chạy đã mở (báo cáo năm trước của cùng một nguồn): chuyển nguồn sang đó, không bỏ số.
        const year = /\b(?:19|20)\d{2}\b/.exec(fig.period)?.[0];
        for (const url of book.opened(cited.map((c) => c.url))) {
          const at = await book.find(url, (text) => figureOnPage(fig, text) && (!year || text.includes(year)));
          if (typeof at !== 'number') continue;
          const title = book.title(url) ?? 'Nguồn đã đọc';
          out.sources.push({ title, url: `${url}#page=${at}`, page: at });
          out.recited.push({ figure: fig, title, page: at });
          found = true;
          break;
        }
      }
      if (!found && conclusive) {
        out.dropped.push(fig);
        continue;
      }
    }
    if (!found && blind) out.unchecked += 1;
    kept.push(fig);
  }
  out.figures = kept;
  return out;
}

export interface PagedItems {
  items: aop.DossierItem[];
  /** Mã mục có số bị bỏ vì không có trên trang trích (`page`). */
  dropped: aop.ElementId[];
  corrected: number;
  unchecked: number;
  recited: number;
}

const droppedNote = (dropped: readonly Fig[]): string =>
  `Bỏ số không thấy trên trang đã trích: ${dropped.map((f) => f.label).slice(0, 3).join('; ')}.`;

/** `page` cho cả hồ sơ: chỉ trả các mục đã đổi (số trang sửa, số bị bỏ, hay ghi chú bản quét). */
export async function pagedItems(items: readonly aop.DossierItem[], readerOrBook: PageReader | Book): Promise<PagedItems> {
  const book = readerOrBook instanceof Book ? readerOrBook : new Book(readerOrBook);
  const out: PagedItems = { items: [], dropped: [], corrected: 0, unchecked: 0, recited: 0 };
  for (const item of items) for (const src of item.sources ?? []) book.name(src.url, src.title);
  // Mở trước mọi tệp đã trích có số trang, để một số trích sai tệp tìm được nguồn thật dù mục của tệp đó đứng sau.
  for (const item of items) if (item.status !== 'missing' && item.figures?.length) for (const src of item.sources ?? []) if (src.page) await book.file(src.url);
  for (const item of items) {
    if (item.status === 'missing' || !item.figures?.length || !item.sources?.some((s) => s.page)) continue;
    const v = await checkPages(item.figures, item.sources, book);
    if (!v.dropped.length && !v.corrected && !v.unchecked && !v.recited.length) continue;
    const notes = [v.dropped.length ? droppedNote(v.dropped) : '', ...v.recited.map((r) => `Số "${r.figure.label}" nằm ở ${r.title}, trang ${r.page}; nguồn đã chuyển sang đó.`), v.unchecked && !item.summary.includes(SCAN_NOTE) ? `Số trên trang là ${SCAN_NOTE}.` : ''].filter(Boolean);
    out.items.push({ ...item, figures: v.figures, sources: v.sources, summary: `${item.summary} ${notes.join(' ')}`.trim().slice(0, 1200) });
    if (v.dropped.length) out.dropped.push(item.elementId);
    out.corrected += v.corrected;
    out.unchecked += v.unchecked;
    out.recited += v.recited.length;
  }
  return out;
}
