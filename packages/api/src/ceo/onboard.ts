import { CEO_INDUSTRIES, foldVietnamese } from 'librechat-data-provider';
import type { aop, CeoIndustry } from 'librechat-data-provider';
import { resolveHostnameSSRF } from '../auth/domain';
import { parseCompanyNumbers } from './advisor/numbers';
import type { CeoCompanyNumbers } from './advisor/types';
import { domainToArchetype, resolveDomainProfile } from './advisor/domain';
import type { CeoDomainKey } from './advisor/domain';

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
  const text = input.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim();
  const named = /(?:cong ty|cty|thuong hieu|ten)\s+([^,.;:\n]{2,60})/i.exec(text);
  const first = text.split(/[,.;:\n]/)[0]?.trim() ?? '';
  const name = (named?.[1] ?? first ?? '').trim().slice(0, 120) || 'Công ty của tôi';
  const industry = inferOnboardIndustry(input);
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
