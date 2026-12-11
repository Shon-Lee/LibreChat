import { foldVietnamese } from 'librechat-data-provider';
import type { PageFetchDeps } from '../ai/fetch';
import type { PageReader } from './sources';
import { decodeEntities, htmlToText } from '../ai/html';
import { fetchHome, fetchPage } from '../ai/fetch';
import { UNDATED } from './dated';

/** Trang của website công ty do động cơ tự mở, không qua mô hình: giới thiệu, hệ thống phân phối, tin tức, báo cáo, và các tên miền khác của cùng thương hiệu. */
export type OwnKind = 'about' | 'stores' | 'news' | 'post' | 'brand' | 'report';

export interface OwnPage {
  url: string;
  kind: OwnKind;
  /** Ngày trang tự ghi (yyyy-mm-dd), hoặc `UNDATED`; trang báo cáo ghi kỳ ngay trong chữ nên mang `REPORT_DATE`. */
  date: string;
  title: string;
  text: string;
}

export interface OwnSite {
  pages: OwnPage[];
  /** Mọi địa chỉ động cơ đã mở, để một nguồn trích đúng địa chỉ đó được coi là đã mở. */
  opened: string[];
}

export interface OwnOptions {
  /** Tối đa bấy nhiêu lần tải trang web (không tính tệp báo cáo); 0 là không đọc. */
  maxPages: number;
  /** Mốc giờ (epoch mili giây) sau đó không tải thêm. */
  deadline: number;
  /** Đọc tệp PDF báo cáo; vắng thì bỏ qua báo cáo. */
  readPages?: PageReader;
  now?: Date;
}

export interface OwnDeps {
  fetchImpl: typeof fetch;
  blockedHost: PageFetchDeps['blockedHost'];
}

export type OwnReader = (url: string, options: OwnOptions) => Promise<OwnSite | null>;

export const REPORT_DATE = 'theo chữ trên trang';
/** Số trang tin mới nhất được mở nhiều nhất. */
export const MAX_POSTS = 6;
/** Số tên miền khác của cùng thương hiệu được mở nhiều nhất. */
export const MAX_BRANDS = 2;
/** Số trang tối đa lấy từ một tệp báo cáo, mỗi trang tối đa chừng này ký tự. */
const REPORT_PAGES = 6;
const REPORT_PAGE_CHARS = 2_200;
const REPORT_SCAN = 90;

const CAPS: Readonly<Record<OwnKind, number>> = { about: 4_500, stores: 4_500, news: 1_500, post: 1_800, brand: 3_000, report: REPORT_PAGE_CHARS };
/** Tổng số ký tự các trang đưa vào lời nhắc. */
export const OWN_CHARS = 26_000;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();
const bare = (host: string): string => host.toLowerCase().replace(/^www\./, '');

const REPORT = /bao cao (thuong nien|phat trien ben vung|tai chinh|ben vung)|annual report|sustainability|\besg\b/;
const STORES = /he thong (cua hang|phan phoi|nha hang|chi nhanh)|phan phoi|cua hang|\bstores?\b|showroom|dai ly|diem ban|chi nhanh|\bbranch(es)?\b|nha hang|restaurants?|\blocations?\b|nha may|co so san xuat|\bfactor(y|ies)\b|\bplants?\b|mang luoi/;
const NEWS = /tin tuc|\bnews\b|bao chi|\bpress\b|su kien|\bevents?\b|\bblog\b|truyen thong|\bmedia\b|thong cao|tin cong ty|hoat dong/;
const ABOUT = /gioi thieu|ve chung toi|ve cong ty|\babout\b|tam nhin|\bvision\b|su menh|\bmission\b|lich su|thong tin cong ty|company info|ho so nang luc|corporate|cau chuyen/;
const SKIP = /lien he|contact|login|dang nhap|dang ky|cart|gio hang|tuyen dung|career|\bjobs?\b|privacy|chinh sach|policy|terms|dieu khoan|sitemap|cookie|search|tim kiem|\.(?:jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4)(?:$|\?)/;
const SOCIAL = /(^|\.)(facebook|fb|youtube|youtu|zalo|tiktok|instagram|linkedin|twitter|x|pinterest|shopee|lazada|tiki|google|apple|play\.google|messenger|wa|t)\.(com|me|be|vn|gl|link)$/;

