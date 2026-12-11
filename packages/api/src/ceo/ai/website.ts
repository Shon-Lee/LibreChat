import { aop } from 'librechat-data-provider';
import type { PageFetch, PageFetchDeps } from './fetch';
import type { CeoAiClient, CeoAiDeps } from './types';
import type { SitePage, SizeSigns } from './size';
import type { PageText } from './html';
import { findSizeSubpages, findSubpages, readPage } from './html';
import { hasSizeSign, readSiteSigns } from './size';
import { fetchHome, fetchPage } from './fetch';
import { CeoAiError } from './types';
import { isQuota } from './quota';

const AI_TEXT_CAP = 12_000;
const HOME_BODY_CAP = 6_000;
const SUB_BODY_CAP = 2_500;
export const WEBSITE_AI_TIMEOUT_MS = 75_000;
const FETCH_BUDGET_MS = 8_000;
/** Stamped on every cached reading. A reading cached before the size signs were read has no stamp and is read again. */
export const SITE_READING_VERSION = 2;

type Facts = Record<aop.FactKey, aop.FactEntry>;
export interface WebsiteReading {
  profile: aop.IntakeCompanyProfile;
  facts: Facts;
  strippedCategories: string[];
  ai?: WebsiteMeta;
}
/** The reading's AI block; `code` and `notice` appear once when the AI service refused the account and the rules reading was used. */
/** The quick read, marked as read because the AI service is paused, not because the model was slow. */
function paused(fallback: WebsiteOutcome, pagesRead: string[]): WebsiteOutcome {
  if (fallback.kind !== 'ok') return fallback;
  return {
    ...fallback,
    ai: {
      ...fallback.ai,
      model: 'rules',
      evidence: [],
      pagesRead,
      code: aop.AI_QUOTA_CODE,
      notice: aop.AI_QUOTA_REASON,
    },
  };
}

export type WebsiteMeta = aop.AiWebsiteMeta & { code?: 'CEO_AI_QUOTA'; notice?: string };
export type WebsiteOutcome =
  | ({ kind: 'ok' } & WebsiteReading)
  | { kind: 'blocked' }
  | { kind: 'unreachable' };

const SECTOR_LIST = aop.SECTOR_IDS.map((id) => `${id}: ${aop.SECTORS[id].industry}`).join('\n');

const str = { type: ['string', 'null'] };
export const WEBSITE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'name',
    'sectorId',
    'archetype',
    'industry',
    'products',
    'channels',
    'customers',
    'location',
    'scaleHints',
    'evidence',
  ],
  properties: {
    name: str,
    sectorId: { type: ['string', 'null'], enum: [...aop.SECTOR_IDS, null] },
    archetype: { type: ['string', 'null'], enum: [...aop.ARCHETYPES, null] },
    industry: str,
    products: { type: 'array', items: { type: 'string' } },
    channels: str,
    customers: str,
    location: str,
    scaleHints: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'value', 'floor', 'quote'],
        properties: {
          kind: { type: 'string', enum: ['staff', 'branches', 'factories', 'stores', 'years'] },
          value: { type: 'integer' },
          floor: { type: 'boolean' },
          quote: { type: 'string' },
        },
      },
    },
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'quote'],
        properties: { field: { type: 'string' }, quote: { type: 'string' } },
      },
    },
  },
};

const SYSTEM = `You read the public web pages of a Vietnamese business so its owner does not have to type a profile.
Use ONLY the PAGE TEXT. Every field you fill must be backed by one entry in "evidence": {"field": <the field name>, "quote": <a short exact quote, at most 120 characters, copied character for character from the PAGE TEXT>}. If the page does not say something, use null (or [] for lists). Never guess.
Never output revenue, profit, cash, prices or any money figure.
Fields:
- name: the company or brand name as written on the page.
- sectorId: exactly one of these ids, or null when none fits clearly:
${SECTOR_LIST}
- archetype: manufacturing_b2b (makes or processes goods), trade_retail (buys and sells goods, restaurants, shops), service_education (services, schooling, health, beauty), project_agency (project work: construction, design, agency), saas (software).
- industry: what the business does, as a short plain Vietnamese phrase of at most 12 words, for example "sản xuất bánh mì và bột mì".
- products: up to 8 main products or services, short Vietnamese phrases as the page names them.
- channels: how it sells (shops, distributors, online, direct orders), plain Vietnamese. customers: who buys, plain Vietnamese. location: city or province of the head office or main site, never a count of sites.
- scaleHints: only counts the page states about staff, branches (chi nhánh, cơ sở), factories (xưởng), stores (cửa hàng) or years in operation. A count of cơ sở, chi nhánh, cửa hàng or xưởng is a scale hint, never a location. "value" is the number as written; floor is true when the page says "130+" or "hơn 130". Each needs its own quote containing that number and its label. A staff count must be labelled nhân sự, nhân viên, công nhân or similar; "600+ đối tác" or "50+ công trình" is not staff.
Write the answer values in Vietnamese. Reply with one JSON object only.`;

