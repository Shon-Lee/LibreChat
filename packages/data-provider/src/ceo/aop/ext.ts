import { z } from 'zod';
import { Prov, Range } from './prov';

/**
 * Các trường tùy chọn của Company cho hồ sơ nghiên cứu, khẩu vị rủi ro (D), ràng buộc cứng (E)
 * và quy mô. Tất cả tùy chọn: dữ liệu đã lưu trước đây vẫn đọc được và cho kết quả y như cũ.
 */

const Dong = z.number().int();

export const FACT_UNITS = ['dong', 'count', 'ratio', 'month'] as const;

/** Một số gốc đi vào bộ máy: có nguồn, có thể là khoảng, có thể chưa có. */
export const Fact = z.object({
  key: z.string(),
  label: z.string(),
  unit: z.enum(FACT_UNITS),
  /** Số dùng để tính. Khoảng thì là điểm giữa. Chưa có thì null. */
  value: z.number().nullable(),
  /** Khoảng anh/chị nêu. Hiển thị luôn là khoảng, không bao giờ gộp thành một số. */
  range: Range.optional(),
  prov: Prov,
});
export type FactT = z.infer<typeof Fact>;

/** Một năm báo cáo tài chính (C6). Tiền: đồng nguyên. */
export const FinYear = z.object({
  year: z.number().int(),
  revenue: Dong.optional(),
  grossProfit: Dong.optional(),
  ebit: Dong.optional(),
  net: Dong.optional(),
  interest: Dong.optional(),
  debt: Dong.optional(),
  equity: Dong.optional(),
  cash: Dong.optional(),
  /** Tiền gửi có kỳ hạn và đầu tư giữ đến đáo hạn ngắn hạn, ghi riêng ngoài `cash`; tiền thật có là `cash` cộng số này. */
  deposits: Dong.optional(),
  /** Số liệu hợp nhất cả tập đoàn hay riêng công ty mẹ. */
  consolidated: z.boolean().default(true),
  prov: Prov,
});
export type FinYearT = z.infer<typeof FinYear>;

/** Mốc so sánh ngành (B19): một con số trung vị hoặc điển hình cho nhóm ngành. */
export const BENCH_KEYS = ['gross_margin', 'debt_ebit', 'debt_equity', 'cash_months', 'top_client', 'net_margin'] as const;
export const Bench = z.object({
  key: z.enum(BENCH_KEYS),
  label: z.string(),
  value: z.number(),
  unit: z.string(),
  prov: Prov,
});
export type BenchT = z.infer<typeof Bench>;

/** Mức anh/chị chọn hoặc gợi ý cho khẩu vị rủi ro (D). */
export const POSTURE_IDS = ['D2', 'D3', 'D4', 'D5'] as const;
export const PostureItem = z.object({
  id: z.enum(POSTURE_IDS),
  label: z.string(),
  /** D2: đồng. D3: tháng. D4: lần lãi trước lãi vay. D5: tỷ lệ 0 đến 1. */
  value: z.number(),
  unit: z.string(),
  prov: Prov,
  /** Gợi ý của bộ máy, chưa phải mức anh/chị chốt. Anh/chị nhập thì mục này thành "anh/chị nói". */
  suggested: z.boolean(),
  /** Ngưỡng của Bảng 7 mà mục này nối vào (t1 đến t5), hoặc `list` nếu vào danh sách rủi ro. */
  mappedTo: z.string(),
});
export type PostureItemT = z.infer<typeof PostureItem>;

/** Mục khẩu vị không có con số để làm ngưỡng (D1, D6 đến D10): đi thẳng vào danh sách rủi ro của Bảng 7. */
export const POSTURE_NOTE_IDS = ['D1', 'D6', 'D7', 'D8', 'D9', 'D10'] as const;
export const PostureNote = z.object({
  id: z.enum(POSTURE_NOTE_IDS),
  label: z.string(),
  text: z.string(),
  prov: Prov,
});
export type PostureNoteT = z.infer<typeof PostureNote>;

export const Posture = z.object({
  items: z.array(PostureItem),
  notes: z.array(PostureNote).default([]),
  /** Mức lệch anh/chị chịu được cho từng giả định (0,1 là 10%), để dựng điểm xem lại kế hoạch. Không có thì không đặt điểm. */
  tolerances: z.record(z.string(), z.number().positive()).default({}),
});
export type PostureT = z.infer<typeof Posture>;

export const CapWindow = z.object({
  id: z.string(),
  label: z.string(),
  startMonth: z.number().int().min(1).max(12),
  endMonth: z.number().int().min(1).max(12),
  /** `launch`: không khởi động việc mới trong khoảng này. `spend`: không chi đầu tư. */
  forbids: z.enum(['launch', 'spend']),
});
export type CapWindowT = z.infer<typeof CapWindow>;

/** Ràng buộc cứng (E). Mỗi cái ghi nguồn; vượt cái nào thì cờ nêu đúng tên cái đó. */
export const Caps = z.object({
  /** E1: vốn dùng được cho đầu tư và bù thiếu tiền trong năm. */
  capital: z
    .object({ usableCash: Dong.min(0), loanHeadroom: Dong.min(0), equityCall: Dong.min(0).default(0), prov: Prov })
    .optional(),
  /** E3: số người tuyển thêm tối đa trong năm. */
  hiring: z.object({ maxNewHires: z.number().int().min(0), prov: Prov }).optional(),
  /** E5: khoảng thời gian cứng (Tết, mùa vụ, mùa tuyển sinh). */
  windows: z.array(CapWindow).default([]),
  /** E9: đội quản lý gánh được bao nhiêu việc lớn cùng lúc trong "làm ngay". */
  initiatives: z
    .object({ max: z.number().int().min(0), nowMonths: z.number().int().min(1).max(12).default(3), prov: Prov })
    .optional(),
});
export type CapsT = z.infer<typeof Caps>;

export const SCALE_KINDS = ['listed', 'group', 'private'] as const;
/** Quy mô doanh nghiệp: công ty niêm yết hoặc tập đoàn thì không bao giờ ước số người theo ngành. */
export const ScaleInfo = z.object({
  kind: z.enum(SCALE_KINDS),
  /** Số liệu gợi ý từ website hoặc hồ sơ: số người tối thiểu, số nhà máy, số chi nhánh. */
  staffFloor: z.number().int().min(0).optional(),
  factories: z.number().int().min(0).optional(),
  branches: z.number().int().min(0).optional(),
});
export type ScaleInfoT = z.infer<typeof ScaleInfo>;

/** Kế hoạch công ty đã công bố (C12), đặt cạnh kế hoạch của bộ máy ở Bảng 2. */
export const PublishedPlan = z.object({
  year: z.number().int(),
  label: z.string(),
  revenue: Dong.optional(),
  net: Dong.optional(),
  prov: Prov,
});
export type PublishedPlanT = z.infer<typeof PublishedPlan>;

/** Câu hỏi còn mở: số chưa có thì kế hoạch không đo được, và bộ máy không tự bịa. */
export const EngineQuestion = z.object({
  id: z.string(),
  elementId: z.string().optional(),
  question: z.string(),
  why: z.string(),
  explain: z.string().optional(),
  example: z.string().optional(),
  computes: z.string().optional(),
  acceptsRange: z.boolean().default(false),
});
export type EngineQuestionT = z.infer<typeof EngineQuestion>;