export interface Link {
  url: string;
  text: string;
  /** Chữ quanh liên kết, để tìm ngày của một dòng tin. */
  near: string;
}

const plain = (html: string): string => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const clean = (u: URL): string => {
  const copy = new URL(u.href);
  copy.hash = '';
  return copy.href.replace(/\/$/, '');
};

/**
 * Chữ của khối chứa từng liên kết (mục tin, thẻ, dòng bảng): một lượt qua các thẻ, giữ ngăn xếp các khối, để ngày nằm cạnh tiêu đề trong cùng mục
 * được gán đúng cho tiêu đề đó chứ không cho mục bên cạnh. Khối chứa nhiều liên kết khác nhau hoặc quá dài (cả danh sách) thì không dùng.
 */
function blockTexts(html: string): Map<number, string> {
  const out = new Map<number, string>();
  const stack: Array<{ tag: string; start: number; anchors: number[]; hrefs: Set<string> }> = [];
  for (const m of html.matchAll(/<(\/?)(li|article|tr|div|section|a)\b([^>]*)>/gi)) {
    const tag = m[2].toLowerCase();
    const at = m.index ?? 0;
    if (tag === 'a') {
      const href = /href\s*=\s*["']([^"']*)["']/i.exec(m[3])?.[1];
      if (m[1] === '' && href !== undefined && stack.length) {
        const top = stack[stack.length - 1];
        top.anchors.push(at);
        top.hrefs.add(href);
      }
      continue;
    }
    if (m[1] === '') {
      stack.push({ tag, start: at, anchors: [], hrefs: new Set() });
      continue;
    }
    const open = stack.map((b) => b.tag).lastIndexOf(tag);
    if (open < 0) continue;
    const block = stack[open];
    stack.length = open;
    if (block.anchors.length === 0 || block.hrefs.size > 1) continue;
    const text = plain(html.slice(block.start, at + m[0].length));
    if (text.length > 700) continue;
    for (const a of block.anchors) out.set(a, text);
  }
  return out;
}

/** Mọi liên kết của trang: thẻ a, và với trang dựng bằng script thì cả địa chỉ trong dữ liệu nhúng. */
export function linksOf(html: string, baseUrl: string): Link[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const out: Link[] = [];
  const seen = new Set<string>();
  const add = (href: string, text: string, near: string): void => {
    let target: URL;
    try {
      target = new URL(decodeEntities(href.trim()), base);
    } catch {
      return;
    }
    if (!/^https?:$/.test(target.protocol)) return;
    const key = clean(target);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ url: target.href, text, near });
  };
  const blocks = blockTexts(html);
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const at = m.index ?? 0;
    const text = plain(m[2]);
    // Không có khối bao: chữ ngay sau liên kết cho tới liên kết kế tiếp (ngày thường đứng sau tiêu đề).
    const rest = html.slice(at + m[0].length, at + m[0].length + 200);
    const next = rest.search(/<a\b/i);
    add(m[1], text, blocks.get(at) ?? plain(next < 0 ? rest : rest.slice(0, next)));
  }
  for (const m of html.matchAll(/"(?:url|href|link|path|slug)"\s*:\s*"((?:https?:\/\/)?\/[^"\\\s]{2,200})"/gi)) add(m[1], '', '');
  return out;
}

