import { aop } from 'librechat-data-provider';

export interface ChatInput {
  question: string;
  host?: string;
  jobId?: string;
  history: aop.AiChatTurn[];
  facts: string[];
}

/** Một lần bỏ thông tin cá nhân (tên, điện thoại, email, số định danh) cho mọi chữ sắp rời máy chủ: câu hỏi, lượt trước, câu anh/chị nói. */
const clean = (text: string): string => aop.stripPersonalInfo(text).cleaned;

/**
 * Chỗ DUY NHẤT đọc yêu cầu chat: kiểm dạng, lọc thông tin cá nhân, rồi mới đến lời nhắc hay câu tìm web.
 * Chặn ở đây nên không đường nào của bộ chat nhận chữ chưa lọc.
 */
export function parseChatRequest(body: unknown): ChatInput | null {
  const parsed = aop.AiChatRequestSchema.safeParse(body);
  if (!parsed.success) return null;
  const r = parsed.data;
  return {
    question: clean(r.question),
    ...(r.host ? { host: r.host } : {}),
    ...(r.jobId ? { jobId: r.jobId } : {}),
    history: (r.history ?? []).slice(-aop.AI_CHAT_HISTORY_MAX).map((t) => ({ role: t.role, text: clean(t.text) })),
    facts: (r.facts ?? []).map(clean),
  };
}

/** Chế độ hồ sơ khi yêu cầu bật `stream: true`; không có thì đường `/advise` chạy như cũ. */
export const wantsChat = (body: unknown): boolean => Boolean(body && typeof body === 'object' && (body as { stream?: unknown }).stream === true);