/** Titles, descriptions and the readable text of up to three pages, capped at 12k characters with a visible cut marker (m4). */
export function composePageText(pages: readonly PageText[]): string {
  const parts = pages.map((p, i) =>
    [
      `[Trang ${p.url}]`,
      p.head,
      aop.truncateWithMarker(p.body, i === 0 ? HOME_BODY_CAP : SUB_BODY_CAP),
    ]
      .filter(Boolean)
      .join('\n'),
  );
  return aop.truncateWithMarker(parts.join('\n\n'), AI_TEXT_CAP);
}

const SITE_LABEL: Record<'branches' | 'factories' | 'stores', string> = {
  branches: 'chi nhánh',
  factories: 'xưởng',
  stores: 'cửa hàng',
};

function applyGrounded(
  rules: WebsiteReading,
  g: aop.GroundedWebsite,
  sourceInput: string,
): { profile: aop.IntakeCompanyProfile; facts: Facts } {
  const base = rules.profile;
  const archetype = g.sectorId
    ? aop.SECTORS[g.sectorId].archetype
    : (g.archetype ?? base.archetype);
  const sector = g.sectorId
    ? aop.SECTORS[g.sectorId]
    : archetype !== base.archetype
      ? aop.SECTORS[aop.DEFAULT_SECTOR[archetype]]
      : null;
  const unitName = sector?.unitName ?? base.unitName;
  const wcLabel = sector?.wcLabel ?? base.wcLabel;
  const phrase = g.industry;
  const industry =
    sector && g.sectorId
      ? phrase && aop.detectSector(phrase.toLowerCase())?.id === sector.id
        ? phrase
        : phrase
          ? `${sector.industry}: ${phrase}`
          : sector.industry
      : (phrase ?? base.industry);
  const facts = aop.makeEmptyFacts(wcLabel, unitName);
  const name = g.name ?? base.name;
  facts.name = {
    label: facts.name.label,
    value: name,
    unit: '',
    source: aop.AI_WEBSITE_SOURCE,
  };
  const staff = g.scaleHints.find((h) => h.kind === 'staff');
  if (staff) {
    facts.staff = {
      ...facts.staff,
      value: staff.value,
      source: staff.floor
        ? `${aop.AI_WEBSITE_SOURCE} (trang nêu ${staff.value}+, lấy mức tối thiểu)`
        : aop.AI_WEBSITE_SOURCE,
    };
  }
  const channels = g.channels ?? (g.sectorId ? aop.SECTORS[g.sectorId].channels : base.channels);
  const premises = g.scaleHints
    .filter((h) => h.kind === 'branches' || h.kind === 'factories' || h.kind === 'stores')
    .map(
      (h) =>
        aop.readSiteCounts(h.quote) ??
        `${h.value} ${SITE_LABEL[h.kind as 'branches' | 'factories' | 'stores']}`,
    )[0];
  return {
    profile: {
      ...base,
      archetype,
      sourceInput,
      name,
      industry,
      unitName,
      wcLabel,
      products: g.products.length ? g.products.join(', ') : base.products,
      channels: premises ? aop.withSites(channels, premises) : channels,
      customers: g.customers ?? (g.sectorId ? aop.SECTORS[g.sectorId].customers : base.customers),
      location: g.location ?? base.location,
    },
    facts,
  };
}

/**
 * Lays what the page shows about its size over a reading, whether the model or the rules made it: a stated figure
 * becomes the fact with its source, counts become scale hints, and a listing or a group is marked so the app does
 * not guess the size from the industry.
 */
/** The source of a figure the page states; a figure found on a linked page names that page. */
function statedSource(note: string, url?: string): string {
  const parts = [note, url ? `tại ${url}` : ''].filter(Boolean);
  return parts.length ? `${aop.AI_WEBSITE_SOURCE} (${parts.join(', ')})` : aop.AI_WEBSITE_SOURCE;
}

