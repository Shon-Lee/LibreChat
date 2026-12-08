import fs from 'node:fs';
import path from 'node:path';
import { foldVietnamese } from 'librechat-data-provider';
import type { CeoActiveSkill } from 'librechat-data-provider';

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
  /** SKILL.md body without the frontmatter block. */
  body: string;
  /** `references/*.md` files keyed by file name. */
  references: Record<string, string>;
}

/** Which distilled skill answers each existing consulting mode. */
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

/** Vietnamese intents (matched on diacritic-folded text) that override the consulting mode. */
export const CEO_SKILL_INTENTS: [CeoSkillSlug, RegExp][] = [
  [
    'ghi-su-co-va-vong-phan-hoi',
    /su co|suyt mat tien|suyt mat|mat tien do|ghi loi|chenh lech cuoi thang/,
  ],
  ['dinh-huong-va-ranh-gioi', /ranh gioi do|vach do|ranh gioi song con|khoan cuoc|chia chang/],
  ['phan-bien-cuoc-lon', /suc chiu don|con bao kep|chiu don/],
  ['ke-hoach-nam-va-den-bao-som', /den bao som|bao dong som|canh bao som 30 ngay/],
  ['bo-may-va-co-che-thuong', /bay thuong|kiem nhiem|thuong theo doanh thu|kiem tra cheo/],
  ['soi-luong-va-chot-chan', /soi luong|luong viec|quy trinh|chot chan|ro tien o dau/],
];

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseSkill(slug: CeoSkillSlug, raw: string): CeoSkillPackage {
  const match = FRONTMATTER_RE.exec(raw);
  const front = match?.[1] ?? '';
  const field = (key: string) =>
    new RegExp(String.raw`^${key}:\s*(.+)$`, 'm').exec(front)?.[1]?.trim() ?? '';
  return {
    slug,
    name: field('name') || slug,
    description: field('description'),
    body: (match ? raw.slice(match[0].length) : raw).trim(),
    references: {},
  };
}

function readReferences(dir: string): Record<string, string> {
  const refDir = path.join(dir, 'references');
  if (!fs.existsSync(refDir)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const file of fs.readdirSync(refDir)) {
    if (file.endsWith('.md')) {
      out[file] = fs.readFileSync(path.join(refDir, file), 'utf8');
    }
  }
  return out;
}

export interface CeoSkillLoader {
  dir: string;
  get(slug: CeoSkillSlug): CeoSkillPackage | undefined;
  all(): CeoSkillPackage[];
  /** Skill that fits the owner's words or the routed consulting mode; null when none fits. */
  select(params: { text?: string; mode?: CeoActiveSkill | null }): CeoSkillPackage | undefined;
  /** System-message text for the selected skill (body plus its reference file when it has one). */
  promptFor(params: { text?: string; mode?: CeoActiveSkill | null }): string;
}

const cache = new Map<string, CeoSkillLoader>();

/** Reads the distilled skill packages from `dir` once per directory and caches them. */
export function loadCeoSkills(dir: string): CeoSkillLoader {
  const key = path.resolve(dir);
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const packages = new Map<CeoSkillSlug, CeoSkillPackage>();
  for (const slug of CEO_SKILL_SLUGS) {
    const skillDir = path.join(key, slug);
    const file = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(file)) {
      continue;
    }
    const pkg = parseSkill(slug, fs.readFileSync(file, 'utf8'));
    pkg.references = readReferences(skillDir);
    packages.set(slug, pkg);
  }
  const select: CeoSkillLoader['select'] = ({ text, mode }) => {
    const folded = text ? foldVietnamese(text) : '';
    const intent = folded ? CEO_SKILL_INTENTS.find(([, re]) => re.test(folded))?.[0] : undefined;
    const slug = intent ?? (mode ? CEO_SKILL_FOR_MODE[mode] : undefined);
    return slug ? packages.get(slug) : undefined;
  };
  const loader: CeoSkillLoader = {
    dir: key,
    get: (slug) => packages.get(slug),
    all: () => [...packages.values()],
    select,
    promptFor(params) {
      const pkg = select(params);
      if (!pkg) {
        return '';
      }
      const refs = Object.values(pkg.references).join('\n\n');
      return [`## KỸ NĂNG ĐÃ CHƯNG CẤT: ${pkg.name}`, pkg.body, refs].filter(Boolean).join('\n\n');
    },
  };
  cache.set(key, loader);
  return loader;
}

/** For tests: forget cached packages. */
export function clearCeoSkillCache(): void {
  cache.clear();
}