const sameSite = (a: URL, b: URL): boolean => {
  const x = bare(a.hostname);
  const y = bare(b.hostname);
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`);
};

const EN = /(^|\/)(en|eng|english)(\/|$)/;

/** Loại trang một liên kết dẫn tới, theo đường dẫn trước rồi mới theo chữ của liên kết. */
export function kindOfLink(link: Link, homeUrl: string): 'report' | 'stores' | 'news' | 'about' | undefined {
  let target: URL;
  try {
    target = new URL(link.url);
  } catch {
    return undefined;
  }
  let path = target.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* giữ đường dẫn thô */
  }
  const asPath = fold(path.replace(/[-_/.+]+/g, ' '));
  const asText = fold(link.text);
  if (SKIP.test(asPath) || SKIP.test(asText)) return undefined;
  if (/\.pdf$/i.test(target.pathname)) return REPORT.test(asPath) || REPORT.test(asText) ? 'report' : undefined;
  void homeUrl;
  for (const probe of [asPath, asText]) {
    if (REPORT.test(probe)) return 'report';
    if (NEWS.test(probe) && !ABOUT.test(probe)) return 'news';
    if (STORES.test(probe)) return 'stores';
    if (ABOUT.test(probe)) return 'about';
    if (NEWS.test(probe)) return 'news';
  }
  return undefined;
}

const depthOf = (url: string): number => new URL(url).pathname.split('/').filter(Boolean).length;

/** Trang nông trước, rồi đường dẫn ngắn; bản /en/ chỉ dùng khi trang chủ cũng ở /en/ hay không có bản nào khác. */
function rank(links: readonly Link[], home: URL): Link[] {
  const homeEn = EN.test(home.pathname.toLowerCase());
  const local = links.filter((l) => homeEn || !EN.test(new URL(l.url).pathname.toLowerCase()));
  const score = (l: Link): number => {
    const u = new URL(l.url);
    return depthOf(l.url) * 10 + (u.search ? 5 : 0) + Math.min(9, Math.floor(u.pathname.length / 20));
  };
  return [...(local.length ? local : links)].sort((a, b) => score(a) - score(b));
}

export interface Targets {
  about: string[];
  stores: string[];
  news: string[];
  report: string[];
}

/** Từ liên kết của một trang: tối đa hai trang giới thiệu hay tầm nhìn, hai trang cửa hàng hay phân phối, một trang danh sách tin, một báo cáo. */
export function discover(links: readonly Link[], homeUrl: string, skip: ReadonlySet<string> = new Set()): Targets {
  const home = new URL(homeUrl);
  const buckets: Record<keyof Targets, Link[]> = { about: [], stores: [], news: [], report: [] };
  for (const link of links) {
    const target = new URL(link.url);
    if (clean(target) === clean(home) || skip.has(clean(target))) continue;
    const kind = kindOfLink(link, homeUrl);
    if (!kind) continue;
    if (kind !== 'report' && !sameSite(target, home)) continue;
    buckets[kind].push(link);
  }
  const year = (l: Link): number => Math.max(0, ...(`${l.url} ${l.text}`.match(/20\d{2}/g) ?? []).map(Number));
  const newest = [...buckets.report].sort((a, b) => year(b) - year(a));
  return {
    about: rank(buckets.about, home).slice(0, 2).map((l) => l.url),
    stores: rank(buckets.stores, home).slice(0, 2).map((l) => l.url),
    news: rank(buckets.news, home).slice(0, 1).map((l) => l.url),
    report: newest.slice(0, 1).map((l) => l.url),
  };
}

const MONTHS_EN: Readonly<Record<string, number>> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const valid = (y: number, m: number, d: number, now: Date): string | undefined => {
  if (y < 2000 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const at = Date.UTC(y, m - 1, d);
  if (new Date(at).getUTCMonth() !== m - 1) return undefined;
  if (at > now.getTime() + 86_400_000) return undefined;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** Ngày đầu tiên hợp lệ trong một đoạn chữ hay địa chỉ: yyyy-mm-dd, dd/mm/yyyy, "ngày d tháng m năm yyyy", "d tháng m, yyyy", "Mar 5, 2026", /yyyy/mm/dd/ trong đường dẫn. */
export function parseDate(text: string, now: Date = new Date()): string | undefined {
  const t = fold(text);
  const tries: Array<[RegExp, (m: RegExpExecArray) => [number, number, number]]> = [
    [/(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/, (m) => [+m[1], +m[2], +m[3]]],
    [/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?!\d)/, (m) => [+m[3], +m[2], +m[1]]],
    [/\b(\d{1,2})\s*thang\s*(\d{1,2})\s*(?:,|nam)?\s*(20\d{2})\b/, (m) => [+m[3], +m[2], +m[1]]],
    [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/, (m) => [+m[3], MONTHS_EN[m[1]], +m[2]]],
    [/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d{2})\b/, (m) => [+m[3], MONTHS_EN[m[2]], +m[1]]],
    [/\/(20\d{2})\/(\d{1,2})\/(\d{1,2})(?:\/|$|\?)/, (m) => [+m[1], +m[2], +m[3]]],
  ];
  for (const [re, pick] of tries) {
    const m = re.exec(t);
    if (!m) continue;
    const [y, mo, d] = pick(m);
    const ok = valid(y, mo, d, now);
    if (ok) return ok;
  }
  return undefined;
}

const META_DATE = [
  /<meta[^>]+(?:property|name|itemprop)\s*=\s*["'](?:article:published_time|og:published_time|datepublished|pubdate|date|dc\.date(?:\.issued)?)["'][^>]*content\s*=\s*["']([^"']+)["']/i,
  /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*(?:property|name|itemprop)\s*=\s*["'](?:article:published_time|og:published_time|datepublished|pubdate|date)["']/i,
  /<time\b[^>]*datetime\s*=\s*["']([^"']+)["']/i,
  /"datePublished"\s*:\s*"([^"]+)"/i,
];

/** Ngày một trang tự ghi (thẻ meta, thẻ time, JSON-LD, rồi chữ đầu trang), hoặc không có. */
export function pageDate(html: string, now: Date = new Date()): string | undefined {
  for (const re of META_DATE) {
    const raw = re.exec(html)?.[1];
    const got = raw ? parseDate(raw, now) : undefined;
    if (got) return got;
  }
  return parseDate(htmlToText(html).slice(0, 1_200), now);
}

export interface Post {
  url: string;
  title: string;
  date?: string;
}

/** Các bài trong một trang danh sách tin: cùng trang web, đường dẫn dài như bài (không phải phân trang hay chuyên mục), ngày lấy gần liên kết hay trong địa chỉ. Mới nhất trước; bài không ngày xếp sau, giữ thứ tự trang. */
export function postsOf(html: string, listUrl: string, now: Date = new Date()): Post[] {
  const list = new URL(listUrl);
  const seen = new Set<string>([clean(list)]);
  const out: Array<Post & { at: number }> = [];
  for (const link of linksOf(html, listUrl)) {
    const target = new URL(link.url);
    if (!sameSite(target, list) || seen.has(clean(target))) continue;
    const slug = decodeURIComponent(target.pathname).split('/').filter(Boolean).pop() ?? '';
    const asText = fold(`${link.text} ${slug}`);
    if (SKIP.test(asText) || /^(page|trang|p)?\d{1,3}$/.test(slug) || /[?&](page|paged|p)=\d/.test(target.search)) continue;
    if (/\.(?:pdf)$/i.test(target.pathname)) continue;
    const wordy = link.text.length >= 25 || slug.replace(/[-_]/g, ' ').length >= 25;
    if (!wordy || target.pathname.split('/').filter(Boolean).length < Math.max(1, list.pathname.split('/').filter(Boolean).length)) continue;
    seen.add(clean(target));
    out.push({ url: target.href, title: link.text.slice(0, 160), date: parseDate(link.near, now) ?? parseDate(target.pathname, now), at: out.length });
  }
  return out
    .sort((a, b) => (a.date && b.date ? (a.date < b.date ? 1 : a.date > b.date ? -1 : a.at - b.at) : a.date ? -1 : b.date ? 1 : a.at - b.at))
    .map(({ at: _at, ...post }) => post);
}

/** Tên thương hiệu của một tên miền: nhãn trước đuôi (`nghia.vn` thành `nghia`, `shop.nghia.com.vn` thành `nghia`). */
export function brandLabel(host: string): string {
  const parts = bare(host).split('.');
  while (parts.length > 1 && ['com', 'co', 'net', 'org', 'gov', 'edu', 'ac', 'vn'].includes(parts[parts.length - 1])) parts.pop();
  return parts[parts.length - 1] ?? '';
}

/** Tên miền khác (không phải trang chủ, không phải mạng xã hội hay sàn) cùng thương hiệu: nhãn của nó chứa nhãn của trang chủ hoặc ngược lại, mỗi nhãn từ 4 ký tự. */
export function brandHosts(links: readonly Link[], homeUrl: string, max: number = MAX_BRANDS): string[] {
  const home = new URL(homeUrl);
  const mine = brandLabel(home.hostname);
  const out = new Map<string, string>();
  for (const link of links) {
    const target = new URL(link.url);
    if (sameSite(target, home) || SOCIAL.test(bare(target.hostname))) continue;
    const label = brandLabel(target.hostname);
    if (mine.length < 4 || label.length < 4 || !(label.includes(mine) || mine.includes(label))) continue;
    if (!out.has(bare(target.hostname))) out.set(bare(target.hostname), `${target.protocol}//${target.host}/`);
  }
  return [...out.values()].slice(0, max);
}

