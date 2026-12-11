import { foldVietnamese } from 'librechat-data-provider';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '...',
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
}

function safeChar(code: number): string {
  try {
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
  } catch {
    return ' ';
  }
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? '').trim() : null;
};

function metaContent(html: string, key: string, value: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (attr(tag, key)?.toLowerCase() === value) {
      const content = attr(tag, 'content');
      if (content) return content;
    }
  }
  return null;
}

/** JSON-LD Organization, LocalBusiness and Product nodes as plain lines of text. */
export function jsonLdLines(html: string): string[] {
  const lines: string[] = [];
  const blocks = html.match(/<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const visit = (node: unknown, depth: number): void => {
    if (!node || typeof node !== 'object' || depth > 4) return;
    if (Array.isArray(node)) {
      node.slice(0, 20).forEach((n) => visit(n, depth + 1));
      return;
    }
    const o = node as Record<string, unknown>;
    if (Array.isArray(o['@graph'])) visit(o['@graph'], depth + 1);
    const type = [o['@type']].flat().map(String).join(' ');
    if (!/Organization|LocalBusiness|Corporation|Store|Restaurant|Product|Service|Brand/i.test(type)) return;
    const s = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 300) : '');
    const addr = o.address as Record<string, unknown> | string | undefined;
    const address =
      typeof addr === 'string'
        ? addr
        : [addr?.streetAddress, addr?.addressLocality, addr?.addressRegion].map(s).filter(Boolean).join(', ');
    const employees = (o.numberOfEmployees as Record<string, unknown> | undefined)?.value ?? o.numberOfEmployees;
    const parts = [
      s(o.name) && `Tên: ${s(o.name)}`,
      s(o.legalName) && `Tên pháp lý: ${s(o.legalName)}`,
      s(o.description) && `Mô tả: ${s(o.description)}`,
      address && `Địa chỉ: ${address}`,
      typeof employees === 'number' || typeof employees === 'string' ? `Số nhân sự: ${employees}` : '',
    ].filter(Boolean);
    if (parts.length) lines.push(`${type.trim()}: ${parts.join('. ')}`);
    visit(o.makesOffer, depth + 1);
    visit(o.itemOffered, depth + 1);
    visit(o.hasOfferCatalog, depth + 1);
  };
  for (const block of blocks.slice(0, 6)) {
    const body = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    try {
      visit(JSON.parse(decodeEntities(body)), 0);
    } catch {
      /* A broken block is skipped; the page text still carries the same facts. */
    }
  }
  return lines.slice(0, 8);
}

/** What the structured data of a page states about the company: staff count and stock ticker. */
export interface OrgFacts {
  employees?: number;
  ticker?: string;
}

/** numberOfEmployees and tickerSymbol of the Organization nodes in the JSON-LD blocks of a page. */
export function jsonLdOrg(html: string): OrgFacts {
  const out: OrgFacts = {};
  const blocks = html.match(/<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const count = (v: unknown): number | undefined => {
    const inner = typeof v === 'object' && v ? ((v as Record<string, unknown>).value ?? (v as Record<string, unknown>).minValue) : v;
    const n = typeof inner === 'string' ? Number(inner.replace(/[.,\s]/g, '')) : inner;
    return typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 1_000_000 ? Math.round(n) : undefined;
  };
  const visit = (node: unknown, depth: number): void => {
    if (!node || typeof node !== 'object' || depth > 4) return;
    if (Array.isArray(node)) {
      node.slice(0, 20).forEach((n) => visit(n, depth + 1));
      return;
    }
    const o = node as Record<string, unknown>;
    if (Array.isArray(o['@graph'])) visit(o['@graph'], depth + 1);
    const type = [o['@type']].flat().map(String).join(' ');
    if (!/Organization|Corporation|LocalBusiness|Brand/i.test(type)) return;
    out.employees ??= count(o.numberOfEmployees);
    if (!out.ticker && typeof o.tickerSymbol === 'string' && o.tickerSymbol.trim()) {
      out.ticker = o.tickerSymbol.trim().slice(0, 40);
    }
    visit(o.parentOrganization, depth + 1);
  };
  for (const block of blocks.slice(0, 6)) {
    const body = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    try {
      visit(JSON.parse(decodeEntities(body)), 0);
    } catch {
      /* A broken block is skipped. */
    }
  }
  return out;
}

/** The words that live in attributes, not in the text: alt, title and aria-label of tags and images. */
export function attrLines(html: string): string {
  const out: string[] = [];
  for (const m of html.matchAll(/\s(?:alt|title|aria-label)\s*=\s*(?:"([^"]{3,160})"|'([^']{3,160})')/gi)) {
    out.push(decodeEntities(m[1] ?? m[2] ?? '').replace(/\s+/g, ' ').trim());
    if (out.length >= 300) break;
  }
  return [...new Set(out)].join('\n');
}

/** Readable text of a page with scripts, styles and repeated menu lines removed. */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(?:p|div|br|li|ul|ol|h[1-6]|tr|td|th|section|article|header|footer|nav|main|table|form)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of decodeEntities(stripped).split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line.length < 3 || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines.join('\n');
}

export interface PageText {
  url: string;
  /** Title, description, social tags, JSON-LD and body, ready to cap and join. */
  head: string;
  body: string;
}

