import type { ResearchCall, ResearchClient, ResearchProgress } from './types';
import type { CeoAiClient } from '../ai/types';
import { readPage as parseHtmlPage } from '../ai/html';
import { findBlockedUrlHost } from '../onboard';
import { accountRefusal } from '../ai/quota';
import { logAiUsage } from '../ai/client';
import { CeoAiError } from '../ai/types';
import { fetchPage } from '../ai/fetch';

export interface FreeSearchItem {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  sourceName?: string;
  origin: 'bing_rss' | 'google_news' | 'wikipedia';
}

export interface FreeWebResearchOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  /** Optional fallback LLM (e.g., Cloudflare Workers AI) if the primary chat endpoint hits quota or fails. */
  fallbackAi?: CeoAiClient;
  /** Maximum direct publisher articles fetched per search call (default 2, keeps Cloudflare subrequests low). */
  maxArticleReads?: number;
}

const MAX_COMPLETION_TOKENS = 3072;
const RSS_TIMEOUT_MS = 5_000;
const ARTICLE_TIMEOUT_MS = 3_000;
const MAX_ARTICLE_CHARS = 1_500;
const FALLBACK_MAX_TOKENS = 2_400;
const FALLBACK_TIMEOUT_MS = 32_000;
const DEFAULT_UA =
  'Mozilla/5.0 (compatible; CEO-OS-Research/1.0; +https://ceo-os.lebuibaoson-work.workers.dev)';

const FREE_RESEARCH_SYSTEM = [
  'You are a sharp Vietnamese business & financial research analyst working for a CEO.',
  'Follow the requested JSON or Vietnamese response format in the user prompt EXACTLY.',
  'You are given REAL live Vietnamese news articles, Bing News / Google News RSS results, Wikipedia extracts, and company website excerpts fetched moments ago under `NGUỒN WEB THỰC TẾ`.',
  'Grounding rules:',
  '(1) For `"status": "sourced"` items, ONLY cite URLs that appear verbatim in `NGUỒN WEB THỰC TẾ` or in the company website section of the prompt, along with their exact `publishedAt` (`YYYY-MM-DD`) whenever shown. NEVER invent or alter a URL, and NEVER attach a `page` number to HTML news articles.',
  '(2) Extract EVERY concrete figure (revenue, profit, cash/bank deposits, debt, dividend, inventory, market size, market share, growth %, headcount, capacity, legal decrees, inspection findings, competitors) present in those articles and excerpts. When reputable Vietnamese press (`vietstock.vn`, `cafef.vn`, `vnexpress.net`, `anninhthudo.vn`, `petrotimes.vn`, `phunuvietnam.vn`, `vneconomy.vn`, `tinnhanhchungkhoan.vn`, `chinhphu.vn`) reports exact company/industry figures, mark the item `"status": "sourced"` with those exact `figures` and `sources` (note in `summary` if full audited BCTC lines are still pending — do NOT discard real reported figures).',
  '(3) When an item is qualitative or analytical (e.g. Porter 5 forces B9, substitutes B12, customer profile B13, industry tech/channels B16/B17, capabilities C10, operational constraints E3/E5/E8) and the web sources give partial context rather than a formal report, return `"status": "inferred"` with a concrete non-empty `"basis"` array citing the observed facts/sources so the CEO gets actionable intelligence instead of blank rows.',
  '(4) Only use `"status": "missing"` when truly no public or company-website evidence exists (e.g. private SME internal financials not published anywhere).',
  '(5) Strict figure hygiene: every growth/change `%` figure MUST include `"span"` (`"yoy"`, `"ytd"`, `"year"`, or `"point"`); every share `%` figure MUST include `"of"` naming the denominator and period; every `"inferred"` item MUST carry non-empty `"basis"`; for synthesis `G5` write 5 to 10 numbered rules separated by `\\n`; for `G7` include 3 to 6 exact `{ "label", "value", "unit", "period" }` objects from FINDINGS; for `F4` write `"direction"` in pure Vietnamese (`"<Nhãn tiếng Việt>: <tên ngắn>"`).',
  'When JSON is requested, output ONE valid JSON object only with no markdown fences and no surrounding commentary.',
].join(' ');

