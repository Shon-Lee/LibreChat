import { z } from 'zod';
import type { ArchetypeId } from './schema';
import { Archetype } from './schema';

/**
 * Hồ sơ nghiên cứu: kết quả của đợt tìm web cho một công ty, trải trên 87 yếu tố của khung chiến lược
 * (docs/superpowers/specs/2026-12-10-ceo-os-khung-chien-luoc-87-yeu-to.md). Mã yếu tố A1 đến G7 là mã chuẩn.
 * Động cơ đọc hồ sơ này để đổ vào 11 tài liệu; chữ trong hồ sơ là tiếng Việt thường.
 * Ghi chú đầy đủ: deploy/cloudflare/AI-CONTRACT.md mục 4.
 */

// ---------------------------------------------------------------------------
// Mã yếu tố
// ---------------------------------------------------------------------------

/** Số yếu tố của từng nhóm, đúng như khung đã chốt: 16 + 19 + 13 + 10 + 10 + 12 + 7 = 87. */
export const ELEMENT_GROUP_SIZES = { A: 16, B: 19, C: 13, D: 10, E: 10, F: 12, G: 7 } as const;
export type ElementGroupLetter = keyof typeof ELEMENT_GROUP_SIZES;

export const ELEMENT_GROUP_NAMES: Readonly<Record<ElementGroupLetter, string>> = {
  A: 'Vĩ mô chung',
  B: 'Yếu tố ảnh hưởng ngành',
  C: 'Bên trong công ty',
  D: 'Tư thế rủi ro',
  E: 'Ràng buộc',
  F: 'Chiến lược',
  G: 'Thực thi và theo dõi',
};

function buildElementIds(): string[] {
  const ids: string[] = [];
  for (const letter of Object.keys(ELEMENT_GROUP_SIZES) as ElementGroupLetter[]) {
    for (let n = 1; n <= ELEMENT_GROUP_SIZES[letter]; n += 1) ids.push(`${letter}${n}`);
  }
  return ids;
}

type Digit = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Num16 = Digit | '10' | '11' | '12' | '13' | '14' | '15' | '16';
type Num19 = Num16 | '17' | '18' | '19';
export type ElementId =
  | `A${Num16}`
  | `B${Num19}`
  | `C${Digit | '10' | '11' | '12' | '13'}`
  | `D${Digit | '10'}`
  | `E${Digit | '10'}`
  | `F${Digit | '10' | '11' | '12'}`
  | `G${'1' | '2' | '3' | '4' | '5' | '6' | '7'}`;

/** Cả 87 mã, theo thứ tự A1..A16, B1..B19, ... G7. */
export const ELEMENT_IDS: readonly ElementId[] = buildElementIds() as ElementId[];
export const ElementIdSchema: z.ZodType<ElementId> = z.custom<ElementId>(
  (v) => typeof v === 'string' && (ELEMENT_IDS as readonly string[]).includes(v),
  { message: 'elementId phải là một trong 87 mã A1..G7' },
);

export function isElementId(value: unknown): value is ElementId {
  return typeof value === 'string' && (ELEMENT_IDS as readonly string[]).includes(value);
}

export function elementGroup(id: ElementId): ElementGroupLetter {
  return id.charAt(0) as ElementGroupLetter;
}

/** Các mã của một nhóm, ví dụ `elementsOfGroup('A')` là A1..A16. */
export function elementsOfGroup(letter: ElementGroupLetter): ElementId[] {
  return ELEMENT_IDS.filter((id) => id.charAt(0) === letter);
}

// ---------------------------------------------------------------------------
// Trạng thái, dòng ảnh hưởng, nguồn, số liệu
// ---------------------------------------------------------------------------

export const DOSSIER_STATUSES = ['sourced', 'inferred', 'owner', 'missing'] as const;
export type DossierStatus = (typeof DOSSIER_STATUSES)[number];
export const DossierStatusSchema: z.ZodType<DossierStatus> = z.enum(DOSSIER_STATUSES);

/**
 * Yếu tố chạm vào công ty qua dòng nào. Danh sách cố định: động cơ ánh xạ từng mã sang một dòng của 7 bảng.
 * Ví dụ lãi suất (A3) chạm `finance.interest`, tức chi phí lãi vay ở Bảng 6.
 */
