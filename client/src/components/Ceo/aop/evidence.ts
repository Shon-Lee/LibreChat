import { aop } from 'librechat-data-provider';
import { RESEARCH_SOURCE } from '../research/apply';

type ThresholdT = aop.ThresholdT;

/** Source written when the owner picks a range chip; the label follows the colon. */
export const RANGE_SOURCE_PREFIX = 'Anh/chị chọn khoảng: ';

/** The chip that hands a question back to the app's industry estimate. */
export const ESTIMATE_CHIP_TEXT = 'Không rõ, ước theo ngành giúp';

/** Source written when the owner types or picks an exact figure. */
export const OWNER_SOURCE = 'Anh/chị nhập';

const GUESSED_SOURCE = /ước|mô phỏng/i;

/** The facts every annual figure and every threshold is computed from. */
export const MONEY_FACTS: readonly aop.FactKey[] = [
  'revenue',
  'grossMargin',
  'fixedCost',
  'cash',
  'wc',
];

/** Short names used in "đang ước: doanh thu, tỷ lệ lãi". */
export const FACT_PLAIN_NAME: Record<aop.FactKey, string> = {
  name: 'tên công ty',
  revenue: 'doanh thu năm trước',
  grossMargin: 'tỷ lệ lãi sau giá vốn',
  fixedCost: 'chi cố định mỗi tháng',
  cash: 'tiền mặt đang có',
  wc: 'công nợ hoặc tồn kho',
  staff: 'số nhân sự',
  volume: 'sản lượng năm trước',
};

/** True when nobody has given this figure: it is empty or the app estimated it. */
export function isGuessedFact(entry: aop.FactEntry | undefined): boolean {
  if (!entry || entry.value === null || entry.value === '') {
    return true;
  }
  return GUESSED_SOURCE.test(entry.source);
}

/**
 * The money facts the app estimated, in question order. Empty means the annual figures rest on
 * given numbers. A fact never asked (no intake yet: the sample company's own books) is not an
 * estimate; inside the studio every missing fact already carries an estimate source.
 */
export function guessedMoneyFacts(facts: Record<aop.FactKey, aop.FactEntry>): aop.FactKey[] {
  return MONEY_FACTS.filter((k) => {
    const entry = facts[k];
    return entry != null && entry.value !== null && entry.value !== '' && isGuessedFact(entry);
  });
}