const PREFERRED_PUBLISHER_HOSTS = [
  'vietstock.vn',
  'cafef.vn',
  'vnexpress.net',
  'tinnhanhchungkhoan.vn',
  'vneconomy.vn',
  'baodautu.vn',
  'vietnambiz.vn',
  'chinhphu.vn',
  'gso.gov.vn',
  'nso.gov.vn',
  'sbv.gov.vn',
  'moit.gov.vn',
  'anninhthudo.vn',
  'petrotimes.vn',
  'phunuvietnam.vn',
  'tuoitre.vn',
  'thanhnien.vn',
  'nhandan.vn',
  'tapchitaichinh.vn',
  'thesaigontimes.vn',
  'ndh.vn',
  'doanhnhansaigon.vn',
  'cafebiz.vn',
];

const SKIP_ARTICLE_HOSTS =
  /(^|\.)(msn\.com|news\.google\.com|bing\.com|facebook\.com|youtube\.com|tiktok\.com|x\.com|twitter\.com|linkedin\.com)$/i;

export function decodeXmlText(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#160;|&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseRssDate(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  const parsed = Date.parse(raw.trim());
  if (!Number.isFinite(parsed)) return undefined;
  return new Date(parsed).toISOString().slice(0, 10);
}

const PRIVATE_OR_LOCAL_HOST =
  /^(?:localhost|\[.*\]|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|172\.(?:1[6-9]|2\d|3[01])\.)|\.local(?:host)?$/i;

function safePublicUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (!/^https?:$/.test(u.protocol)) return null;
    if (PRIVATE_OR_LOCAL_HOST.test(u.hostname)) return null;
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}

export function parseBingNewsRss(xml: string, limit = 8): FreeSearchItem[] {
  const out: FreeSearchItem[] = [];
  const seen = new Set<string>();
  for (const [, block] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const rawLink = decodeXmlText(/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '');
    const unwrappedMatch = /[?&]url=([^&]+)/i.exec(rawLink);
    let candidate = rawLink;
    if (unwrappedMatch?.[1]) {
      try {
        candidate = decodeURIComponent(unwrappedMatch[1]);
      } catch {
        candidate = rawLink;
      }
    }
    const url = safePublicUrl(candidate);
    if (!url || seen.has(url)) continue;
    const title = decodeXmlText(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '');
    if (!title) continue;
    const snippet = decodeXmlText(/<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? '');
    const publishedAt = parseRssDate(/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1]);
    const sourceName = decodeXmlText(
      /<News:Source>([\s\S]*?)<\/News:Source>/i.exec(block)?.[1] ??
        new URL(url).hostname.replace(/^www\./, ''),
    );
    seen.add(url);
    out.push({ title, url, snippet, publishedAt, sourceName, origin: 'bing_rss' });
    if (out.length >= limit) break;
  }
  return out;
}

export function parseGoogleNewsRss(xml: string, limit = 8): FreeSearchItem[] {
  const out: FreeSearchItem[] = [];
  const seen = new Set<string>();
  for (const [, block] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const rawLink = decodeXmlText(/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '');
    const url = safePublicUrl(rawLink);
    if (!url || seen.has(url)) continue;
    const title = decodeXmlText(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '');
    if (!title) continue;
    const publishedAt = parseRssDate(/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1]);
    const sourceName = decodeXmlText(/<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)?.[1] ?? '');
    seen.add(url);
    out.push({
      title,
      url,
      snippet: sourceName ? `${title} (${sourceName})` : title,
      publishedAt,
      sourceName,
      origin: 'google_news',
    });
    if (out.length >= limit) break;
  }
  return out;
}

function isSynthesisPrompt(input: string, effort?: string): boolean {
  return (
    effort === 'medium' ||
    /Use the findings below|Không (?:cần )?tìm thêm|Do not search/i.test(input)
  );
}

interface SearchPlan {
  isChatWeb: boolean;
  queries: string[];
  wikiTopics: string[];
  progressLabel: string;
}