/** Dòng chữ đáng giữ của một trang: dòng ngắn không có số (thực đơn, nút) bị bỏ, dòng trùng bị bỏ, cắt ở `cap` ký tự. */
export function compact(text: string, cap: number): string {
  const lines: string[] = [];
  let used = 0;
  for (const line of text.split('\n')) {
    const l = line.trim();
    if (l.length < 14 && !/\d/.test(l)) continue;
    if (used + l.length + 1 > cap) break;
    lines.push(l);
    used += l.length + 1;
  }
  return lines.join('\n');
}

const titleOf = (html: string): string => plain(/<title[^>]*>([\s\S]{1,300}?)<\/title>/i.exec(html)?.[1] ?? '').slice(0, 160);

const SIZE = /nhan vien|nhan su|lao dong|nguoi lao dong|nha may|cua hang|nha hang|cong suat|doanh thu|loi nhuan|tong tai san|thanh vien|quoc gia|nuoc|dai ly|nha phan phoi|employees?|staff|stores?|restaurants?|factor(y|ies)|capacity|revenue|countries/;

/** Các trang của tệp báo cáo hay nói về quy mô (số người, nhà máy, cửa hàng, công suất, doanh thu): chấm theo số lần gặp từ khóa cùng chữ số, lấy vài trang cao nhất theo thứ tự trang. */
export async function reportPages(url: string, read: PageReader): Promise<OwnPage[]> {
  const file = await read(url).catch(() => null);
  if (!file || file.kind !== 'text') return [];
  const last = Math.min(file.pages, REPORT_SCAN);
  const scored: Array<{ n: number; text: string; score: number }> = [];
  for (let from = 1; from <= last; from += 10) {
    const batch = await Promise.all(Array.from({ length: Math.min(10, last - from + 1) }, (_, i) => file.read(from + i).catch(() => '')));
    batch.forEach((text, i) => {
      const hits = (fold(text).match(new RegExp(SIZE.source, 'g')) ?? []).length;
      const digits = (text.match(/\d[\d.,]*/g) ?? []).length;
      if (hits > 0 && digits >= 2) scored.push({ n: from + i, text, score: hits * 3 + Math.min(digits, 30) });
    });
  }
  const top = scored.sort((a, b) => b.score - a.score).slice(0, REPORT_PAGES).sort((a, b) => a.n - b.n);
  return top.map(({ n, text }) => ({ url: `${url.split('#')[0]}#page=${n}`, kind: 'report' as const, date: REPORT_DATE, title: `trang ${n}`, text: compact(text.replace(/[ \t]+/g, ' '), REPORT_PAGE_CHARS) }));
}