function withSize(reading: WebsiteReading, signs: SizeSigns): WebsiteReading {
  if (!hasSizeSign(signs)) return reading;
  const facts = { ...reading.facts };
  const staff = signs.hints.find((h) => h.kind === 'staff');
  if (staff && facts.staff.value === null) {
    facts.staff = {
      ...facts.staff,
      value: staff.value,
      source: statedSource(staff.floor ? `trang nêu ${staff.value}+, lấy mức tối thiểu` : '', staff.url),
    };
  }
  if (signs.revenue && facts.revenue.value === null) {
    facts.revenue = {
      ...facts.revenue,
      value: signs.revenue.billions,
      source: statedSource(`trang nêu doanh thu ${signs.revenue.billions} tỷ`, signs.revenue.url),
    };
  }
  if (!reading.ai) return { ...reading, facts };
  const known = new Set((reading.ai.scaleHints ?? []).map((h) => h.kind));
  const scaleHints = [...(reading.ai.scaleHints ?? []), ...signs.hints.filter((h) => !known.has(h.kind))];
  const size: aop.AiSizeSigns | undefined =
    signs.listed || signs.group
      ? {
          ...(signs.listed ? { listed: true } : {}),
          ...(signs.group ? { group: true } : {}),
          ...(signs.quote ? { quote: signs.quote } : {}),
          ...(signs.url ? { url: signs.url } : {}),
        }
      : undefined;
  return {
    ...reading,
    facts,
    ai: { ...reading.ai, ...(scaleHints.length ? { scaleHints } : {}), ...(size ? { size } : {}) },
  };
}

export interface ReadWebsiteArgs extends CeoAiDeps {
  url: string;
  host: string;
  input: string;
  fetchImpl: typeof fetch;
  blockedHost: PageFetchDeps['blockedHost'];
  /** Rule-based reading of the home page; the fallback and the base the model's answer is laid over. */
  rules: (html: string) => WebsiteReading;
  aiTimeoutMs?: number;
  /** How long the page fetches may take in all, home page and linked pages together. */
  fetchBudgetMs?: number;
}

type CachedReading = WebsiteReading & { readingVersion?: number };
const isReading = (v: unknown): v is CachedReading => {
  const r = v as CachedReading | null;
  return Boolean(
    r &&
      r.readingVersion === SITE_READING_VERSION &&
      typeof r.profile?.name === 'string' &&
      r.facts &&
      Array.isArray(r.strippedCategories),
  );
};

/** Fetches pages in parallel; a page that does not answer before the budget ends counts as unreachable, and nothing waits past it. */
async function fetchAll(urls: readonly string[], deps: PageFetchDeps): Promise<PageFetch[]> {
  if (!urls.length) return [];
  const none: PageFetch[] = urls.map(() => ({ ok: false, reason: 'unreachable' }));
  const left = deps.deadline - Date.now();
  if (left <= 0) return none;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<PageFetch[]>((resolve) => {
    timer = setTimeout(() => resolve(none), left);
  });
  try {
    return await Promise.race([Promise.all(urls.map((u) => fetchPage(u, deps))), guard]);
  } finally {
    clearTimeout(timer);
  }
}

function restoreGroundedWebsite(
  g: aop.GroundedWebsite,
  masker: aop.PiiMasker,
): aop.GroundedWebsite {
  const cleanOpt = (val: string | null): string | null =>
    val === null ? null : aop.restoreCleanString(masker, val);
  return {
    ...g,
    name: cleanOpt(g.name),
    industry: cleanOpt(g.industry),
    products: g.products.flatMap((p) => {
      const clean = aop.restoreCleanString(masker, p);
      return clean ? [clean] : [];
    }),
    channels: cleanOpt(g.channels),
    customers: cleanOpt(g.customers),
    location: cleanOpt(g.location),
    scaleHints: g.scaleHints.flatMap((h) => {
      const quote = aop.restoreCleanString(masker, h.quote);
      return quote ? [{ ...h, quote }] : [];
    }),
    evidence: g.evidence.flatMap((e) => {
      const quote = aop.restoreCleanString(masker, e.quote);
      return quote ? [{ ...e, quote }] : [];
    }),
  };
}