function cleanCompanySubject(name: string, host: string): string {
  const cleaned = name
    .replace(/\([^)]*\)/g, ' ')
    .replace(
      /\b(Công ty Cổ phần|Công ty TNHH|Tập đoàn|Tổng công ty|CTCP|Cty CP|JSC|Ltd\.?|Co\.?,?)\b/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 2 && !/\.(com|vn|net|org|io)\b/i.test(cleaned)) return cleaned;
  if (host) {
    const stem = host
      .toLowerCase()
      .replace(/^www\./, '')
      .split('.')[0]
      ?.replace(/[-_]+/g, ' ')
      .trim();
    if (stem && stem.length >= 2) return stem;
  }
  return cleaned || name.trim();
}

function extractOwnerHints(input: string): { ownerCompany: string; ownerIndustry: string } {
  const note =
    /(?:The owner wrote|Owner's note|Owner note|Ghi chú của chủ|User description):\s*([^\n]+)/i
      .exec(input)?.[1]
      ?.trim() || '';
  if (!note) return { ownerCompany: '', ownerIndustry: '' };
  const parts = note
    .split(/[,;–—-]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const first = parts[0] ?? '';
  const ownerCompany =
    /(?:Công ty|Tập đoàn|CTCP|HOSE|HNX|UPCoM)/i.test(first) || first.split(/\s+/).length <= 5
      ? first
      : '';
  const rest = (parts.slice(ownerCompany ? 1 : 0).join(' ') || note)
    .replace(
      /\b(tại Việt Nam|ở Việt Nam|Việt Nam|chuyên|sản xuất kinh doanh|sản xuất|kinh doanh|cung cấp|dịch vụ)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(' ');
  return { ownerCompany, ownerIndustry: rest };
}

const ENGLISH_INDUSTRY_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /\b(web|mobile|app|apps|software|saas|engineering|developer|dev|cloud|ai|tech|digital|outsourc|it\s+services?)\b/i,
    'phát triển phần mềm và gia công CNTT',
  ],
  [
    /\b(marketing|branding|advertising|creative|media|seo|pr|agency|design)\b/i,
    'dịch vụ tiếp thị và truyền thông',
  ],
  [
    /\b(ecommerce|e-commerce|retail|shop|store|fashion|apparel|cosmetic|jewelry)\b/i,
    'bán lẻ và thương mại điện tử',
  ],
  [
    /\b(food|beverage|restaurant|coffee|cafe|bakery|f&b|catering)\b/i,
    'ẩm thực và dịch vụ ăn uống F&B',
  ],
  [
    /\b(education|english|school|academy|training|edtech|course|learning)\b/i,
    'giáo dục và đào tạo',
  ],
  [
    /\b(logistics|freight|shipping|warehouse|supply chain|delivery|transport)\b/i,
    'logistics và vận tải',
  ],
  [/\b(pharma|medical|clinic|hospital|healthcare|dental|wellness)\b/i, 'dược phẩm và y tế'],
  [/\b(construction|real estate|property|architecture|interior)\b/i, 'xây dựng và bất động sản'],
  [
    /\b(manufacturing|factory|packaging|plastic|textile|garment|steel|industrial)\b/i,
    'sản xuất công nghiệp',
  ],
  [
    /\b(finance|fintech|banking|insurance|accounting|consulting|legal)\b/i,
    'tài chính và tư vấn doanh nghiệp',
  ],
];

function cleanIndustryLabel(rawIndustry: string, ownerIndustry: string): string {
  const raw = rawIndustry.trim();
  const isPlaceholder = !raw || /ngành của công ty|tên miền|chưa rõ|unknown/i.test(raw);
  const picked = (isPlaceholder ? ownerIndustry : raw)
    .replace(/^ngành\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!picked) return '';
  // If website extraction produced an English sentence/tagline (e.g. "We build scalable modern web and mobile apps"),
  // map it into crisp Vietnamese industry keywords so VN RSS search finds real Vietnamese market reports & peers.
  const hasVietnameseDiacritics =
    /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i.test(picked);
  if (!hasVietnameseDiacritics || picked.split(/\s+/).length > 8) {
    for (const [re, viLabel] of ENGLISH_INDUSTRY_MAP) {
      if (re.test(picked)) return viLabel;
    }
  }
  return picked.split(/\s+/).slice(0, 7).join(' ');
}

export function buildFreeSearchPlan(
  input: string,
  hints?: { subject?: string; industry?: string },
): SearchPlan {
  const year = /Today is (\d{4})|HÔM NAY:\s*(\d{4})/.exec(input);
  const y = year?.[1] || year?.[2] || String(new Date().getFullYear());
  const prevY = String(Number(y) - 1);

  // Chat live web search (`webPrompt` in chat/prompts.ts)
  const chatWebQuery = /nên hãy tìm trên web:\s*([^\n]+)/i.exec(input)?.[1]?.trim();
  if (chatWebQuery) {
    const company = /CÔNG TY CỦA CHỦ:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ?? '';
    const q1 = chatWebQuery.slice(0, 120);
    return {
      isChatWeb: true,
      queries: [q1],
      wikiTopics: company ? [cleanCompanySubject(company, '')] : [],
      progressLabel: q1,
    };
  }

  const { ownerCompany, ownerIndustry } = extractOwnerHints(input);
  const companyName =
    /Company name on the site:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ||
    /Company name:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ||
    /The company being studied is "([^"]+)"/i.exec(input)?.[1]?.trim() ||
    ownerCompany;
  const host =
    /Company website:\s*(?:https?:\/\/)?([^/\s\n]+)/i.exec(input)?.[1]?.trim() ||
    /Website:\s*(?:https?:\/\/)?([^/\s\n]+)/i.exec(input)?.[1]?.trim() ||
    /for (?:the company )?([a-z0-9.-]+\.[a-z]{2,})/i.exec(input)?.[1]?.trim() ||
    /tên miền\s+([a-z0-9.-]+\.[a-z]{2,})/i.exec(input)?.[1]?.trim() ||
    '';
  const rawIndustry =
    /Vietnamese industry "([^"]+)"/i.exec(input)?.[1]?.trim() ||
    /What the site says it does:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ||
    /Industry:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ||
    '';
  const industry = cleanIndustryLabel(rawIndustry, ownerIndustry || hints?.industry || '');
  const subject = cleanCompanySubject(companyName, host) || hints?.subject || '';

  const elemIdx = input.indexOf('\nElements:\n');
  const elemBlock = elemIdx >= 0 ? input.slice(elemIdx + 11) : input;
  const ids = [...new Set([...elemBlock.matchAll(/-\s*([A-G]\d{1,2})\b/g)].map((m) => m[1]))];
  const hasAny = (list: string[]) => list.some((id) => ids.includes(id));
  const looksPrivate = /looks private|not listed|chưa niêm yết|second pass|báo chí, hội chợ/i.test(
    input,
  );
  const isPressPass = /second pass|press, trade fairs|báo chí, hội chợ/i.test(input);

  const queries: string[] = [];
  const wikiTopics: string[] = [];

  if (
    hasAny([
      'A1',
      'A2',
      'A3',
      'A4',
      'A5',
      'A6',
      'A7',
      'A8',
      'A9',
      'A10',
      'A11',
      'A12',
      'A13',
      'A14',
      'A15',
      'A16',
    ]) &&
    !hasAny(['B14', 'B15', 'B18', 'C1', 'C6'])
  ) {
    queries.push(`kinh tế vĩ mô Việt Nam GDP CPI lãi suất tỷ giá xuất nhập khẩu ${y}`);
  } else if (
    hasAny([
      'B1',
      'B2',
      'B3',
      'B4',
      'B5',
      'B6',
      'B7',
      'B8',
      'B9',
      'B10',
      'B12',
      'B13',
      'B16',
      'B17',
      'B19',
    ])
  ) {
    const ind = industry || subject || 'doanh nghiệp';
    if (hasAny(['B9', 'B10', 'B12'])) {
      queries.push(`ngành ${ind} Việt Nam doanh nghiệp đầu ngành thị phần đối thủ ${prevY} ${y}`);
    } else {
      queries.push(
        `thị trường ngành ${ind} Việt Nam quy mô tăng trưởng biên lợi nhuận ${prevY} ${y}`,
      );
    }
  } else if (isPressPass) {
    const target = subject || host || 'doanh nghiệp';
    const ind = industry ? ` ${industry}` : '';
    queries.push(`${target}${ind} công ty khách hàng dự án tuyển dụng Việt Nam ${y}`);
  } else if (hasAny(['C5', 'C6', 'C8', 'D4', 'D6', 'D8', 'E1', 'E7'])) {
    const target = subject || 'doanh nghiệp';
    if (looksPrivate) {
      queries.push(
        `${target} ${industry || 'công ty'} doanh thu nhân sự khách hàng Việt Nam ${y}`
          .replace(/\s+/g, ' ')
          .trim(),
      );
    } else {
      queries.push(`${target} doanh thu lợi nhuận báo cáo tài chính tiền mặt ${prevY} ${y}`);
      if (subject) wikiTopics.push(subject);
    }
  } else if (
    hasAny(['C1', 'C2', 'C3', 'C4', 'C7', 'C9', 'C10', 'C11', 'C12', 'C13', 'F2', 'F12'])
  ) {
    const target = subject || 'doanh nghiệp';
    if (looksPrivate) {
      queries.push(
        `${target} ${host || ''} công ty dịch vụ nhân sự dự án ${y}`.replace(/\s+/g, ' ').trim(),
      );
    } else {
      queries.push(`${target} đại hội cổ đông kế hoạch cổ tức nhà máy nhân sự ${prevY} ${y}`);
      if (subject) wikiTopics.push(subject);
    }
  } else if (hasAny(['B14', 'B15', 'B18', 'G4', 'E2', 'E3', 'E4', 'E5', 'E6', 'E8'])) {
    const target = subject;
    const ind = industry || target || 'doanh nghiệp';
    if (hasAny(['B14', 'B15', 'B18', 'E4'])) {
      queries.push(`quy định pháp lý giấy phép tiêu chuẩn ngành ${ind} Việt Nam nghị định ${y}`);
    } else if (looksPrivate) {
      queries.push(`rủi ro thách thức thị trường ngành ${ind} Việt Nam ${prevY} ${y}`);
    } else if (target) {
      queries.push(`${target} rủi ro thanh tra tài chính nợ vay kinh doanh ${prevY} ${y}`);
    } else {
      queries.push(`rủi ro thách thức ngành ${ind} Việt Nam ${prevY} ${y}`);
    }
  } else {
    const fallback =
      [subject, industry, y].filter(Boolean).join(' ') || 'kinh tế doanh nghiệp Việt Nam 2026';
    queries.push(`${fallback} doanh thu kết quả kinh doanh`);
    if (subject && !looksPrivate) wikiTopics.push(subject);
  }

  return {
    isChatWeb: false,
    queries: [...new Set(queries.map((q) => q.trim()).filter(Boolean))].slice(0, 1),
    wikiTopics: [...new Set(wikiTopics.map((t) => t.trim()).filter((t) => t.length >= 2))].slice(
      0,
      1,
    ),
    progressLabel: queries[0] ?? 'Tra cứu tin tức và dữ liệu công khai',
  };
}

