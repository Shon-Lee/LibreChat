import type { aop } from 'librechat-data-provider';
import { attrLines, jsonLdOrg } from './html';

/**
 * Signs of a company's size on a public page, read by rules (no model, no company named): a stock exchange or ticker,
 * an investor-relations page, "tập đoàn", a stated count of stores, branches, factories or staff, and a stated
 * annual revenue. A page that shows any of them is not small, so the app must not guess its size from the industry.
 */
export interface SizeSigns {
  listed: boolean;
  group: boolean;
  /** The words on the page that showed a listing or a group, for the owner to check. */
  quote?: string;
  /** The linked page that showed it; absent when it is on the home page. */
  url?: string;
  /** Counts the page states, one per kind, the largest when it states several. */
  hints: aop.AiScaleHint[];
  /** Annual revenue the page states, in billions of dong. */
  revenue?: { billions: number; quote: string; url?: string };
}

const L = String.raw`[\p{L}\d]`;
const bare = (word: string): string => String.raw`(?<!${L})(?:${word})(?!${L})`;

/** A stock exchange named as such, or a ticker given as "mã chứng khoán XXX": listed. Case matters so "hose" stays a hose. */
const EXCHANGE = /(?<![A-Za-z0-9])(?:HOSE|HoSE|HSX|HNX|UPCoM|UPCOM)(?![A-Za-z0-9])|Sở [Gg]iao dịch [Cc]hứng khoán/u;
const TICKER =
  /(?<!\p{L})(?:(?:[Mm]ã|MÃ)\s*(?:CK|ck|Ck|CP|chứng khoán|cổ phiếu)|[Ss]tock\s*(?:code|symbol)|[Tt]icker\s*symbol)\s*[:\-–]?\s*(?:\(?\s*(?:HOSE|HNX|UPCoM)\s*[:\-–]?\s*)?[A-Z][A-Z0-9]{2,3}(?![A-Za-z0-9])/u;
const INVESTOR = new RegExp(
  ['quan hệ (?:cổ đông|nhà đầu tư)', 'investor relations', 'đại hội (?:đồng )?cổ đông', 'báo cáo thường niên', 'cổ đông và nhà đầu tư']
    .map(bare)
    .join('|'),
  'iu',
);
/** Links such as /quan-he-co-dong or /investor, and a menu entry that is just "Nhà đầu tư" or "Cổ đông". */
const INVESTOR_HREF =
  /href\s*=\s*["'][^"']*(?:quan-he-co-dong|quan-he-nha-dau-tu|nha-dau-tu|co-dong|investor|shareholder|\/\/ir\.|\/ir(?=[/?"']))[^"']*["']/i;
const INVESTOR_MENU = />\s*(?:quan hệ )?(?:nhà đầu tư|cổ đông|investors?)\s*</iu;
/** "tập đoàn" as what the company is, not a kind of customer ("phục vụ các tập đoàn"). */
const GROUP = new RegExp(
  String.raw`(?<!(?:các|những|nhiều|mọi|của|cho|với|cùng|như|và|hoặc|các\s+\p{L}+)\s)${bare('tập đoàn')}`,
  'iu',
);

const NUM = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+)`;

type Kind = 'staff' | 'branches' | 'factories' | 'stores';
const NOUNS: Array<[Kind, string]> = [
  ['staff', String.raw`(?:cán bộ )?(?:công nhân viên|nhân viên|nhân sự|lao động|công nhân)`],
  ['factories', String.raw`(?:nhà máy|xưởng|công xưởng)`],
  ['branches', String.raw`(?:chi nhánh|cơ sở|văn phòng đại diện)`],
  ['stores', String.raw`(?:cửa hàng|showroom|điểm bán(?: lẻ)?|siêu thị|nhà thuốc|đại lý)`],
];

const toCount = (raw: string): number => Number(raw.replace(/[.,](?=\d{3}(?!\d))/g, ''));

function clip(text: string, from: number, to: number): string {
  return text.slice(Math.max(0, from), to).replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** Counts the page states ("hệ thống 400 cửa hàng", "hơn 3.000 nhân viên"), the largest of each kind, with the words as written. */
function readCounts(text: string): aop.AiScaleHint[] {
  const best = new Map<Kind, aop.AiScaleHint>();
  for (const [kind, noun] of NOUNS) {
    const re = new RegExp(String.raw`(?<![\p{L}\d.,])((?:hơn|trên|over|more than)\s+)?${NUM}\s*(\+)?\s*${noun}(?!${L})`, 'giu');
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      const value = toCount(m[2]);
      if (!Number.isFinite(value) || value < 1 || value > 1_000_000) continue;
      // "năm 2005 cơ sở đầu tiên" is a year, not a count.
      if (/năm\s*$/iu.test(text.slice(Math.max(0, at - 6), at))) continue;
      const prev = best.get(kind);
      if (prev && prev.value >= value) continue;
      best.set(kind, { kind, value, floor: Boolean(m[1] || m[3]), quote: clip(text, at, at + m[0].length) });
    }
  }
  return [...best.values()];
}

const REVENUE_AT = /(?<!\p{L})doanh thu(?!\p{L})/giu;
const MONEY = /(?<![\p{L}\d.,])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(nghìn tỷ|ngàn tỷ|tỷ)(?!\p{L})/iu;
/** A claim about what the company does for its customers ("tăng doanh thu 30 tỷ cho khách") is not its own revenue. */
const ABOUT_CLIENTS = /(?:tăng|nâng|gia tăng|tối ưu|cải thiện|đem lại|mang lại|giúp|tạo ra)\s*(?:\p{L}+\s+){0,2}$/iu;

/** "doanh thu năm 2023 đạt 35.000 tỷ đồng": the first money figure that follows the words, in billions of dong. */
function readRevenue(text: string): SizeSigns['revenue'] {
  for (const m of text.matchAll(REVENUE_AT)) {
    const start = m.index ?? 0;
    if (ABOUT_CLIENTS.test(text.slice(Math.max(0, start - 30), start))) continue;
    const tail = text.slice(start, start + 140).split(/[\n;]|\.\s/)[0].replace(/(?:năm|quý)\s*\d{4}/giu, ' ');
    const money = MONEY.exec(tail);
    if (!money) continue;
    const raw = money[1];
    const grouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(raw);
    const n = grouped ? Number(raw.replace(/[.,]/g, '')) : Number(raw.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) continue;
    const billions = /nghìn|ngàn/iu.test(money[2]) ? n * 1000 : n;
    return { billions, quote: clip(text, start, start + tail.length) };
  }
  return undefined;
}

/** What the page shows about the company's size. `html` is the raw page(s), for the links the text drops. */
export function readSizeSigns(page: string, html = ''): SizeSigns {
  const text = html ? `${page}\n${attrLines(html)}` : page;
  const org = html ? jsonLdOrg(html) : {};
  const exchange = EXCHANGE.exec(text) ?? TICKER.exec(text);
  const investorText = INVESTOR.exec(text);
  const investorLink = INVESTOR_HREF.exec(html) ?? INVESTOR_MENU.exec(html);
  const group = GROUP.exec(text);
  const seen = exchange ?? investorText ?? group;
  const quote = seen
    ? clip(text, (seen.index ?? 0) - 20, (seen.index ?? 0) + seen[0].length + 40)
    : investorLink
      ? 'Trang có mục quan hệ cổ đông, nhà đầu tư'
      : org.ticker
        ? `Dữ liệu trang nêu mã chứng khoán ${org.ticker}`
        : undefined;
  const hints = readCounts(text);
  const staff = hints.find((h) => h.kind === 'staff');
  if (org.employees && (!staff || staff.value < org.employees)) {
    const stated: aop.AiScaleHint = { kind: 'staff', value: org.employees, floor: false, quote: `Dữ liệu trang nêu ${org.employees} nhân sự` };
    hints.splice(0, hints.length, ...hints.filter((h) => h.kind !== 'staff'), stated);
  }
  return {
    listed: Boolean(exchange || investorText || investorLink || org.ticker),
    group: Boolean(group),
    ...(quote ? { quote } : {}),
    hints,
    revenue: readRevenue(text),
  };
}

export interface SitePage {
  url: string;
  /** Title, description, social tags and the readable text of the page. */
  text: string;
  html: string;
}

/**
 * What the home page and the linked pages show about size together. The first page is the home page. A sign found on
 * a linked page keeps that page's address; the largest stated count of each kind wins, the home page first on a tie.
 */
export function readSiteSigns(pages: readonly SitePage[]): SizeSigns {
  const out: SizeSigns = { listed: false, group: false, hints: [] };
  pages.forEach((p, i) => {
    const s = readSizeSigns(p.text, p.html);
    const url = i === 0 ? {} : { url: p.url };
    if ((s.listed || s.group) && !out.listed && !out.group) {
      if (s.quote) out.quote = s.quote;
      if (i > 0) out.url = p.url;
    }
    out.listed ||= s.listed;
    out.group ||= s.group;
    for (const h of s.hints) {
      const at = out.hints.findIndex((x) => x.kind === h.kind);
      if (at === -1) out.hints.push({ ...h, ...url });
      else if (out.hints[at].value < h.value) out.hints[at] = { ...h, ...url };
    }
    if (s.revenue && !out.revenue) out.revenue = { ...s.revenue, ...url };
  });
  return out;
}

/** True when the page shows any sign that the company is not a small shop. */
export const hasSizeSign = (s: SizeSigns): boolean => s.listed || s.group || s.hints.length > 0 || Boolean(s.revenue);
