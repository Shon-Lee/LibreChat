import type { StrategyProvenance, StrategyQuantity, StrategyText } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';

const BUSINESS_TZ = 'Asia/Ho_Chi_Minh';
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

/** "2,1", "1.250", "0,52" — Vietnamese separators. */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/**
 * The unit the demo seed gives a number copied from a quote that has no unit of its own
 * ("10h", "tháng 10", "1/1/2027"). Such a number reads bare; its source stays in the tooltip.
 */
export const QUOTED_UNIT = 'theo trích dẫn';
/** A quoted date part written with a leading zero ("03" in "31/03"), which it keeps. */
export const QUOTED_PAD_UNIT = 'theo trích dẫn, 2 chữ số';

/** "2,1 tỷ đồng", "15%", "54 ngày". Percent and similar symbols attach without a space. */
export function formatQuantity(quantity: Pick<StrategyQuantity, 'value' | 'unit'>): string {
  const unit = quantity.unit.trim();
  const { value } = quantity;
  if (unit === QUOTED_PAD_UNIT) return String(value).padStart(2, '0');
  if (unit === QUOTED_UNIT) {
    // A bare whole number that looks like a year ("2027") reads as written, not "2.027".
    const year = Number.isInteger(value) && value >= 1900 && value <= 2100;
    return year ? String(value) : formatNumber(value);
  }
  const number = formatNumber(value);
  if (!unit) return number;
  return /^[%‰]/.test(unit) ? `${number}${unit}` : `${number} ${unit}`;
}

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  /** Plain business days ("2026-10-27") are calendar dates, not instants. */
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+07:00`) : new Date(value);
}

function parts(value: string | Date) {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: BUSINESS_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    weekday: 'short',
  }).formatToParts(toDate(value));
  const get = (type: string) => formatted.find((part) => part.type === type)?.value ?? '';
  return { day: get('day'), month: get('month'), year: get('year'), weekday: get('weekday') };
}

/** "27/10/2026" */
export function formatDay(value: string | Date): string {
  const { day, month, year } = parts(value);
  return `${day}/${month}/${year}`;
}

/** "27/10" */
export function formatShortDay(value: string | Date): string {
  const { day, month } = parts(value);
  return `${day}/${month}`;
}

/** A Text as one plain line with its numbers written out ("{0}" → "2,1 tỷ đồng"), for labels,
 *  prompts, search and form drafts. */
export function plainText(value: StrategyText): string {
  if (!('numbers' in value)) return value.text;
  return value.text
    .replace(/\{(\d+)\}/g, (match, index: string) => {
      const quantity = value.numbers[Number(index)];
      return quantity ? formatQuantity(quantity) : match;
    })
    .replace(/\*\*/g, '');
}

/** How people are addressed in Vietnamese; not part of the name itself. */
const HONORIFICS = new Set(['anh', 'chị', 'em', 'cô', 'chú', 'bác', 'ông', 'bà']);

/** Initials for an avatar bubble ("Nguyễn Văn Tuấn" → "NT", "chị Hà" → "H"). */
export function initials(name: string): string {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const words = all.length > 1 && HONORIFICS.has(all[0].toLowerCase()) ? all.slice(1) : all;
  if (!words.length) return '?';
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return `${words[0].charAt(0)}${last}`.toUpperCase();
}

/** The honorific a name starts with ("anh Tuấn" → "anh"), or the neutral "anh/chị". */
export function honorific(name?: string | null): string {
  const first = name?.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return HONORIFICS.has(first) && first !== 'em' ? first : 'anh/chị';
}

/** First letter upper-cased, for a name that starts a sentence ("anh Quang" → "Anh Quang"). */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The emoji of the industry template the company follows (🪵 furniture, ☕ shops…). */
export function industryEmoji(industry?: string | null): string {
  const value = (industry ?? '').toLowerCase();
  const table: [RegExp, string][] = [
    [/nội thất|gỗ/, '🪵'],
    [/quán|cà phê|cafe|nhà hàng|cửa hàng/, '☕'],
    [/thi công|xây|công trình/, '🏗️'],
    [/cơ khí/, '⚙️'],
    [/may mặc|dệt/, '🧵'],
    [/online|thương mại điện tử/, '🛒'],
    [/phần mềm|công nghệ/, '💻'],
    [/nông nghiệp|phân bón/, '🌾'],
    [/mỹ phẩm|hãng riêng/, '🧴'],
  ];
  return table.find(([pattern]) => pattern.test(value))?.[1] ?? '📦';
}

/** "16:05", business time. */
export function formatTime(value: string | Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: BUSINESS_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(toDate(value));
}

/** The calendar day `days` after a business day ("2026-10-27" + 4 → "2026-10-31"). */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const weekdayOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Today's calendar day in business time ("2026-10-27"), not the UTC day. */
export function businessDay(now = new Date()): string {
  const { day, month, year } = parts(now);
  return `${year}-${month}-${day}`;
}

/** Monday of the business week that contains `now` ("2026-10-26"). */
export function businessMonday(now = new Date()): string {
  const { weekday } = parts(now);
  return addDays(businessDay(now), -Math.max(weekdayOrder.indexOf(weekday), 0));
}

/** "3/2026" — for source dates. */
export function formatMonth(value: string | Date): string {
  const { month, year } = parts(value);
  return `${Number(month)}/${year}`;
}

/** "03/2026" — for month columns in tables. */
export function formatPaddedMonth(value: string | Date): string {
  const { month, year } = parts(value);
  return `${month}/${year}`;
}

/** ISO week number of a business day, as people count weeks ("tuần 44"). */
export function weekNumber(day: string): number {
  const thursdayOf = (date: Date) => {
    const copy = new Date(date);
    copy.setUTCDate(copy.getUTCDate() + 3 - ((copy.getUTCDay() + 6) % 7));
    return copy;
  };
  const thursday = thursdayOf(new Date(`${day}T00:00:00Z`));
  const first = thursdayOf(new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4)));
  return 1 + Math.round((thursday.getTime() - first.getTime()) / (7 * 86400000));
}

const weekdayKeys: Record<string, TranslationKeys> = {
  Mon: 'com_ceo_weekday_mon',
  Tue: 'com_ceo_weekday_tue',
  Wed: 'com_ceo_weekday_wed',
  Thu: 'com_ceo_weekday_thu',
  Fri: 'com_ceo_weekday_fri',
  Sat: 'com_ceo_weekday_sat',
  Sun: 'com_ceo_weekday_sun',
};

/** Translation key of the business-time weekday ("Thứ Hai"). */
export function weekdayKey(value: string | Date): TranslationKeys {
  return weekdayKeys[parts(value).weekday] ?? 'com_ceo_weekday_mon';
}

export type SourceInfo = { title: string; url: string; publisher?: string; publishedAt?: string };
export type Localize = (key: TranslationKeys, values?: Record<string, string | number>) => string;

/** One short, plain description of where a number or statement came from. */
export function describeProvenance(
  provenance: StrategyProvenance,
  localize: Localize,
  source?: SourceInfo,
): string {
  switch (provenance.kind) {
    case 'owner':
      return localize('com_ceo_prov_owner', { 0: formatShortDay(provenance.saidAt) });
    case 'estimate':
      return localize('com_ceo_prov_estimate', { 0: provenance.method });
    case 'company_data':
      return localize('com_ceo_prov_company', {
        0: provenance.speakerName,
        1: formatShortDay(provenance.saidAt),
      });
    case 'web': {
      if (!source) return localize('com_ceo_prov_web');
      const who = source.publisher || source.title;
      return source.publishedAt ? `${who}, ${formatMonth(source.publishedAt)}` : who;
    }
    case 'record':
      return localize('com_ceo_prov_record', { 0: provenance.title });
    default:
      return '';
  }
}
