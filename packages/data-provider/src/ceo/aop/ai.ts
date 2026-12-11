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
export const AI_ERROR_CODES = ['CEO_AI_UNAVAILABLE', 'CEO_AI_INVALID', 'CEO_AI_QUOTA'] as const;

/**
 * Nhà cung cấp AI từ chối vì hết số dư, hết hạn mức hay sai khóa (401, 402, 403, hay mã trong thân nói số dư, hạn mức, khóa).
 * Việc dừng sau lần gọi đầu, không thử lại; phần đã xong giữ nguyên. Mỗi nhóm chưa chạy mang đúng câu này và mã `CEO_AI_QUOTA`,
 * để màn hình nói một lần thay vì lặp ở từng yếu tố.
 */
export const AI_QUOTA_CODE = 'CEO_AI_QUOTA';
export const AI_QUOTA_REASON = 'Dịch vụ AI đang tạm dừng, phần này chưa chạy. Hồ sơ giữ nguyên phần đã xong; chạy lại khi dịch vụ mở lại.';
/** Câu báo trong trò chuyện, một lần khi mới thấy dịch vụ AI tạm dừng (cho tới khi một lần gọi thành công). Câu của việc tìm hiểu vẫn là `AI_QUOTA_REASON`. */
export const AI_QUOTA_NOTICE = 'Dịch vụ AI đang tạm dừng: câu hỏi tự do chờ dịch vụ mở lại, số trong hồ sơ vẫn xem và sửa được.';
/** Câu trả lời cho một câu hỏi khi dịch vụ AI đang tạm dừng và chủ đã được báo; không bao giờ đi cùng `AI_QUOTA_NOTICE` trong một tin. */
export const AI_QUOTA_ASK = 'Câu này cần dịch vụ AI, đang tạm dừng. Anh/chị hỏi lại sau.';
/** Một câu báo tạm dừng bất kỳ (việc tìm hiểu, báo một lần, trả lời câu hỏi). */
export const AI_QUOTA_LINES = [AI_QUOTA_REASON, AI_QUOTA_NOTICE, AI_QUOTA_ASK] as const;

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
  /** Trang liên kết đã nêu con số này; vắng khi con số nằm ngay trên trang chủ. */
  url?: string;
}

/** Dấu hiệu công ty không nhỏ đọc từ trang (mã chứng khoán, quan hệ cổ đông, tập đoàn); không phải số tiền hay số người. */
export interface AiSizeSigns {
  listed?: boolean;
  group?: boolean;
  /** Lời trên trang cho thấy dấu hiệu đó. */
  quote?: string;
  /** Trang liên kết có dấu hiệu đó; vắng khi nó nằm ngay trên trang chủ. */
  url?: string;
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
  /** Có khi trang cho thấy công ty niêm yết hoặc là tập đoàn: số người và doanh thu không được ước theo ngành. */
  size?: AiSizeSigns;
  /** true khi kết quả lấy từ bộ nhớ đệm 7 ngày theo tên miền. */
  cached?: boolean;
  /** `CEO_AI_QUOTA` khi dịch vụ AI từ chối vì tài khoản: kết quả là bộ đọc theo luật, không lưu đệm. */
  code?: 'CEO_AI_QUOTA';
  /** Câu báo đi cùng `code` (`AI_QUOTA_REASON`), để màn hình nói một lần. */
  notice?: string;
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
  /** `CEO_AI_QUOTA` khi dịch vụ AI từ chối vì tài khoản: kết quả theo luật giữ nguyên, `reply` có thêm câu lý do. */
  code?: 'CEO_AI_QUOTA';
  /** Câu báo dịch vụ tạm dừng, khi máy chủ gửi riêng khỏi `reply`. */
  notice?: string;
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
  /** `CEO_AI_QUOTA` khi dịch vụ AI từ chối vì tài khoản (hết số dư, hạn mức, khóa): câu trả lời là câu mẫu kèm `AI_QUOTA_REASON`, và không có lần gọi nào sau lần đầu. */
  code?: 'CEO_AI_QUOTA';
}

