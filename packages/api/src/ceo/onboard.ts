import { aop, CEO_INDUSTRIES, foldVietnamese } from 'librechat-data-provider';
import type { CeoIndustry } from 'librechat-data-provider';
import type { CeoCompanyNumbers } from './advisor/types';
import type { CeoDomainKey } from './advisor/domain';
import type { WebsiteMeta } from './ai/website';
import type { CeoAiDeps } from './ai/types';
import { domainToArchetype, resolveDomainProfile } from './advisor/domain';
import { parseCompanyNumbers } from './advisor/numbers';
import { resolveHostnameSSRF } from '../auth/domain';
import { readWebsite } from './ai/website';

export interface OnboardProfile {
  name: string;
  industry: CeoIndustry;
  /** Finer label when the text names a domain the 3 stored industries cannot (logistics, healthcare…). */
  customIndustry?: string;
  description: string;
  numbers: CeoCompanyNumbers;
}

const URL_RE = /\bhttps?:\/\/[^\s)]+/gi;
const INDUSTRY_HINTS: [CeoIndustry, RegExp][] = [
  ['manufacturing', /san xuat|xuong|nha may|gia cong|may moc|che bien|det may|co khi/],
  ['retail_fnb', /ban le|cua hang|quan|cafe|ca phe|nha hang|tra sua|an uong|thuc pham|shop/],
  ['services', /dich vu|tu van|van phong|agency|phan mem|dao tao|ke toan|cong nghe|logistics/],
];

const CUSTOM_LABEL: Partial<Record<CeoDomainKey, string>> = {
  logistics: 'Vận tải & Logistics',
  b2b_services: 'Dịch vụ doanh nghiệp',
  healthcare: 'Y tế & Chăm sóc sức khỏe',
  construction: 'Xây dựng & Thi công',
  wholesale: 'Bán sỉ & Phân phối',
  education: 'Đào tạo & Giáo dục',
};

export function inferOnboardIndustry(text: string): CeoIndustry {
  const folded = foldVietnamese(text);
  const hit = INDUSTRY_HINTS.find(([, re]) => re.test(folded));
  return hit?.[0] ?? CEO_INDUSTRIES[2];
}

/** Picks the calculation-engine archetype from free text, through the same domain scoring the advisor uses. */
export function inferOnboardArchetype(text: string): aop.ArchetypeId {
  const industry = inferOnboardIndustry(text);
  return domainToArchetype(resolveDomainProfile({ name: '', industry, description: text }).key);
}

/** Returns the first URL host that points at an internal address, else null. */
export async function findBlockedUrlHost(text: string): Promise<string | null> {
  for (const raw of text.match(URL_RE) ?? []) {
    let host: string;
    try {
      host = new URL(raw).hostname;
    } catch {
      return raw;
    }
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
      return host;
    }
    if (await resolveHostnameSSRF(host)) {
      return host;
    }
  }
  return null;
}