export const AFFECTS_LINES = [
  'revenue.volume',
  'revenue.price',
  'cost.input',
  'cost.wage',
  'cost.energy',
  'cost.rent',
  'finance.interest',
  'finance.fx',
  'finance.tax',
  'capacity',
  'calendar',
  'risk',
] as const;
export type AffectsLine = (typeof AFFECTS_LINES)[number];
export const AffectsLineSchema: z.ZodType<AffectsLine> = z.enum(AFFECTS_LINES);

export interface DossierSource {
  title: string;
  url: string;
  /** Trang trong tệp, ví dụ báo cáo thường niên (từ phần `#page=` của đường dẫn). */
  page?: number;
  /** Ngày nguồn công bố, dạng YYYY-MM-DD, YYYY-MM hoặc YYYY. */
  publishedAt?: string;
}
export const DossierSourceSchema: z.ZodType<DossierSource> = z.object({
  title: z.string().min(1).max(300),
  url: z.string().url().max(2000),
  page: z.number().int().positive().optional(),
  publishedAt: z.string().max(32).optional(),
});

/**
 * Khóa ổn định của vài con số mà động cơ cần đọc đúng, không dựa vào cách mô hình đặt nhãn.
 *  - `cash`: tiền và tương đương tiền (tiền mặt, tiền gửi không kỳ hạn và kỳ hạn tới ba tháng).
 *  - `term_deposits`: tiền gửi có kỳ hạn và khoản đầu tư giữ đến ngày đáo hạn ghi riêng ở tài sản ngắn hạn; cộng thêm vào `cash`
 *    mới ra số tiền công ty thật sự có.
 */
export const FIGURE_KEYS = ['cash', 'term_deposits'] as const;
export type FigureKey = (typeof FIGURE_KEYS)[number];

/** Một con số. Khoảng giữ ở `low` và `high`, không bao giờ gộp thành một giá trị. */
export interface DossierFigure {
  label: string;
  /** Khóa ổn định, xem `FIGURE_KEYS`; vắng thì động cơ đọc theo nhãn. */
  key?: FigureKey;
  value?: number;
  low?: number;
  high?: number;
  /** 'tỷ đồng', 'người', '%', 'USD/VND' ... */
  unit: string;
  /** '2024', 'Q3/2025', '11/2025' */
  period: string;
  /** true khi là số hợp nhất của tập đoàn; false khi là số riêng của công ty mẹ; vắng khi không áp dụng. */
  consolidated?: boolean;
  /** 'published' khi nguồn tự in số này; 'computed' khi code hay mô hình tính từ các số khác (công thức nằm ở dòng căn cứ). Vắng thì coi là số nguồn in. */
  how?: FigureHow;
  /** Tỷ lệ tính theo cách nào: 'point' tại một ngày, 'ytd' từ đầu năm đến ngày đó, 'year' cả năm, 'yoy' so với cùng kỳ năm trước. Số đo này không đem dùng cho số đo khác. */
  span?: FigureSpan;
  /** Một phần trăm là phần của cái gì ("doanh thu thuần năm 2025", "tổng số cửa hàng cuối 2025"). */
  of?: string;
  /** Số đúng như nguồn viết ("83,55%", "gần 84%", "48,78 tỷ"); `value` giữ số đầy đủ, làm tròn chỉ khi hiển thị. */
  shown?: string;
}
export const FIGURE_HOWS = ['published', 'computed'] as const;
export type FigureHow = (typeof FIGURE_HOWS)[number];
export const FIGURE_SPANS = ['point', 'ytd', 'year', 'yoy'] as const;
export type FigureSpan = (typeof FIGURE_SPANS)[number];
export const DossierFigureSchema: z.ZodType<DossierFigure> = z
  .object({
    label: z.string().min(1).max(200),
    key: z.enum(FIGURE_KEYS).optional(),
    value: z.number().finite().optional(),
    low: z.number().finite().optional(),
    high: z.number().finite().optional(),
    unit: z.string().min(1).max(40),
    period: z.string().min(1).max(40),
    consolidated: z.boolean().optional(),
    how: z.enum(FIGURE_HOWS).optional(),
    span: z.enum(FIGURE_SPANS).optional(),
    of: z.string().min(1).max(200).optional(),
    shown: z.string().min(1).max(80).optional(),
  })
  .superRefine((f, ctx) => {
    const hasRange = f.low !== undefined || f.high !== undefined;
    if (hasRange && (f.low === undefined || f.high === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'khoảng số cần cả low và high' });
    }
    if (hasRange && f.value !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'khoảng số giữ ở low và high, không gộp thành value' });
    }
    if (!hasRange && f.value === undefined) {
      ctx.addIssue({ code: 'custom', message: 'số liệu cần value hoặc cặp low và high' });
    }
    if (f.low !== undefined && f.high !== undefined && f.low > f.high) {
      ctx.addIssue({ code: 'custom', message: 'low không được lớn hơn high' });
    }
  });