export function readPage(url: string, html: string): PageText {
  const title = /<title[^>]*>([\s\S]{1,300}?)<\/title>/i.exec(html)?.[1];
  const head = [
    title && `Tiêu đề: ${decodeEntities(title).replace(/\s+/g, ' ').trim()}`,
    metaContent(html, 'name', 'description') && `Mô tả: ${metaContent(html, 'name', 'description')}`,
    metaContent(html, 'property', 'og:site_name') && `Tên trang: ${metaContent(html, 'property', 'og:site_name')}`,
    metaContent(html, 'property', 'og:title') && `Tiêu đề mạng xã hội: ${metaContent(html, 'property', 'og:title')}`,
    metaContent(html, 'property', 'og:description') &&
      `Mô tả mạng xã hội: ${metaContent(html, 'property', 'og:description')}`,
    ...jsonLdLines(html),
  ]
    .filter(Boolean)
    .join('\n');
  return { url, head, body: htmlToText(html) };
}

const ABOUT = /gioi thieu|ve chung toi|ve cong ty|ve \w+|about|company|cau chuyen|lich su|thong tin cong ty/;
const OFFER = /san pham|dich vu|product|service|linh vuc|nganh hang|giai phap|solution|catalog/;
const SKIP = /tin tuc|blog|news|tuyen dung|career|lien he|contact|login|dang nhap|cart|gio hang|\.(?:pdf|jpe?g|png|gif|webp|zip|docx?|xlsx?)(?:$|\?)/;

const INVESTOR_PAGE = /quan he co dong|quan he nha dau tu|nha dau tu|co dong|investor|shareholder|\bir\b|bao cao thuong nien|cong bo thong tin/;
const STORE_PAGE = /he thong cua hang|he thong phan phoi|cua hang|\bstores?\b|showroom|dai ly|diem ban|chi nhanh|branch/;
const PRODUCT_DETAIL = /san pham\b.*\d{4,}/;

const bareHost = (h: string): string => h.toLowerCase().replace(/^www\./, '');

/** Up to two same-host pages (about, products or services) found from the links of the home page. */
export function findSubpages(html: string, baseUrl: string): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const about: Array<[number, string]> = [];
  const offer: Array<[number, string]> = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let target: URL;
    try {
      target = new URL(decodeEntities(m[1]), base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(target.protocol) || bareHost(target.hostname) !== bareHost(base.hostname)) continue;
    if (target.pathname === '/' || target.pathname === base.pathname) continue;
    const key = target.origin + target.pathname;
    if (seen.has(key)) continue;
    seen.add(key);
    const label = foldVietnamese(`${decodeEntities(m[2].replace(/<[^>]+>/g, ' '))} ${decodeURIComponent(target.pathname).replace(/[-_/]+/g, ' ')}`);
    if (SKIP.test(label) || SKIP.test(target.pathname.toLowerCase())) continue;
    const depth = target.pathname.split('/').filter(Boolean).length;
    if (ABOUT.test(label)) about.push([depth, target.href]);
    else if (OFFER.test(label)) offer.push([depth, target.href]);
  }
  const best = (list: Array<[number, string]>) => list.sort((a, b) => a[0] - b[0])[0]?.[1];
  return [best(about), best(offer)].filter((u): u is string => Boolean(u));
}

/**
 * Up to three same-host pages that can show the size of the company: investor relations, the store system and the
 * about page, chosen by link text or path. Links are read from anchors and, for a page rendered by script, from the
 * address strings inside its embedded data. `skip` lists pages already fetched.
 */
export function findSizeSubpages(html: string, baseUrl: string, skip: readonly string[] = []): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const links: Array<{ href: string; text: string }> = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    links.push({ href: m[1], text: m[2].replace(/<[^>]+>/g, ' ') });
  }
  for (const m of html.matchAll(/"(?:url|href|link|path|slug)"\s*:\s*"((?:https?:\/\/)?\/?[^"\\\s]{2,200})"/gi)) {
    links.push({ href: m[1], text: '' });
  }
  const skipped = new Set(skip.map((u) => u.split(/[?#]/)[0]));
  const investor: Array<[number, string]> = [];
  const store: Array<[number, string]> = [];
  const about: Array<[number, string]> = [];
  const seen = new Set<string>();
  for (const link of links) {
    let target: URL;
    try {
      target = new URL(decodeEntities(link.href), base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(target.protocol) || bareHost(target.hostname) !== bareHost(base.hostname)) continue;
    if (target.pathname === '/' || target.pathname === base.pathname) continue;
    const key = target.origin + target.pathname;
    if (seen.has(key) || skipped.has(key)) continue;
    seen.add(key);
    let path = target.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      /* keep the raw path */
    }
    const label = foldVietnamese(`${decodeEntities(link.text)} ${path.replace(/[-_/.]+/g, ' ')}`);
    if (SKIP.test(label) || SKIP.test(target.pathname.toLowerCase()) || PRODUCT_DETAIL.test(label)) continue;
    const depth = target.pathname.split('/').filter(Boolean).length;
    if (INVESTOR_PAGE.test(label)) investor.push([depth, target.href]);
    else if (STORE_PAGE.test(label)) store.push([depth, target.href]);
    else if (ABOUT.test(label)) about.push([depth, target.href]);
  }
  const best = (list: Array<[number, string]>) => list.sort((a, b) => a[0] - b[0])[0]?.[1];
  return [best(investor), best(store), best(about)].filter((u): u is string => Boolean(u));
}
