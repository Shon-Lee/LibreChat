import { z } from 'zod';
import type { ArchetypeId, CompanyT, ScenarioId } from './schema';
import type { IntakeScaleHints } from './scale';
import type { Plan2Saved } from './plan2/saved';
import type { TabularAopRow } from './tabular';
import type { EvalOpts } from './graph';
import {
  FILE_WITHHELD,
  ZERO_COMPANY_DRAFT_ID,
  isZeroCompanyDraftId,
  sanitizeAiAdviseRequest,
  sanitizeCompanyPii,
  sanitizeIntakeV2Session,
  stripPersonalInfo,
} from './pii';
import {
  capFirst,
  describeCashRunway,
  fmtByUnit,
  fmtDateVN,
  fmtMoney,
  fmtMonths,
  fmtNumber,
} from './format';
import {
  classifyScale,
  extendLadder,
  isLargeKind,
  ladderNum,
  showsSize,
  staffFloorOf,
} from './scale';
import {
  applyTabularItemsToCompany,
  parseDelimitedAopText,
  parseTabularAopMatrix,
} from './tabular';
import { DEFAULT_COMPANY_NAME, describeBusinessName, extractCompanyName } from './chatName';
import { detectSector, getSector, parseStoryGrowth, sectorForProfile } from './sector';
import { genericStarter, withEstimateTag, withoutEstimateTag } from './generic';
import { MONTHS, itemKey, monthCum, monthId, quarterId } from './core';
import { isSiteCount, readSiteCounts, withSites } from './sites';
import { Archetype, Company, SCENARIO_IDS } from './schema';
import { goalForward, goalSeek } from './goalseek';
import { Plan2SavedSchema } from './plan2/saved';
import { withThresholdLimit } from './adapters';
import { spokenToDigits } from './spoken';
import { evaluateCompany } from './graph';
import { buildPreset } from './preset';
import { worstRiskId } from './risk';

export type FactKey =
  | 'name'
  | 'revenue'
  | 'grossMargin'
  | 'fixedCost'
  | 'cash'
  | 'wc'
  | 'staff'
  | 'volume';

export const QUESTION_ORDER: readonly FactKey[] = [
  'name',
  'revenue',
  'grossMargin',
  'fixedCost',
  'cash',
  'wc',
  'staff',
  'volume',
];

export const SHORT_FACT_NAMES: Record<FactKey, string> = {
  name: 'tên công ty',
  revenue: 'doanh thu',
  grossMargin: 'tỷ lệ lãi',
  fixedCost: 'chi cố định',
  cash: 'tiền mặt',
  wc: 'công nợ/tồn kho',
  staff: 'nhân sự',
  volume: 'sản lượng',
};

export const ARTIFACT_IDS = [
  'today',
  'growth',
  'leaks',
  'data-chat',
  'sheet-1',
  'sheet-2',
  'sheet-3',
  'sheet-4',
  'sheet-5',
  'sheet-6',
  'sheet-7',
] as const;

export type ArtifactId = (typeof ARTIFACT_IDS)[number];
export type ArtifactStatus = 'pending' | 'questioning' | 'reviewing' | 'confirmed';
export type IntakeStage = 'start' | 'intake' | 'studio' | 'returning';

export interface ArtifactMeta {
  id: ArtifactId;
  group: 'decision' | 'sheets';
  shortTitle: string;
  fullTitle: string;
  sheetIndex?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export const ARTIFACT_CATALOG: readonly ArtifactMeta[] = [
  {
    id: 'today',
    group: 'decision',
    shortTitle: 'Hôm nay',
    fullTitle: 'Hôm nay (Tổng quan và 5 ngưỡng an toàn)',
  },
  {
    id: 'growth',
    group: 'decision',
    shortTitle: 'Thị trường và tăng trưởng',
    fullTitle: 'Thị trường và tăng trưởng',
  },
  {
    id: 'leaks',
    group: 'decision',
    shortTitle: 'Rò rỉ lợi nhuận',
    fullTitle: 'Rò rỉ lợi nhuận và công nợ',
  },
  {
    id: 'data-chat',
    group: 'decision',
    shortTitle: 'Trò chuyện và dữ liệu',
    fullTitle: 'Trò chuyện và dữ liệu (Tóm tắt, sổ sách và dò mục tiêu)',
  },
  {
    id: 'sheet-1',
    group: 'sheets',
    shortTitle: '1. Danh mục hàng bán',
    fullTitle: 'Bảng 1: Danh mục hàng bán, dịch vụ và lãi từng đơn vị',
    sheetIndex: 1,
  },
  {
    id: 'sheet-2',
    group: 'sheets',
    shortTitle: '2. Vì sao doanh thu đổi',
    fullTitle: 'Bảng 2: Vì sao doanh thu tăng hay giảm so với năm trước',
    sheetIndex: 2,
  },
  {
    id: 'sheet-3',
    group: 'sheets',
    shortTitle: '3. Công suất 3 kịch bản',
    fullTitle: 'Bảng 3: So sánh 3 kịch bản và giới hạn công suất thực tế',
    sheetIndex: 3,
  },
  {
    id: 'sheet-4',
    group: 'sheets',
    shortTitle: '4. Lịch phối hợp 12 tháng',
    fullTitle: 'Bảng 4: Rút kinh nghiệm năm cũ và lịch phối hợp 12 tháng',
    sheetIndex: 4,
  },
  {
    id: 'sheet-5',
    group: 'sheets',
    shortTitle: '5. Chi phí và nhân sự',
    fullTitle: 'Bảng 5: Chi vận hành hằng năm, mua sắm tài sản và nhân sự',
    sheetIndex: 5,
  },
  {
    id: 'sheet-6',
    group: 'sheets',
    shortTitle: '6. Tiền mặt và lãi lỗ',
    fullTitle: 'Bảng 6: Đối chiếu bản chốt đầu năm với lãi lỗ và tiền mặt 12 tháng',
    sheetIndex: 6,
  },
  {
    id: 'sheet-7',
    group: 'sheets',
    shortTitle: '7. Rủi ro và 5 ngưỡng',
    fullTitle: 'Bảng 7: Các rủi ro, cơ hội và 5 ngưỡng an toàn',
    sheetIndex: 7,
  },
];

export const TOTAL_ARTIFACTS = ARTIFACT_CATALOG.length;

export function getArtifactMeta(id: ArtifactId): ArtifactMeta {
  return ARTIFACT_CATALOG.find((m) => m.id === id) ?? ARTIFACT_CATALOG[0];
}

export interface ArtifactState {
  status: ArtifactStatus;
  confirmedAt?: string;
  answeredQuestion?: string;
}

export interface FactEntry {
  label: string;
  /** Số dùng để tính. Anh/chị nêu khoảng thì là điểm giữa của `range`. */
  value: number | string | null;
  unit: string;
  source: string;
  /** Khoảng anh/chị nêu ("8 đến 12 tỷ"), cùng đơn vị với `value`. Hiển thị luôn là khoảng. */
  range?: { low: number; high: number };
}

export interface IntakeCompanyProfile {
  archetype: ArchetypeId;
  sourceInput: string;
  /** Phần lời kể đi kèm địa chỉ web trong cùng một ô nhập (nếu có). */
  story?: string;
  isSimulatedWebsite: boolean;
  unreachableUrl: boolean;
  name: string;
  industry: string;
  products: string;
  channels: string;
  customers: string;
  location: string;
  unitName: string;
  wcLabel: string;
}

export interface AnswerLogItem {
  key: FactKey;
  questionShort: string;
  answer: string;
}

export interface StudioChatTurn {
  role: 'advisor' | 'user';
  text: string;
  artifactId?: ArtifactId;
  /** Dấu của bộ số lúc quân sư trả lời; khác dấu hiện tại thì câu trả lời là số cũ. */
  basis?: string;
}

export interface IntakeV2SessionState {
  stage: IntakeStage;
  isUserSaved: boolean;
  savedAt: string;
  summaryConfirmed: boolean;
  strippedCategories: string[];
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
  answersLog: AnswerLogItem[];
  studioTurns: StudioChatTurn[];
  artifacts: Record<ArtifactId, ArtifactState>;
  activeArtifactId: ArtifactId;
  scenarioId: ScenarioId;
  showGoalSeekCard: boolean;
  /**
   * Câu trả lời cho "Tiền tháng này", tính bằng đồng. `null` là chủ nói "chưa biết";
   * thiếu khóa là chưa hỏi tới.
   */
  monthCash?: Partial<Record<MonthCashKey, number | null>>;
  /** Ngưỡng chủ đã tự đặt hoặc tự chọn; ngưỡng còn lại là ngưỡng gợi ý theo ngành. */
  ownerThresholdIds?: string[];
  /** Các mục hồ sơ (ví dụ ngành) do chính anh/chị sửa, không còn là điều app đoán. */
  ownerProfileFields?: OwnerProfileField[];
  /** Câu trả lời của chủ cho bản kế hoạch mới. Số tiền đang có nằm ở `monthCash` và `facts`. */
  plan2Owner?: Plan2Saved;
}

/** Bốn con số của câu trả lời "Tiền tháng này". */
export const MONTH_CASH_KEYS = ['cash', 'spend', 'receivable', 'payable'] as const;
export type MonthCashKey = (typeof MONTH_CASH_KEYS)[number];

/** Các mục hồ sơ anh/chị có thể tự sửa; mục đã sửa thôi được ghi là app đoán. */
export const OWNER_PROFILE_FIELDS = [
  'name',
  'industry',
  'products',
  'channels',
  'customers',
  'location',
] as const;
export type OwnerProfileField = (typeof OWNER_PROFILE_FIELDS)[number];

const FactEntrySchema = z.object({
  label: z.string(),
  value: z.union([z.number(), z.string(), z.null()]),
  unit: z.string(),
  source: z.string(),
  range: z.object({ low: z.number(), high: z.number() }).optional(),
});

const ArtifactStateSchema = z.object({
  status: z.enum(['pending', 'questioning', 'reviewing', 'confirmed']),
  confirmedAt: z.string().optional(),
  answeredQuestion: z.string().optional(),
});

export const IntakeV2SessionSchema: z.ZodType<IntakeV2SessionState> = z.object({
  stage: z.enum(['start', 'intake', 'studio', 'returning']),
  isUserSaved: z.boolean(),
  savedAt: z.string(),
  summaryConfirmed: z.boolean(),
  strippedCategories: z.array(z.string()),
  profile: z.object({
    archetype: Archetype,
    sourceInput: z.string(),
    story: z.string().optional(),
    isSimulatedWebsite: z.boolean(),
    unreachableUrl: z.boolean(),
    name: z.string(),
    industry: z.string(),
    products: z.string(),
    channels: z.string(),
    customers: z.string(),
    location: z.string(),
    unitName: z.string(),
    wcLabel: z.string(),
  }),
  facts: z.object({
    name: FactEntrySchema,
    revenue: FactEntrySchema,
    grossMargin: FactEntrySchema,
    fixedCost: FactEntrySchema,
    cash: FactEntrySchema,
    wc: FactEntrySchema,
    staff: FactEntrySchema,
    volume: FactEntrySchema,
  }),
  answersLog: z.array(
    z.object({
      key: z.enum(['name', 'revenue', 'grossMargin', 'fixedCost', 'cash', 'wc', 'staff', 'volume']),
      questionShort: z.string(),
      answer: z.string(),
    }),
  ),
  studioTurns: z.array(
    z.object({
      role: z.enum(['advisor', 'user']),
      text: z.string(),
      artifactId: z.enum(ARTIFACT_IDS).optional(),
      basis: z.string().max(32).optional(),
    }),
  ),
  artifacts: z.object({
    today: ArtifactStateSchema,
    growth: ArtifactStateSchema,
    leaks: ArtifactStateSchema,
    'data-chat': ArtifactStateSchema,
    'sheet-1': ArtifactStateSchema,
    'sheet-2': ArtifactStateSchema,
    'sheet-3': ArtifactStateSchema,
    'sheet-4': ArtifactStateSchema,
    'sheet-5': ArtifactStateSchema,
    'sheet-6': ArtifactStateSchema,
    'sheet-7': ArtifactStateSchema,
  }),
  activeArtifactId: z.enum(ARTIFACT_IDS),
  scenarioId: z.enum(SCENARIO_IDS),
  showGoalSeekCard: z.boolean(),
  monthCash: z.record(z.enum(MONTH_CASH_KEYS), z.number().nonnegative().nullable()).optional(),
  ownerThresholdIds: z.array(z.string()).optional(),
  ownerProfileFields: z.array(z.enum(OWNER_PROFILE_FIELDS)).optional(),
  plan2Owner: Plan2SavedSchema.optional(),
});

export function makeDefaultArtifactsMap(): Record<ArtifactId, ArtifactState> {
  return {
    today: { status: 'pending' },
    growth: { status: 'pending' },
    leaks: { status: 'pending' },
    'data-chat': { status: 'pending' },
    'sheet-1': { status: 'pending' },
    'sheet-2': { status: 'pending' },
    'sheet-3': { status: 'pending' },
    'sheet-4': { status: 'pending' },
    'sheet-5': { status: 'pending' },
    'sheet-6': { status: 'pending' },
    'sheet-7': { status: 'pending' },
  };
}

export function makeEmptyFacts(
  wcLabel = 'Công nợ khách chưa thu',
  unitName = 'triệu đơn vị',
): Record<FactKey, FactEntry> {
  return {
    name: { label: 'Tên doanh nghiệp', value: null, unit: '', source: '' },
    revenue: { label: 'Doanh thu năm trước', value: null, unit: 'tỷ', source: '' },
    grossMargin: { label: 'Tỷ lệ lãi sau trừ giá vốn', value: null, unit: '%', source: '' },
    fixedCost: { label: 'Chi phí cố định mỗi tháng', value: null, unit: 'tỷ/tháng', source: '' },
    cash: { label: 'Tiền mặt hiện có trong két', value: null, unit: 'tỷ', source: '' },
    wc: { label: wcLabel, value: null, unit: 'tỷ', source: '' },
    staff: { label: 'Tổng nhân sự hiện tại', value: null, unit: 'người', source: '' },
    volume: { label: 'Sản lượng năm trước', value: null, unit: unitName, source: '' },
  };
}

export function getMissingFactKeys(facts: Record<FactKey, FactEntry>): FactKey[] {
  return QUESTION_ORDER.filter((k) => facts[k].value === null || facts[k].value === '');
}

export function countUnderstoodFacts(facts: Record<FactKey, FactEntry>): number {
  return QUESTION_ORDER.length - getMissingFactKeys(facts).length;
}

export function countConfirmedArtifacts(artifacts: Record<ArtifactId, ArtifactState>): number {
  return ARTIFACT_CATALOG.filter((m) => artifacts[m.id].status === 'confirmed').length;
}

export function getNextPendingArtifactId(
  artifacts: Record<ArtifactId, ArtifactState>,
  afterId?: ArtifactId,
): ArtifactId | null {
  const startIdx = afterId ? ARTIFACT_CATALOG.findIndex((m) => m.id === afterId) + 1 : 0;
  for (let i = startIdx; i < ARTIFACT_CATALOG.length; i++) {
    const cand = ARTIFACT_CATALOG[i];
    if (artifacts[cand.id].status !== 'confirmed') {
      return cand.id;
    }
  }
  for (let i = 0; i < startIdx; i++) {
    const cand = ARTIFACT_CATALOG[i];
    if (artifacts[cand.id].status !== 'confirmed') {
      return cand.id;
    }
  }
  return null;
}

export {
  ZERO_COMPANY_DRAFT_ID,
  isZeroCompanyDraftId,
  sanitizeAiAdviseRequest,
  sanitizeCompanyPii,
  sanitizeIntakeV2Session,
  stripPersonalInfo,
};

export function parseVietnameseNumber(raw: string): number | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) {
    return null;
  }
  if (/(chưa tổng kết|chưa rõ|không rõ|không biết|chưa biết|chưa có|không nhớ)/i.test(s)) {
    return null;
  }
  if (!/\d/.test(s)) {
    return null;
  }
  const numMatch = /(-?\d+(?:[.,]\d+)*)/.exec(s.replace(/\s+/g, ''));
  if (!numMatch) {
    return null;
  }
  let token = numMatch[1];
  const dotCount = (token.match(/\./g) || []).length;
  if (dotCount > 1) {
    token = token.replace(/\./g, '').replace(',', '.');
  } else if (dotCount === 1 && !token.includes(',') && /^[1-9]\d{0,2}\.\d{3}$/.test(token)) {
    token = token.replace('.', '');
  } else if (token.includes(',')) {
    token = token.replace(/\./g, '').replace(',', '.');
  }
  const val = Number(token);
  if (!Number.isFinite(val) || val < 0) {
    return null;
  }
  return val;
}

export function looksLikeUrl(text: string): boolean {
  const t = text.trim();
  if (/^https?:\/\//i.test(t)) {
    return true;
  }
  if (
    !/\s/.test(t) &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(t) &&
    !/\.(xlsx|xls|csv|tsv|txt|pdf)$/i.test(t)
  ) {
    return true;
  }
  return false;
}

