import { z } from 'zod';
import type { FactEntry, FactKey, IntakeCompanyProfile } from './intake';
import type { SectorId } from './sector';

/**
 * Hợp đồng của lớp trí tuệ nhân tạo ở rìa: đọc website, hiểu câu gõ trong khung chat, trả lời có căn cứ.
 * Động cơ tính vẫn là nơi duy nhất sinh ra con số; mô hình chỉ đọc chữ và viết lời, mọi con số nó nêu đều
 * phải có mặt trong chữ nguồn (trang web, câu anh/chị gõ, bộ số động cơ đã tính).
 * Ghi chú đầy đủ: deploy/cloudflare/AI-CONTRACT.md.
 */

/** Nhãn nguồn ghi vào ô số lấy từ website (khác nhãn "Từ website công khai" của bộ đọc luật). */
export const AI_WEBSITE_SOURCE = 'Từ website công khai';
export const AI_UNDERSTAND_SOURCE = 'Từ lời kể';

/** Mọi mã lỗi riêng của lớp này; mã khác dùng lại mã CEO_* đang có. */
export const AI_ERROR_CODES = ['CEO_AI_UNAVAILABLE', 'CEO_AI_INVALID'] as const;

// ---------------------------------------------------------------------------
// 1. Đọc website: POST /api/ceo/companies/:id/aop/ingest {kind:'website'}
// ---------------------------------------------------------------------------

/** Trích dẫn nguyên văn từ trang web làm bằng chứng cho một mục. */
export interface AiEvidence {
  /** Tên mục: name, sectorId, archetype, industry, products, channels, customers, location, staff, branches... */
  field: string;
  /** Chuỗi con nguyên văn của chữ trang web; máy chủ bỏ mục nào không có trích dẫn khớp. */
  quote: string;
}

/** Một con số quy mô nêu ngay trên trang (không bao giờ là số tài chính). */
export interface AiScaleHint {
  kind: 'staff' | 'branches' | 'factories' | 'stores' | 'years';
  value: number;
  /** true khi trang nói "130+", "hơn 50": con số là mức sàn, giữ nguyên, không làm tròn lên. */
  floor: boolean;
  quote: string;
}

/** Phần thêm tùy chọn trong phản hồi đọc website; máy khách cũ bỏ qua nó vẫn chạy. */
export interface AiWebsiteMeta {
  /** Mô hình đã đọc; 'rules' khi mô hình lỗi và bộ đọc theo luật cũ được dùng. */
  model: string;
  evidence: AiEvidence[];
  /** Địa chỉ các trang đã đọc (trang chủ, tối đa 2 trang giới thiệu/sản phẩm cùng tên miền). */
  pagesRead: string[];
  sectorId?: SectorId | null;
  products?: string[];
  scaleHints?: AiScaleHint[];
  /** true khi kết quả lấy từ bộ nhớ đệm 7 ngày theo tên miền. */
  cached?: boolean;
}

export const AI_WEBSITE_FIELDS = [
  'name',
  'sectorId',
  'archetype',
  'industry',
  'products',
  'channels',
  'customers',
  'location',
] as const;

export const AiEvidenceSchema = z.object({
  field: z.string().min(1).max(40),
  quote: z.string().min(2).max(400),
});

export const AiScaleHintSchema = z.object({
  kind: z.enum(['staff', 'branches', 'factories', 'stores', 'years']),
  value: z.number().int().min(0).max(1_000_000),
  floor: z.boolean(),
  quote: z.string().min(2).max(400),
});

/** Kết quả thô mô hình phải trả (đã ép bằng JSON schema); máy chủ còn kiểm từng trích dẫn và con số. */
export const AiWebsiteExtractionSchema = z.object({
  name: z.string().max(160).nullable(),
  sectorId: z.string().nullable(),
  archetype: z
    .enum(['manufacturing_b2b', 'trade_retail', 'service_education', 'project_agency', 'saas'])
    .nullable(),
  industry: z.string().max(200).nullable(),
  products: z.array(z.string().max(120)).max(12),
  channels: z.string().max(300).nullable(),
  customers: z.string().max(300).nullable(),
  location: z.string().max(160).nullable(),
  scaleHints: z.array(AiScaleHintSchema).max(8),
  evidence: z.array(AiEvidenceSchema).max(24),
});
export type AiWebsiteExtraction = z.infer<typeof AiWebsiteExtractionSchema>;