function publisherScore(url: string): number {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (SKIP_ARTICLE_HOSTS.test(host)) return -100;
    const idx = PREFERRED_PUBLISHER_HOSTS.findIndex((h) => host === h || host.endsWith(`.${h}`));
    return idx >= 0 ? 100 - idx : 10;
  } catch {
    return -100;
  }
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<Response | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      signal: ctl.signal,
      headers: { 'User-Agent': DEFAULT_UA, ...(init.headers ?? {}) },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBingRss(fetchImpl: typeof fetch, query: string): Promise<FreeSearchItem[]> {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=vi-VN&cc=VN`;
  const res = await fetchWithTimeout(fetchImpl, url, RSS_TIMEOUT_MS);
  if (!res?.ok) return [];
  const xml = await res.text().catch(() => '');
  return xml ? parseBingNewsRss(xml, 7) : [];
}

async function fetchGoogleRss(fetchImpl: typeof fetch, query: string): Promise<FreeSearchItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=vi&gl=VN&ceid=VN:vi`;
  const res = await fetchWithTimeout(fetchImpl, url, RSS_TIMEOUT_MS);
  if (!res?.ok) return [];
  const xml = await res.text().catch(() => '');
  return xml ? parseGoogleNewsRss(xml, 6) : [];
}

async function fetchWikiVi(fetchImpl: typeof fetch, topic: string): Promise<FreeSearchItem | null> {
  const searchUrl = `https://vi.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&srlimit=1&format=json`;
  const sRes = await fetchWithTimeout(fetchImpl, searchUrl, RSS_TIMEOUT_MS);
  if (!sRes?.ok) return null;
  const sData = (await sRes.json().catch(() => null)) as {
    query?: { search?: Array<{ pageid?: number; title?: string }> };
  } | null;
  const hit = sData?.query?.search?.[0];
  if (!hit?.pageid) return null;
  const pageUrl = `https://vi.wikipedia.org/w/api.php?action=query&pageids=${hit.pageid}&prop=extracts|info&inprop=url&explaintext=1&exchars=2200&format=json`;
  const pRes = await fetchWithTimeout(fetchImpl, pageUrl, RSS_TIMEOUT_MS);
  if (!pRes?.ok) return null;
  const pData = (await pRes.json().catch(() => null)) as {
    query?: { pages?: Record<string, { title?: string; fullurl?: string; extract?: string }> };
  } | null;
  const page = pData?.query?.pages?.[String(hit.pageid)];
  const fullurl = page?.fullurl ? safePublicUrl(page.fullurl) : null;
  const extract = page?.extract?.trim();
  if (!fullurl || !extract) return null;
  return {
    title: `${page?.title || topic} — Wikipedia tiếng Việt`,
    url: fullurl,
    snippet: extract.slice(0, 2000),
    sourceName: 'vi.wikipedia.org',
    origin: 'wikipedia',
  };
}