/**
 * Đọc website của công ty mà không qua mô hình: trang chủ, trang giới thiệu hay tầm nhìn, trang hệ thống cửa hàng hay phân phối, trang danh sách tin cùng các bài mới nhất
 * (mới nhất trước), các tên miền khác của cùng thương hiệu mà trang chủ có liên kết tới (trang chủ cùng trang giới thiệu của chúng), và một báo cáo PDF nếu có liên kết.
 * Không đọc được trang chủ thì trả `null`. Mỗi trang mang ngày nó tự ghi, hoặc `UNDATED`.
 */
export async function readOwnSite(startUrl: string, deps: OwnDeps, options: OwnOptions): Promise<OwnSite | null> {
  const now = options.now ?? new Date();
  if (options.maxPages <= 0) return null;
  const fetchDeps: PageFetchDeps = { fetchImpl: deps.fetchImpl, blockedHost: deps.blockedHost, deadline: options.deadline };
  const home = await fetchHome(/^https?:\/\//i.test(startUrl) ? startUrl : `https://${startUrl}`, fetchDeps);
  if (!home.ok) return null;
  let budget = options.maxPages - 1;
  const pages: OwnPage[] = [];
  const opened = new Set<string>([home.url]);
  const taken = new Set<string>([clean(new URL(home.url))]);
  const links: Link[] = linksOf(home.html, home.url);
  const reports = new Set<string>();

  const load = async (urls: readonly string[], kind: OwnKind, cap: number = CAPS[kind]): Promise<Array<{ url: string; html: string }>> => {
    const want = urls.filter((u) => !taken.has(clean(new URL(u)))).slice(0, Math.max(0, budget));
    want.forEach((u) => taken.add(clean(new URL(u))));
    budget -= want.length;
    const got = await Promise.all(want.map((u) => fetchPage(u, fetchDeps)));
    const read: Array<{ url: string; html: string }> = [];
    got.forEach((r) => {
      if (!r.ok) return;
      opened.add(r.url);
      read.push({ url: r.url, html: r.html });
      pages.push({ url: r.url, kind, date: pageDate(r.html, now) ?? UNDATED, title: titleOf(r.html), text: compact(htmlToText(r.html), cap) });
    });
    return read;
  };

  const first = discover(links, home.url);
  const brands = brandHosts(links, home.url);
  // Trang chủ chỉ là lối vào: chữ của nó cũng giữ lại vì thường nêu số cửa hàng, nhà máy, công suất.
  pages.push({ url: home.url, kind: 'about', date: pageDate(home.html, now) ?? UNDATED, title: titleOf(home.html), text: compact(htmlToText(home.html), CAPS.about) });
  const wave = await Promise.all([load(first.about, 'about'), load(first.stores, 'stores'), load(first.news, 'news'), load(brands, 'brand')]);
  const lists = wave[2];
  const extra: Link[] = [...wave[0], ...wave[1], ...wave[3]].flatMap((p) => linksOf(p.html, p.url));
  // Các bài mới nhất của trang tin; trang tin có thể là trang cuộn bằng script nên liên kết bài lấy cả từ dữ liệu nhúng (`linksOf`).
  const posts = lists.flatMap((list) => postsOf(list.html, list.url, now)).slice(0, MAX_POSTS);
  // Với tên miền khác của thương hiệu: trang giới thiệu và hệ thống cửa hàng của nó, đọc cùng lúc với các bài tin.
  const brandTargets = wave[3].flatMap((b) => {
    const t = discover(linksOf(b.html, b.url), b.url);
    return [...t.about.slice(0, 1), ...t.stores.slice(0, 1)];
  });
  const dated = await load(posts.map((p) => p.url), 'post');
  // Ngày của bài lấy từ chính trang bài; không có thì lấy ngày gần liên kết ở trang danh sách.
  dated.forEach((d) => {
    const page = pages.find((p) => p.url === d.url);
    const listed = posts.find((p) => clean(new URL(p.url)) === clean(new URL(d.url)))?.date;
    if (page && page.date === UNDATED && listed) page.date = listed;
  });
  await load(brandTargets, 'brand');
  // Báo cáo: một liên kết trên trang chủ, trang giới thiệu, trang tin hay trang tên miền khác.
  [...links, ...extra].forEach((l) => {
    if (kindOfLink(l, home.url) === 'report') reports.add(l.url);
  });
  const reportUrl = discover([...links, ...extra].filter((l) => reports.has(l.url)), home.url).report[0];
  if (reportUrl && options.readPages && Date.now() < options.deadline - 5_000) {
    opened.add(reportUrl);
    pages.push(...(await reportPages(reportUrl, options.readPages)));
  }
  return { pages: order(pages), opened: [...opened] };
}

const KIND_ORDER: Readonly<Record<OwnKind, number>> = { about: 0, stores: 1, brand: 2, news: 3, post: 4, report: 5 };

/** Trang giới thiệu, hệ thống phân phối, tên miền khác, danh sách tin, bài mới nhất trước, báo cáo. */
function order(pages: readonly OwnPage[]): OwnPage[] {
  return pages
    .map((p, at) => ({ p, at }))
    .sort((a, b) => KIND_ORDER[a.p.kind] - KIND_ORDER[b.p.kind] || (a.p.kind === 'post' ? (a.p.date === UNDATED ? 1 : 0) - (b.p.date === UNDATED ? 1 : 0) || (a.p.date < b.p.date ? 1 : a.p.date > b.p.date ? -1 : 0) : 0) || a.at - b.at)
    .map(({ p }) => p);
}

const LABELS: Readonly<Record<OwnKind, string>> = {
  about: 'trang chủ hay giới thiệu',
  stores: 'hệ thống cửa hàng, nhà máy hay phân phối',
  brand: 'tên miền khác của cùng thương hiệu',
  news: 'danh sách tin',
  post: 'bài tin',
  report: 'báo cáo',
};

/**
 * Khối chữ cho lời nhắc: mỗi trang kèm địa chỉ, ngày nó tự ghi (hay "không rõ ngày") và chữ đã rút gọn. Trang không ghi ngày không đặt kỳ cho một con số.
 * Rỗng khi không có trang nào.
 */
export function ownBlock(site: OwnSite | undefined, cap: number = OWN_CHARS): string {
  if (!site || site.pages.length === 0) return '';
  const head = [
    "THE COMPANY'S OWN SITE, already read for you (the engine opened these pages itself; each URL below is a page that was opened, so you may cite it as a source).",
    'Every page states its own date or "không rõ ngày". A figure from a page with no date gets the period "không rõ ngày" and never a year of your choosing; a dated page decides the period of its figures.',
    'Use them for C1, C3, C4, C5, C7, C13, E2, E3, E8, F2, F12 and any other element they speak of, in addition to your own search; do not copy a figure that the page does not state.',
  ].join('\n');
  const parts: string[] = [];
  let used = head.length;
  for (const page of site.pages) {
    const block = `--- [${LABELS[page.kind]}] ${page.url} | ngày: ${page.date}${page.title ? ` | ${page.title}` : ''}\n${page.text}`;
    if (used + block.length > cap) continue;
    parts.push(block);
    used += block.length + 1;
  }
  return parts.length ? `${head}\n${parts.join('\n')}` : '';
}
