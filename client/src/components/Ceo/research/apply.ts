import { aop } from 'librechat-data-provider';

/** Source written on an intake fact taken from the research dossier. It never reads as an estimate. */
export const RESEARCH_SOURCE = 'Hồ sơ nghiên cứu';

const OWNER_TOLD = /^Anh\/chị/;

export const isOwnerTold = (entry: aop.FactEntry | undefined): boolean =>
  entry != null && entry.value !== null && entry.value !== '' && OWNER_TOLD.test(entry.source);

const isResearchFact = (entry: aop.FactEntry | undefined): boolean =>
  entry?.source?.startsWith(RESEARCH_SOURCE) === true;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Intake fact, engine fact key and conversion from the engine's unit to the intake's unit. */
const SYNC: ReadonlyArray<[aop.FactKey, string, (v: number) => number]> = [
  ['revenue', 'revenue', (v) => round1(v / 1e9)],
  ['staff', 'staff', (v) => Math.round(v)],
  ['grossMargin', 'gross_margin', (v) => round1(v * 100)],
];

const usable = (prov: aop.ProvT): boolean =>
  prov.status === 'sourced' || (prov.status === 'inferred' && Boolean(prov.cite));

const researchSource = (prov: aop.ProvT): string =>
  prov.cite ? `${RESEARCH_SOURCE}, mục ${prov.cite}` : RESEARCH_SOURCE;

/**
 * The intake facts after the dossier: a figure the dossier found with a source (or worked out from a
 * sourced report) replaces an estimate. What the owner told is never replaced.
 */
export function researchFacts(
  facts: Record<aop.FactKey, aop.FactEntry>,
  bridged: aop.CompanyT,
): Record<aop.FactKey, aop.FactEntry> {
  const next = { ...facts };
  for (const [key, engineKey, conv] of SYNC) {
    const found = bridged.facts?.find((f) => f.key === engineKey);
    if (!found || found.value === null || !usable(found.prov) || isOwnerTold(next[key])) {
      continue;
    }
    const range =
      found.range && found.range.high > found.range.low
        ? { low: conv(found.range.low), high: conv(found.range.high) }
        : undefined;
    next[key] = {
      ...next[key],
      value: conv(found.value),
      source: researchSource(found.prov),
      ...(range ? { range } : { range: undefined }),
    };
  }
  const cash = bridged.assumptions.find((a) => a.id === 'opening_cash');
  if (cash?.prov && usable(cash.prov) && !isOwnerTold(next.cash)) {
    next.cash = {
      ...next.cash,
      value: round1(cash.value / 1e9),
      source: researchSource(cash.prov),
    };
  }
  return next;
}

/**
 * Once the company is built from the dossier, only what the owner told may overwrite it: every other
 * figure (an industry estimate, a research figure already in the company) is left out of the rebuild.
 * Returns null for a company that does not come from research.
 */
export function ownerOnlyFacts(
  facts: Record<aop.FactKey, aop.FactEntry>,
): Record<aop.FactKey, aop.FactEntry> | null {
  const entries = Object.entries(facts) as [aop.FactKey, aop.FactEntry][];
  if (!entries.some(([, f]) => isResearchFact(f))) {
    return null;
  }
  const out = { ...facts };
  for (const [key, entry] of entries) {
    if (key !== 'name' && !isOwnerTold(entry)) {
      out[key] = { ...entry, value: null };
    }
  }
  return out;
}

export const hasOwnerFacts = (facts: Record<aop.FactKey, aop.FactEntry>): boolean =>
  (Object.entries(facts) as [aop.FactKey, aop.FactEntry][]).some(
    ([key, f]) => key !== 'name' && isOwnerTold(f),
  );

const GUESSED = /ước|mô phỏng/i;

/** A figure held from the owner, a file or the research; an estimate is not a hint of size. */
const known = (entry: aop.FactEntry | undefined): number | undefined =>
  entry && typeof entry.value === 'number' && entry.value > 0 && !GUESSED.test(entry.source)
    ? entry.value
    : undefined;

/**
 * What the plan already knows about the company's size, so the intake question offers ranges that fit
 * it (a listed group is not offered "dưới 5 người"). Only figures already held are passed on.
 */
export function scaleHintsOf(
  company: Pick<aop.CompanyT, 'scale'>,
  facts: Record<aop.FactKey, aop.FactEntry>,
  website?: Pick<aop.AiWebsiteMeta, 'scaleHints' | 'size'> | null,
): aop.IntakeScaleHints {
  const scale = company.scale;
  const revenue = known(facts.revenue);
  const staff = known(facts.staff);
  return {
    ...aop.websiteScaleHints(website),
    ...(scale?.kind === 'listed' ? { listed: true } : {}),
    ...(scale?.kind === 'group' ? { group: true } : {}),
    ...(scale?.staffFloor ? { staffFloor: scale.staffFloor } : {}),
    ...(scale?.factories ? { factories: scale.factories } : {}),
    ...(scale?.branches ? { branches: scale.branches } : {}),
    ...(revenue ? { revenueBillions: revenue } : {}),
    ...(staff ? { staff } : {}),
  };
}