// ---------------------------------------------------------------------------
// Dòng chi tiết cho yếu tố dạng danh sách
// ---------------------------------------------------------------------------

export const LEVELS = ['low', 'medium', 'high'] as const;
export type Level = (typeof LEVELS)[number];
const LevelSchema: z.ZodType<Level> = z.enum(LEVELS);

export interface CompetitorEntry {
  kind: 'competitor';
  name: string;
  website?: string;
  /** Doanh thu kèm kỳ, ví dụ "138.855 tỷ đồng năm 2024"; chữ, vì mỗi đối thủ báo một kỳ khác nhau. */
  revenue?: string;
  share?: string;
  /** Khác công ty ở đâu, một câu. */
  difference?: string;
  sources?: DossierSource[];
}
export interface RegulationEntry {
  kind: 'regulation';
  /** Số hiệu văn bản, ví dụ "68/2024/QH15". */
  number: string;
  year: number;
  /** Văn bản làm gì tới công ty, một câu. */
  effect: string;
  sources?: DossierSource[];
}
export interface RiskEntry {
  kind: 'risk';
  title: string;
  why: string;
  likelihood: Level;
  impact: Level;
  /** 'risk' hay 'opportunity': nhóm G4 gồm cả rủi ro và cơ hội. */
  polarity: 'risk' | 'opportunity';
  sources: DossierSource[];
  /** Cách giảm do AI gợi ý, một câu. Người giữ việc này do chủ chọn nên không có ở đây. */
  mitigation?: string;
}
/**
 * Chín loại hướng đi của khung chiến lược (F4): mở rộng sản phẩm, vùng mới, xuất khẩu, bán thẳng cho người dùng, liên minh, mua lại, tinh gọn, làm xanh,
 * xử lý rủi ro lớn nhất (`defend`: sửa mối đe dọa lớn nhất, có nguồn, với tiền hay sự tồn tại của công ty). Hồ sơ cũ chỉ có tám loại vẫn hợp lệ.
 */
export const DIRECTION_KINDS = ['product', 'region', 'export', 'direct', 'alliance', 'acquire', 'streamline', 'green', 'defend'] as const;
export type DirectionKind = (typeof DIRECTION_KINDS)[number];
export const DIRECTION_KIND_LABELS: Readonly<Record<DirectionKind, string>> = {
  product: 'Mở rộng sản phẩm',
  region: 'Vùng mới',
  export: 'Xuất khẩu',
  direct: 'Bán thẳng cho người dùng',
  alliance: 'Liên minh',
  acquire: 'Mua lại',
  streamline: 'Tinh gọn',
  green: 'Làm xanh',
  defend: 'Xử lý rủi ro lớn nhất',
};

export interface OptionEntry {
  kind: 'option';
  /** Hướng đi mà phương án thuộc về, ví dụ "Mở rộng xuất khẩu". */
  direction: string;
  /** Loại hướng đi theo khung, xem `DIRECTION_KINDS`. */
  directionKind?: DirectionKind;
  /** Mã các yếu tố trong hồ sơ mà hướng đi dựa vào. */
  basis?: ElementId[];
  /** '0' giữ nguyên, 'A' và 'B' là hai phương án thay đổi. */
  option: '0' | 'A' | 'B';
  summary: string;
  /** Chấm theo mục tiêu số 1 (D1). */
  scoreAgainstD1?: string;
  gains: string[];
  giveUps: string[];
  /** Kiểm từng ràng buộc nhóm E theo mã. */
  constraintChecks: { elementId: ElementId; verdict: 'ok' | 'exceeds' | 'unknown'; note: string }[];
}
export interface SegmentEntry {
  kind: 'segment';
  name: string;
  revenue?: string;
  share?: string;
  sources?: DossierSource[];
}
export type DossierEntry = CompetitorEntry | RegulationEntry | RiskEntry | OptionEntry | SegmentEntry;