export function extractUrlHostname(text: string): string | null {
  const t = text.trim();
  try {
    const withProto = /^https?:\/\//i.test(t) ? t : `https://${t}`;
    const parsed = new URL(withProto);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

const BARE_DOMAIN_TLDS = String.raw`com\.vn|net\.vn|org\.vn|edu\.vn|gov\.vn|online|store|shop|info|site|tech|asia|com|net|org|edu|biz|app|xyz|vn|io|co|me`;
const URL_IN_TEXT = new RegExp(
  String.raw`(https?:\/\/[^\s,;"'<>]+)|(?<![\w@./-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:${BARE_DOMAIN_TLDS})(?:\/[^\s,;"'<>]*)?)(?![\w@-])`,
  'i',
);

/**
 * Một ô nhập có thể chứa cả link lẫn lời kể ("gaithanh.com, công ty tôi bán tiêu, 12 người").
 * Tách địa chỉ website (kể cả domain trần) khỏi phần lời kể để đọc website riêng và dùng lời kể làm thông tin.
 */
export function splitIntakeInput(raw: string): { url: string | null; story: string } {
  const text = String(raw ?? '').trim();
  const m = URL_IN_TEXT.exec(text);
  if (!m) {
    return { url: null, story: text };
  }
  const url = (m[1] ?? m[2] ?? '').replace(/[.,;:!?)\]]+$/, '');
  if (!url || /\.(xlsx|xls|csv|tsv|txt|pdf)$/i.test(url)) {
    return { url: null, story: text };
  }
  const rest = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`
    .replace(/\s+/g, ' ')
    .trim();
  const story = rest.replace(/^[\s,;:.\-\u2013\u2014]+/, '').replace(/[\s,;:\-\u2013\u2014]+$/, '');
  return { url, story };
}

const roundSmall = (n: number): number => Math.round(n * 1e6) / 1e6;

const MONEY_UNIT_TO_BILLIONS: Array<[RegExp, number]> = [
  [/^(tỷ|tỉ|ty|ti|b)$/i, 1],
  [/^(triệu|trieu|tr|m)$/i, 1 / 1e3],
  [/^(nghìn|nghin|ngàn|ngan|k)$/i, 1 / 1e6],
];

/** Số tiền gõ tay: "80 triệu", "80tr", "1,2 tỷ", "80 triệu/tháng". Số trần đọc theo tỷ đồng; số lớn từ một triệu đồng trở lên đọc là đồng. */
export function parseMoneyBillions(raw: string): number | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s || /(chưa tổng kết|chưa rõ|không rõ|không biết|chưa biết|chưa có|không nhớ)/.test(s)) {
    return null;
  }
  const m =
    /(\d+(?:[.,]\d+)*)\s*(tỷ|tỉ|ty|ti|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k|m|b)?(?![a-zà-ỹ])/i.exec(
      s,
    );
  if (!m) {
    return null;
  }
  const n = parseVietnameseNumber(m[1]);
  if (n === null) {
    return null;
  }
  const word = m[2];
  if (word) {
    const hit = MONEY_UNIT_TO_BILLIONS.find(([re]) => re.test(word));
    return hit ? roundSmall(n * hit[1]) : n;
  }
  return n >= 1e6 ? roundSmall(n / 1e9) : n;
}

/** Đọc câu trả lời gõ tay theo từng mục: tiền nhận triệu/tỷ, sản lượng nhận kg/tấn/nghìn theo đơn vị của ngành. */
export function parseFactAnswer(
  key: FactKey,
  raw: string,
  profile?: Pick<IntakeCompanyProfile, 'unitName'>,
): number | null {
  switch (key) {
    case 'name':
      return null;
    case 'revenue':
    case 'cash':
    case 'wc':
      return parseMoneyBillions(raw);
    case 'fixedCost': {
      const v = parseMoneyBillions(raw);
      // "80" cho chi phí tháng chỉ có nghĩa là 80 triệu: không công ty nhỏ nào chi 80 tỷ mỗi tháng.
      const bare = !/(tỷ|tỉ|ty|ti|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k|m|b|đ|vnd)/i.test(raw);
      return v !== null && bare && v >= 20 && v < 1e3 ? roundSmall(v / 1e3) : v;
    }
    case 'grossMargin': {
      const v = parseVietnameseNumber(String(raw).replace(/%/g, ''));
      return v !== null && v <= 100 ? v : null;
    }
    case 'staff': {
      const v = parseVietnameseNumber(raw);
      return v === null ? null : Math.round(v);
    }
    case 'volume': {
      const m =
        /(\d+(?:[.,]\d+)*)\s*(kg|ký|kí|cân|tấn|tan|nghìn|ngàn|k|triệu|tr|tỷ)?(?![a-zà-ỹ])/i.exec(
          String(raw ?? '').toLowerCase(),
        );
      const n = m ? parseVietnameseNumber(m[1]) : null;
      if (n === null) {
        return null;
      }
      const unit = (profile?.unitName ?? '').toLowerCase();
      const word = (m?.[2] ?? '').toLowerCase();
      if (/^(kg|ký|kí|cân)$/.test(word)) {
        return unit.includes('tấn') ? roundSmall(n / 1000) : n;
      }
      if (/^(tấn|tan)$/.test(word)) {
        return unit === 'kg' ? n * 1000 : n;
      }
      if (/^(nghìn|ngàn|k)$/.test(word)) {
        return unit.startsWith('nghìn')
          ? n
          : unit.startsWith('triệu')
            ? roundSmall(n / 1000)
            : n * 1000;
      }
      if (/^(triệu|tr)$/.test(word)) {
        return unit.startsWith('triệu') ? n : unit.startsWith('nghìn') ? n * 1000 : n * 1e6;
      }
      return n;
    }
  }
}

const RANGE_SEP = String.raw`(?:-|~|đến|tới|den|toi)`;
const RANGE_UNIT = String.raw`(?:tỷ|tỉ|ty|ti|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k|m|b|người|nguoi|kg|ký|tấn|tan|%)`;
const RANGE_RE = new RegExp(
  String.raw`(?:từ\s+)?(\d+(?:[.,]\d+)*)\s*(${RANGE_UNIT})?\s*${RANGE_SEP}\s*(\d+(?:[.,]\d+)*)\s*(${RANGE_UNIT})?(?![a-zà-ỹ])`,
  'i',
);

/**
 * Câu trả lời dạng khoảng: "8-12 tỷ", "8 đến 12 tỷ", "từ 800 triệu tới 1,2 tỷ". Trả hai đầu cùng đơn vị với
 * câu trả lời một số của mục đó; null nếu câu trả lời không phải khoảng. Chỉ nhận đầu thấp không vượt đầu cao.
 */
export function parseFactRange(
  key: FactKey,
  raw: string,
  profile?: Pick<IntakeCompanyProfile, 'unitName'>,
): { low: number; high: number } | null {
  if (key === 'name' || key === 'grossMargin') {
    return null;
  }
  const m = RANGE_RE.exec(String(raw ?? ''));
  if (!m) {
    return null;
  }
  const [, a, unitA, b, unitB] = m;
  const unit = unitB ?? unitA ?? '';
  const lo = parseFactAnswer(key, `${a} ${unitA ?? unit}`.trim(), profile);
  const hi = parseFactAnswer(key, `${b} ${unit}`.trim(), profile);
  if (lo === null || hi === null || lo > hi) {
    return null;
  }
  return { low: lo, high: hi };
}

/** Ghi một khoảng vào mục số liệu: `value` là điểm giữa, `range` giữ nguyên hai đầu để hiển thị. */
export function withFactRange(
  entry: FactEntry,
  range: { low: number; high: number },
  source: string,
): FactEntry {
  return { ...entry, value: (range.low + range.high) / 2, range, source };
}

/** Một mục số liệu viết ra cho người đọc: khoảng thì hiện khoảng, không bao giờ thu thành một số. */
export function describeFact(entry: FactEntry): string {
  if (entry.value === null || entry.value === '') {
    return 'chưa có';
  }
  const unit = entry.unit ? ` ${entry.unit}` : '';
  if (entry.range && entry.range.high > entry.range.low) {
    return `${fmtNumber(entry.range.low, 1).replace(/,0$/, '')}-${fmtNumber(entry.range.high, 1).replace(/,0$/, '')}${unit}`;
  }
  return typeof entry.value === 'number'
    ? `${fmtNumber(entry.value, Number.isInteger(entry.value) ? 0 : 1)}${unit}`
    : String(entry.value);
}

export function detectCsvSeparator(headerLine: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { '\t': 0, ';': 0, ',': 0 };
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i++;
        continue;
      }
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === '\t' || ch === ';' || ch === ',')) {
      counts[ch]++;
    }
  }
  if (counts['\t'] > 0) {
    return '\t';
  }
  if (counts[';'] > counts[',']) {
    return ';';
  }
  return ',';
}

export function splitCsvRow(line: string, sep: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export const DEMO_WEBSITE_PROFILES: Record<
  string,
  {
    profile: IntakeCompanyProfile;
    initialFacts: Partial<Record<FactKey, { value: number | string; source: string }>>;
  }
> = {
  'baobiphuan.vn': {
    profile: {
      archetype: 'manufacturing_b2b',
      sourceInput: 'baobiphuan.vn',
      isSimulatedWebsite: true,
      unreachableUrl: false,
      name: 'Bao Bì Phú An',
      industry: 'Sản xuất thùng carton và bao bì giấy cho nhà máy',
      products: 'Thùng giấy 3 lớp, 5 lớp, hộp in màu và thùng chống ẩm kho lạnh',
      channels: 'Bán trực tiếp theo hợp đồng cho nhà máy và qua 25 đại lý khu vực',
      customers: 'Nhà máy thực phẩm, thủy sản đông lạnh, dược phẩm và xưởng xuất khẩu',
      location: 'Bình Dương và khu vực lân cận TP.HCM',
      unitName: 'triệu thùng',
      wcLabel: 'Công nợ khách chưa thu',
    },
    initialFacts: {
      name: { value: 'Bao Bì Phú An', source: 'Mô phỏng từ website' },
      staff: { value: 214, source: 'Mô phỏng từ website' },
      volume: { value: 18.4, source: 'Mô phỏng từ website' },
    },
  },
  'anhngusaomai.edu.vn': {
    profile: {
      archetype: 'service_education',
      sourceInput: 'anhngusaomai.edu.vn',
      isSimulatedWebsite: true,
      unreachableUrl: false,
      name: 'Anh ngữ Sao Mai',
      industry: 'Trung tâm đào tạo tiếng Anh thiếu nhi và luyện thi',
      products: 'Khóa học theo kỳ 3 tháng, 6 tháng và lớp luyện thi đầu ra',
      channels: 'Tư vấn tuyển sinh trực tiếp tại 4 cơ sở và qua trang thông tin học vụ',
      customers: 'Phụ huynh học sinh phổ thông và người đi làm cần chứng chỉ',
      location: 'Quận Cầu Giấy và Đống Đa, Hà Nội',
      unitName: 'nghìn suất học',
      wcLabel: 'Học phí thu trước chưa học hết',
    },
    initialFacts: {
      name: { value: 'Anh ngữ Sao Mai', source: 'Mô phỏng từ website' },
      staff: { value: 64, source: 'Mô phỏng từ website' },
      volume: { value: 4.2, source: 'Mô phỏng từ website' },
    },
  },
  'minhtamretail.vn': {
    profile: {
      archetype: 'trade_retail',
      sourceInput: 'minhtamretail.vn',
      isSimulatedWebsite: true,
      unreachableUrl: false,
      name: 'Chuỗi cửa hàng Minh Tâm',
      industry: 'Bán lẻ hàng tiêu dùng và đồ gia dụng thiết yếu',
      products: 'Đồ dùng gia đình, thực phẩm khô và nhóm hàng nhãn riêng',
      channels: 'Bán tại 12 cửa hàng mặt phố kết hợp gian hàng trực tuyến',
      customers: 'Hộ gia đình mua sắm hằng tuần quanh khu dân cư',
      location: 'TP.HCM và Đồng Nai',
      unitName: 'nghìn đơn hàng',
      wcLabel: 'Giá trị hàng tồn kho hiện tại',
    },
    initialFacts: {
      name: { value: 'Chuỗi cửa hàng Minh Tâm', source: 'Mô phỏng từ website' },
      staff: { value: 95, source: 'Mô phỏng từ website' },
      volume: { value: 310, source: 'Mô phỏng từ website' },
    },
  },
};

/** Nhãn nguồn cho mọi con số do hệ thống ước theo ngành: giao diện nhận ra nhãn này để ghi "chưa biết, tạm ước". */
export const INDUSTRY_ESTIMATE_SOURCE = 'Ước theo ngành';

export const UNKNOWN_INDUSTRY = 'Hoạt động kinh doanh theo mô tả của anh/chị';

const PLACEHOLDER_NAMES = new Set([
  DEFAULT_COMPANY_NAME.toLowerCase(),
  'doanh nghiệp từ tệp báo cáo',
]);

const PLACEHOLDER_INDUSTRIES = new Set([
  UNKNOWN_INDUSTRY.toLowerCase(),
  'đọc từ tệp báo cáo anh/chị đính kèm',
  'hoạt động kinh doanh của doanh nghiệp',
]);

const PLACEHOLDER_LOCATIONS = new Set([
  'chưa rõ khu vực (bấm sửa lại để bổ sung)',
  'theo hồ sơ doanh nghiệp',
  'chưa rõ',
  'chưa có',
]);

const PLACEHOLDER_PRODUCTS = new Set([
  'theo mô tả ban đầu của anh/chị',
  'theo danh mục trong tệp đính kèm',
  'sản phẩm và dịch vụ chính',
  'chưa rõ',
  'chưa có',
]);

export function isMissingIntakeName(name?: string | null): boolean {
  const t = (name ?? '').trim().toLowerCase();
  return !t || PLACEHOLDER_NAMES.has(t);
}

export function isMissingIntakeIndustry(industry?: string | null): boolean {
  const t = (industry ?? '').trim().toLowerCase();
  return !t || PLACEHOLDER_INDUSTRIES.has(t);
}

export function isMissingIntakeLocation(location?: string | null): boolean {
  const t = (location ?? '').trim().toLowerCase();
  return !t || PLACEHOLDER_LOCATIONS.has(t);
}

export function isMissingIntakeProducts(products?: string | null): boolean {
  const t = (products ?? '').trim().toLowerCase();
  return !t || PLACEHOLDER_PRODUCTS.has(t);
}

/** Kênh bán và nhóm khách hệ thống tự đoán theo loại hình khi chưa nhận ra ngành. */
const GUESSED_PROFILE_TEXT = new Set([
  'Bán trực tiếp tại điểm bán của anh/chị',
  'Tuyển sinh và phục vụ trực tiếp tại cơ sở',
  'Bán trực tiếp theo đơn hàng cho khách',
  'Khách mua lẻ trực tiếp tại khu vực',
  'Học viên và khách hàng cá nhân tại địa phương',
  'Khách hàng đặt đơn thường xuyên',
]);

/**
 * Nhận ngành từ lời kể hoặc mô tả: loại hình mô hình, đơn vị sản lượng và tên ngành ngắn.
 * Không thấy từ khóa nào thì về sản xuất với đơn vị chung "đơn vị", không mượn đơn vị của bản mẫu.
 */
export function detectIndustryFromText(rawLower: string): {
  archetype: ArchetypeId;
  unitName: string;
  wcLabel: string;
  matched: boolean;
  /** Tên ngành ngắn cho ô "Ngành nghề"; chỉ có khi nhận ra ngành. */
  industry?: string;
} {
  const sector = detectSector(rawLower);
  if (sector) {
    return {
      archetype: sector.archetype,
      unitName: sector.unitName,
      wcLabel: sector.wcLabel,
      matched: true,
      industry: sector.industry,
    };
  }
  return {
    archetype: 'manufacturing_b2b',
    unitName: 'đơn vị',
    wcLabel: 'Công nợ khách chưa thu',
    matched: false,
  };
}

export function inferIntakeFromFreeText(cleanedRaw: string): {
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
} {
  const cleaned = spokenToDigits(cleanedRaw)
    .replace(/\[đã lược[^\]]*\]/g, '')
    .replace(/\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const lower = cleaned.toLowerCase();
  const detected = detectIndustryFromText(lower);
  const { archetype, unitName, wcLabel } = detected;
  const sector = detected.matched
    ? sectorForProfile({ archetype, industry: detected.industry })
    : null;

  const facts = makeEmptyFacts(wcLabel, unitName);

  let location = 'Chưa rõ khu vực (bấm Sửa lại để bổ sung)';
  const locMatch =
    /(?<![\p{L}])(?:ở|tại|khu vực)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s]{2,28}?)(?=[,.;]|(?:\s+(?:có|với|gồm|khoảng|doanh thu|nhân viên|nhân sự|bán|chuyên))|$)/iu.exec(
      cleaned,
    );
  if (locMatch && locMatch[1].trim() && !isSiteCount(locMatch[1])) {
    location = capFirst(locMatch[1].trim());
  }

  const industry = detected.industry ?? UNKNOWN_INDUSTRY;
  let products = 'Theo mô tả ban đầu của anh/chị';
  let compName = '';

  const namedCompany = extractCompanyName(cleaned) ?? describeBusinessName(cleaned);
  if (namedCompany) {
    compName = namedCompany;
  }
  const prodMatch = /\b(?:bán|sản xuất|gia công|kinh doanh|dạy|cung cấp)\s+([^\n,.;]{2,45})/i.exec(
    cleaned,
  );
  if (prodMatch) {
    products = capFirst(prodMatch[1].replace(/\s+(?:ở|tại)\s+.*$/i, '').trim());
  }

  if (compName) {
    facts.name = { label: 'Tên doanh nghiệp', value: compName, unit: '', source: 'Từ lời kể' };
  }

  const staffMatch =
    /(\d+(?:[.,]\d+)?)\s*(?:nhân viên|nhân sự|người|công nhân|giáo viên|thợ|đầu bếp|kỹ sư|tư vấn viên)(?![\p{L}])/iu.exec(
      cleaned,
    );
  if (staffMatch) {
    const n = parseVietnameseNumber(staffMatch[1]);
    if (n !== null) {
      facts.staff = {
        label: 'Tổng nhân sự hiện tại',
        value: Math.round(n),
        unit: 'người',
        source: 'Từ lời kể',
      };
    }
  }

  const putMoney = (key: 'revenue' | 'cash' | 'wc', value: number, source = 'Từ lời kể'): void => {
    facts[key] = { ...facts[key], value, source };
  };
  const rangeRev =
    /doanh thu[^;\n]*?(\d+(?:[.,]\d+)?)\s*(?:-|\u2013|\u2014|đến|tới)\s*(\d+(?:[.,]\d+)?)\s*(tỷ|tỉ|triệu|tr)(?![\p{L}])/iu.exec(
      cleaned,
    );
  if (rangeRev) {
    const lo = parseMoneyBillions(`${rangeRev[1]} ${rangeRev[3]}`);
    const hi = parseMoneyBillions(`${rangeRev[2]} ${rangeRev[3]}`);
    if (lo !== null && hi !== null && hi >= lo) {
      putMoney(
        'revenue',
        roundSmall((lo + hi) / 2),
        `Từ lời kể (anh/chị nói khoảng ${rangeRev[1]} đến ${rangeRev[2]} ${rangeRev[3]}, lấy điểm giữa)`,
      );
    }
  }
  const moneyAfter = (keyword: string): number | null => {
    const m = new RegExp(
      String.raw`${keyword}[^,;\n]*?(\d+(?:[.,]\d+)?\s*(?:tỷ|tỉ|triệu|tr)(?![\p{L}]))`,
      'iu',
    ).exec(cleaned);
    return m ? parseMoneyBillions(m[1]) : null;
  };
  // "mỗi tháng bán khoảng 300 triệu" hay "doanh thu 2 tỷ một tháng": số theo tháng nhân 12 thành doanh thu năm.
  const money = String.raw`(\d+(?:[.,]\d+)?\s*(?:tỷ|tỉ|triệu|tr)(?![\p{L}]))`;
  const perMonth = String.raw`(?:mỗi|một|hàng|1|/)\s*tháng`;
  const monthlyM =
    new RegExp(
      String.raw`${perMonth}[^,;\n]*?(?:bán|thu|doanh số|doanh thu)[^,;\n]*?${money}`,
      'iu',
    ).exec(cleaned) ??
    new RegExp(
      String.raw`(?:bán|doanh số|doanh thu|thu về)[^,;\n]*?${money}[^,;\n]*?${perMonth}`,
      'iu',
    ).exec(cleaned);
  if (facts.revenue.value === null && monthlyM) {
    const monthly = parseMoneyBillions(monthlyM[1]);
    if (monthly !== null) {
      putMoney(
        'revenue',
        Math.round(monthly * 12 * 1000) / 1000,
        `Từ lời kể (anh/chị nói khoảng ${monthlyM[1].trim()} mỗi tháng, nhân 12 tháng thành doanh thu năm)`,
      );
    }
  }
  if (facts.revenue.value === null) {
    const r = moneyAfter('doanh thu');
    if (r !== null) {
      putMoney('revenue', r);
    }
  }
  const cashV = moneyAfter('(?:tiền mặt|tiền trong két|tiền trong tài khoản)');
  if (cashV !== null) {
    putMoney('cash', cashV);
  }
  const wcV = moneyAfter('(?:công nợ|phải thu|hàng tồn|tồn kho)');
  if (wcV !== null) {
    putMoney('wc', wcV);
  }
  const fixedM =
    /(?:chi phí cố định|chi cố định|chi phí vận hành|mặt bằng|chi phí|cố định)[^,;\n]*?(\d+(?:[.,]\d+)?\s*(?:tỷ|tỉ|triệu|tr))(?![\p{L}])\s*(?:\/|một|mỗi|trên)?\s*tháng/iu.exec(
      cleaned,
    );
  if (fixedM) {
    const f = parseMoneyBillions(fixedM[1]);
    if (f !== null) {
      facts.fixedCost = { ...facts.fixedCost, value: f, source: 'Từ lời kể' };
    }
  }
  const marginM = /(?:lãi gộp|biên lợi nhuận gộp|biên lãi|lãi)[^,;\n]*?(\d+(?:[.,]\d+)?)\s*%/i.exec(
    cleaned,
  );
  if (marginM) {
    const g = parseVietnameseNumber(marginM[1]);
    if (g !== null && g <= 100) {
      facts.grossMargin = { ...facts.grossMargin, value: g, source: 'Từ lời kể' };
    }
  }

  const baseChannels = sector
    ? sector.channels
    : archetype === 'trade_retail'
      ? 'Bán trực tiếp tại điểm bán của anh/chị'
      : archetype === 'service_education'
        ? 'Tuyển sinh và phục vụ trực tiếp tại cơ sở'
        : 'Bán trực tiếp theo đơn hàng cho khách';
  const sites = readSiteCounts(cleaned);
  const channels = sites ? withSites(baseChannels, sites) : baseChannels;

  const customers = sector
    ? sector.customers
    : archetype === 'trade_retail'
      ? 'Khách mua lẻ trực tiếp tại khu vực'
      : archetype === 'service_education'
        ? 'Học viên và khách hàng cá nhân tại địa phương'
        : 'Khách hàng đặt đơn thường xuyên';

  return {
    profile: {
      archetype,
      sourceInput: cleanedRaw,
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: compName || DEFAULT_COMPANY_NAME,
      industry,
      products,
      channels,
      customers,
      location,
      unitName,
      wcLabel,
    },
    facts,
  };
}

const GENERIC_TITLE_SEGMENT =
  /^(?:trang\s*chủ|trang\s*chu|home(?:\s*page)?|welcome|chào\s*mừng|index|official\s*site|website\s*chính\s*thức|(?:this\s+)?(?:page|site|website)\s+(?:is\s+)?(?:currently\s+)?(?:unavailable|not\s+found|under\s+construction|suspended)|(?:error\s+)?(?:403|404|500|502|503)(?:\s+[a-z ]+)?|(?:403\s+)?forbidden|access\s+denied|just\s+a\s+moment\.*|attention\s+required.*|coming\s+soon|account\s+(?:suspended|disabled)|domain\s+(?:for\s+sale|expired|parked)|index\s+of(?:\s*\/)?|default\s+web\s+site\s+page|welcome\s+to\s+(?:nginx|iis|apache)[a-z!. ]*|(?:trang|website)\s+(?:không\s+tồn\s+tại|đang\s+bảo\s+trì|không\s+tìm\s+thấy))$/i;
const NAV_NOISE =
  /(?<![\p{L}])(?:skip to (?:main )?content|chuyển đến nội dung|bỏ qua nội dung|search for:?|tìm kiếm|menu|đăng nhập|đăng ký)(?![\p{L}])/giu;

function cleanHtmlText(value: string): string {
  return value
    .split(FILE_WITHHELD)
    .join('')
    .replace(/\[đã lược[^\]]*\]/g, '')
    .replace(/\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripNavNoise(text: string): string {
  return text.replace(NAV_NOISE, ' ').replace(/\s+/g, ' ').trim();
}

/** "Trang chủ - TVP Food - Công ty sản xuất nhân bánh mì" → thương hiệu "TVP Food", phần còn lại là lời mô tả. */
function splitSiteTitle(title: string): { brand: string; rest: string } {
  const parts = title
    .split(/\s+[|\-\u2013\u2014•·]\s+|\s*[|•·]\s*|\s+[-\u2013\u2014]$/)
    .map((x) => x.replace(/[-\u2013\u2014|\s]+$/g, '').trim())
    .filter((x) => x && !GENERIC_TITLE_SEGMENT.test(x));
  return { brand: parts[0] ?? '', rest: parts.slice(1).join(', ') };
}

function jsonLdNodes(raw: unknown, out: Array<Record<string, unknown>>): void {
  if (Array.isArray(raw)) {
    raw.forEach((x) => jsonLdNodes(x, out));
  } else if (raw && typeof raw === 'object') {
    out.push(raw as Record<string, unknown>);
    jsonLdNodes((raw as Record<string, unknown>)['@graph'], out);
  }
}

function readJsonLdOrganization(html: string): { name?: string; description?: string } {
  const blocks = html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
  for (const block of blocks) {
    const nodes: Array<Record<string, unknown>> = [];
    try {
      jsonLdNodes(JSON.parse(block[1].trim()), nodes);
    } catch {
      continue;
    }
    const orgNode = nodes.find((n) => {
      const type = ([] as unknown[]).concat(n['@type'] ?? []).join(' ');
      return (
        /Organization|Corporation|LocalBusiness|Store|Restaurant|School|Company/i.test(type) &&
        typeof n.name === 'string'
      );
    });
    if (orgNode) {
      return {
        name: orgNode.name as string,
        description: typeof orgNode.description === 'string' ? orgNode.description : undefined,
      };
    }
  }
  return {};
}

/** Sản phẩm chỉ lấy từ câu giới thiệu "sản xuất và cung cấp X", dừng ở dấu câu; không lấy từ menu hay đuôi tiêu đề. */
function productsFromPitch(pitch: string): string {
  const m =
    /(?:sản xuất|cung cấp|kinh doanh|bán|phân phối|chuyên)(?:\s+và\s+(?:cung cấp|phân phối|kinh doanh|bán))?\s+([^\n,.;:|]{2,45})/i.exec(
      stripNavNoise(pitch),
    );
  return m ? capFirst(m[1].replace(/\s+(?:ở|tại|cho|với)\s+.*$/i, '').trim()) : '';
}

/**
 * Rút trích thông tin doanh nghiệp công khai từ HTML trang web sau khi đã lọc đủ 4 nhóm dữ liệu cá nhân.
 * Tuyệt đối không tự gán số liệu tài chính không có nguồn công khai.
 */
export function inferIntakeFromWebsiteHtml(
  rawUrl: string,
  rawHtml: string,
): {
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
  strippedCategories: string[];
} {
  const withoutScripts = String(rawHtml || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');

  const titleMatch = /<title[^>]*>([^<]{1,160})<\/title>/i.exec(withoutScripts);
  const metaDescMatch =
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,320})["']/i.exec(withoutScripts) ??
    /<meta[^>]+content=["']([^"']{1,320})["'][^>]+name=["']description["']/i.exec(withoutScripts);
  const h1Match = /<h1[^>]*>([\s\S]{1,160}?)<\/h1>/i.exec(withoutScripts);
  const siteNameMatch =
    /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{1,160})["']/i.exec(rawHtml) ??
    /<meta[^>]+content=["']([^"']{1,160})["'][^>]+property=["']og:site_name["']/i.exec(rawHtml);
  const org = readJsonLdOrganization(String(rawHtml || ''));

  const plainBody = withoutScripts
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1500);

  const strippedCategories: string[] = [];

  const host = extractUrlHostname(rawUrl) ?? rawUrl.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  // Tên: JSON-LD Organization, rồi og:site_name, rồi tiêu đề trang đã bỏ các đoạn chung chung (Trang chủ, Home...).
  const nameSources = [
    org.name,
    siteNameMatch?.[1],
    titleMatch?.[1],
    h1Match?.[1]?.replace(/<[^>]+>/g, ''),
  ].map((v) => splitSiteTitle(cleanHtmlText(v ?? '')));
  const picked = nameSources.find((p) => p.brand.length >= 2);
  const finalName = picked ? picked.brand.slice(0, 80) : host;
  const descriptor = picked?.rest ?? '';

  const rawDesc = cleanHtmlText(metaDescMatch?.[1] ?? org.description ?? '');
  // Phần mô tả dùng để đoán ngành: câu giới thiệu của chính trang, không lấy thanh menu ("Skip to content...").
  const pitch = [
    descriptor,
    rawDesc,
    descriptor || rawDesc ? '' : stripNavNoise(plainBody).slice(0, 400),
  ]
    .filter(Boolean)
    .join('. ');
  const inferred = inferIntakeFromFreeText(
    `${finalName === host ? '' : finalName}. ${pitch}`.trim() || host,
  );
  const products = productsFromPitch(`${descriptor}. ${rawDesc}`);

  const facts = makeEmptyFacts(inferred.profile.wcLabel, inferred.profile.unitName);
  facts.name = {
    label: 'Tên doanh nghiệp',
    value: finalName,
    unit: '',
    source: 'Từ website công khai',
  };

  return {
    profile: {
      ...inferred.profile,
      sourceInput: rawUrl.trim(),
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: finalName,
      products,
      industry:
        inferred.profile.industry === UNKNOWN_INDUSTRY && (descriptor || rawDesc)
          ? (descriptor || rawDesc).slice(0, 140)
          : inferred.profile.industry,
    },
    facts,
    strippedCategories,
  };
}

const GENERIC_STORY_FACTS: FactKey[] = [
  'revenue',
  'grossMargin',
  'fixedCost',
  'cash',
  'wc',
  'staff',
];

/**
 * Phần lời kể đi kèm link ("gaithanh.com, công ty tôi bán tiêu, 12 người") trở thành thông tin có sẵn:
 * số người, doanh thu, ngành... được điền vào, mục nào anh/chị đã nói thì không hỏi lại.
 * Số đã nói được giữ đúng như vậy, không làm tròn sang khoảng.
 */
export function mergeStoryIntoIntake(
  base: { profile: IntakeCompanyProfile; facts: Record<FactKey, FactEntry> },
  story: string,
): { profile: IntakeCompanyProfile; facts: Record<FactKey, FactEntry> } {
  const text = story.trim();
  if (!text) {
    return base;
  }
  const told = inferIntakeFromFreeText(text);
  const industry = detectIndustryFromText(text.toLowerCase());
  const useToldIndustry = industry.matched && !base.profile.isSimulatedWebsite;
  const archetype = useToldIndustry ? industry.archetype : base.profile.archetype;
  const unitName = useToldIndustry ? industry.unitName : base.profile.unitName;
  const wcLabel = useToldIndustry ? industry.wcLabel : base.profile.wcLabel;

  const facts = makeEmptyFacts(wcLabel, unitName);
  (Object.keys(facts) as FactKey[]).forEach((k) => {
    facts[k] = { ...facts[k], ...(base.facts[k].value !== null ? base.facts[k] : {}) };
    if (k === 'wc') {
      facts.wc.label = wcLabel;
    }
    if (k === 'volume') {
      facts.volume.unit = unitName;
    }
  });
  const overridable = (k: FactKey): boolean =>
    base.facts[k].value === null ||
    base.facts[k].value === '' ||
    /Mô phỏng/i.test(base.facts[k].source);
  GENERIC_STORY_FACTS.forEach((k) => {
    if (told.facts[k].value !== null && overridable(k)) {
      facts[k] = { ...facts[k], value: told.facts[k].value, source: told.facts[k].source };
    }
  });
  // Tên riêng trong lời kể thắng tên đọc từ tên miền.
  const domainNamed =
    base.facts.name.source === 'Từ địa chỉ web' &&
    told.facts.name.value !== null &&
    (extractCompanyName(text) ?? describeBusinessName(text)) !== null;
  if (facts.name.value === null || facts.name.value === '' || domainNamed) {
    facts.name = { ...facts.name, ...told.facts.name };
  }

  const unreadable = base.profile.unreachableUrl;
  // Kênh bán, nhóm khách đoán theo loại hình được thay bằng lời của ngành anh/chị vừa kể.
  const retold = (v: string): boolean =>
    unreadable || !v || (useToldIndustry && GUESSED_PROFILE_TEXT.has(v));
  const profile: IntakeCompanyProfile = {
    ...base.profile,
    story: text,
    archetype,
    unitName,
    wcLabel,
    name: domainNamed ? told.profile.name : base.profile.name || told.profile.name,
    industry:
      useToldIndustry && industry.industry
        ? industry.industry
        : base.profile.industry || told.profile.industry,
    products: base.profile.products || told.profile.products,
    channels: retold(base.profile.channels) ? told.profile.channels : base.profile.channels,
    customers: retold(base.profile.customers) ? told.profile.customers : base.profile.customers,
    location: base.profile.location || told.profile.location,
  };
  return { profile, facts };
}

/** Tỷ đồng doanh thu trên mỗi người, theo từng loại hình: chỉ dùng để đoán quy mô khi chủ chưa nói doanh thu. */
function revenuePerHead(archetype: ArchetypeId): number {
  switch (archetype) {
    case 'manufacturing_b2b':
      return 186.4 / 214;
    case 'trade_retail':
      return 1.8;
    case 'service_education':
      return 0.7;
    case 'saas':
      return 1.2;
    default:
      return 1.3;
  }
}

/**
 * Doanh thu năm (tỷ đồng) đã biết hoặc suy ra được; null nếu chưa có gì để xoay quanh.
 * Doanh thu công bố trong hồ sơ hoặc website thắng số suy từ số người, và công ty niêm yết hoặc tập đoàn
 * không bao giờ bị suy doanh thu từ số người theo mức của tiệm nhỏ.
 */
export function getKnownScaleBillions(
  profile: Pick<IntakeCompanyProfile, 'archetype'>,
  facts?: Record<FactKey, FactEntry>,
  hints?: IntakeScaleHints,
): number | null {
  const rev = facts?.revenue.value;
  if (typeof rev === 'number' && rev > 0) {
    return rev;
  }
  if (hints?.revenueBillions && hints.revenueBillions > 0) {
    return hints.revenueBillions;
  }
  if (hints && isLargeKind(classifyScale(hints))) {
    return null;
  }
  const staff = facts?.staff.value;
  if (typeof staff === 'number' && staff > 0) {
    return staff * revenuePerHead(profile.archetype);
  }
  if (typeof hints?.staff === 'number' && hints.staff > 0) {
    return hints.staff * revenuePerHead(profile.archetype);
  }
  const floor = hints ? staffFloorOf(hints) : 0;
  return floor > 0 ? floor * revenuePerHead(profile.archetype) : null;
}

/** Facts whose estimate is a share of annual revenue (or of the volume that revenue implies). */
const REVENUE_SCALED: readonly FactKey[] = ['fixedCost', 'cash', 'wc', 'volume'];

/**
 * True when the fact must be left empty and asked, not estimated from the industry: the page shows the company is not
 * small, and the figure the estimate would follow (staff, or the revenue that every other guess scales from) is not known.
 * Revenue stated by the owner or the page, or estimated from a stated staff figure, lets the other guesses scale from it.
 */
export function leavesForAsk(
  key: FactKey,
  facts: Record<FactKey, FactEntry>,
  hints?: IntakeScaleHints | null,
): boolean {
  if (!hints || !showsSize(hints)) {
    return false;
  }
  if (key === 'staff') {
    return true;
  }
  if (key === 'revenue') {
    return typeof facts.staff.value !== 'number';
  }
  if (!REVENUE_SCALED.includes(key)) {
    return false;
  }
  const revenue = facts.revenue.value;
  return !((typeof revenue === 'number' && revenue > 0) || (hints.revenueBillions ?? 0) > 0);
}

const RATIO_MANUFACTURING = { fixedCost: 1.65 / 186.4, cash: 29 / 186.4, wc: 27.6 / 186.4 };
const RATIO_OTHER = { fixedCost: 0.012, cash: 0.08, wc: 0.06 };

const LADDER_REVENUE = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500];
const LADDER_MONEY = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 35, 50, 100, 250, 500, 1000];
const LADDER_MONTHLY = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1.2, 2.5, 5, 10, 25];
const LADDER_STAFF = [5, 10, 20, 50, 100, 250, 500, 1000, 2500];
const LADDER_VOLUME = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 100000];

function niceRound(v: number): number {
  const digits = v >= 10 ? 1 : v >= 1 ? 2 : 3;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function vnNum(n: number): string {
  return ladderNum(n);
}

/** Ba mốc chia bốn khoảng, sao cho khoảng thứ ba chứa quy mô đã biết (mốc ngay dưới và ngay trên nó). */
function ladderAround(base: number[], scale: number): [number, number, number] {
  const ladder = extendLadder(base, scale);
  const padded = [ladder[0] / 2, ...ladder, ladder[ladder.length - 1] * 2.5];
  let idx = 0;
  padded.forEach((v, i) => {
    if (v <= scale) {
      idx = i;
    }
  });
  idx = Math.min(Math.max(idx, 1), padded.length - 2);
  return [padded[idx - 1], padded[idx], padded[idx + 1]];
}

function bandValues(
  bounds: [number, number, number],
  scale: number,
  round: (n: number) => number,
): number[] {
  const [b0, b1, b2] = bounds;
  const reps = [b0 * 0.6, Math.sqrt(b0 * b1), Math.sqrt(b1 * b2), b2 * 1.5].map(round);
  const band = scale < b0 ? 0 : scale < b1 ? 1 : scale < b2 ? 2 : 3;
  reps[band] = round(scale);
  return reps;
}

type BoundLabel = (n: number) => string;

function labelsFor(
  bounds: [number, number, number],
  fmt: BoundLabel,
  range: (lo: number, hi: number) => string,
  suffix = '',
): string[] {
  const [b0, b1, b2] = bounds;
  return [
    `Dưới ${fmt(b0)}${suffix}`,
    `${range(b0, b1)}${suffix}`,
    `${range(b1, b2)}${suffix}`,
    `Trên ${fmt(b2)}${suffix}`,
  ];
}

/** Tiền từ nửa tỷ trở lên đọc theo tỷ, dưới đó đọc theo triệu cho chủ công ty nhỏ. */
const fmtVnd: BoundLabel = (n) => (n < 0.5 ? `${vnNum(n * 1000)} triệu` : `${vnNum(n)} tỷ`);
function rangeVnd(lo: number, hi: number): string {
  if (hi < 0.5) {
    return `${vnNum(lo * 1000)} đến ${vnNum(hi * 1000)} triệu`;
  }
  if (lo >= 0.5) {
    return `${vnNum(lo)} đến ${vnNum(hi)} tỷ`;
  }
  return `${fmtVnd(lo)} đến ${fmtVnd(hi)}`;
}

function scaledChips(
  ladder: number[],
  scale: number,
  fmt: BoundLabel,
  range: (lo: number, hi: number) => string,
  round: (n: number) => number,
  suffix = '',
): IntakeQuestionChip[] {
  const bounds = ladderAround(ladder, scale);
  const labels = labelsFor(bounds, fmt, range, suffix);
  const values = bandValues(bounds, scale, round);
  return labels.map((label, i) => ({ label, value: values[i] }));
}

const GENERIC_UNITS = new Set(['', 'đơn vị', 'triệu đơn vị']);

/** Doanh thu (tỷ đồng) trên mỗi đơn vị sản lượng, chỉ để gợi ý khoảng sản lượng cho hợp ngành. */
function revenuePerUnit(unitName: string): number | null {
  const u = unitName.trim().toLowerCase();
  if (GENERIC_UNITS.has(u)) {
    return null;
  }
  if (u === 'tấn') {
    return 0.08;
  }
  if (u === 'kg') {
    return 0.00008;
  }
  if (u === 'học viên') {
    return 0.012;
  }
  if (u === 'đơn hàng') {
    return 0.0003;
  }
  if (u.startsWith('triệu thùng')) {
    return 186.4 / 18.4;
  }
  if (u.startsWith('nghìn đơn hàng')) {
    return 0.3;
  }
  if (u.startsWith('nghìn suất')) {
    return 12;
  }
  if (u === 'hợp đồng') {
    return 0.5;
  }
  if (u === 'gói thuê bao') {
    return 0.0006;
  }
  return null;
}

/** Giá ước một đơn vị sản lượng của ngành anh/chị (tỷ đồng); bản mẫu và đơn vị lạ thì null. */
function sectorRevenuePerUnit(profile: IntakeCompanyProfile): number | null {
  if (profile.isSimulatedWebsite) {
    return null;
  }
  const s = sectorForProfile(profile);
  return s.unitName === profile.unitName.trim().toLowerCase() ? s.unitPrice / 1e9 : null;
}

/** Động từ hỏi sản lượng theo đơn vị của ngành. */
const VOLUME_VERBS: Record<string, string> = {
  'lượt khách': 'phục vụ',
  chuyến: 'chạy',
  'hợp đồng': 'thực hiện',
  'sản phẩm': 'bán ra',
  'gói thuê bao': 'bán được',
};

function volumeCopy(unitName: string): {
  title: (n: string) => string;
  example: string;
  label: string;
} {
  const u = unitName.trim().toLowerCase();
  const verb = VOLUME_VERBS[u];
  if (verb) {
    return {
      title: (n) => `Năm vừa rồi ${n} ${verb} khoảng bao nhiêu ${u}?`,
      example: `ví dụ: 250 ${u}`,
      label: u,
    };
  }
  if (GENERIC_UNITS.has(u)) {
    return {
      title: (n) => `Năm vừa rồi tổng sản lượng bán ra của ${n} khoảng bao nhiêu?`,
      example:
        'ví dụ: 120 tấn, 3000 đơn hàng hoặc 250 học viên, anh/chị gõ kèm đơn vị mình hay dùng',
      label: '',
    };
  }
  if (u === 'tấn') {
    return {
      title: (n) => `Năm vừa rồi ${n} bán ra khoảng bao nhiêu tấn hàng?`,
      example: 'ví dụ: 120 tấn (hoặc 120000 kg, hệ thống tự đổi sang tấn)',
      label: 'tấn',
    };
  }
  if (u === 'học viên') {
    return {
      title: (n) => `Năm vừa rồi ${n} có khoảng bao nhiêu học viên theo học?`,
      example: 'ví dụ: 250 học viên',
      label: 'học viên',
    };
  }
  if (u === 'đơn hàng') {
    return {
      title: (n) => `Năm vừa rồi ${n} bán được khoảng bao nhiêu đơn hàng?`,
      example: 'ví dụ: 3000 đơn hàng',
      label: 'đơn hàng',
    };
  }
  return {
    title: (n) => `Năm vừa rồi tổng sản lượng bán ra của ${n} (${unitName}) khoảng bao nhiêu?`,
    example: `ví dụ: 18,4 ${unitName}`,
    label: unitName,
  };
}

export function buildUnreachableUrlIntake(rawUrl: string): {
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
} {
  const hostLabel =
    rawUrl
      .trim()
      .replace(/^https?:\/\//i, '')
      .split(/[/?#]/)[0] || rawUrl.trim();
  const facts = makeEmptyFacts('Công nợ khách chưa thu', 'đơn vị');
  facts.name = {
    label: 'Tên doanh nghiệp',
    value: hostLabel,
    unit: '',
    source: 'Từ địa chỉ web',
  };
  return {
    profile: {
      archetype: 'manufacturing_b2b',
      sourceInput: rawUrl.trim(),
      isSimulatedWebsite: false,
      unreachableUrl: true,
      name: hostLabel,
      industry: '',
      products: '',
      channels: '',
      customers: '',
      location: '',
      unitName: 'đơn vị',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts,
  };
}

export function applySummaryTextCorrectionToProfile(
  profile: IntakeCompanyProfile,
  facts: Record<FactKey, FactEntry>,
  rawText: string,
): {
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
  strippedCategories: string[];
  notice: string;
} {
  const cleaned = String(rawText ?? '').trim();
  const strippedCategories: string[] = [];
  const nextProfile: IntakeCompanyProfile = { ...profile, unreachableUrl: false };
  const nextFacts: Record<FactKey, FactEntry> = { ...facts };
  const updatedFields: string[] = [];

  const locM = /(?:khu vực(?:\s+hoạt động)?|địa điểm|địa chỉ|ở|tại)\s*(?:là|:)\s*([^,.;\n]+)/i.exec(
    cleaned,
  );
  if (locM && locM[1].trim() && !isSiteCount(locM[1])) {
    nextProfile.location = locM[1].trim();
    updatedFields.push(`Khu vực: ${nextProfile.location}`);
  }
  const indM = /(?:ngành(?:\s+nghề)?|lĩnh vực)\s*(?:là|:)\s*([^,.;\n]+)/i.exec(cleaned);
  if (indM && indM[1].trim()) {
    nextProfile.industry = indM[1].trim();
    updatedFields.push(`Ngành nghề: ${nextProfile.industry}`);
  }
  const prodM = /(?:sản phẩm(?:\s+chính)?|mặt hàng)\s*(?:là|:)\s*([^,.;\n]+)/i.exec(cleaned);
  if (prodM && prodM[1].trim()) {
    nextProfile.products = prodM[1].trim();
    updatedFields.push(`Sản phẩm: ${nextProfile.products}`);
  }
  const chanM = /(?:kênh(?:\s+bán)?)\s*(?:là|:)\s*([^,.;\n]+)/i.exec(cleaned);
  if (chanM && chanM[1].trim()) {
    nextProfile.channels = chanM[1].trim();
    updatedFields.push(`Kênh bán: ${nextProfile.channels}`);
  }
  const custM = /(?:nhóm khách|khách hàng)\s*(?:là|:)\s*([^,.;\n]+)/i.exec(cleaned);
  if (custM && custM[1].trim()) {
    nextProfile.customers = custM[1].trim();
    updatedFields.push(`Nhóm khách: ${nextProfile.customers}`);
  }
  const nameM = /(?:tên(?:\s+công ty|\s+doanh nghiệp|\s+cửa hàng)?)\s*(?:là|:)\s*([^,.;\n]+)/i.exec(
    cleaned,
  );
  if (nameM && nameM[1].trim()) {
    nextProfile.name = nameM[1].trim();
    nextFacts.name = { ...nextFacts.name, value: nextProfile.name, source: 'Anh/chị sửa' };
    updatedFields.push(`Tên gọi: ${nextProfile.name}`);
  }

  // Lời sửa nói rõ ngành thì đổi luôn loại hình, đơn vị sản lượng và câu hỏi theo ngành đó.
  const toldSector = profile.isSimulatedWebsite ? null : detectSector(indM?.[1] ?? cleaned);
  if (toldSector) {
    nextProfile.archetype = toldSector.archetype;
    nextProfile.wcLabel = toldSector.wcLabel;
    nextFacts.wc = { ...nextFacts.wc, label: toldSector.wcLabel };
    if (nextProfile.unitName !== toldSector.unitName && nextFacts.volume.value === null) {
      nextProfile.unitName = toldSector.unitName;
      nextFacts.volume = { ...nextFacts.volume, unit: toldSector.unitName };
    }
    if (!chanM && GUESSED_PROFILE_TEXT.has(nextProfile.channels)) {
      nextProfile.channels = toldSector.channels;
    }
    if (!custM && GUESSED_PROFILE_TEXT.has(nextProfile.customers)) {
      nextProfile.customers = toldSector.customers;
    }
  }

  if (updatedFields.length === 0 && cleaned) {
    if (toldSector) {
      nextProfile.industry = toldSector.industry;
      nextProfile.story = cleaned;
      updatedFields.push(`Ngành nghề: ${toldSector.industry}`);
    } else {
      nextProfile.industry = cleaned;
      updatedFields.push(`Mô tả hoạt động: ${cleaned}`);
    }
  }

  return {
    profile: nextProfile,
    facts: nextFacts,
    strippedCategories,
    notice: `Đã cập nhật trên bản tóm tắt (${updatedFields.join('; ')}). Anh/chị kiểm tra lại rồi bấm "Đúng" để sang phần hỏi số liệu còn thiếu.`,
  };
}

export type ParsedIntakeSpreadsheetResult =
  | {
      ok: true;
      extractedFacts: Partial<Record<FactKey, FactEntry>>;
      tabularRows: TabularAopRow[] | null;
      summaryNote: string;
    }
  | { ok: false; error: string };

function extractFactsFromPairs(
  fileName: string,
  pairs: Array<[string, string]>,
  currentWcLabel: string,
  currentUnitName: string,
): ParsedIntakeSpreadsheetResult {
  const extracted: Partial<Record<FactKey, FactEntry>> = {};
  const toTy = (keyText: string, valText: string): number | null => {
    const rawNum = parseVietnameseNumber(valText);
    if (rawNum === null) {
      return null;
    }
    const combined = `${keyText} ${valText}`.toLowerCase();
    if (combined.includes('triệu')) {
      return Math.round((rawNum / 1000) * 1000) / 1000;
    }
    if (combined.includes('tỷ')) {
      return rawNum;
    }
    if (rawNum >= 1_000_000) {
      return Math.round((rawNum / 1e9) * 1000) / 1000;
    }
    return rawNum;
  };

  for (const [kRaw, vRaw] of pairs) {
    const k = kRaw.toLowerCase();
    if (!vRaw && vRaw !== '0') {
      continue;
    }
    if (/\b(?:tên công ty|tên doanh nghiệp|tên cửa hàng|company name)\b|^company$/i.test(k)) {
      extracted.name = {
        label: 'Tên doanh nghiệp',
        value: vRaw,
        unit: '',
        source: 'Từ tệp đính kèm',
      };
    } else if (/(doanh thu|revenue)/i.test(k)) {
      const n = toTy(kRaw, vRaw);
      if (n !== null) {
        extracted.revenue = {
          label: 'Doanh thu năm trước',
          value: n,
          unit: 'tỷ',
          source: 'Từ tệp đính kèm',
        };
      }
    } else if (/(tỷ lệ lãi|biên lãi|lãi gộp|gross margin)/i.test(k)) {
      const n = parseVietnameseNumber(vRaw);
      if (n !== null) {
        const pct = n <= 1 && !vRaw.includes('%') && n > 0 ? Math.round(n * 1000) / 10 : n;
        extracted.grossMargin = {
          label: 'Tỷ lệ lãi sau trừ giá vốn',
          value: pct,
          unit: '%',
          source: 'Từ tệp đính kèm',
        };
      }
    } else if (/(chi phí cố định|chi cố định|fixed cost)/i.test(k)) {
      const n = toTy(kRaw, vRaw);
      if (n !== null) {
        extracted.fixedCost = {
          label: 'Chi phí cố định mỗi tháng',
          value: n,
          unit: 'tỷ/tháng',
          source: 'Từ tệp đính kèm',
        };
      }
    } else if (/(tiền mặt|cash)/i.test(k)) {
      const n = toTy(kRaw, vRaw);
      if (n !== null) {
        extracted.cash = {
          label: 'Tiền mặt hiện có trong két',
          value: n,
          unit: 'tỷ',
          source: 'Từ tệp đính kèm',
        };
      }
    } else if (/(công nợ|phải thu|tồn kho|thu trước)/i.test(k)) {
      const n = toTy(kRaw, vRaw);
      if (n !== null) {
        extracted.wc = {
          label: currentWcLabel,
          value: n,
          unit: 'tỷ',
          source: 'Từ tệp đính kèm',
        };
      }
    } else if (/(nhân sự|nhân viên|headcount|staff)/i.test(k)) {
      const n = parseVietnameseNumber(vRaw);
      if (n !== null) {
        extracted.staff = {
          label: 'Tổng nhân sự hiện tại',
          value: Math.round(n),
          unit: 'người',
          source: 'Từ tệp đính kèm',
        };
      }
    } else if (/(sản lượng|số lượng|volume)/i.test(k)) {
      const n = parseVietnameseNumber(vRaw);
      if (n !== null) {
        extracted.volume = {
          label: 'Sản lượng năm trước',
          value: n,
          unit: currentUnitName,
          source: 'Từ tệp đính kèm',
        };
      }
    }
  }

  if (Object.keys(extracted).length === 0) {
    return {
      ok: false,
      error: `Không tìm thấy cột doanh thu, mặt hàng hay chỉ tiêu tài chính hợp lệ trong tệp "${fileName}". Anh/chị hãy kiểm tra lại tiêu đề cột.`,
    };
  }

  return {
    ok: true,
    extractedFacts: extracted,
    tabularRows: null,
    summaryNote: `Đã trích xuất ${Object.keys(extracted).length} thông tin thực tế từ tệp ${fileName}.`,
  };
}

function summarizeTabularRowsForIntake(
  fileName: string,
  rows: TabularAopRow[],
  currentUnitName: string,
): ParsedIntakeSpreadsheetResult {
  let totalBaseRevDong = 0;
  let totalPlanRevDong = 0;
  let totalPlanCostDong = 0;
  let totalBaseVol = 0;
  for (const r of rows) {
    totalBaseRevDong += r.baseVolume * r.netPrice;
    totalPlanRevDong += r.planVolume * r.netPrice;
    totalPlanCostDong += r.planVolume * r.unitCost;
    totalBaseVol += r.baseVolume;
  }
  const chosenRevDong = totalBaseRevDong > 0 ? totalBaseRevDong : totalPlanRevDong;
  const revTy = Math.round((chosenRevDong / 1e9) * 100) / 100;
  const gmPct =
    totalPlanRevDong > 0
      ? Math.round(((totalPlanRevDong - totalPlanCostDong) / totalPlanRevDong) * 1000) / 10
      : 22.0;

  return {
    ok: true,
    extractedFacts: {
      revenue: {
        label: 'Doanh thu năm trước',
        value: revTy,
        unit: 'tỷ',
        source: 'Từ tệp đính kèm',
      },
      grossMargin: {
        label: 'Tỷ lệ lãi sau trừ giá vốn',
        value: Math.max(0, gmPct),
        unit: '%',
        source: 'Từ tệp đính kèm',
      },
      volume: {
        label: 'Sản lượng năm trước',
        value: Math.round((totalBaseVol / (totalBaseVol >= 100_000 ? 1e6 : 1e3)) * 100) / 100,
        unit: totalBaseVol >= 100_000 ? 'triệu đơn vị' : currentUnitName,
        source: 'Từ tệp đính kèm',
      },
    },
    tabularRows: rows,
    summaryNote: `Đã đọc ${rows.length} dòng mặt hàng từ tệp ${fileName} (tổng doanh thu ${fmtNumber(revTy, 2)} tỷ).`,
  };
}

export function parseIntakeSpreadsheetText(
  fileName: string,
  rawText: string,
  currentWcLabel = 'Công nợ khách chưa thu',
  currentUnitName = 'đơn vị',
): ParsedIntakeSpreadsheetResult {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: `Tệp "${fileName}" đang trống. Anh/chị hãy chọn tệp có dữ liệu.`,
    };
  }

  const itemParsed = parseDelimitedAopText(trimmed);
  if (itemParsed.ok && itemParsed.rows.length > 0) {
    return summarizeTabularRowsForIntake(fileName, itemParsed.rows, currentUnitName);
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return {
      ok: false,
      error: `Tệp "${fileName}" chưa đủ dòng tiêu đề và số liệu. Hãy dùng bảng Excel hoặc CSV có cột Doanh thu hoặc Danh mục mặt hàng.`,
    };
  }

  const sep = detectCsvSeparator(lines[0]);
  const pairs: Array<[string, string]> = [];
  const row0 = splitCsvRow(lines[0], sep);
  const row1 = splitCsvRow(lines[1], sep);

  const metricHeaderRe =
    /(tên công ty|tên doanh nghiệp|company|doanh thu|revenue|tỷ lệ lãi|biên lãi|lãi gộp|gross margin|chi phí cố định|chi cố định|fixed cost|tiền mặt|cash|công nợ|phải thu|tồn kho|thu trước|nhân sự|nhân viên|headcount|staff|sản lượng|số lượng|volume)/i;

  const isHorizontalHeaderTable =
    row0.length >= 2 &&
    row0.some((h) => metricHeaderRe.test(h)) &&
    parseVietnameseNumber(row0[1]) === null &&
    !/^(giá trị|value|số tiền|con số)$/i.test(row0[1].trim());

  if (isHorizontalHeaderTable) {
    for (let i = 0; i < row0.length; i++) {
      if (i < row1.length) {
        pairs.push([row0[i], row1[i]]);
      }
    }
  } else {
    for (const ln of lines) {
      const cols = splitCsvRow(ln, sep);
      if (cols.length >= 2) {
        pairs.push([cols[0], cols[1]]);
      }
    }
  }

  return extractFactsFromPairs(fileName, pairs, currentWcLabel, currentUnitName);
}

export function parseIntakeSpreadsheetMatrix(
  fileName: string,
  matrix: Array<Array<unknown>>,
  currentWcLabel = 'Công nợ khách chưa thu',
  currentUnitName = 'đơn vị',
): ParsedIntakeSpreadsheetResult {
  const nonEmptyRows = matrix
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((c) => c.length > 0));
  if (nonEmptyRows.length === 0) {
    return {
      ok: false,
      error: `Tệp "${fileName}" đang trống. Anh/chị hãy chọn tệp có dữ liệu.`,
    };
  }

  const itemParsed = parseTabularAopMatrix(nonEmptyRows);
  if (itemParsed.ok && itemParsed.rows.length > 0) {
    return summarizeTabularRowsForIntake(fileName, itemParsed.rows, currentUnitName);
  }

  if (nonEmptyRows.length < 2) {
    return {
      ok: false,
      error: `Tệp "${fileName}" chưa đủ dòng tiêu đề và số liệu. Hãy dùng bảng Excel hoặc CSV có cột Doanh thu hoặc Danh mục mặt hàng.`,
    };
  }

  const row0 = nonEmptyRows[0];
  const row1 = nonEmptyRows[1];
  const metricHeaderRe =
    /(tên công ty|tên doanh nghiệp|company|doanh thu|revenue|tỷ lệ lãi|biên lãi|lãi gộp|gross margin|chi phí cố định|chi cố định|fixed cost|tiền mặt|cash|công nợ|phải thu|tồn kho|thu trước|nhân sự|nhân viên|headcount|staff|sản lượng|số lượng|volume)/i;

  const isHorizontalHeaderTable =
    row0.length >= 2 &&
    row0.some((h) => metricHeaderRe.test(h)) &&
    parseVietnameseNumber(row0[1]) === null &&
    !/^(giá trị|value|số tiền|con số)$/i.test(row0[1].trim());

  const pairs: Array<[string, string]> = [];
  if (isHorizontalHeaderTable) {
    for (let i = 0; i < row0.length; i++) {
      if (i < row1.length) {
        pairs.push([row0[i], row1[i]]);
      }
    }
  } else {
    for (const r of nonEmptyRows) {
      if (r.length >= 2) {
        pairs.push([r[0], r[1]]);
      }
    }
  }
  return extractFactsFromPairs(fileName, pairs, currentWcLabel, currentUnitName);
}

export interface IntakeQuestionChip {
  label: string;
  value: number | string;
  isEstimate?: boolean;
}

export interface IntakeQuestionSpec {
  key: FactKey;
  title: string;
  hint: string;
  placeholder: string;
  chips: IntakeQuestionChip[];
  /** Một câu thường, không thuật ngữ: con số này là gì trong việc hằng ngày. Thẻ hỏi hiện câu này trước câu hỏi. */
  explain: string;
  /** Một câu trả lời mẫu; `placeholder` đã chứa nó, chat dùng lại được. */
  example: string;
  /** App sẽ tính gì từ câu trả lời; một dòng nhạt dưới ô nhập. */
  computes: string;
}

const ESTIMATE_CHIP: IntakeQuestionChip = {
  label: 'Không rõ, ước theo ngành giúp',
  value: 0,
  isEstimate: true,
};

function estimateChip(value: number): IntakeQuestionChip {
  return { ...ESTIMATE_CHIP, value };
}

export function getIntakeQuestionSpec(
  key: FactKey,
  profile: IntakeCompanyProfile,
  facts?: Record<FactKey, FactEntry>,
  hints?: IntakeScaleHints,
): IntakeQuestionSpec {
  const companyName = profile.name || DEFAULT_COMPANY_NAME;
  const isManufacturing = profile.archetype === 'manufacturing_b2b';
  const scale = getKnownScaleBillions(profile, facts, hints);
  // A company that shows it is not small, with no revenue to follow, gets no industry estimate chip from a default scale.
  const noDefault = scale === null && showsSize(hints);
  const withoutGuess = (chips: IntakeQuestionChip[]): IntakeQuestionChip[] =>
    noDefault ? chips.filter((c) => !c.isEstimate) : chips;
  const ratios = isManufacturing ? RATIO_MANUFACTURING : RATIO_OTHER;
  // Thang số cỡ Phú An chỉ dành cho bản mẫu; công ty thật chưa rõ quy mô nhận thang của doanh nghiệp nhỏ.
  const demoLadder = isManufacturing && profile.isSimulatedWebsite;
  switch (key) {
    case 'name':
      return {
        key: 'name',
        title: 'Anh/chị muốn ghi tên công ty hoặc cửa hàng trên bản kế hoạch là gì?',
        hint: 'Gõ tên thường gọi hằng ngày để hiển thị trên các tài liệu lưu.',
        placeholder: 'Ví dụ: Cửa hàng cà phê Hương Giang...',
        chips: [{ label: companyName, value: companyName }],
        explain: 'Tên khách hàng và nhân viên vẫn gọi, không cần đúng tên trên giấy phép.',
        example: 'Cửa hàng cà phê Hương Giang',
        computes: 'Tên này đứng đầu cả 11 tài liệu và các bản tải về.',
      };
    case 'revenue': {
      const legacy: IntakeQuestionChip[] = demoLadder
        ? [
            { label: 'Dưới 50 tỷ', value: 35 },
            { label: '50 đến 100 tỷ', value: 75 },
            { label: '100 đến 250 tỷ', value: 186.4 },
            { label: 'Trên 250 tỷ', value: 310 },
            estimateChip(186.4),
          ]
        : [
            { label: 'Dưới 5 tỷ', value: 3 },
            { label: '5 đến 30 tỷ', value: 18 },
            { label: '30 đến 100 tỷ', value: 65 },
            { label: 'Trên 100 tỷ', value: 145 },
            estimateChip(25),
          ];
      return {
        key: 'revenue',
        title: `Năm vừa rồi tổng doanh thu của ${companyName} khoảng bao nhiêu?`,
        hint: 'Chọn khoảng gần nhất bên dưới hoặc gõ đúng con số anh/chị biết (ví dụ: 15 tỷ, 800 triệu hoặc 186,4 tỷ).',
        placeholder: 'Gõ doanh thu năm trước (ví dụ: 15 tỷ, 800 triệu, 186,4)...',
        explain:
          'Tổng tiền bán hàng của cả năm vừa rồi, trước khi trừ bất kỳ khoản chi nào: tiền hàng, lương hay mặt bằng.',
        example: '15 tỷ',
        computes:
          'App lấy số này làm gốc: nhân với phần lãi trên mỗi 100 đồng bán ra, trừ chi mỗi tháng, ra lãi và tiền mặt của 12 tháng tới.',
        chips:
          scale === null
            ? withoutGuess(legacy)
            : [
                ...scaledChips(
                  LADDER_REVENUE,
                  scale,
                  (n) => `${vnNum(n)} tỷ`,
                  (lo, hi) => `${vnNum(lo)} đến ${vnNum(hi)} tỷ`,
                  niceRound,
                ),
                estimateChip(niceRound(scale)),
              ],
      };
    }
    case 'grossMargin':
      return {
        key: 'grossMargin',
        title:
          'Sau khi trừ giá vốn hàng bán trực tiếp, tỷ lệ lãi còn lại khoảng bao nhiêu phần trăm doanh thu?',
        hint: 'Ví dụ: thu 100 đồng tiền hàng, trừ nguyên vật liệu hoặc giá nhập hàng hết 78 đồng thì còn 22%.',
        placeholder: 'Gõ tỷ lệ phần trăm từ 0 trở lên (ví dụ: 22,4)...',
        explain:
          'Cứ bán được 100 đồng, trả xong tiền nhập hàng hoặc nguyên liệu làm ra món hàng đó thì còn lại bao nhiêu đồng. Chưa trừ lương, mặt bằng hay điện nước.',
        example: '22 (còn 22 đồng trên mỗi 100 đồng bán ra)',
        computes:
          'App nhân số này với doanh thu năm để ra tiền lãi sau khi trừ tiền hàng, rồi mới trừ chi phí vận hành để ra lãi thật.',
        chips: [
          { label: 'Dưới 15%', value: 13.5 },
          { label: '15% đến 20%', value: 18.0 },
          { label: '20% đến 28%', value: 22.4 },
          { label: 'Trên 28%', value: 35.0 },
          estimateChip(profile.isSimulatedWebsite ? 22.4 : sectorForProfile(profile).grossMargin),
        ],
      };
    case 'fixedCost': {
      const legacy: IntakeQuestionChip[] = demoLadder
        ? [
            { label: 'Dưới 0,5 tỷ / tháng', value: 0.35 },
            { label: '0,5 đến 1,2 tỷ / tháng', value: 0.85 },
            { label: '1,2 đến 2,5 tỷ / tháng', value: 1.65 },
            { label: 'Trên 2,5 tỷ / tháng', value: 3.2 },
            estimateChip(1.65),
          ]
        : [
            { label: 'Dưới 100 triệu / tháng', value: 0.06 },
            { label: '100 đến 500 triệu / tháng', value: 0.25 },
            { label: '0,5 đến 1,5 tỷ / tháng', value: 0.9 },
            { label: 'Trên 1,5 tỷ / tháng', value: 2.0 },
            estimateChip(0.3),
          ];
      const target = scale === null ? null : niceRound(scale * ratios.fixedCost);
      return {
        key: 'fixedCost',
        title:
          'Chi phí vận hành cố định mỗi tháng (mặt bằng, lương bộ phận gián tiếp, điện nước quản lý) khoảng bao nhiêu?',
        hint: 'Chọn mức gần nhất hoặc gõ số tiền mỗi tháng, ví dụ: 80 triệu, 80tr hoặc 1,2 tỷ.',
        placeholder: 'Gõ chi phí cố định mỗi tháng (ví dụ: 80 triệu, 80tr, 1,2 tỷ)...',
        explain:
          'Những khoản tháng nào cũng phải trả, dù bán được nhiều hay không bán được gì: thuê mặt bằng, lương văn phòng, điện nước, phần mềm.',
        example: '80 triệu mỗi tháng',
        computes:
          'App tính mỗi tháng phải bán bao nhiêu mới đủ bù khoản này (mức hòa vốn), và tiền mặt hiện có đủ trả nó trong mấy tháng.',
        chips:
          target === null
            ? withoutGuess(legacy)
            : [
                ...scaledChips(LADDER_MONTHLY, target, fmtVnd, rangeVnd, niceRound, ' / tháng'),
                estimateChip(target),
              ],
      };
    }
    case 'cash': {
      const legacy: IntakeQuestionChip[] = demoLadder
        ? [
            { label: 'Dưới 10 tỷ', value: 6 },
            { label: '10 đến 20 tỷ', value: 15 },
            { label: '20 đến 35 tỷ', value: 29 },
            { label: 'Trên 35 tỷ', value: 45 },
            estimateChip(29),
          ]
        : [
            { label: 'Dưới 500 triệu', value: 0.3 },
            { label: '0,5 đến 3 tỷ', value: 1.5 },
            { label: '3 đến 15 tỷ', value: 8 },
            { label: 'Trên 15 tỷ', value: 22 },
            estimateChip(2.0),
          ];
      const target = scale === null ? null : niceRound(scale * ratios.cash);
      return {
        key: 'cash',
        title:
          'Hiện trong két và tài khoản ngân hàng của công ty có sẵn khoảng bao nhiêu tiền mặt?',
        hint: 'Chỉ hỏi riêng số dư tiền mặt hiện có (có thể nhập 0 nếu đang dùng hết tiền mặt). Có thể gõ 500 triệu hoặc 2,5 tỷ.',
        placeholder: 'Gõ số tiền mặt hiện có (ví dụ: 29 tỷ, 500 triệu hoặc 0)...',
        explain:
          'Tiền công ty dùng được ngay hôm nay: tiền trong két cộng số dư các tài khoản ngân hàng. Không tính hàng trong kho hay tiền khách còn nợ.',
        example: '500 triệu',
        computes:
          'App chia số này cho tiền chi mỗi tháng để biết công ty trụ được bao nhiêu tháng nếu không thu thêm đồng nào.',
        chips:
          target === null
            ? withoutGuess(legacy)
            : [
                ...scaledChips(LADDER_MONEY, target, fmtVnd, rangeVnd, niceRound),
                estimateChip(target),
              ],
      };
    }
    case 'wc': {
      const legacy: IntakeQuestionChip[] = demoLadder
        ? [
            { label: 'Dưới 10 tỷ', value: 7 },
            { label: '10 đến 20 tỷ', value: 15 },
            { label: '20 đến 35 tỷ', value: 27.6 },
            { label: 'Trên 35 tỷ', value: 42 },
            estimateChip(27.6),
          ]
        : [
            { label: 'Dưới 300 triệu', value: 0.2 },
            { label: '0,3 đến 2 tỷ', value: 1.0 },
            { label: '2 đến 10 tỷ', value: 5.0 },
            { label: 'Trên 10 tỷ', value: 15.0 },
            estimateChip(1.5),
          ];
      const target = scale === null ? null : niceRound(scale * ratios.wc);
      return {
        key: 'wc',
        title: `Hiện mức "${profile.wcLabel.toLowerCase()}" của công ty khoảng bao nhiêu?`,
        hint: 'Con số này giúp tính lượng vốn đang nằm ngoài két và số tiền có thể thu hồi thêm. Có thể gõ 300 triệu hoặc 2,5 tỷ.',
        placeholder: 'Gõ giá trị (ví dụ: 27,6 tỷ, 300 triệu hoặc 0)...',
        explain: `"${profile.wcLabel}" là tiền của công ty đang nằm chỗ khác, chưa về két: hàng còn trong kho, hoặc tiền khách đã mua mà chưa trả.`,
        example: '2,5 tỷ',
        computes:
          'App đổi số này ra số ngày tiền bị giữ lại (khách trả sau bao lâu, hàng nằm kho bao lâu) và số tiền có thể rút về nếu rút ngắn được vài ngày.',
        chips:
          target === null
            ? withoutGuess(legacy)
            : [
                ...scaledChips(LADDER_MONEY, target, fmtVnd, rangeVnd, niceRound),
                estimateChip(target),
              ],
      };
    }
    case 'staff': {
      const revenue = facts?.revenue.value;
      const large = Boolean(hints) && isLargeKind(classifyScale(hints));
      const known = typeof hints?.staff === 'number' && hints.staff > 0 ? hints.staff : null;
      const floor = hints ? staffFloorOf(hints) : 0;
      // Công ty niêm yết hoặc tập đoàn không có số người ước theo ngành: chỉ có số công bố hoặc để anh/chị gõ.
      const staffScale =
        known ??
        (floor > 0 ? floor : null) ??
        (!large && typeof revenue === 'number' && revenue > 0
          ? Math.max(1, Math.round(revenue / revenuePerHead(profile.archetype)))
          : null);
      const staffChips = (around: number): IntakeQuestionChip[] => [
        ...scaledChips(
          LADDER_STAFF,
          around,
          (n) => `${vnNum(n)} người`,
          (lo, hi) => `${vnNum(lo)} đến ${vnNum(hi)} người`,
          (n) => Math.max(1, Math.round(n)),
        ),
        ...(large || known !== null ? [] : [estimateChip(around)]),
      ];
      return {
        key: 'staff',
        title: `Hiện ${companyName} có tổng cộng khoảng bao nhiêu nhân sự?`,
        hint: 'Tính cả nhân sự trực tiếp và gián tiếp (có thể nhập 0 nếu tự vận hành).',
        placeholder: 'Gõ tổng số người (ví dụ: 12 hoặc 0)...',
        explain:
          'Đếm mọi người đang nhận lương của công ty: bán hàng, sản xuất, giao hàng, văn phòng, kể cả người làm bán thời gian.',
        example: '12 người',
        computes:
          'App tính mỗi người làm ra bao nhiêu doanh thu, và so với các công ty cùng ngành.',
        chips:
          staffScale === null
            ? large
              ? []
              : [
                  { label: 'Dưới 10 người', value: 6 },
                  { label: '10 đến 50 người', value: 28 },
                  { label: '50 đến 250 người', value: 140 },
                  { label: 'Trên 250 người', value: 320 },
                  estimateChip(25),
                ]
            : staffChips(staffScale),
      };
    }
    case 'volume': {
      const copy = volumeCopy(profile.unitName);
      const unitSuffix = copy.label ? ` ${copy.label}` : '';
      const perUnit = sectorRevenuePerUnit(profile) ?? revenuePerUnit(profile.unitName);
      const knownVolume = scale !== null && perUnit !== null ? scale / perUnit : null;
      const legacyChips: IntakeQuestionChip[] = [
        { label: `Dưới 5${unitSuffix}`, value: 3 },
        { label: `5 đến 25${unitSuffix}`, value: 18.4 },
        { label: `Trên 25${unitSuffix}`, value: 40 },
        estimateChip(18.4),
      ];
      return {
        key: 'volume',
        title: copy.title(companyName),
        hint: `Gõ số kèm đơn vị (${copy.example}).`,
        placeholder: `Gõ sản lượng năm trước (${copy.example})...`,
        explain:
          'Năm vừa rồi bán ra bao nhiêu đơn vị hàng hoặc làm bao nhiêu lượt dịch vụ, đếm theo đơn vị anh/chị quen dùng hằng ngày.',
        example: copy.example.replace(/^ví dụ: /, ''),
        computes:
          'App chia doanh thu cho số này để ra giá bán trung bình một đơn vị, rồi xem còn bán thêm được bao nhiêu trước khi hết công suất.',
        chips:
          knownVolume === null
            ? withoutGuess(legacyChips)
            : [
                ...scaledChips(
                  LADDER_VOLUME,
                  knownVolume,
                  (n) => `${vnNum(n)}${unitSuffix}`,
                  (lo, hi) => `${vnNum(lo)} đến ${vnNum(hi)}${unitSuffix}`,
                  niceRound,
                ),
                estimateChip(niceRound(knownVolume)),
              ],
      };
    }
  }
}

export interface ArtifactBuildPrompt {
  question: string;
  chips: Array<{ label: string; code: string; isEstimate?: boolean }>;
}

/** Các biến "hao hụt" thật theo ngành (đổi khuôn, hoàn đơn); tài liệu Rò rỉ lợi nhuận giảm chúng khi ngành không có số ngày thu tiền. */
const WASTE_ASSUMPTION_IDS = ['ops.changeoverShare', 'ops.returnRate'] as const;

export function getArtifactBuildPrompt(id: ArtifactId, company: CompanyT): ArtifactBuildPrompt {
  const hasDso = company.assumptions.some((a) => a.id === 'dso_days');
  switch (id) {
    case 'today': {
      const t1 = company.thresholds.find((t) => t.id === 't1');
      const cur = t1 && Number.isFinite(t1.limit) ? t1.limit : 2;
      const inMonths = !t1 || t1.unit === 'months' || t1.unit === 'month' || t1.unit === 'tháng';
      if (!inMonths) {
        return {
          question:
            'Để dựng màn "Hôm nay" và 5 ngưỡng kiểm soát, anh/chị muốn giữ ngưỡng an toàn tiền mặt của ngành như hiện tại hay siết chặt hơn?',
          chips: [
            {
              label: `Giữ ngưỡng ngành hiện tại (${fmtByUnit(cur, t1?.unit ?? 'ratio')})`,
              code: `thr_cash:${cur}`,
            },
            { label: 'Không rõ, ước theo ngành giúp', code: `thr_cash:${cur}`, isEstimate: true },
          ],
        };
      }
      const careful = Math.round((cur + 0.5) * 10) / 10;
      const loose = Math.max(0.5, Math.round((cur - 0.5) * 10) / 10);
      return {
        question:
          'Để dựng màn "Hôm nay" và 5 ngưỡng kiểm soát, anh/chị muốn giữ mức đệm tiền mặt đủ chi tối thiểu là mấy tháng chi phí?',
        chips: [
          { label: `Giữ mức ngành hiện tại ${fmtNumber(cur, 1)} tháng`, code: `thr_cash:${cur}` },
          { label: `Thận trọng ${fmtNumber(careful, 1)} tháng`, code: `thr_cash:${careful}` },
          { label: `Linh hoạt ${fmtNumber(loose, 1)} tháng`, code: `thr_cash:${loose}` },
          { label: 'Không rõ, ước theo ngành giúp', code: `thr_cash:${cur}`, isEstimate: true },
        ],
      };
    }
    case 'growth':
      return {
        question:
          'Để dựng tài liệu "Thị trường và tăng trưởng", anh/chị dự kiến sản lượng từ tệp khách hàng cũ năm tới thay đổi thế nào?',
        chips: [
          { label: 'Giữ ổn định như hiện tại (0%)', code: 'growth_old:0' },
          { label: 'Tăng thêm khoảng 8%', code: 'growth_old:0.08' },
          { label: 'Thận trọng giảm 5%', code: 'growth_old:-0.05' },
          {
            label: 'Không rõ, ước theo ngành giúp',
            code: company.sector
              ? `growth_old:${getSector(company.sector, company.archetype).growth}:est`
              : 'growth_old:0',
            isEstimate: true,
          },
        ],
      };
    case 'leaks': {
      if (hasDso) {
        const plan = company.assumptions.find((a) => a.id === 'dso_days');
        const current = company.assumptions.find((a) => a.id === 'dso_days_current') ?? plan;
        const planDays = Math.round(plan?.value ?? 0);
        const curDays = Math.round(current?.value ?? planDays);
        const midDays = Math.round((planDays + curDays) / 2);
        const days = Array.from(new Set([planDays, midDays, curDays]));
        const labels: Record<number, string> = {
          [planDays]: `Rút về ${planDays} ngày sau giao hàng (mức kế hoạch đang dùng)`,
          [midDays]: `Rút vừa phải về ${midDays} ngày (thu về ít tiền hơn kế hoạch)`,
          [curDays]: `Giữ mức hiện tại ${curDays} ngày (không rút)`,
        };
        return {
          question:
            'Để dựng tài liệu "Rò rỉ lợi nhuận", anh/chị đặt mục tiêu khách trả tiền sau bao nhiêu ngày kể từ lúc giao hàng?',
          chips: [
            ...days.map((d) => ({ label: labels[d], code: `dso:${d}` })),
            { label: 'Không rõ, ước theo ngành giúp', code: `dso:${planDays}`, isEstimate: true },
          ],
        };
      }
      const wasteNode = WASTE_ASSUMPTION_IDS.map((id) =>
        company.assumptions.find((a) => a.id === id),
      ).find(Boolean);
      return {
        question:
          'Để dựng tài liệu "Rò rỉ lợi nhuận", anh/chị muốn đặt mục tiêu kiểm soát chi phí biến đổi ở mức nào?',
        chips: [
          { label: 'Theo định mức chuẩn hiện tại', code: 'waste:0' },
          ...(wasteNode
            ? [
                {
                  label: `Giảm thêm 3 điểm phần trăm ${wasteNode.label.toLowerCase()}`,
                  code: 'waste:0.03',
                },
              ]
            : []),
          { label: 'Không rõ, ước theo ngành giúp', code: 'waste:0', isEstimate: true },
        ],
      };
    }
    case 'data-chat':
      return {
        question:
          'Để dựng tài liệu "Trò chuyện và dữ liệu", anh/chị có muốn bật luôn bài kiểm tra dò ngược số ngày thu tiền khi giá giấy tăng 12% trong quý 2 không?',
        chips: [
          { label: 'Mở kèm bài dò ngược khi giá đầu vào tăng 12%', code: 'datachat:with_goalseek' },
          { label: 'Mở tóm tắt dữ liệu ở trạng thái hiện tại', code: 'datachat:summary_only' },
          {
            label: 'Không rõ, ước theo ngành giúp',
            code: 'datachat:with_goalseek',
            isEstimate: true,
          },
        ],
      };
    case 'sheet-1':
      return {
        question:
          'Để mở "Bảng 1: Danh mục hàng bán", năm tới anh/chị dự kiến giữ nguyên hay điều chỉnh mặt bằng giá bán?',
        chips: [
          { label: 'Giữ mặt bằng giá kế hoạch (0%)', code: 'price:0' },
          { label: 'Tăng nhẹ giá bán +3%', code: 'price:0.03' },
          { label: 'Giảm -2% để mở rộng đơn hàng', code: 'price:-0.02' },
          { label: 'Không rõ, ước theo ngành giúp', code: 'price:0', isEstimate: true },
        ],
      };
    case 'sheet-2':
      return {
        question:
          'Để mở "Bảng 2: Vì sao doanh thu thay đổi", anh/chị muốn đối chiếu theo kịch bản tăng trưởng nào?',
        chips: [
          { label: 'Kịch bản Chuẩn', code: 'scen:base' },
          { label: 'Kịch bản Bứt phá', code: 'scen:stretch' },
          { label: 'Kịch bản Thận trọng', code: 'scen:conservative' },
          { label: 'Không rõ, ước theo ngành giúp', code: 'scen:base', isEstimate: true },
        ],
      };
    case 'sheet-3':
      return {
        question:
          'Để mở "Bảng 3: Công suất và 3 kịch bản", trong năm tới công ty có dự định giải ngân đầu tư mở thêm công suất không?',
        chips: [
          { label: 'Chưa mở thêm công suất năm nay', code: 'expand:0' },
          { label: 'Dự kiến giải ngân vào tháng 4', code: 'expand:4' },
          { label: 'Dự kiến giải ngân vào tháng 7', code: 'expand:7' },
          { label: 'Không rõ, ước theo ngành giúp', code: 'expand:0', isEstimate: true },
        ],
      };
    case 'sheet-4':
      return {
        question:
          'Để mở "Bảng 4: Lịch phối hợp 12 tháng", ưu tiên phối hợp số 1 của các bộ phận ngay trong quý 1 là gì?',
        chips: [
          {
            label: 'Khóa hạn thu nợ và chuẩn hóa đơn hàng',
            code: 'q1_prio:Khóa hạn thu nợ và chuẩn hóa đơn hàng|Tài chính|dso_days',
          },
          {
            label: 'Đẩy nhanh chốt khách hàng mảng mới',
            code: 'q1_prio:Đẩy nhanh chốt khách hàng mảng mới|Kinh doanh|cold_customers',
          },
          {
            label: 'Giảm thời gian chờ và hao hụt vận hành',
            code: 'q1_prio:Giảm thời gian chờ và hao hụt vận hành|Sản xuất|ops.changeoverShare',
          },
          {
            label: 'Không rõ, ước theo ngành giúp',
            code: 'q1_prio:Khóa hạn thu nợ và chuẩn hóa đơn hàng|Tài chính|dso_days',
            isEstimate: true,
          },
        ],
      };
    case 'sheet-5':
      return {
        question:
          'Để mở "Bảng 5: Chi phí và nhân sự", anh/chị muốn dự phòng biến động giá nguyên liệu đầu vào ở mức nào?',
        chips: [
          { label: 'Ổn định theo mặt bằng đầu năm (0%)', code: 'input_cost:0' },
          { label: 'Dự phòng giá đầu vào tăng +6%', code: 'input_cost:0.06' },
          { label: 'Dự phòng giá đầu vào tăng +12%', code: 'input_cost:0.12' },
          { label: 'Không rõ, ước theo ngành giúp', code: 'input_cost:0', isEstimate: true },
        ],
      };
    case 'sheet-6':
      return {
        question:
          'Để mở "Bảng 6: Tiền mặt và lãi lỗ 12 tháng", anh/chị muốn xem dự báo trước hay chốt luôn mốc kế hoạch đầu năm để đối chiếu 4 quý?',
        chips: [
          { label: 'Mở bảng 6 để rà từng quý trước khi chốt', code: 'sign:no' },
          { label: 'Chốt luôn mốc kế hoạch đầu năm', code: 'sign:yes' },
          { label: 'Không rõ, ước theo ngành giúp', code: 'sign:no', isEstimate: true },
        ],
      };
    case 'sheet-7':
      return {
        question:
          'Để mở "Bảng 7: Rủi ro và 5 ngưỡng an toàn", anh/chị có muốn bật thử ngay rủi ro lớn nhất để kiểm sức chịu đựng của dòng tiền không?',
        chips: [
          { label: 'Xem danh sách rủi ro ở trạng thái chuẩn trước', code: 'risk0:off' },
          { label: 'Bật thử rủi ro nặng nhất để đo sức chịu đựng', code: 'risk0:on' },
          { label: 'Không rõ, ước theo ngành giúp', code: 'risk0:off', isEstimate: true },
        ],
      };
  }
}

export function upsertQ1PriorityCalendar(
  company: CompanyT,
  rawPriorityText: string,
  explicitDept?: string,
  explicitNodeId?: string,
): { company: CompanyT; summary: string } {
  const cleanLabel = rawPriorityText
    .replace(
      /^(?:đổi|cập nhật|sửa|đặt)?\s*(?:ưu tiên|trọng tâm)(?:\s+phối hợp)?(?:\s+quý\s*1)?\s*(?:sang|thành|là|:)\s*/i,
      '',
    )
    .trim();
  const finalLabel = capFirst(cleanLabel || rawPriorityText.trim() || 'Trọng tâm phối hợp Quý 1');
  const lower = finalLabel.toLowerCase();
  const dept =
    explicitDept ||
    (/(khách|mảng mới|bán hàng|đơn hàng mới|tiếp thị)/i.test(lower)
      ? 'Kinh doanh'
      : /(khuôn|hao hụt|sản xuất|vận hành|kho)/i.test(lower)
        ? 'Sản xuất'
        : 'Tài chính');
  const candidateNode =
    explicitNodeId ||
    (/(khách|mảng mới|bán hàng)/i.test(lower)
      ? 'cold_customers'
      : /(khuôn|hao hụt|sản xuất)/i.test(lower)
        ? 'ops.changeoverShare'
        : 'dso_days');
  const validNodeIds = company.assumptions.some((a) => a.id === candidateNode)
    ? [candidateNode]
    : [];

  const q1Activity = {
    id: 'c_q1_priority',
    dept,
    label: `Trọng tâm Quý 1: ${finalLabel}`,
    startMonth: 1,
    endMonth: 3,
    owner: 'Chủ doanh nghiệp chốt',
    nodeIds: validNodeIds,
  };
  const rest = company.calendar.filter((c) => c.id !== 'c_q1_priority');
  return {
    company: Company.parse({
      ...company,
      calendar: [q1Activity, ...rest],
    }),
    summary: `${finalLabel} (${dept}, Tháng 1 đến Tháng 3)`,
  };
}

export interface MonthSpanScope {
  startM: number;
  endM: number;
}

export function parseGoalSeekMonthSpan(rawText: string): MonthSpanScope {
  const qRange = /(?:từ\s+)?quý\s*([1-4])\s*(?:đến|tới|-)\s*quý\s*([1-4])/i.exec(rawText);
  if (qRange) {
    const q1 = Math.min(Number(qRange[1]), Number(qRange[2]));
    const q2 = Math.max(Number(qRange[1]), Number(qRange[2]));
    return { startM: (q1 - 1) * 3 + 1, endM: q2 * 3 };
  }
  const mRange =
    /(?:(?:từ\s+)?tháng\s*(\d{1,2})\s*(?:đến|tới|-)\s*tháng\s*(\d{1,2}))|(?:\bT(\d{1,2})\s*-\s*T(\d{1,2})\b)/i.exec(
      rawText,
    );
  if (mRange) {
    const a = Number(mRange[1] || mRange[3]);
    const b = Number(mRange[2] || mRange[4]);
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      return { startM: Math.min(a, b), endM: Math.max(a, b) };
    }
  }
  const inQ = /trong\s+quý\s*([1-4])/i.exec(rawText);
  if (inQ) {
    const q = Number(inQ[1]);
    return { startM: (q - 1) * 3 + 1, endM: q * 3 };
  }
  const inM = /trong\s+tháng\s*(\d{1,2})/i.exec(rawText);
  if (inM) {
    const m = Number(inM[1]);
    if (m >= 1 && m <= 12) {
      return { startM: m, endM: m };
    }
  }
  const fromQ = /(?:từ|bắt đầu từ)\s+quý\s*([1-4])/i.exec(rawText);
  if (fromQ) {
    const q = Number(fromQ[1]);
    return { startM: (q - 1) * 3 + 1, endM: 12 };
  }
  const fromM = /(?:từ|bắt đầu từ)\s+tháng\s*(\d{1,2})/i.exec(rawText);
  if (fromM) {
    const m = Number(fromM[1]);
    if (m >= 1 && m <= 12) {
      return { startM: m, endM: 12 };
    }
  }
  return { startM: 1, endM: 12 };
}

export function describeMonthSpan(scope: MonthSpanScope, pctDisp: string): string {
  const { startM, endM } = scope;
  if (startM === 1 && endM === 12) {
    return `Khi giá nguyên liệu đầu vào tăng +${pctDisp}% trong cả năm (T1-T12)`;
  }
  if ((startM - 1) % 3 === 0 && endM === startM + 2) {
    const q = (startM - 1) / 3 + 1;
    return `Khi giá nguyên liệu đầu vào tăng +${pctDisp}% riêng trong Quý ${q} (T${startM}-T${endM})`;
  }
  if ((startM - 1) % 3 === 0 && endM === 12) {
    const q = (startM - 1) / 3 + 1;
    return `Khi giá nguyên liệu đầu vào tăng +${pctDisp}% từ Quý ${q} đến hết năm (T${startM}-T12)`;
  }
  if (startM === endM) {
    return `Khi giá nguyên liệu đầu vào tăng +${pctDisp}% riêng trong Tháng ${startM}`;
  }
  return `Khi giá nguyên liệu đầu vào tăng +${pctDisp}% từ Tháng ${startM} đến Tháng ${endM} (T${startM}-T${endM})`;
}

/**
 * Tách đại số danh mục mặt hàng theo khoảng tháng [startM, endM]:
 * giữ nguyên doanh thu, giá vốn, lãi gộp, thuế, công nợ phải thu, tồn kho, phải trả nhà cung cấp
 * và hội tụ trùng khít 100% với ghi đè chuẩn khi khoảng tháng là [1, 12].
 */
export function buildMonthSpanShockCompany(
  company: CompanyT,
  shockRatio: number,
  scope: MonthSpanScope,
  scenarioId: ScenarioId = 'base',
): { evalCompany: CompanyT; evalOpts: EvalOpts } {
  const hasInputCost = company.assumptions.some((a) => a.id === 'input_cost_delta');
  if (!hasInputCost || shockRatio === 0) {
    return {
      evalCompany: company,
      evalOpts: { scenarioId },
    };
  }
  const startM = Math.min(12, Math.max(1, Math.round(scope.startM)));
  const endM = Math.min(12, Math.max(startM, Math.round(scope.endM)));
  if (startM === 1 && endM === 12) {
    return {
      evalCompany: company,
      evalOpts: { scenarioId, overrides: { input_cost_delta: shockRatio } },
    };
  }

  const baseRes = evaluateCompany(company, { scenarioId });
  const fullShockRes = evaluateCompany(company, {
    scenarioId,
    overrides: { input_cost_delta: shockRatio },
  });
  const newItems: CompanyT['items'] = [];
  const newUsage: Record<string, number> = { ...company.capacity.usagePerUnit };

  for (const it of company.items) {
    const k = itemKey(it.id);
    const cum = monthCum(it.seasonShare);
    const mShares = MONTHS.map((m) => cum[m] - cum[m - 1]);
    const shockMonths = MONTHS.map((m) => (m >= startM && m <= endM ? mShares[m - 1] : 0));
    const normMonths = MONTHS.map((m) => (m < startM || m > endM ? mShares[m - 1] : 0));
    const shockSum = shockMonths.reduce((a, b) => a + b, 0);
    const normSum = normMonths.reduce((a, b) => a + b, 0);
    const totDem = baseRes.get(`item.${k}.demand`);
    const shockVol = Math.round(totDem * shockSum);
    const normVol = Math.max(0, totDem - shockVol);
    const sPrice = fullShockRes.get(`item.${k}.price`);
    const sCost = fullShockRes.get(`item.${k}.unitCost`);
    const nPrice = baseRes.get(`item.${k}.price`);
    const nCost = baseRes.get(`item.${k}.unitCost`);
    const baseNormVol = Math.round(it.base.volume * normSum);
    const baseShockVol = Math.max(0, it.base.volume - baseNormVol);

    if (normSum > 1e-9) {
      const nid = `${it.id}_N`;
      newUsage[nid] = company.capacity.usagePerUnit[it.id] ?? 0;
      newItems.push({
        ...it,
        id: nid,
        seasonShare: normMonths.map((x) => x / normSum),
        volumeDriver: undefined,
        base: { ...it.base, volume: baseNormVol },
        plan: {
          ...it.plan,
          volume: normVol,
          listPrice: nPrice,
          discountRate: 0,
          channelFeeRate: 0,
          netPrice: nPrice,
          unitCost: nCost,
        },
      });
    }
    if (shockSum > 1e-9) {
      const sid = `${it.id}_S`;
      newUsage[sid] = company.capacity.usagePerUnit[it.id] ?? 0;
      newItems.push({
        ...it,
        id: sid,
        seasonShare: shockMonths.map((x) => x / shockSum),
        volumeDriver: undefined,
        base: { ...it.base, volume: baseShockVol },
        plan: {
          ...it.plan,
          volume: shockVol,
          listPrice: sPrice,
          discountRate: 0,
          channelFeeRate: 0,
          netPrice: sPrice,
          unitCost: sCost,
        },
      });
    }
  }

  // Mỗi mặt hàng đã tách thành phần trong và ngoài khoảng tháng; tổng theo kênh phải cộng cả hai phần.
  const splitKeys = new Map<string, string[]>();
  for (const it of newItems) {
    const origin = itemKey(it.id.replace(/_[NS]$/, ''));
    splitKeys.set(origin, [...(splitKeys.get(origin) ?? []), itemKey(it.id)]);
  }
  const derived = company.derived.map((node) =>
    node.op !== 'sum'
      ? node
      : {
          ...node,
          args: node.args.flatMap((arg) => {
            const m = /^item\.([^.]+)\.(.+)$/.exec(arg);
            const parts = m ? splitKeys.get(m[1]) : undefined;
            return m && parts ? parts.map((k) => `item.${k}.${m[2]}`) : [arg];
          }),
        },
  );

  return {
    evalCompany: {
      ...company,
      items: newItems,
      derived,
      capacity: { ...company.capacity, usagePerUnit: newUsage },
    },
    evalOpts: {
      scenarioId,
      overrides: { existing_growth_delta: 0, price_delta: 0, input_cost_delta: 0 },
    },
  };
}

export function solveDsoGoalSeekText(
  company: CompanyT,
  scenarioId: ScenarioId,
  shockRatio: number,
  askedMonths: number | null,
  rawScope: MonthSpanScope,
): string {
  const cashThr = company.thresholds.find(
    (t) => t.id === 't1' || t.nodeId === 'cash.minRunwayMonths',
  );
  const liveThrMonths = cashThr ? cashThr.limit : 2.0;
  const primaryTarget = askedMonths !== null ? askedMonths : liveThrMonths;
  const hasDso = company.assumptions.some((a) => a.id === 'dso_days');
  const hasInputCost = company.assumptions.some((a) => a.id === 'input_cost_delta');

  if (!hasDso) {
    const r = evaluateCompany(company, { scenarioId });
    return `Mô hình ${company.name} thu tiền theo kỳ dịch vụ thay vì công nợ ngày giao hàng; mức tiền mặt đủ chi thấp nhất hiện đạt ${fmtMonths(r.get('cash.minRunwayMonths'))}.`;
  }

  const startM = Math.min(12, Math.max(1, Math.round(rawScope.startM)));
  const endM = Math.min(12, Math.max(startM, Math.round(rawScope.endM)));
  const scope: MonthSpanScope = { startM, endM };
  const isFullYear = startM === 1 && endM === 12;

  const pctDisp = fmtNumber(shockRatio * 100, Number.isInteger(shockRatio * 100) ? 0 : 1);
  const shockNote =
    hasInputCost && shockRatio !== 0
      ? describeMonthSpan(scope, pctDisp)
      : 'Với mặt bằng giá đầu vào hiện tại';

  const solveForScope = (
    targetM: number,
    sc: MonthSpanScope,
  ):
    | { ok: true; intDays: number; rawDays: number; achieved: number }
    | { ok: false; floorAchieved: number } => {
    const { evalCompany, evalOpts } = buildMonthSpanShockCompany(
      company,
      shockRatio,
      sc,
      scenarioId,
    );
    const gs = goalSeek(evalCompany, {
      nodeId: 'cash.minRunwayMonths',
      target: targetM,
      variable: 'dso_days',
      tolerance: 0.0005,
      opts: evalOpts,
    });
    if (gs.ok) {
      const intDays = Math.floor(gs.value.value);
      const achieved = goalForward(
        evalCompany,
        'dso_days',
        intDays,
        'cash.minRunwayMonths',
        evalOpts,
      );
      return { ok: true, intDays, rawDays: gs.value.value, achieved };
    }
    const floorRes = evaluateCompany(evalCompany, {
      ...evalOpts,
      overrides: { ...(evalOpts.overrides ?? {}), dso_days: 15 },
    });
    return { ok: false, floorAchieved: floorRes.get('cash.minRunwayMonths') };
  };

  const describeOutcome = (targetM: number, sc: MonthSpanScope): string => {
    const out = solveForScope(targetM, sc);
    if (out.ok) {
      return `khách cần trả tiền trong tối đa ${fmtNumber(out.intDays, 0)} ngày sau giao hàng (ngưỡng tới hạn ${fmtNumber(out.rawDays, 1)} ngày) để tiền mặt đủ chi luôn giữ từ ${fmtNumber(targetM, 1)} tháng trở lên (đạt ${fmtMonths(out.achieved)})`;
    }
    return `ngay cả khi rút hạn thu tiền về sàn 15 ngày thì mức tiền mặt đủ chi thấp nhất đạt ${fmtMonths(out.floorAchieved)} (thấp hơn mốc ${fmtNumber(targetM, 1)} tháng, cần kết hợp giảm thêm tồn kho hoặc điều chỉnh giá bán)`;
  };

  let msg = `${shockNote}, ${describeOutcome(primaryTarget, scope)}.`;
  if (hasInputCost && shockRatio !== 0 && !isFullYear) {
    const fullOut = solveForScope(primaryTarget, { startM: 1, endM: 12 });
    if (fullOut.ok) {
      msg += ` (Để đối chiếu: nếu mức tăng +${pctDisp}% kéo dài trọn cả 4 quý T1-T12 thì hạn thu tiền tối đa là ${fmtNumber(fullOut.intDays, 0)} ngày.)`;
    }
  }
  if (askedMonths !== null && Math.abs(liveThrMonths - askedMonths) >= 0.05) {
    msg += ` Riêng với ngưỡng tiền mặt >= ${fmtNumber(liveThrMonths, 1)} tháng anh/chị đang đặt trên hệ thống thì ${describeOutcome(liveThrMonths, scope)}.`;
  }
  return msg;
}

/**
 * Tỷ trọng chi vận hành cố định được đặt vào các dòng ngân sách (phần còn lại là lương và các khoản khác
 * do bộ máy tính tự cộng). Mọi đường nạp dữ liệu (chat, tệp, onboard) phải dùng chung hằng số này.
 */
export const OPEX_BUDGET_SHARE = 0.55;

const UNIT_MULTIPLIERS: Array<[RegExp, number]> = [
  [/^tỷ/i, 1e9],
  [/^triệu/i, 1e6],
  [/^nghìn|^ngàn/i, 1e3],
];

/** Đổi "Sản lượng năm trước" (theo đơn vị như "triệu thùng") thành số đơn vị thật. */
function volumeUnitMultiplier(unitName: string): number {
  const u = unitName.trim();
  for (const [re, mult] of UNIT_MULTIPLIERS) {
    if (re.test(u)) {
      return mult;
    }
  }
  return 1;
}

/** Nối sản lượng năm trước vào mô hình: co giãn sản lượng từng mặt hàng, giữ nguyên doanh thu bằng cách đổi giá. */
function applyVolumeFact(company: CompanyT, value: FactEntry['value'], unitName: string): CompanyT {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return company;
  }
  const target = value * volumeUnitMultiplier(unitName);
  const totalBase = company.items.reduce((s, it) => s + it.base.volume, 0);
  if (target <= 0 || totalBase <= 0) {
    return company;
  }
  const vf = target / totalBase;
  if (Math.abs(vf - 1) < 1e-9) {
    return company;
  }
  const items = company.items.map((it) => {
    const scaleSide = (side: typeof it.base): typeof it.base => ({
      ...side,
      volume: side.volume === 0 ? 0 : Math.max(1, Math.round(side.volume * vf)),
      listPrice: Math.max(1, Math.round(side.listPrice / vf)),
      netPrice: Math.max(1, Math.round(side.netPrice / vf)),
      unitCost: Math.max(1, Math.round(side.unitCost / vf)),
    });
    return {
      ...it,
      base: scaleSide(it.base),
      plan: scaleSide(it.plan),
      ...(it.volumeDriver
        ? { volumeDriver: { ...it.volumeDriver, perUnit: it.volumeDriver.perUnit * vf } }
        : {}),
    };
  });
  return {
    ...company,
    items,
    capacity: {
      ...company.capacity,
      ceilingPerPeriod: Math.max(10, Math.round(company.capacity.ceilingPerPeriod * vf)),
    },
  };
}

/**
 * Reads an explicit customer payment term in days from the owner's story (e.g. "khách trả sau 45 ngày",
 * "công nợ 45 ngày", "thanh toán sau 45 ngày"). Ignores inventory/warehouse day counts.
 */
export function extractStoryReceivableDays(
  profile: Pick<IntakeCompanyProfile, 'story' | 'sourceInput'>,
): number | null {
  const text = [
    profile.story,
    /^https?:\/\//i.test(profile.sourceInput ?? '') ? '' : profile.sourceInput,
  ]
    .filter(Boolean)
    .join('. ');
  if (!text) {
    return null;
  }
  const clauses = text.split(/[.;!\n]+/);
  for (const clause of clauses) {
    if (
      /(?:tồn kho|nằm kho|giữ kho|lưu kho)/i.test(clause) &&
      !/(?:trả sau|trả chậm|công nợ|hạn nợ|thanh toán|thu tiền)/i.test(clause)
    ) {
      continue;
    }
    const m =
      /(?:trả sau|trả chậm|thanh toán sau|thanh toán trong|thanh toán|thu tiền sau|thu tiền|công nợ|hạn nợ|kỳ thu|gối đầu)[^,\n]{0,24}?(\d{1,3})\s*ngày/i.exec(
        clause,
      ) ??
      /(\d{1,3})\s*ngày\s*(?:sau giao hàng|kể từ ngày giao|trả sau|trả chậm|công nợ|thanh toán)/i.exec(
        clause,
      );
    if (m) {
      const days = Number(m[1]);
      if (Number.isFinite(days) && days > 0 && days <= 365) {
        return Math.round(days);
      }
    }
  }
  return null;
}

/** Nối "công nợ / tồn kho" vào số dư đầu năm; nhãn tiền khách trả trước (nợ phải trả) không phải phải thu nên bỏ qua. */
function applyWorkingCapitalFact(
  assumptions: CompanyT['assumptions'],
  value: FactEntry['value'],
  wcLabel: string,
  batchId?: string,
): CompanyT['assumptions'] {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return assumptions;
  }
  const label = wcLabel.toLowerCase();
  let id: 'opening_inventory' | 'opening_receivable' | null = null;
  if (/tồn kho|hàng tồn/.test(label)) {
    id = 'opening_inventory';
  } else if (/công nợ|phải thu|khách chưa thu|chưa thu/.test(label)) {
    id = 'opening_receivable';
  }
  if (!id) {
    return assumptions;
  }
  const dong = Math.round(value * 1e9);
  const next = {
    id,
    label: id === 'opening_inventory' ? 'Tồn kho đầu năm' : 'Phải thu đầu năm',
    unit: 'dong',
    value: dong,
    min: 0,
    max: Math.max(dong * 4 + 1e9, 1e9),
    source: 'import' as const,
    ...(batchId ? { batchId } : {}),
  };
  return assumptions.some((a) => a.id === id)
    ? assumptions.map((a) => (a.id === id ? { ...a, ...next, label: a.label } : a))
    : [...assumptions, next];
}

/** Chia tổng số người cho các bộ phận theo tỷ lệ đang có; bộ phận cuối nhận phần còn lại. */
function spreadHeadcount(staff: CompanyT['staff'], total: number): CompanyT['staff'] {
  if (total === 0) {
    return staff.map((d) => ({ ...d, headcountBase: 0, headcountPlan: 0 }));
  }
  const curHeads = staff.reduce((s, d) => s + d.headcountPlan, 0);
  let remaining = total;
  return staff.map((d, idx) => {
    const share =
      idx === staff.length - 1
        ? Math.max(0, remaining)
        : Math.min(
            remaining,
            Math.max(0, Math.round((d.headcountPlan / Math.max(1, curHeads)) * total)),
          );
    remaining -= share;
    return { ...d, headcountBase: share, headcountPlan: share };
  });
}

/** Biên lãi gộp hiện có của các dòng hàng (giữ nguyên khi anh/chị chưa nói lại). */
function currentGrossMargin(company: CompanyT): number {
  const revenue = company.items.reduce((sum, it) => sum + it.base.volume * it.base.netPrice, 0);
  const cost = company.items.reduce((sum, it) => sum + it.base.volume * it.base.unitCost, 0);
  return revenue > 0 ? Math.min(0.88, Math.max(0.01, 1 - cost / revenue)) : 0.224;
}

/** Đưa ngân sách chi hoạt động về chi cố định mỗi tháng anh/chị nói; khoản đầu tư co giãn theo quy mô. */
function fitBudgetToFixedCost(
  budget: CompanyT['budget'],
  fixedTy: number,
  scale: number,
): CompanyT['budget'] {
  const targetAnnualOpex = Math.max(0, Math.round(fixedTy * 12 * 1e9));
  const curBudgetOpex = budget.filter((b) => !b.isCapex).reduce((s, b) => s + b.amount, 0);
  const opexScale = curBudgetOpex > 0 ? (targetAnnualOpex * OPEX_BUDGET_SHARE) / curBudgetOpex : 1;
  return budget.map((b) =>
    b.isCapex
      ? { ...b, amount: Math.max(0, Math.round(b.amount * Math.max(0.01, scale))) }
      : { ...b, amount: Math.max(1, Math.round(b.amount * Math.max(0.001, opexScale))) },
  );
}

/**
 * Khung theo ngành cho công ty thật: doanh thu, biên lãi, số người lấy từ lời anh/chị (hoặc ước theo ngành),
 * tăng trưởng chỉ lấy khi lời kể nói rõ.
 */
function genericFromIntake(
  profile: IntakeCompanyProfile,
  facts: Record<FactKey, FactEntry>,
  id: string,
  name: string,
): CompanyT {
  const sector = sectorForProfile(profile);
  const revenueTy = getKnownScaleBillions(profile, facts);
  return genericStarter(profile.archetype, {
    id,
    name,
    sector: sector.id,
    revenueTy,
    grossMarginPct: typeof facts.grossMargin.value === 'number' ? facts.grossMargin.value : null,
    growth: parseStoryGrowth(profile.story ?? profile.sourceInput),
    headcount: typeof facts.staff.value === 'number' ? facts.staff.value : null,
  });
}

export function buildCompanyFromIntakeFacts(
  profile: IntakeCompanyProfile,
  facts: Record<FactKey, FactEntry>,
  tabularRows: TabularAopRow[] | null,
  starterFactory: (archetype: ArchetypeId, name: string) => CompanyT,
  prevCompany?: CompanyT | null,
  batchId?: string,
): CompanyT {
  const companyName =
    typeof facts.name.value === 'string' && facts.name.value.trim()
      ? facts.name.value.trim()
      : profile.name;
  const hasRows = Boolean(tabularRows && tabularRows.length > 0);
  const real = !profile.isSimulatedWebsite;
  // Công ty thật không mang gì của bản mẫu: bỏ bản mẫu đang mở làm nền và làm nguồn chép giả định.
  const prev = real && prevCompany?.isDemo ? null : (prevCompany ?? null);
  const usePrevBase = !hasRows && Boolean(prev) && prev?.archetype === profile.archetype;
  const freshGeneric = real && !usePrevBase;
  let starter: CompanyT = usePrevBase
    ? structuredClone(prev as CompanyT)
    : freshGeneric
      ? genericFromIntake(
          profile,
          facts,
          starterFactory(profile.archetype, companyName).id,
          companyName,
        )
      : starterFactory(profile.archetype, companyName);
  const generic = Boolean(starter.sector);

  const isExactDefaultPhuAn =
    !usePrevBase &&
    !freshGeneric &&
    profile.archetype === 'manufacturing_b2b' &&
    !tabularRows &&
    (facts.revenue.value === null || Number(facts.revenue.value) === 186.4) &&
    (facts.grossMargin.value === null || Number(facts.grossMargin.value) === 22.4) &&
    (facts.fixedCost.value === null || Number(facts.fixedCost.value) === 1.65) &&
    (facts.cash.value === null || Number(facts.cash.value) === 29) &&
    (facts.wc.value === null || Number(facts.wc.value) === 27.6) &&
    (facts.staff.value === null || Number(facts.staff.value) === 214);

  if (!isExactDefaultPhuAn) {
    if (tabularRows && tabularRows.length > 0) {
      starter = Company.parse(
        applyTabularItemsToCompany(starter, tabularRows, batchId ?? 'chat-intake-file'),
      );
    } else if (freshGeneric) {
      // Khung chung đã dựng theo doanh thu, biên lãi, số người và lời kể; chỉ còn nối sản lượng và chi cố định đã nói.
      starter = applyVolumeFact(starter, facts.volume.value, profile.unitName);
      if (typeof facts.fixedCost.value === 'number') {
        starter.budget = fitBudgetToFixedCost(starter.budget, facts.fixedCost.value, 1);
      }
    } else {
      const baseRevStarter = starter.items.reduce(
        (s, it) => s + it.base.volume * it.base.netPrice,
        0,
      );
      const revTy =
        typeof facts.revenue.value === 'number'
          ? facts.revenue.value
          : usePrevBase && baseRevStarter > 0
            ? baseRevStarter / 1e9
            : 186.4;
      const revDong = Math.round(revTy * 1e9);
      const scale = baseRevStarter > 0 && revDong >= 0 ? revDong / baseRevStarter : 1;

      const gmRatio =
        typeof facts.grossMargin.value === 'number'
          ? Math.min(0.88, Math.max(0.01, facts.grossMargin.value / 100))
          : generic
            ? currentGrossMargin(starter)
            : 0.224;

      starter.items = starter.items.map((it) => {
        const bVol =
          it.base.volume === 0
            ? 0
            : Math.max(1, Math.round(it.base.volume * Math.max(0.001, scale)));
        const pVol =
          it.plan.volume === 0
            ? 0
            : Math.max(1, Math.round(it.plan.volume * Math.max(0.001, scale)));
        const bCost = Math.max(1, Math.round(it.base.netPrice * (1 - gmRatio)));
        const pCost = Math.max(1, Math.round(it.plan.netPrice * (1 - gmRatio)));
        return {
          ...it,
          base: { ...it.base, volume: bVol, unitCost: bCost },
          plan: { ...it.plan, volume: pVol, unitCost: pCost },
          ...(it.volumeDriver
            ? {
                volumeDriver: {
                  ...it.volumeDriver,
                  perUnit: it.volumeDriver.perUnit * Math.max(0.001, scale),
                },
              }
            : {}),
        };
      });

      starter.capacity = {
        ...starter.capacity,
        ceilingPerPeriod: Math.max(
          10,
          Math.round(starter.capacity.ceilingPerPeriod * Math.max(0.01, scale)),
        ),
      };

      starter = applyVolumeFact(starter, facts.volume.value, profile.unitName);

      if (typeof facts.fixedCost.value === 'number' || !generic) {
        const fixedTy =
          typeof facts.fixedCost.value === 'number' ? facts.fixedCost.value : revTy * 0.00885;
        starter.budget = fitBudgetToFixedCost(starter.budget, fixedTy, scale);
      }

      // Công ty thật chưa nói số người thì giữ số người đang có; bản mẫu về 10 người như trước.
      const staffCount =
        typeof facts.staff.value === 'number'
          ? Math.max(0, Math.round(facts.staff.value))
          : generic
            ? null
            : 10;
      if (staffCount !== null) {
        starter.staff = spreadHeadcount(starter.staff, staffCount);
      }
    }
  }

  const cashVal =
    typeof facts.cash.value === 'number' ? Math.max(0, Math.round(facts.cash.value * 1e9)) : null;
  const cashTold = facts.cash.source !== INDUSTRY_ESTIMATE_SOURCE;
  const storyDso = extractStoryReceivableDays(profile);
  starter.assumptions = starter.assumptions.map((a) => {
    const prevA = prev?.assumptions.find((pa) => pa.id === a.id);
    if (a.id === 'opening_cash' && cashVal !== null) {
      const label = cashTold ? withoutEstimateTag(a.label) : a.label;
      return { ...a, label, value: cashVal, min: 0, max: Math.max(a.max, cashVal * 4 + 1e9) };
    }
    if (a.id === 'top_client_revenue' && typeof facts.revenue.value === 'number') {
      const topVal = Math.round(facts.revenue.value * 1e9 * 0.157);
      return { ...a, value: topVal, max: Math.max(a.max, topVal * 5 + 1e9) };
    }
    if (
      prevA &&
      prev?.archetype === starter.archetype &&
      a.id !== 'opening_cash' &&
      a.id !== 'top_client_revenue'
    ) {
      return { ...a, value: Math.min(a.max, Math.max(a.min, prevA.value)) };
    }
    if (a.id === 'dso_days' && storyDso !== null) {
      return { ...a, value: Math.min(a.max, Math.max(a.min, storyDso)) };
    }
    return a;
  });

  starter.assumptions = applyWorkingCapitalFact(
    starter.assumptions,
    facts.wc.value,
    profile.wcLabel,
    batchId,
  );

  if (prev && prev.archetype === starter.archetype) {
    const validKeys = new Set(starter.items.map((it) => itemKey(it.id)));
    const firstKey = starter.items.length > 0 ? itemKey(starter.items[0].id) : null;
    const remap = (nodeId: string): string => {
      const m = /^item\.([a-z0-9_]+)\.(.+)$/.exec(nodeId);
      if (!m || validKeys.has(m[1]) || firstKey === null) {
        return nodeId;
      }
      return `item.${firstKey}.${m[2]}`;
    };
    const keepsNode = (nodeId: string): boolean => {
      const m = /^item\.([a-z0-9_]+)\./.exec(nodeId);
      return !m || validKeys.has(m[1]);
    };
    starter.memory = {
      ...prev.memory,
      overrides: prev.memory.overrides.filter((o) => keepsNode(o.nodeId)),
      notes: prev.memory.notes.map((n) => (n.nodeId ? { ...n, nodeId: remap(n.nodeId) } : n)),
      tasks: prev.memory.tasks.map((t) => (t.fromNode ? { ...t, fromNode: remap(t.fromNode) } : t)),
    };
    starter.thresholds = prev.thresholds.map((t) => ({ ...t, nodeId: remap(t.nodeId) }));
    starter.riskOpps = prev.riskOpps.map((r) => ({
      ...r,
      effect: { ...r.effect, nodeId: remap(r.effect.nodeId) },
    }));
    starter.calendar = prev.calendar.map((a) => ({
      ...a,
      nodeIds: Array.from(new Set(a.nodeIds.map(remap))),
    }));
    starter.signedAopSnapshot = prev.signedAopSnapshot;
  }

  return Company.parse({
    ...starter,
    id: prevCompany?.id ?? starter.id,
    name: companyName,
  });
}

export function createInitialIntakeV2State(company?: CompanyT): IntakeV2SessionState {
  const baseCompany = company ?? buildPreset('phu-an');
  const demo = DEMO_WEBSITE_PROFILES['baobiphuan.vn'];
  const wcLabel =
    baseCompany.archetype === 'service_education'
      ? 'Học phí thu trước chưa học hết'
      : baseCompany.archetype === 'trade_retail'
        ? 'Giá trị hàng tồn kho hiện tại'
        : baseCompany.archetype === 'project_agency'
          ? 'Phần việc chờ khách nghiệm thu'
          : baseCompany.archetype === 'saas'
            ? 'Tiền gói thuê bao khách đóng trước'
            : 'Công nợ khách chưa thu';
  const unitName =
    baseCompany.archetype === 'service_education'
      ? 'nghìn suất học'
      : baseCompany.archetype === 'trade_retail'
        ? 'nghìn đơn hàng'
        : baseCompany.archetype === 'project_agency'
          ? 'hợp đồng'
          : baseCompany.archetype === 'saas'
            ? 'gói thuê bao'
            : 'triệu thùng';

  const facts = makeEmptyFacts(wcLabel, unitName);
  facts.name = {
    label: 'Tên doanh nghiệp',
    value: baseCompany.name,
    unit: '',
    source: 'Dữ liệu mẫu khởi tạo',
  };

  return {
    stage: 'start',
    isUserSaved: false,
    savedAt:
      fmtDateVN(baseCompany.asOf) !== 'Chưa có hạn hợp lệ'
        ? fmtDateVN(baseCompany.asOf)
        : '09/12/2026',
    summaryConfirmed: false,
    strippedCategories: [],
    profile: {
      ...demo.profile,
      archetype: baseCompany.archetype,
      name: baseCompany.name,
      wcLabel,
      unitName,
    },
    facts,
    answersLog: [],
    studioTurns: [],
    artifacts: makeDefaultArtifactsMap(),
    activeArtifactId: 'today',
    scenarioId: 'base',
    showGoalSeekCard: true,
  };
}

export interface StudioTurnMutationInput {
  company: CompanyT;
  scenarioId: ScenarioId;
  activeArtifactId: ArtifactId;
  artifacts: Record<ArtifactId, ArtifactState>;
  studioTurns: StudioChatTurn[];
  showGoalSeekCard: boolean;
  nowIso?: string;
}

export interface StudioTurnMutationResult {
  company: CompanyT;
  scenarioId: ScenarioId;
  artifacts: Record<ArtifactId, ArtifactState>;
  studioTurns: StudioChatTurn[];
  showGoalSeekCard: boolean;
}

function clampCompanyAssumption(
  company: CompanyT,
  assumptionId: string,
  nextVal: number,
): CompanyT {
  return Company.parse({
    ...company,
    assumptions: company.assumptions.map((a) => {
      if (a.id !== assumptionId) {
        return a;
      }
      const clamped = Math.min(a.max, Math.max(a.min, nextVal));
      return { ...a, value: clamped };
    }),
  });
}

function signCompanyBaseline(company: CompanyT, scenarioId: ScenarioId, nowIso: string): CompanyT {
  const r = evaluateCompany(company, { scenarioId });
  return Company.parse({
    ...company,
    signedAopSnapshot: {
      signedAt: nowIso,
      signedBy: 'Chủ doanh nghiệp',
      scenarioId,
      revenue: r.get('pl.revenue'),
      gross: r.get('pl.gross'),
      net: r.get('pl.net'),
      netAnnual: r.get('cash.netAnnual'),
      revenueByQuarter: [1, 2, 3, 4].map((q) => r.get(quarterId('pl.revenue', q as 1 | 2 | 3 | 4))),
      cashByMonth: MONTHS.map((m) => r.get(monthId('cash.balance', m))),
    },
  });
}

export function applyArtifactPromptCodeToState(
  input: StudioTurnMutationInput,
  targetId: ArtifactId,
  code: string,
  humanAnswer: string,
): StudioTurnMutationResult {
  const meta = getArtifactMeta(targetId);
  let nextCompany = input.company;
  let nextScenario = input.scenarioId;
  let nextShowGoalSeek = input.showGoalSeekCard;
  const nowIso = input.nowIso ?? new Date().toISOString();

  if (code.startsWith('thr_cash:')) {
    const lim = Number(code.split(':')[1]);
    if (Number.isFinite(lim)) {
      nextCompany = Company.parse({
        ...nextCompany,
        thresholds: nextCompany.thresholds.map((t) =>
          t.id === 't1' ? withThresholdLimit(t, lim) : t,
        ),
      });
    }
  } else if (code.startsWith('growth_old:')) {
    const [, rawGrowth, estimated] = code.split(':');
    nextCompany = clampCompanyAssumption(nextCompany, 'existing_growth_delta', Number(rawGrowth));
    if (nextCompany.sector) {
      nextCompany = {
        ...nextCompany,
        assumptions: nextCompany.assumptions.map((a) => {
          if (a.id !== 'existing_growth_delta') {
            return a;
          }
          const { note: _note, ...rest } = a;
          return estimated === 'est'
            ? { ...rest, label: withEstimateTag(a.label), note: INDUSTRY_ESTIMATE_SOURCE }
            : { ...rest, label: withoutEstimateTag(a.label) };
        }),
      };
    }
  } else if (code.startsWith('dso:')) {
    nextCompany = clampCompanyAssumption(nextCompany, 'dso_days', Number(code.split(':')[1]));
  } else if (code.startsWith('dio:')) {
    nextCompany = clampCompanyAssumption(nextCompany, 'dio_days', Number(code.split(':')[1]));
  } else if (code.startsWith('waste:')) {
    const cut = Number(code.split(':')[1]);
    const target = WASTE_ASSUMPTION_IDS.map((id) =>
      nextCompany.assumptions.find((a) => a.id === id),
    ).find(Boolean);
    if (target && Number.isFinite(cut) && cut > 0) {
      nextCompany = clampCompanyAssumption(nextCompany, target.id, target.value - cut);
    }
  } else if (code.startsWith('price:')) {
    nextCompany = clampCompanyAssumption(nextCompany, 'price_delta', Number(code.split(':')[1]));
  } else if (code.startsWith('scen:')) {
    nextScenario = code.split(':')[1] as ScenarioId;
  } else if (code.startsWith('expand:')) {
    const m = Number(code.split(':')[1]);
    const opt = nextCompany.capacity.expandOptions[0];
    if (opt) {
      nextCompany = clampCompanyAssumption(nextCompany, `expand.${opt.id}`, m);
    }
  } else if (code.startsWith('q1_prio:')) {
    const payload = code.slice('q1_prio:'.length);
    const [lbl, dept, nid] = payload.split('|');
    nextCompany = upsertQ1PriorityCalendar(nextCompany, lbl || humanAnswer, dept, nid).company;
  } else if (code.startsWith('datachat:')) {
    nextShowGoalSeek = code !== 'datachat:summary_only';
  } else if (code.startsWith('input_cost:')) {
    nextCompany = clampCompanyAssumption(
      nextCompany,
      'input_cost_delta',
      Number(code.split(':')[1]),
    );
  } else if (code === 'sign:yes') {
    nextCompany = signCompanyBaseline(nextCompany, nextScenario, nowIso);
  } else if (code.startsWith('risk0:')) {
    const turnOn = code.endsWith(':on');
    const targetId = turnOn ? (worstRiskId(nextCompany) ?? nextCompany.riskOpps[0]?.id) : null;
    nextCompany = Company.parse({
      ...nextCompany,
      riskOpps: nextCompany.riskOpps.map((r) => ({ ...r, on: r.id === targetId })),
    });
  }

  const nextArtifacts: Record<ArtifactId, ArtifactState> = {
    ...input.artifacts,
    [targetId]: {
      status: 'reviewing',
      answeredQuestion: humanAnswer,
    },
  };
  const ev = evaluateCompany(nextCompany, { scenarioId: nextScenario });
  const nextTurns: StudioChatTurn[] = [
    ...input.studioTurns,
    { role: 'user', artifactId: targetId, text: humanAnswer },
    {
      role: 'advisor',
      artifactId: targetId,
      text: `Tôi đã mở "${meta.fullTitle}" ngay bên phải (doanh thu ${fmtMoney(ev.get('pl.revenue'))}, lãi ròng ${fmtMoney(ev.get('pl.net'))}, tiền đủ chi thấp nhất ${fmtMonths(ev.get('cash.minRunwayMonths'))}). Anh/chị rà chi tiết bên phải, nhắn nếu muốn chỉnh bất kỳ số nào, rồi bấm "Xác nhận và lưu vào danh sách".`,
    },
  ];

  return {
    company: nextCompany,
    scenarioId: nextScenario,
    artifacts: nextArtifacts,
    studioTurns: nextTurns,
    showGoalSeekCard: nextShowGoalSeek,
  };
}

type NumericIntent = 'dso' | 'dio' | 'thr' | 'input' | 'price' | 'growth' | 'expand' | 'waste';

const NUMERIC_INTENT_LABEL: Record<NumericIntent, string> = {
  dso: 'số ngày khách trả tiền',
  dio: 'số ngày tồn kho',
  thr: 'ngưỡng tiền mặt',
  input: 'giá nguyên liệu đầu vào',
  price: 'giá bán',
  growth: 'tăng trưởng khách hiện hữu',
  expand: 'tháng mở thêm công suất',
  waste: 'hao hụt vận hành',
};

/** Tài liệu mà câu hỏi dựng chỉ nhận một con số: gõ số trần thì phải hỏi lại, không đoán biến. */
const NUMERIC_ONLY_ARTIFACTS: ReadonlySet<ArtifactId> = new Set<ArtifactId>([
  'today',
  'growth',
  'leaks',
  'sheet-1',
  'sheet-3',
  'sheet-5',
]);

/** Nhận từ khóa trước, rồi mới biết con số thuộc biến nào. */
function detectNumericIntent(lower: string): NumericIntent | null {
  if (/(hao hụt)/.test(lower)) {
    return 'waste';
  }
  if (/(thu tiền|thu nợ|kỳ thu|khách trả|trả tiền|ngày giao|hạn nợ)/.test(lower)) {
    return 'dso';
  }
  if (/(tồn kho|dự trữ)/.test(lower)) {
    return 'dio';
  }
  if (/(ngưỡng|đủ chi|đệm tiền)/.test(lower)) {
    return 'thr';
  }
  if (/(giá giấy|giá đầu vào|giá nhập|nguyên liệu|đầu vào)/.test(lower)) {
    return 'input';
  }
  if (/(giá bán|chênh giá|\bgiá\b)/.test(lower)) {
    return 'price';
  }
  if (/(khách cũ|khách hiện hữu|tăng trưởng)/.test(lower)) {
    return 'growth';
  }
  if (/(công suất|giải ngân)/.test(lower)) {
    return 'expand';
  }
  return null;
}

function numericIntentToCode(
  intent: NumericIntent,
  num: number,
  negative: boolean,
  company: CompanyT,
): string | null {
  const has = (id: string): boolean => company.assumptions.some((a) => a.id === id);
  const signed = negative ? -Math.abs(num) : num;
  switch (intent) {
    case 'dso':
      return has('dso_days') ? `dso:${num}` : null;
    case 'dio':
      return has('dio_days') ? `dio:${num}` : null;
    case 'thr':
      return company.thresholds.some((t) => t.id === 't1') ? `thr_cash:${num}` : null;
    case 'input':
      return has('input_cost_delta') ? `input_cost:${signed / 100}` : null;
    case 'price':
      return has('price_delta') ? `price:${signed / 100}` : null;
    case 'growth':
      return has('existing_growth_delta') ? `growth_old:${signed / 100}` : null;
    case 'expand':
      return company.capacity.expandOptions.length > 0
        ? `expand:${Math.min(12, Math.max(0, Math.round(num)))}`
        : null;
    case 'waste':
      return WASTE_ASSUMPTION_IDS.some(has) ? `waste:${Math.abs(num) / 100}` : null;
  }
}

function askAgain(
  input: StudioTurnMutationInput,
  userText: string,
  lead: string,
): StudioTurnMutationResult {
  const activeId = input.activeArtifactId;
  const prompt = getArtifactBuildPrompt(activeId, input.company);
  return {
    company: input.company,
    scenarioId: input.scenarioId,
    artifacts: input.artifacts,
    studioTurns: [
      ...input.studioTurns,
      { role: 'user', artifactId: activeId, text: userText },
      { role: 'advisor', artifactId: activeId, text: `${lead}${prompt.question}` },
    ],
    showGoalSeekCard: input.showGoalSeekCard,
  };
}

/** Hỏi khách trả tiền trong bao nhiêu ngày thì vẫn đủ tiền: luật tự dò ngược, không cần quân sư. */
export const GOAL_SEEK_DAYS =
  /(bao nhiêu ngày|mấy ngày|trả tiền trong bao nhiêu|thu tiền trong bao nhiêu|tối đa mấy ngày)/i;

export function interpretStudioChatMessage(
  input: StudioTurnMutationInput,
  rawUserText: string,
): StudioTurnMutationResult {
  const userText = String(rawUserText ?? '').trim();
  const activeId = input.activeArtifactId;
  const meta = getArtifactMeta(activeId);
  const curStatus = input.artifacts[activeId].status;
  const lower = userText.toLowerCase();

  // 1. Always answer Goal-Seek questions FIRST (even if active artifact is still in 'questioning'!)
  if (GOAL_SEEK_DAYS.test(lower)) {
    let openedPrefix = '';
    let nextArtifacts = input.artifacts;
    let nextShowGoalSeek = input.showGoalSeekCard;
    if (curStatus === 'questioning') {
      if (activeId === 'data-chat') {
        nextShowGoalSeek = true;
      }
      nextArtifacts = {
        ...input.artifacts,
        [activeId]: {
          status: 'reviewing',
          answeredQuestion: userText,
        },
      };
      openedPrefix = `Tôi đã mở "${meta.fullTitle}" bên phải và tính trực tiếp câu hỏi của anh/chị: `;
    }
    const pctMatch = /(?:tăng|vượt)\s*(\d+(?:[.,]\d+)?)\s*%/i.exec(userText);
    const shockPct = pctMatch
      ? (parseVietnameseNumber(pctMatch[1]) ?? 12)
      : /(giá giấy|nguyên liệu|đầu vào)/i.test(lower)
        ? 12
        : 0;
    const monthMatch =
      /(?:hơn|tối thiểu|ít nhất|trên|đủ tiền chi(?:\s+hơn|\s+tối thiểu)?|>=)\s*(\d+(?:[.,]\d+)?)\s*tháng/i.exec(
        userText,
      );
    const askedMonths = monthMatch ? parseVietnameseNumber(monthMatch[1]) : null;
    const qScope = parseGoalSeekMonthSpan(userText);

    const gsAnswer = solveDsoGoalSeekText(
      input.company,
      input.scenarioId,
      shockPct / 100,
      askedMonths,
      qScope,
    );
    return {
      company: input.company,
      scenarioId: input.scenarioId,
      artifacts: nextArtifacts,
      studioTurns: [
        ...input.studioTurns,
        { role: 'user', artifactId: activeId, text: userText },
        { role: 'advisor', artifactId: activeId, text: openedPrefix + gsAnswer },
      ],
      showGoalSeekCard: nextShowGoalSeek,
    };
  }

  // 2. If current artifact is waiting on its 1 build question, interpret free-text answers across all 11 artifacts!
  if (curStatus === 'questioning') {
    const parsedNum = parseVietnameseNumber(userText);
    const isNegativeIntent = /(giảm|hạ|lùi|trừ|-)/i.test(lower);

    const isPriorityStatement = activeId === 'sheet-4' && /(ưu tiên|trọng tâm)/i.test(lower);
    if (parsedNum !== null && !isPriorityStatement) {
      const intent = detectNumericIntent(lower);
      if (intent) {
        const code = numericIntentToCode(intent, parsedNum, isNegativeIntent, input.company);
        if (code) {
          return applyArtifactPromptCodeToState(input, activeId, code, userText);
        }
        return askAgain(
          input,
          userText,
          `Công ty này chưa có biến "${NUMERIC_INTENT_LABEL[intent]}" trong mô hình nên tôi chưa áp con số ${fmtNumber(parsedNum, 1)}. `,
        );
      }
      if (NUMERIC_ONLY_ARTIFACTS.has(activeId)) {
        return askAgain(
          input,
          userText,
          `Tôi chưa chắc con số ${fmtNumber(parsedNum, 1)} là của biến nào. Anh/chị nói rõ giúp (ví dụ "kỳ thu tiền 45 ngày", "ngưỡng tiền 2,5 tháng", "giá bán tăng 3%", "khách cũ tăng 5%", "công suất tháng 4") hoặc bấm một lựa chọn bên dưới. `,
        );
      }
    }
    if (activeId === 'data-chat') {
      const code =
        /(tóm tắt|trạng thái hiện tại|không bật|ẩn|tắt)/i.test(lower) &&
        !/(kèm|dò ngược|12%)/i.test(lower)
          ? 'datachat:summary_only'
          : 'datachat:with_goalseek';
      return applyArtifactPromptCodeToState(input, 'data-chat', code, userText);
    }
    if (activeId === 'sheet-2') {
      const code = lower.includes('bứt phá')
        ? 'scen:stretch'
        : lower.includes('thận trọng')
          ? 'scen:conservative'
          : 'scen:base';
      return applyArtifactPromptCodeToState(input, 'sheet-2', code, userText);
    }
    if (activeId === 'sheet-3') {
      const code = /(chưa|không)/i.test(lower)
        ? 'expand:0'
        : parsedNum !== null
          ? `expand:${Math.min(12, Math.max(0, Math.round(parsedNum)))}`
          : 'expand:0';
      return applyArtifactPromptCodeToState(input, 'sheet-3', code, userText);
    }
    if (activeId === 'sheet-4') {
      const code = /(khách|mảng mới|kinh doanh)/i.test(lower)
        ? `q1_prio:${userText}|Kinh doanh|cold_customers`
        : /(hao hụt|thời gian chờ|đổi khuôn|vận hành|sản xuất)/i.test(lower)
          ? `q1_prio:${userText}|Sản xuất|ops.changeoverShare`
          : `q1_prio:${userText}|Tài chính|dso_days`;
      return applyArtifactPromptCodeToState(input, 'sheet-4', code, userText);
    }
    if (activeId === 'sheet-6') {
      const code =
        /(chốt luôn|chốt ngay|chốt mốc|chốt bản)/i.test(lower) &&
        !/(trước khi chốt|chưa)/i.test(lower)
          ? 'sign:yes'
          : 'sign:no';
      return applyArtifactPromptCodeToState(input, 'sheet-6', code, userText);
    }
    if (activeId === 'sheet-7') {
      const code =
        /(bật|thử ngay|đo sức)/i.test(lower) && !/(chuẩn trước|tắt|chưa)/i.test(lower)
          ? 'risk0:on'
          : 'risk0:off';
      return applyArtifactPromptCodeToState(input, 'sheet-7', code, userText);
    }

    if (lower.includes('bứt phá')) {
      return applyArtifactPromptCodeToState(input, activeId, 'scen:stretch', userText);
    }
    if (lower.includes('thận trọng')) {
      return applyArtifactPromptCodeToState(input, activeId, 'scen:conservative', userText);
    }
    const defPrompt = getArtifactBuildPrompt(activeId, input.company);
    const defChip = defPrompt.chips.find((c) => c.isEstimate) ?? defPrompt.chips[0];
    return applyArtifactPromptCodeToState(input, activeId, defChip.code, userText);
  }

  // 3. Live change commands while reviewing or reopening any confirmed artifact!
  let nextCompany = input.company;
  let nextScenario = input.scenarioId;
  const num = parseVietnameseNumber(userText);
  const changesApplied: string[] = [];
  const isNegative = /(giảm|hạ|lùi|trừ|-)/i.test(lower);

  const isExplicitQ1PrioCommand =
    /(ưu tiên|trọng tâm(?:\s+phối hợp)?(?:\s+quý\s*1)?)/i.test(lower) &&
    !/(thu tiền|thu nợ|tồn kho|ngưỡng tiền|giá bán)\s+\d/i.test(lower);

  if (isExplicitQ1PrioCommand) {
    const upserted = upsertQ1PriorityCalendar(nextCompany, userText);
    nextCompany = upserted.company;
    changesApplied.push(
      `cập nhật trọng tâm phối hợp Quý 1 trên Bảng 4 thành "${upserted.summary}"`,
    );
  } else if (num !== null && /(thu tiền|thu nợ|khách trả|ngày giao|hạn nợ)/i.test(lower)) {
    nextCompany = clampCompanyAssumption(nextCompany, 'dso_days', num);
    changesApplied.push(`đặt số ngày khách trả tiền sau giao hàng thành ${fmtNumber(num, 0)} ngày`);
  } else if (num !== null && /(tồn kho|dự trữ)/i.test(lower)) {
    nextCompany = clampCompanyAssumption(nextCompany, 'dio_days', num);
    changesApplied.push(`đặt số ngày dự trữ tồn kho thành ${fmtNumber(num, 0)} ngày`);
  } else if (num !== null && /(ngưỡng tiền|đủ chi tối thiểu)/i.test(lower)) {
    nextCompany = Company.parse({
      ...nextCompany,
      thresholds: nextCompany.thresholds.map((t) =>
        t.id === 't1' ? withThresholdLimit(t, num) : t,
      ),
    });
    changesApplied.push(
      `cập nhật ngưỡng tiền mặt đủ chi tối thiểu thành ${fmtNumber(num, 1)} tháng`,
    );
  } else if (num !== null && /(giá bán|chênh giá)/i.test(lower)) {
    const signedNum = isNegative ? -Math.abs(num) : num;
    nextCompany = clampCompanyAssumption(nextCompany, 'price_delta', signedNum / 100);
    changesApplied.push(
      `điều chỉnh chênh giá bán sang ${signedNum >= 0 ? '+' : ''}${fmtNumber(signedNum, 1)}%`,
    );
  } else if (num !== null && /(khách cũ|khách hiện hữu)/i.test(lower)) {
    const signedNum = isNegative ? -Math.abs(num) : num;
    nextCompany = clampCompanyAssumption(nextCompany, 'existing_growth_delta', signedNum / 100);
    changesApplied.push(
      `điều chỉnh tăng trưởng sản lượng khách hiện hữu sang ${signedNum >= 0 ? '+' : ''}${fmtNumber(signedNum, 1)}%`,
    );
  } else if (num !== null && /(giá giấy|giá đầu vào|nguyên liệu)/i.test(lower)) {
    const signedNum = isNegative ? -Math.abs(num) : num;
    nextCompany = clampCompanyAssumption(nextCompany, 'input_cost_delta', signedNum / 100);
    changesApplied.push(
      `điều chỉnh biến động giá nguyên liệu đầu vào sang ${signedNum >= 0 ? '+' : ''}${fmtNumber(signedNum, 1)}%`,
    );
  } else if (/(mở thêm công suất|mở công suất|giải ngân tháng|chưa mở công suất)/i.test(lower)) {
    const opt = nextCompany.capacity.expandOptions[0];
    if (opt) {
      const m = /(chưa|không)/i.test(lower)
        ? 0
        : num !== null
          ? Math.min(12, Math.max(0, Math.round(num)))
          : 0;
      nextCompany = clampCompanyAssumption(nextCompany, `expand.${opt.id}`, m);
      changesApplied.push(
        m === 0
          ? 'đặt phương án công suất về chưa mở rộng năm nay'
          : `đặt tháng giải ngân mở thêm công suất sang tháng ${m}`,
      );
    }
  }

  if (lower.includes('bứt phá')) {
    nextScenario = 'stretch';
    changesApplied.push('chuyển sang kịch bản Bứt phá');
  } else if (lower.includes('thận trọng')) {
    nextScenario = 'conservative';
    changesApplied.push('chuyển sang kịch bản Thận trọng');
  } else if (lower.includes('kịch bản chuẩn')) {
    nextScenario = 'base';
    changesApplied.push('chuyển về kịch bản Chuẩn');
  }

  const result = evaluateCompany(nextCompany, { scenarioId: nextScenario });
  const minRunway = result.get('cash.minRunwayMonths');
  const endCash = result.get('cash.end');
  const rev = result.get('pl.revenue');
  const net = result.get('pl.net');
  const breached = nextCompany.thresholds.filter((t) => result.get(`thr.${t.id}.ok`) !== 1);

  const prefix =
    changesApplied.length > 0
      ? `Đã ${changesApplied.join(', ')} và tính lại đồng bộ trên "${meta.shortTitle}" cùng toàn bộ các bảng liên quan: `
      : `Theo đúng bộ số đang mở trên "${meta.shortTitle}" của ${nextCompany.name}: `;

  const verdict =
    breached.length > 0
      ? `doanh thu đạt ${fmtMoney(rev)}, lãi ròng ${fmtMoney(net)}, ${describeCashRunway(minRunway, result.get('cash.firstShortMonth'), endCash, 'mặt đủ chi thấp nhất hiện còn')}, đang vi phạm ${breached.length} ngưỡng an toàn (${breached.map((b) => b.label).join(', ')}).`
      : `doanh thu đạt ${fmtMoney(rev)}, lãi ròng ${fmtMoney(net)}, ${describeCashRunway(minRunway, result.get('cash.firstShortMonth'), endCash, 'mặt đủ chi thấp nhất là')} và đạt đủ ${nextCompany.thresholds.length}/${nextCompany.thresholds.length} ngưỡng an toàn.`;

  return {
    company: nextCompany,
    scenarioId: nextScenario,
    artifacts: input.artifacts,
    studioTurns: [
      ...input.studioTurns,
      { role: 'user', artifactId: activeId, text: userText },
      { role: 'advisor', artifactId: activeId, text: prefix + verdict },
    ],
    showGoalSeekCard: input.showGoalSeekCard,
  };
}

export { fmtByUnit };