export const AiAdviseRequestSchema = z.object({
  question: z.string().trim().min(1).max(1000),
  context: z.object({
    numbers: z.array(z.object({ label: z.string().max(120), text: z.string().max(80) })).max(60),
    trace: z.array(z.string().max(400)).max(40),
    sources: z.array(z.string().max(200)).max(40),
  }),
});

// ---------------------------------------------------------------------------
// 3b. Chat tự do dựa trên hồ sơ nghiên cứu: cùng đường /aop/advise, thêm `stream: true`
// ---------------------------------------------------------------------------

/** Số lượt gần nhất máy khách gửi lại làm trí nhớ hội thoại. */
export const AI_CHAT_HISTORY_MAX = 8;
/** Số câu "anh/chị nói" giữ lại làm dữ kiện cho các lượt sau. */
export const AI_CHAT_FACTS_MAX = 20;

export interface AiChatTurn {
  role: 'owner' | 'adviser';
  text: string;
}

/**
 * `stream: true` bật chế độ hồ sơ: máy chủ trả luồng `text/event-stream` thay cho JSON một lần. Không có `stream`
 * thì đường này chạy đúng như cũ (`AiAdviseRequest`). `context` không cần: hồ sơ do máy chủ nạp.
 */
export interface AiChatRequest {
  question: string;
  stream: true;
  /** Tên miền của website đã chạy nghiên cứu (hồ sơ mới nhất của công ty và tên miền đó); hay `jobId` của một việc cụ thể. */
  host?: string;
  jobId?: string;
  /** Tối đa `AI_CHAT_HISTORY_MAX` lượt gần nhất, cũ trước mới sau, không gồm câu hỏi hiện tại. */
  history?: AiChatTurn[];
  /** Các câu anh/chị đã nói ở lượt trước (lấy từ `ownerFacts` của các sự kiện `done` trước). */
  facts?: string[];
}

export type AiChatRoute = 'dossier' | 'web' | 'owner';

export interface AiChatCitation {
  kind: 'dossier' | 'web';
  /** Mã yếu tố (B5, E1...) khi kind là dossier. */
  elementId?: string;
  title: string;
  /** Vắng khi yếu tố của hồ sơ không có trang nguồn riêng (suy ra từ các yếu tố khác). */
  url?: string;
  /** Ngày hay kỳ của nguồn, đúng như hồ sơ hay trang ghi. */
  publishedAt?: string;
}

/** Một số cần chủ cho: một câu hỏi duy nhất, như `OpenQuestion`. */
export interface AiChatAsk {
  question: string;
  unit?: string;
}

/** Một phép tính do code làm; mọi số trong `text` ra từ số có nguồn hay số chủ nói. */
export interface AiChatComputed {
  label: string;
  text: string;
}

export interface AiChatStep {
  label: string;
  phase?: 'dossier' | 'compute' | 'search' | 'read' | 'check';
  query?: string;
  source?: { title?: string; host: string };
}

export interface AiChatDone extends AiAdviseResponse {
  route: AiChatRoute;
  citations: AiChatCitation[];
  asks: AiChatAsk[];
  computed: AiChatComputed[];
  /** Câu anh/chị nói ở lượt này mà các lượt sau cần nhớ; máy khách nối vào `facts`. */
  ownerFacts: string[];
  /** Mã kiểm đã làm rơi câu nào hay đổi câu trả lời: sourced_or_asked, latest, own_scale, scope, unit. */
  checks: string[];
  usage?: { input: number; output: number; calls: number };
}

export type AiChatEvent =
  | ({ type: 'step' } & AiChatStep)
  | ({ type: 'done' } & AiChatDone)
  | { type: 'error'; code: string };

export const AiChatRequestSchema = z.object({
  question: z.string().trim().min(1).max(1000),
  stream: z.literal(true),
  host: z.string().trim().min(1).max(253).optional(),
  jobId: z.string().trim().min(1).max(80).optional(),
  history: z
    .array(z.object({ role: z.enum(['owner', 'adviser']), text: z.string().max(2000) }))
    .max(AI_CHAT_HISTORY_MAX)
    .optional(),
  facts: z.array(z.string().trim().min(1).max(400)).max(AI_CHAT_FACTS_MAX).optional(),
});

/** Phần `ai` tùy chọn trong phản hồi ingest website. */
export type AiWebsiteIngestExtra = { ai?: AiWebsiteMeta };