const srcList = z.array(DossierSourceSchema).max(8).optional();
export const DossierEntrySchema: z.ZodType<DossierEntry> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('competitor'),
    name: z.string().min(1).max(200),
    website: z.string().max(300).optional(),
    revenue: z.string().max(200).optional(),
    share: z.string().max(100).optional(),
    difference: z.string().max(500).optional(),
    sources: srcList,
  }),
  z.object({
    kind: z.literal('regulation'),
    number: z.string().min(1).max(120),
    year: z.number().int().min(1990).max(2100),
    effect: z.string().min(1).max(600),
    sources: srcList,
  }),
  z.object({
    kind: z.literal('risk'),
    title: z.string().min(1).max(200),
    why: z.string().min(1).max(600),
    likelihood: LevelSchema,
    impact: LevelSchema,
    polarity: z.enum(['risk', 'opportunity']),
    sources: z.array(DossierSourceSchema).min(1).max(8),
    mitigation: z.string().min(1).max(400).optional(),
  }),
  z.object({
    kind: z.literal('option'),
    direction: z.string().min(1).max(200),
    directionKind: z.enum(DIRECTION_KINDS).optional(),
    basis: z.array(ElementIdSchema).max(12).optional(),
    option: z.enum(['0', 'A', 'B']),
    summary: z.string().min(1).max(800),
    scoreAgainstD1: z.string().max(400).optional(),
    gains: z.array(z.string().max(300)).max(6),
    giveUps: z.array(z.string().max(300)).max(6),
    constraintChecks: z
      .array(
        z.object({
          elementId: ElementIdSchema,
          verdict: z.enum(['ok', 'exceeds', 'unknown']),
          note: z.string().max(300),
        }),
      )
      .max(12),
  }),
  z.object({
    kind: z.literal('segment'),
    name: z.string().min(1).max(200),
    revenue: z.string().max(200).optional(),
    share: z.string().max(100).optional(),
    sources: srcList,
  }),
]) as z.ZodType<DossierEntry>;

// ---------------------------------------------------------------------------
// Một yếu tố, một câu hỏi mở, cả hồ sơ
// ---------------------------------------------------------------------------

/** Một loại hướng đi theo khung đã được xét cho F4: giữ hay bỏ, và vì sao, nói bằng số có nguồn. */
export interface KindReview {
  directionKind: DirectionKind;
  /** true: hướng đi được giữ trong F4, `line` là "vì sao chọn" (quy mô lợi ích bằng số). false: bị bỏ, `line` là lý do. */
  kept: boolean;
  line: string;
  /** Mã các yếu tố trong hồ sơ mà dòng này dựa vào. */
  basis?: ElementId[];
  /**
   * Chỉ với `kept = false`: loại này chưa giữ cũng chưa bỏ, vì chỉ thiếu một con số mà chủ biết (ví dụ thị phần của công ty ở một vùng).
   * `question` là câu hỏi duy nhất xin con số đó (cũng có trong `openQuestions`); chủ trả lời thì lần tổng hợp sau xếp lại loại này.
   * Màn hình ghi "Chờ số từ anh/chị".
   */
  awaiting?: { question: string; unit?: string };
}
export const KindReviewSchema: z.ZodType<KindReview> = z.object({
  directionKind: z.enum(DIRECTION_KINDS),
  kept: z.boolean(),
  line: z.string().min(1).max(700),
  basis: z.array(ElementIdSchema).max(12).optional(),
  awaiting: z.object({ question: z.string().min(1).max(300), unit: z.string().max(40).optional() }).optional(),
});

export interface DossierItem {
  elementId: ElementId;
  status: DossierStatus;
  /** Tiếng Việt thường, 1 đến 3 câu. */
  summary: string;
  figures?: DossierFigure[];
  sources?: DossierSource[];
  /** Với `inferred`: mã các yếu tố khác hoặc đường dẫn nguồn mà suy ra từ đó. */
  basis?: string[];
  affects?: AffectsLine[];
  entries?: DossierEntry[];
  /** Chỉ F4: cả 8 loại hướng đi theo khung, xếp theo quy mô lợi ích từ lớn đến nhỏ, mỗi loại có dòng giữ hay bỏ. */
  kindsConsidered?: KindReview[];
  /** Ngày của dữ kiện mới nhất trong yếu tố (YYYY-MM-DD, YYYY-MM hoặc YYYY). */
  asOf?: string;
  /** true với gợi ý của AI mà chủ chưa xác nhận (nhóm D, nháp tầm nhìn): màn hình ghi rõ "gợi ý". */
  suggested?: boolean;
}