/** Offline, deterministic reading of a one-box intro; never fetches the website it mentions. */
export function readOnboardInput(input: string): OnboardProfile {
  const sanitized = aop.stripPersonalInfo(input).cleaned;
  const text = sanitized
    .replace(URL_RE, ' ')
    .replace(/\[đã lược[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const named = /(?:cong ty|cty|thuong hieu|ten)\s+([^,.;:\n]{2,60})/i.exec(text);
  const first = text.split(/[,.;:\n]/)[0]?.trim() ?? '';
  const name = (named?.[1] ?? first ?? '').trim().slice(0, 120) || 'Công ty của tôi';
  const industry = inferOnboardIndustry(sanitized);
  const domain = resolveDomainProfile({ name, industry }, [text]);
  const customIndustry = CUSTOM_LABEL[domain.key];
  return {
    name,
    industry: customIndustry ? domain.industry : industry,
    ...(customIndustry ? { customIndustry } : {}),
    description: text.slice(0, 2000),
    numbers: parseCompanyNumbers(text),
  };
}

export type PublicWebsiteIntakeResult =
  | {
      ok: true;
      profile: aop.IntakeCompanyProfile;
      facts: Record<aop.FactKey, aop.FactEntry>;
      strippedCategories: string[];
      ai?: WebsiteMeta;
    }
  | {
      ok: false;
      code: 'CEO_BLOCKED_URL' | 'CEO_INVALID_URL';
      message: string;
    };

/**
 * Đọc trang thông tin doanh nghiệp công khai có kiểm soát SSRF và lược bỏ đủ 4 nhóm dữ liệu cá nhân
 * trước khi trả kết quả hoặc gửi tới dịch vụ trí tuệ nhân tạo. Ô nhập có thể gồm cả địa chỉ lẫn lời kể
 * ("gaithanh.com, công ty tôi bán tiêu, 12 người"): chỉ địa chỉ được đem đi đọc, lời kể trở thành thông tin có sẵn.
 */
export async function inspectPublicWebsiteForIntake(
  rawInput: string,
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
  aiDeps: CeoAiDeps = {},
): Promise<PublicWebsiteIntakeResult> {
  const { cleaned, strippedCategories } = aop.stripPersonalInfo(rawInput);
  const { url, story } = aop.splitIntakeInput(cleaned);
  const result = await inspectPublicWebsiteUrl(url ?? cleaned, fetchImpl, aiDeps);
  if (!result.ok) {
    return result;
  }
  const merged = story
    ? aop.mergeStoryIntoIntake({ profile: result.profile, facts: result.facts }, story)
    : { profile: result.profile, facts: result.facts };
  return {
    ok: true,
    profile: merged.profile,
    facts: merged.facts,
    strippedCategories: [...new Set([...strippedCategories, ...result.strippedCategories])],
    ...(result.ai ? { ai: result.ai } : {}),
  };
}

async function inspectPublicWebsiteUrl(
  rawInput: string,
  fetchImpl: typeof fetch | undefined,
  aiDeps: CeoAiDeps,
): Promise<PublicWebsiteIntakeResult> {
  const { cleaned, strippedCategories: inputStripped } = aop.stripPersonalInfo(rawInput);
  const trimmed = cleaned.trim();
  if (!trimmed || !aop.looksLikeUrl(trimmed)) {
    return {
      ok: false,
      code: 'CEO_INVALID_URL',
      message: 'Địa chỉ website chưa đúng định dạng hợp lệ.',
    };
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const host = aop.extractUrlHostname(withProto);
  if (!host) {
    return {
      ok: false,
      code: 'CEO_INVALID_URL',
      message: 'Địa chỉ website chưa đúng định dạng hợp lệ.',
    };
  }

  // Known deterministic demo domains work offline without outbound network dependency
  const demo = aop.DEMO_WEBSITE_PROFILES[host];
  if (demo) {
    const facts = aop.makeEmptyFacts(demo.profile.wcLabel, demo.profile.unitName);
    for (const [k, v] of Object.entries(demo.initialFacts)) {
      if (v) {
        const fk = k as aop.FactKey;
        facts[fk] = { ...facts[fk], value: v.value, source: v.source };
      }
    }
    return {
      ok: true,
      profile: { ...demo.profile, sourceInput: trimmed },
      facts,
      strippedCategories: inputStripped,
    };
  }

  const blocked = await findBlockedUrlHost(withProto);
  if (blocked) {
    return {
      ok: false,
      code: 'CEO_BLOCKED_URL',
      message: 'Địa chỉ mạng nội bộ hoặc máy chủ riêng tư không được phép đọc.',
    };
  }

  if (typeof fetchImpl !== 'function') {
    const fallback = aop.buildUnreachableUrlIntake(trimmed);
    return { ok: true, ...fallback, strippedCategories: inputStripped };
  }

  const outcome = await readWebsite({
    ...aiDeps,
    url: withProto,
    host,
    input: trimmed,
    fetchImpl,
    blockedHost: (u) => findBlockedUrlHost(u),
    rules: (html) => ({ ...aop.inferIntakeFromWebsiteHtml(trimmed, html) }),
  }).catch((error: unknown) => {
    // Name only: the message can carry the submitted address.
    console.error(JSON.stringify({ level: 'warn', msg: 'website read failed', name: (error as Error)?.name }));
    return { kind: 'unreachable' as const };
  });
  if (outcome.kind === 'blocked') {
    return {
      ok: false,
      code: 'CEO_BLOCKED_URL',
      message: 'Địa chỉ mạng nội bộ hoặc máy chủ riêng tư không được phép đọc.',
    };
  }
  if (outcome.kind === 'unreachable') {
    const fallback = aop.buildUnreachableUrlIntake(trimmed);
    return { ok: true, ...fallback, strippedCategories: inputStripped };
  }
  return {
    ok: true,
    profile: outcome.profile,
    facts: outcome.facts,
    strippedCategories: [...new Set([...inputStripped, ...outcome.strippedCategories])],
    ...(outcome.ai ? { ai: outcome.ai } : {}),
  };
}