// ---------------------------------------------------------------------------
// 2. Hiểu câu gõ: POST /api/ceo/companies/:id/aop/understand
// ---------------------------------------------------------------------------

/** Khóa số của bộ số khởi đầu (FactKey) và các mục hồ sơ chữ mà một câu gõ được phép đổi. */
export const AI_FACT_KEYS = [
  'name',
  'revenue',
  'grossMargin',
  'fixedCost',
  'cash',
  'wc',
  'staff',
  'volume',
] as const satisfies readonly FactKey[];
export const AI_PROFILE_KEYS = [
  'name',
  'industry',
  'products',
  'channels',
  'customers',
  'location',
  'sectorId',
] as const;
export type AiProfileKey = (typeof AI_PROFILE_KEYS)[number];
export type AiUpdateKey = FactKey | AiProfileKey;

export const AI_INTENTS = ['answer', 'correction', 'story', 'question', 'other'] as const;
/**
 * answer: trả lời đúng câu đang hỏi; correction: sửa điều đã ghi; story: kể thêm về công ty;
 * question: hỏi "vì sao, từ đâu, nên làm gì"; other: không phải các loại trên.
 */
export type AiIntent = (typeof AI_INTENTS)[number];

export interface AiUpdate {
  key: AiUpdateKey;
  /**
   * Số ở khóa số được quy về đúng đơn vị của ô trong `facts`: tiền theo TỶ đồng (28 tỷ → 28;
   * 450 triệu → 0.45), grossMargin theo %, staff là số người. Khóa chữ là chuỗi.
   * Máy chủ chỉ giữ số đọc ra được từ chính câu anh/chị gõ.
   */
  value: number | string;
  unit?: string;
  /** Đoạn nguyên văn trong câu gõ làm căn cứ ("45 người", "28 tỷ"). */
  quote: string;
}

export interface AiUnderstandRequest {
  text: string;
  profile: IntakeCompanyProfile;
  facts: Record<FactKey, FactEntry>;
  /** Câu app vừa hỏi; `factKey` có khi đó là một câu hỏi lấy số. */
  lastQuestion?: { factKey?: FactKey; text: string };
}

export interface AiUnderstandResponse {
  intent: AiIntent;
  updates: AiUpdate[];
  /** Với intent 'question': chính câu hỏi đã được làm rõ, để gọi tiếp /advise hoặc trả lời theo bảng. */
  question?: string;
  /** Một câu xác nhận đã đổi gì, viết sẵn bằng tiếng Việt thường; có thể rỗng. */
  reply?: string;
  /** 'ai' khi mô hình đọc, 'rules' khi mô hình lỗi và parseCorrection/inferIntakeFromFreeText được dùng. */
  source: 'ai' | 'rules';
  model?: string;
}

export const AiUnderstandRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  profile: z.record(z.unknown()),
  facts: z.record(z.unknown()),
  lastQuestion: z
    .object({
      factKey: z.enum(AI_FACT_KEYS).optional(),
      text: z.string().max(400),
    })
    .optional(),
});

// ---------------------------------------------------------------------------
// 3. Trả lời có căn cứ: POST /api/ceo/companies/:id/aop/advise
// ---------------------------------------------------------------------------

export interface AiAdviseNumber {
  label: string;
  /** Con số đúng như màn hình đang hiện, kèm đơn vị: "28 tỷ", "3,2 tháng", "40%". */
  text: string;
}

export interface AiAdviseContext {
  /** Số do động cơ tính. */
  numbers: AiAdviseNumber[];
  /** Các dòng "tính thế nào" của động cơ. */
  trace: string[];
  /** Nguồn từng số (anh/chị nói, ước theo ngành, từ tệp). */
  sources: string[];
}

export interface AiAdviseRequest {
  question: string;
  context: AiAdviseContext;
}

export interface AiAdviseResponse {
  answer: string;
  /** 'ai' khi mô hình viết và mọi con số khớp bộ số; 'template' khi dùng câu trả lời mẫu theo bảng. */
  source: 'ai' | 'template';
  model?: string;
}

export const AiAdviseRequestSchema = z.object({
  question: z.string().trim().min(1).max(1000),
  context: z.object({
    numbers: z.array(z.object({ label: z.string().max(120), text: z.string().max(80) })).max(60),
    trace: z.array(z.string().max(400)).max(40),
    sources: z.array(z.string().max(200)).max(40),
  }),
});

/** Phần `ai` tùy chọn trong phản hồi ingest website. */
export type AiWebsiteIngestExtra = { ai?: AiWebsiteMeta };