export const DossierItemSchema: z.ZodType<DossierItem> = z
  .object({
    elementId: ElementIdSchema,
    status: DossierStatusSchema,
    summary: z.string().min(1).max(1200),
    figures: z.array(DossierFigureSchema).max(40).optional(),
    sources: z.array(DossierSourceSchema).max(12).optional(),
    basis: z.array(z.string().min(1).max(2000)).max(20).optional(),
    affects: z.array(AffectsLineSchema).max(AFFECTS_LINES.length).optional(),
    entries: z.array(DossierEntrySchema).max(40).optional(),
    kindsConsidered: z.array(KindReviewSchema).max(DIRECTION_KINDS.length).optional(),
    asOf: z.string().max(32).optional(),
    suggested: z.boolean().optional(),
  })
  .superRefine((item, ctx) => {
    const sources = item.sources?.length ?? 0;
    if (item.status === 'sourced' && sources === 0) {
      ctx.addIssue({ code: 'custom', path: ['sources'], message: 'yếu tố sourced cần ít nhất một đường dẫn nguồn' });
    }
    if (item.status === 'inferred' && !item.basis?.length) {
      ctx.addIssue({ code: 'custom', path: ['basis'], message: 'yếu tố inferred cần ghi căn cứ' });
    }
    if ((item.figures?.length ?? 0) > 0 && item.status !== 'owner' && sources === 0) {
      ctx.addIssue({ code: 'custom', path: ['figures'], message: 'số liệu không nguồn chỉ được có khi chủ nói (status owner)' });
    }
    if (item.status === 'missing' && ((item.figures?.length ?? 0) > 0 || sources > 0)) {
      ctx.addIssue({ code: 'custom', path: ['status'], message: 'yếu tố missing không mang số liệu hay nguồn' });
    }
  });

export interface OpenQuestion {
  elementId: ElementId;
  /** Một việc duy nhất, tiếng Việt thường. */
  question: string;
  /** true với số tiền: chủ được trả lời bằng khoảng. */
  acceptsRange: boolean;
  unit?: string;
  /** Một dòng: vì sao cần. */
  why: string;
  /** Một câu thường, không thuật ngữ: con số này là gì trong việc hằng ngày. Thẻ câu hỏi hiện câu này trước câu hỏi. */
  explain?: string;
  /** Một câu trả lời mẫu, hiện làm chữ mờ trong ô nhập. */
  example?: string;
  /** App sẽ tính gì từ câu trả lời; một dòng nhạt dưới ô nhập. */
  computes?: string;
  priority: 1 | 2 | 3;
  /** Câu hỏi xin con số còn thiếu của một loại hướng đi (`KindReview.awaiting`); trả lời thì gửi lại qua `ResearchRequest.ownerAnswers`. */
  directionKind?: DirectionKind;
}
export const OpenQuestionSchema: z.ZodType<OpenQuestion> = z.object({
  elementId: ElementIdSchema,
  question: z.string().min(1).max(400),
  acceptsRange: z.boolean(),
  unit: z.string().max(40).optional(),
  why: z.string().min(1).max(300),
  explain: z.string().min(1).max(400).optional(),
  example: z.string().min(1).max(120).optional(),
  computes: z.string().min(1).max(300).optional(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  directionKind: z.enum(DIRECTION_KINDS).optional(),
});

/** Bốn lượt tìm web, lượt tổng hợp, và việc đọc website làm hạt giống. */
export const DOSSIER_GROUPS = ['site', 'macro', 'industry', 'company', 'regulation', 'synthesis'] as const;
export type DossierGroup = (typeof DOSSIER_GROUPS)[number];
export const DossierGroupSchema: z.ZodType<DossierGroup> = z.enum(DOSSIER_GROUPS);

export interface DossierFailure {
  group: DossierGroup;
  /** Tiếng Việt thường; không chứa lỗi thô hay khóa. */
  message: string;
  /**
   * Các yếu tố lượt này chưa đọc được (lượt tìm lỗi, hết giờ, hoặc trả về sai dạng). Chúng vắng trong `items`,
   * không phải "không tìm thấy": màn hình hiện dòng thử lại thay vì hỏi chủ, và gửi `retry: [group]` để làm lại.
   */
  elementIds?: ElementId[];
  /** `CEO_AI_QUOTA` khi nhóm chưa chạy vì dịch vụ AI tạm dừng (hết số dư, hạn mức hay khóa): màn hình nói một lần, không lặp ở từng yếu tố. */
  code?: 'CEO_AI_QUOTA';
}
export const DossierFailureSchema: z.ZodType<DossierFailure> = z.object({
  group: DossierGroupSchema,
  message: z.string().min(1).max(400),
  elementIds: z.array(ElementIdSchema).max(ELEMENT_IDS.length).optional(),
  code: z.literal('CEO_AI_QUOTA').optional(),
});

export interface DossierIndustry {
  label: string;
  /** Một trong 5 loại hình đang có trong động cơ. */
  archetype: ArchetypeId;
  /** Mã ngành VSIC nếu tìm được. */
  vsic?: string;
}

export interface Dossier {
  id: string;
  host: string;
  companyName: string;
  industry: DossierIndustry;
  /** ISO 8601. */
  createdAt: string;
  items: DossierItem[];
  openQuestions: OpenQuestion[];
  failures: DossierFailure[];
  /** Phần nào của hồ sơ lấy từ bộ nhớ đệm chung thay vì tìm mới. */
  cached?: { macro?: boolean; industry?: boolean; company?: boolean };
}

export const DossierSchema: z.ZodType<Dossier> = z
  .object({
    id: z.string().min(1).max(80),
    host: z.string().min(1).max(253),
    companyName: z.string().min(1).max(300),
    industry: z.object({
      label: z.string().min(1).max(200),
      archetype: Archetype,
      vsic: z.string().max(20).optional(),
    }),
    createdAt: z.string().min(1).max(40),
    items: z.array(DossierItemSchema).max(ELEMENT_IDS.length),
    openQuestions: z.array(OpenQuestionSchema).max(24),
    failures: z.array(DossierFailureSchema).max(12),
    cached: z
      .object({ macro: z.boolean().optional(), industry: z.boolean().optional(), company: z.boolean().optional() })
      .optional(),
  })
  .superRefine((d, ctx) => {
    const seen = new Set<string>();
    d.items.forEach((item, i) => {
      if (seen.has(item.elementId)) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'elementId'], message: `trùng yếu tố ${item.elementId}` });
      }
      seen.add(item.elementId);
    });
  });