/** "doanh thu năm trước và tỷ lệ lãi sau giá vốn" */
export function joinFactNames(keys: readonly aop.FactKey[]): string {
  const names = keys.map((k) => FACT_PLAIN_NAME[k]);
  if (names.length <= 1) {
    return names.join('');
  }
  return `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;
}

/** The range the owner picked, or null when the figure is exact or estimated. */
export function rangeOf(entry: aop.FactEntry | undefined): string | null {
  if (!entry || !entry.source.startsWith(RANGE_SOURCE_PREFIX)) {
    return null;
  }
  return entry.source.slice(RANGE_SOURCE_PREFIX.length).trim() || null;
}

export type ThresholdOrigin = 'owner' | 'industry';

/** A threshold is the owner's only after they set or picked its limit; otherwise the app suggested it. */
export function thresholdOrigin(
  intake: Pick<aop.IntakeV2SessionState, 'ownerThresholdIds'>,
  id: string,
): ThresholdOrigin {
  return intake.ownerThresholdIds?.includes(id) ? 'owner' : 'industry';
}

export const THRESHOLD_ORIGIN_LABEL: Record<ThresholdOrigin, string> = {
  owner: 'ngưỡng anh/chị đặt',
  industry: 'ngưỡng gợi ý theo ngành',
};

export type ThresholdVerdict = 'ok' | 'breach' | 'unsure';

export const THRESHOLD_VERDICT_LABEL: Record<ThresholdVerdict, string> = {
  ok: 'An toàn',
  breach: 'Cảnh báo',
  unsure: 'Chưa đủ số để kết luận',
};

/** A threshold read from estimated inputs gives no verdict, whatever the model says. */
export function thresholdVerdict(
  passes: boolean,
  facts: Record<aop.FactKey, aop.FactEntry>,
): ThresholdVerdict {
  if (guessedMoneyFacts(facts).length > 0) {
    return 'unsure';
  }
  return passes ? 'ok' : 'breach';
}

/** Header line for the threshold count: never "5/5 an toàn" while an input is estimated. */
export function thresholdSummary(
  thresholds: readonly ThresholdT[],
  violations: number,
  facts: Record<aop.FactKey, aop.FactEntry>,
): string {
  const total = thresholds.length;
  if (guessedMoneyFacts(facts).length > 0) {
    return `${total} ngưỡng: chưa đủ số để kết luận`;
  }
  return violations === 0 ? `${total}/${total} ngưỡng an toàn` : `${violations} ngưỡng vi phạm`;
}

/** Marks the owner's threshold ids after a change, keeping the list unique. */
export function withOwnerThresholds(
  current: readonly string[] | undefined,
  ids: readonly string[],
): string[] {
  return Array.from(new Set([...(current ?? []), ...ids]));
}

/** Ids whose limit differs between two threshold lists: those the owner just changed. */
export function changedThresholdIds(
  before: readonly ThresholdT[],
  after: readonly ThresholdT[],
): string[] {
  return after
    .filter((t) => {
      const prev = before.find((b) => b.id === t.id);
      return prev != null && prev.limit !== t.limit;
    })
    .map((t) => t.id);
}

/**
 * Thresholds the owner just chose through a document chip. The cash-buffer chip names the cash
 * threshold even when the picked limit equals the suggestion: picking it is still the owner's call.
 */
export function changedOrPickedThresholds(
  code: string,
  before: readonly ThresholdT[],
  after: readonly ThresholdT[],
): string[] {
  const changed = changedThresholdIds(before, after);
  if (code.startsWith('thr_cash:') && after.some((t) => t.id === 't1')) {
    return Array.from(new Set([...changed, 't1']));
  }
  return changed;
}

/**
 * A short fingerprint of everything the numbers are computed from: the company (minus its signed
 * baselines) and the scenario. An advisor answer stamped with another fingerprint quotes old numbers.
 */
export function planBasis(company: aop.CompanyT, scenarioId: string): string {
  const { signedAopSnapshot: _snapshot, signedAopHistory: _history, ...inputs } = company;
  const text = `${scenarioId}|${JSON.stringify(inputs)}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/** Stamps advisor answers that have no fingerprint yet with the numbers they were given on. */
export function stampTurns(
  turns: readonly aop.StudioChatTurn[],
  basis: string,
): aop.StudioChatTurn[] {
  return turns.map((t) => (t.role === 'advisor' && t.basis == null ? { ...t, basis } : t));
}

/** True when an advisor answer was given on numbers that have since changed. */
export const isStaleTurn = (turn: aop.StudioChatTurn, basis: string): boolean =>
  turn.role === 'advisor' && turn.basis != null && turn.basis !== basis;

export type Origin = 'owner' | 'range' | 'research' | 'file' | 'website' | 'story' | 'industry';

/** Where each thing the app knows came from, in the owner's words. */
export const ORIGIN_LABEL: Record<Origin, string> = {
  owner: 'anh/chị nói',
  range: 'anh/chị chọn khoảng',
  research: 'có nguồn',
  file: 'từ sổ sách',
  website: 'đoán từ website',
  story: 'đoán từ lời anh/chị kể',
  industry: 'ước theo ngành',
};

/** The origin of a base fact, read from its source. */
export function factOrigin(entry: aop.FactEntry): Origin {
  const source = entry.source;
  if (rangeOf(entry)) {
    return 'range';
  }
  // Taken from the research dossier with a page behind it; it must never read as the owner's word.
  if (source.startsWith(RESEARCH_SOURCE)) {
    return 'research';
  }
  if (/website|địa chỉ web/i.test(source)) {
    return 'website';
  }
  if (/ước|mẫu khởi tạo/i.test(source)) {
    return 'industry';
  }
  if (/tệp|sổ/i.test(source)) {
    return 'file';
  }
  return 'owner';
}

/**
 * The owner fields after a line the owner typed: every profile field the line changed is now the
 * owner's word, whoever read it, so it no longer shows as guessed from the story or the website.
 */
export function ownerFieldsAfterLine(
  before: aop.IntakeCompanyProfile,
  after: aop.IntakeCompanyProfile,
  owners: readonly aop.OwnerProfileField[] = [],
): aop.OwnerProfileField[] {
  const changed = aop.OWNER_PROFILE_FIELDS.filter((f) => after[f] !== before[f]);
  return Array.from(new Set([...owners, ...changed]));
}

/**
 * The origin of a profile field such as the trade: the owner's once they corrected it, otherwise
 * guessed from the story they typed or from the website.
 */
export function profileOrigin(
  intake: Pick<aop.IntakeV2SessionState, 'profile' | 'ownerProfileFields'>,
  field: aop.OwnerProfileField,
): Origin {
  if (intake.ownerProfileFields?.includes(field)) {
    return 'owner';
  }
  const { story, sourceInput, unreachableUrl, isSimulatedWebsite } = intake.profile;
  const fromWebsite =
    isSimulatedWebsite || (!unreachableUrl && /\.[a-z]{2,}(\/|$)/i.test(sourceInput.trim()));
  if (fromWebsite && !story?.trim()) {
    return 'website';
  }
  return 'story';
}
