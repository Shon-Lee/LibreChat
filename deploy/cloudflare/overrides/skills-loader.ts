import { foldVietnamese } from 'librechat-data-provider';
import type { CeoActiveSkill } from 'librechat-data-provider';
import { CEO_SKILL_BUNDLE } from '../../skills.generated';

export const CEO_SKILL_SLUGS = [
  'dinh-huong-va-ranh-gioi',
  'ke-hoach-nam-va-den-bao-som',
  'soi-luong-va-chot-chan',
  'dinh-gia-don-va-thu-no',
  'phan-bien-cuoc-lon',
  'ghi-su-co-va-vong-phan-hoi',
  'bo-may-va-co-che-thuong',
] as const;
export type CeoSkillSlug = (typeof CEO_SKILL_SLUGS)[number];

export interface CeoSkillPackage {
  slug: CeoSkillSlug;
  name: string;
  description: string;
  body: string;
  references: Record<string, string>;
}

export const CEO_SKILL_FOR_MODE: Record<CeoActiveSkill, CeoSkillSlug> = {
  'market-scan': 'dinh-huong-va-ranh-gioi',
  'swot-tows': 'dinh-huong-va-ranh-gioi',
  'options-gate': 'dinh-huong-va-ranh-gioi',
  'sbsc-map': 'ke-hoach-nam-va-den-bao-som',
  'apqc-breakdown': 'soi-luong-va-chot-chan',
  diagnose: 'soi-luong-va-chot-chan',
  'grill-me': 'phan-bien-cuoc-lon',
  'capex-gate': 'phan-bien-cuoc-lon',
  'triage-cash': 'dinh-gia-don-va-thu-no',
  'whale-curve': 'dinh-gia-don-va-thu-no',
  negotiate: 'dinh-gia-don-va-thu-no',
  'org-bonus': 'bo-may-va-co-che-thuong',
};

export const CEO_SKILL_INTENTS: [CeoSkillSlug, RegExp][] = [
  ['ghi-su-co-va-vong-phan-hoi', /su co|suyt mat tien|suyt mat|mat tien do|ghi loi|chenh lech cuoi thang/],
  ['dinh-huong-va-ranh-gioi', /ranh gioi do|vach do|ranh gioi song con|khoan cuoc|chia chang/],
  ['phan-bien-cuoc-lon', /suc chiu don|con bao kep|chiu don/],
  ['ke-hoach-nam-va-den-bao-som', /den bao som|bao dong som|canh bao som 30 ngay/],
  ['bo-may-va-co-che-thuong', /bay thuong|kiem nhiem|thuong theo doanh thu|kiem tra cheo/],
  ['soi-luong-va-chot-chan', /soi luong|luong viec|quy trinh|chot chan|ro tien o dau/],
];

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseSkill(slug: CeoSkillSlug, raw: string, references: Record<string, string>): CeoSkillPackage {
  const match = FRONTMATTER_RE.exec(raw);
  const front = match?.[1] ?? '';
  const field = (key: string) =>
    new RegExp(String.raw`^${key}:\s*(.+)$`, 'm').exec(front)?.[1]?.trim() ?? '';
  return {
    slug,
    name: field('name') || slug,
    description: field('description'),
    body: (match ? raw.slice(match[0].length) : raw).trim(),
    references,
  };
}

export interface CeoSkillLoader {
  dir: string;
  get(slug: CeoSkillSlug): CeoSkillPackage | undefined;
  all(): CeoSkillPackage[];
  select(params: { text?: string; mode?: CeoActiveSkill | null }): CeoSkillPackage | undefined;
  promptFor(params: { text?: string; mode?: CeoActiveSkill | null }): string;
}

/** Edge loader: the 7 distilled SKILL.md packages are bundled at build time (no filesystem). */
export function loadCeoSkills(_dir: string = 'bundled'): CeoSkillLoader {
  const packages = new Map<CeoSkillSlug, CeoSkillPackage>();
  for (const slug of CEO_SKILL_SLUGS) {
    const entry = CEO_SKILL_BUNDLE[slug];
    if (entry) packages.set(slug, parseSkill(slug, entry.skill, entry.references));
  }
  const select: CeoSkillLoader['select'] = ({ text, mode }) => {
    const folded = text ? foldVietnamese(text) : '';
    const intent = folded ? CEO_SKILL_INTENTS.find(([, re]) => re.test(folded))?.[0] : undefined;
    const slug = intent ?? (mode ? CEO_SKILL_FOR_MODE[mode] : undefined);
    return slug ? packages.get(slug) : undefined;
  };
  return {
    dir: 'bundled',
    get: (slug) => packages.get(slug),
    all: () => [...packages.values()],
    select,
    promptFor(params) {
      const pkg = select(params);
      if (!pkg) return '';
      const refs = Object.values(pkg.references).join('\n\n');
      return [`## KỸ NĂNG ĐÃ CHƯNG CẤT: ${pkg.name}`, pkg.body, refs].filter(Boolean).join('\n\n');
    },
  };
}

export function clearCeoSkillCache(): void {}