/** Mọi yếu tố trong hồ sơ, theo mã; yếu tố chưa có dòng nào thì vắng. */
export function dossierItemMap(dossier: Pick<Dossier, 'items'>): Map<ElementId, DossierItem> {
  return new Map(dossier.items.map((item) => [item.elementId, item]));
}

/** Đếm số dòng theo trạng thái trong một nhóm; yếu tố vắng tính là `missing`. */
export function countByStatus(dossier: Pick<Dossier, 'items'>, letter: ElementGroupLetter): Record<DossierStatus, number> {
  const out: Record<DossierStatus, number> = { sourced: 0, inferred: 0, owner: 0, missing: 0 };
  const map = dossierItemMap(dossier);
  for (const id of elementsOfGroup(letter)) out[map.get(id)?.status ?? 'missing'] += 1;
  return out;
}

// ---------------------------------------------------------------------------
// Đường nghiên cứu: POST /api/ceo/companies/:id/aop/research (luồng sự kiện) và GET .../research/:jobId
// ---------------------------------------------------------------------------

export interface ResearchRequest {
  /** Địa chỉ website của công ty. Cần `url` hoặc `text` (hoặc `jobId` cùng `retry`, khi địa chỉ lấy từ việc trước). */
  url?: string;
  /** Lời kể về công ty khi chưa có website. */
  text?: string;
  /** true: tìm mới phần công ty và quy định, bỏ bộ nhớ đệm 7 ngày theo tên miền. */
  refresh?: boolean;
  /**
   * Chỉ làm lại các nhóm này và giữ nguyên phần còn lại của hồ sơ trước. Nhóm nào còn dòng vắng thì chỉ chạy lại
   * các lát chứa dòng đó. Không có hồ sơ trước cho tên miền này thì chạy đầy đủ.
   */
  retry?: ResearchRetryGroup[];
  /** Việc trước cần dựa vào khi `retry`; không nêu thì lấy việc xong gần nhất của công ty và tên miền này. */
  jobId?: string;
  /** Con số chủ trả lời cho `KindReview.awaiting`; lần tổng hợp này coi đó là số chủ nói và xếp lại loại hướng đi. */
  ownerAnswers?: OwnerKindAnswer[];
}
export interface OwnerKindAnswer {
  directionKind: DirectionKind;
  /** Câu trả lời của chủ, kèm đơn vị, ví dụ "khoảng 18% thị phần miền Bắc". */
  answer: string;
}
export const RESEARCH_RETRY_GROUPS = ['macro', 'industry', 'company', 'regulation', 'synthesis'] as const;
export type ResearchRetryGroup = (typeof RESEARCH_RETRY_GROUPS)[number];
export const ResearchRequestSchema: z.ZodType<ResearchRequest> = z
  .object({
    url: z.string().trim().min(1).max(2000).optional(),
    text: z.string().trim().min(1).max(4000).optional(),
    refresh: z.boolean().optional(),
    retry: z.array(z.enum(RESEARCH_RETRY_GROUPS)).min(1).max(RESEARCH_RETRY_GROUPS.length).optional(),
    jobId: z.string().trim().min(1).max(80).optional(),
    ownerAnswers: z.array(z.object({ directionKind: z.enum(DIRECTION_KINDS), answer: z.string().trim().min(1).max(200) })).max(DIRECTION_KINDS.length).optional(),
  })
  .refine((r) => Boolean(r.url || r.text || (r.jobId && r.retry?.length)), { message: 'cần url hoặc text, hoặc jobId cùng retry' });