async function fetchArticleExcerpt(fetchImpl: typeof fetch, url: string): Promise<string | null> {
  try {
    const fetched = await fetchPage(url, {
      fetchImpl,
      blockedHost: findBlockedUrlHost,
      deadline: Date.now() + ARTICLE_TIMEOUT_MS,
    });
    if (!fetched.ok) return null;
    const parsed = parseHtmlPage(fetched.url, fetched.html);
    const body = [parsed.head, parsed.body].filter(Boolean).join('\n').replace(/\s+/g, ' ').trim();
    if (body.length < 120) return null;
    return body.slice(0, MAX_ARTICLE_CHARS);
  } catch {
    return null;
  }
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*[-–|]\s*[^-–|]{2,40}$/, '')
    .replace(/[^a-z0-9\u00C0-\u024F\u1E00-\u1EFF]+/g, ' ')
    .trim()
    .slice(0, 64);
}

function extractCleanJsonOrText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  if (candidate.startsWith('{') && candidate.endsWith('}')) return candidate;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first >= 0 && last > first && candidate.slice(first, last + 1).includes('"items"')) {
    return candidate.slice(first, last + 1).trim();
  }
  return candidate;
}

/**
 * $0 web-search research client:
 * Retrieves live Vietnamese news & facts via Bing News VN RSS, Google News VN RSS, Wikipedia VI API,
 * and direct Vietnamese publisher article fetches, then runs plain DeepSeek (no `:online` fee!) with
 * optional Cloudflare Workers AI fallback if primary credits are exhausted.
 */
