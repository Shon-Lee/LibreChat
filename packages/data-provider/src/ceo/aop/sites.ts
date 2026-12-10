/**
 * Counts of premises ("2 cơ sở", "3 chi nhánh") are a scale of the business, never a place. They are read here
 * and written into the sales channel text, so the profile says "2 cơ sở" instead of a location.
 */

const SITE_NOUN = String.raw`(?:cơ sở|chi nhánh|cửa hàng|xưởng|showroom|điểm bán)`;
const COUNT = String.raw`(?<![\p{L}\d.,])(\d{1,3})\s*(${SITE_NOUN})(?![\p{L}])`;

/** "2 cơ sở", or "3 chi nhánh và 1 xưởng" when the text names two kinds; null when it names none. */
export function readSiteCounts(text: string): string | null {
  const seen = new Map<string, number>();
  for (const m of text.matchAll(new RegExp(COUNT, 'giu'))) {
    const noun = m[2].toLowerCase();
    if (!seen.has(noun)) seen.set(noun, Number(m[1]));
  }
  const parts = [...seen].slice(0, 2).map(([noun, n]) => `${n} ${noun}`);
  return parts.length ? parts.join(' và ') : null;
}

/** true when the whole value is just a premises count ("2 cơ sở", "có 3 chi nhánh"), which is not a place. */
export function isSiteCount(value: string): boolean {
  const rest = value
    .toLowerCase()
    .replace(new RegExp(COUNT, 'giu'), ' ')
    .replace(/(?<![\p{L}])(?:có|gồm|là|và|khoảng|hơn|trên|địa bàn|khu vực)(?![\p{L}])/giu, ' ');
  return readSiteCounts(value) !== null && !/[\p{L}\d]/u.test(rest);
}

/** The channel text with the premises count in it: "tại cơ sở" becomes "tại 2 cơ sở", otherwise it is appended. */
export function withSites(channels: string, sites: string): string {
  const base = channels.trim().replace(/[\s.;]+$/u, '');
  if (!base) return sites;
  if (base.toLowerCase().includes(sites.toLowerCase())) return base;
  if (/^\d+ cơ sở$/u.test(sites) && /(?<![\p{L}])(?:tại|ở)\s+cơ sở(?![\p{L}])/iu.test(base)) {
    return base.replace(/((?<![\p{L}])(?:tại|ở)\s+)cơ sở(?![\p{L}])/iu, `$1${sites}`);
  }
  return `${base}; ${sites}`;
}