/** Các phần của một lượt nghiên cứu, theo thứ tự màn hình chờ hiện: website, rồi bốn phần chạy song song, rồi tổng hợp. */
export const RESEARCH_SECTIONS = ['site', 'macro', 'industry', 'company', 'regulation', 'synthesis'] as const;
export type ResearchSection = (typeof RESEARCH_SECTIONS)[number];

/** `start` bắt đầu một phần, `search` và `read` là từng lần tìm hoặc mở trang, `done` xong phần, `failed` phần chưa đọc được. */
export const RESEARCH_PHASES = ['start', 'search', 'read', 'done', 'failed'] as const;
export type ResearchPhase = (typeof RESEARCH_PHASES)[number];

/**
 * Một dòng tiến độ. `label` luôn là câu tiếng Việt đầy đủ (máy khách cũ chỉ cần nó); các trường còn lại là thêm
 * cho màn hình chờ vẽ tiến độ và đều có thể vắng.
 */
export interface ResearchStep {
  label: string;
  section?: ResearchSection;
  phase?: ResearchPhase;
  /** Câu đang tìm (phase `search`), đã bỏ địa chỉ web. */
  query?: string;
  /** Trang đang đọc (phase `read`): chỉ tên miền và tên tệp, không có tham số. */
  source?: { title?: string; host: string };
  /** Số yếu tố tìm được ở phần này (phase `done`). */
  count?: number;
  /** Số dòng đã có trong hồ sơ lúc này, trên tổng 87. */
  landed?: number;
  total?: number;
}

export type ResearchErrorCode = 'CEO_AI_QUOTA' | 'research_masker_lost';

/** Các sự kiện của luồng: `job` đi trước để máy khách giữ mã việc mà nối lại khi tải lại trang. */
export type ResearchStreamEvent =
  | { type: 'job'; jobId: string }
  | ({ type: 'step' } & ResearchStep)
  | { type: 'item'; item: DossierItem }
  | { type: 'done'; dossier: Dossier }
  | { type: 'error'; message: string; code?: ResearchErrorCode };

/** Phản hồi của GET .../research/:jobId (không kèm luồng). */
export interface ResearchJobSnapshot {
  id: string;
  host: string;
  status: 'running' | 'done' | 'error';
  steps: string[];
  /** Cùng thứ tự và cùng số dòng với `steps`; mỗi dòng mang thêm phần, giai đoạn và tiến độ. */
  stepEvents?: ResearchStep[];
  items: DossierItem[];
  failures: DossierFailure[];
  dossier?: Dossier;
  /** Lý do việc nghiên cứu lỗi (status 'error'), cùng tên với lúc lưu việc. */
  errorMessage?: string;
  /** `CEO_AI_QUOTA` khi việc lỗi vì dịch vụ AI tạm dừng; `research_masker_lost` khi mất bảng ánh xạ PII trong bộ nhớ. */
  errorCode?: ResearchErrorCode;
  /** Cùng nội dung với `errorMessage`, giữ cho các bản giao diện cũ đọc `message`. */
  message?: string;
}