export function createFreeWebResearchClient(options: FreeWebResearchOptions): ResearchClient {
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const isNanoGpt = /nano-gpt\.com/i.test(options.baseUrl);
  const maxArticleReads = options.maxArticleReads ?? 1;
  const maxTotalArticleReads = 4;
  let totalArticleReads = 0;

  // Per-request instance caches to deduplicate RSS, Wikipedia and article reads across parallel slices.
  const rssCache = new Map<string, Promise<FreeSearchItem[]>>();
  const wikiCache = new Map<string, Promise<FreeSearchItem | null>>();
  const articleCache = new Map<string, Promise<string | null>>();
  const sessionHints: { subject?: string; industry?: string } = {};
  let primaryExhausted = false;

  return {
    async search(o): Promise<ResearchCall> {
      const doFetch = options.fetchImpl ?? fetch;
      const startedAt = Date.now();
      const synth = isSynthesisPrompt(o.input, o.effort);
      const observedUrls = new Set<string>();
      let webContextBlock = '';

      if (!synth) {
        const ownerHints = extractOwnerHints(o.input);
        if (ownerHints.ownerCompany && !sessionHints.subject) {
          sessionHints.subject = cleanCompanySubject(ownerHints.ownerCompany, '');
        }
        if (ownerHints.ownerIndustry && !sessionHints.industry) {
          sessionHints.industry = ownerHints.ownerIndustry;
        }
        const plan = buildFreeSearchPlan(o.input, sessionHints);
        const notify = (p: ResearchProgress) => {
          try {
            o.onProgress?.(p);
          } catch {
            // Progress reporting must not break research.
          }
        };

        for (const q of plan.queries) notify({ kind: 'search', query: q });

        const bingPromises = plan.queries.map((q) => {
          const bKey = `bing:${q}`;
          if (!rssCache.has(bKey)) rssCache.set(bKey, fetchBingRss(doFetch, q));
          return rssCache.get(bKey)!;
        });
        const wikiPromises = plan.wikiTopics.map((topic) => {
          const wKey = topic.toLowerCase();
          if (!wikiCache.has(wKey)) wikiCache.set(wKey, fetchWikiVi(doFetch, topic));
          return wikiCache.get(wKey)!;
        });

        const [bingSettled, wikiSettled] = await Promise.all([
          Promise.allSettled(bingPromises),
          Promise.allSettled(wikiPromises),
        ]);

        const wikiItems: FreeSearchItem[] = [];
        for (const r of wikiSettled) {
          if (r.status === 'fulfilled' && r.value) wikiItems.push(r.value);
        }

        const dedupedNews: FreeSearchItem[] = [];
        const seenUrls = new Set<string>();
        const seenTitles = new Set<string>();
        const appendNews = (list: readonly FreeSearchItem[]) => {
          for (const item of list) {
            const tKey = normalizeTitleKey(item.title);
            if (seenUrls.has(item.url) || (tKey && seenTitles.has(tKey))) continue;
            seenUrls.add(item.url);
            if (tKey) seenTitles.add(tKey);
            dedupedNews.push(item);
          }
        };
        for (const r of bingSettled) {
          if (r.status === 'fulfilled') appendNews(r.value);
        }

        // Only call Google News VN RSS when Bing News returned fewer than 4 items (saves half the Cloudflare subrequests).
        if (dedupedNews.length < 4 && plan.queries.length > 0) {
          const gPromises = plan.queries.map((q) => {
            const gKey = `gnews:${q}`;
            if (!rssCache.has(gKey)) rssCache.set(gKey, fetchGoogleRss(doFetch, q));
            return rssCache.get(gKey)!;
          });
          const gSettled = await Promise.allSettled(gPromises);
          for (const r of gSettled) {
            if (r.status === 'fulfilled') appendNews(r.value);
          }
        }

        // Prioritize direct Vietnamese publisher URLs (Bing News RSS) before Google News wrappers.
        dedupedNews.sort((a, b) => publisherScore(b.url) - publisherScore(a.url));

        // Fetch full text of top direct Vietnamese news articles in parallel ($0), strictly bounded for Cloudflare subrequest limits.
        const readableCandidates = dedupedNews
          .filter((item) => publisherScore(item.url) > 0)
          .slice(0, maxArticleReads);
        const articleTexts = new Map<string, string>();
        await Promise.allSettled(
          readableCandidates.map(async (item) => {
            if (!articleCache.has(item.url)) {
              if (totalArticleReads >= maxTotalArticleReads) return;
              totalArticleReads += 1;
              notify({ kind: 'read', url: item.url });
              articleCache.set(item.url, fetchArticleExcerpt(doFetch, item.url));
            }
            const excerpt = await articleCache.get(item.url);
            if (excerpt) articleTexts.set(item.url, excerpt);
          }),
        );

        const blocks: string[] = [];
        for (const w of wikiItems) {
          observedUrls.add(w.url);
          blocks.push(`[WIKIPEDIA] ${w.title}\nURL: ${w.url}\nNội dung: ${w.snippet}`);
        }
        for (const item of dedupedNews.slice(0, 7)) {
          observedUrls.add(item.url);
          const fullText = articleTexts.get(item.url);
          const datePart = item.publishedAt ? ` | publishedAt: ${item.publishedAt}` : '';
          const pubPart = item.sourceName ? ` (${item.sourceName})` : '';
          blocks.push(
            fullText
              ? `[BÀI BÁO ĐÃ ĐỌC ĐẦY ĐỦ] ${item.title}${pubPart}${datePart}\nURL: ${item.url}\nTrích nội dung bài: ${fullText}`
              : `[TIN TỨC RSS] ${item.title}${pubPart}${datePart}\nURL: ${item.url}\nTóm tắt: ${item.snippet}`,
          );
        }

        if (blocks.length > 0) {
          webContextBlock = `\n\n=== NGUỒN WEB THỰC TẾ ĐÃ TÌM VÀ ĐỌC TRỰC TIẾP ($0) ===\n${blocks.join('\n\n')}\n=== HẾT NGUỒN WEB ===`;
        }
      }

      const userPrompt = webContextBlock ? `${o.input}${webContextBlock}` : o.input;
      const systemPrompt = synth
        ? FREE_RESEARCH_SYSTEM
        : `${FREE_RESEARCH_SYSTEM} Use every matching URL and publishedAt from NGUỒN WEB THỰC TẾ verbatim.`;

      const runPrimary = async (): Promise<ResearchCall> => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), Math.max(5_000, o.timeoutMs));
        try {
          const res = await doFetch(endpoint, {
            method: 'POST',
            signal: ctl.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${options.apiKey}`,
            },
            body: JSON.stringify({
              model: options.model,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              temperature: 0.1,
              ...(isNanoGpt ? { max_completion_tokens: MAX_COMPLETION_TOKENS } : {}),
            }),
          });
          if (!res.ok) {
            throw (
              (await accountRefusal(res)) ??
              new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`)
            );
          }
          const body = (await res.json()) as {
            model?: string;
            choices?: Array<{ message?: { content?: unknown } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          const raw =
            typeof body.choices?.[0]?.message?.content === 'string'
              ? body.choices[0].message.content.trim()
              : '';
          if (!raw) throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
          const text = extractCleanJsonOrText(raw);
          const usage = {
            input: body.usage?.prompt_tokens ?? 0,
            output: body.usage?.completion_tokens ?? 0,
          };
          const resolvedModel = body.model || options.model;
          logAiUsage(
            synth ? 'free-research-synth' : 'free-research',
            resolvedModel,
            usage,
            startedAt,
          );
          return { text, observedUrls: [...observedUrls], model: resolvedModel, usage };
        } catch (error) {
          if (error instanceof CeoAiError) throw error;
          const aborted = (error as Error)?.name === 'AbortError';
          throw new CeoAiError(
            aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE',
            aborted ? '' : 'network',
          );
        } finally {
          clearTimeout(timer);
        }
      };

      const runFallback = async (): Promise<ResearchCall> => {
        const fb = await options.fallbackAi!.text({
          system: systemPrompt,
          user: userPrompt,
          timeoutMs: Math.max(5_000, Math.min(o.timeoutMs, FALLBACK_TIMEOUT_MS)),
          maxTokens: FALLBACK_MAX_TOKENS,
        });
        const text = extractCleanJsonOrText(fb.value);
        if (!text) throw new CeoAiError('CEO_AI_INVALID', 'empty fallback reply');
        return {
          text,
          observedUrls: [...observedUrls],
          model: fb.model,
          usage: fb.usage ?? { input: 0, output: 0 },
        };
      };

      if (primaryExhausted && options.fallbackAi) {
        return runFallback();
      }

      try {
        return await runPrimary();
      } catch (primaryError) {
        if (primaryError instanceof CeoAiError && primaryError.code === 'CEO_AI_QUOTA') {
          primaryExhausted = true;
        }
        if (!options.fallbackAi) throw primaryError;
        console.error(
          JSON.stringify({
            level: 'warn',
            msg: 'free-research primary LLM failed, falling back to secondary AI',
            code: primaryError instanceof CeoAiError ? primaryError.code : undefined,
          }),
        );
        return runFallback();
      }
    },
  };
}