/** Reads a business website: robust fetch, up to two more pages, model extraction checked against the page text. */
export async function readWebsite(args: ReadWebsiteArgs): Promise<WebsiteOutcome> {
  const { ai, siteCache, input } = args;
  const host = args.host.replace(/^www\./, '').toLowerCase();
  if (ai && siteCache) {
    const hit = await siteCache.get(host).catch(() => null);
    if (isReading(hit) && hit.ai) {
      const { readingVersion: _version, ...cached } = hit;
      return {
        kind: 'ok',
        ...cached,
        profile: { ...hit.profile, sourceInput: input },
        ai: { ...hit.ai, cached: true },
      };
    }
  }
  const deps: PageFetchDeps = {
    fetchImpl: args.fetchImpl,
    blockedHost: args.blockedHost,
    deadline: Date.now() + (args.fetchBudgetMs ?? FETCH_BUDGET_MS),
  };
  const home = await fetchHome(args.url, deps);
  if (!home.ok) return { kind: home.reason };
  const rules = args.rules(home.html);
  const homePage = readPage(home.url, home.html);
  const sitePage = (p: PageText, html: string): SitePage => ({ url: p.url, text: `${p.head}\n${p.body}`, html });
  // The home page may be thin (a script-rendered shell, a nav without text): when it shows no size, the linked investor,
  // store-system and about pages are asked too, in the same round as the pages the model reads, inside the same budget.
  const homeSigns = readSiteSigns([sitePage(homePage, home.html)]);
  const modelUrls = ai ? findSubpages(home.html, home.url) : [];
  const sizeUrls = hasSizeSign(homeSigns) ? [] : findSizeSubpages(home.html, home.url, [home.url, ...modelUrls]);
  const fetched = await fetchAll([...modelUrls, ...sizeUrls], deps);
  const readOk = (r: PageFetch): Array<{ page: PageText; html: string }> =>
    r.ok ? [{ page: readPage(r.url, r.html), html: r.html }] : [];
  const modelPages = fetched.slice(0, modelUrls.length).flatMap(readOk);
  const sizePages = fetched.slice(modelUrls.length).flatMap(readOk);
  const signs = readSiteSigns([
    sitePage(homePage, home.html),
    ...[...modelPages, ...sizePages].map((p) => sitePage(p.page, p.html)),
  ]);
  if (!ai) return { kind: 'ok', ...withSize(rules, signs) };

  const pages = [homePage, ...modelPages.map((p) => p.page)];
  const pagesRead = pages.map((p) => p.url);
  const companyNames = [
    ...(args.directory?.companyNames ?? []),
    ...(rules.profile.name ? [rules.profile.name] : []),
  ].filter(Boolean);
  const masker = aop.createPiiMasker({
    ...args.directory,
    companyNames,
  });
  const cleaned = masker
    .mask(composePageText(pages))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  const strippedCategories = masker.categories();
  aop.logScrub('ceo_website', masker);
  const cats = [...new Set([...rules.strippedCategories, ...strippedCategories])];
  const fallback: WebsiteOutcome = {
    kind: 'ok',
    ...withSize({ ...rules, ai: { model: 'rules', evidence: [], pagesRead } }, signs),
    strippedCategories: cats,
  };
  try {
    const run = await ai.json({
      system: SYSTEM,
      user: `PAGE TEXT:\n${cleaned}`,
      schema: WEBSITE_SCHEMA,
      maxTokens: 1800,
      timeoutMs: args.aiTimeoutMs ?? WEBSITE_AI_TIMEOUT_MS,
      effort: 'low',
    });
    const groundedRaw = aop.groundWebsiteExtraction(run.value, cleaned);
    if (!groundedRaw) return run.afterRefusal ? paused(fallback, pagesRead) : fallback;
    const grounded = restoreGroundedWebsite(groundedRaw, masker);
    const merged = applyGrounded(rules, grounded, input);
    const reading: WebsiteReading = withSize(
      {
        ...merged,
        strippedCategories: cats,
        ai: {
          model: run.model,
          evidence: grounded.evidence,
          pagesRead,
          sectorId: grounded.sectorId,
          products: grounded.products,
          scaleHints: grounded.scaleHints,
        },
      },
      signs,
    );
    if (siteCache) await siteCache.put(host, { ...reading, readingVersion: SITE_READING_VERSION }).catch(() => undefined);
    return { kind: 'ok', ...reading };
  } catch (error) {
    if (!(error instanceof CeoAiError)) throw error;
    return isQuota(error) ? paused(fallback, pagesRead) : fallback;
  }
}

export type { CeoAiClient };
