import { aop } from 'librechat-data-provider';

export interface ChatInput {
  question: string;
  host?: string;
  jobId?: string;
  history: aop.AiChatTurn[];
  facts: string[];
  masker?: aop.PiiMasker;
}

/**
 * Chỗ DUY NHẤT đọc yêu cầu chat: kiểm dạng, giả danh 9 nhóm thông tin cá nhân theo chuẩn An Thái
 * ([KH_n], [SDT_n], [EMAIL_n]...), rồi mới đến lời nhắc hay câu tìm web; phản hồi ghép ngược trên máy chủ.
 */
export function parseChatRequest(body: unknown, directory?: aop.PiiDirectory): ChatInput | null {
  const parsed = aop.AiChatRequestSchema.safeParse(body);
  if (!parsed.success) return null;
  const r = parsed.data;
  const masker = aop.createPiiMasker(directory);
  const out: ChatInput = {
    question: masker.mask(r.question),
    ...(r.host ? { host: r.host } : {}),
    ...(r.jobId ? { jobId: r.jobId } : {}),
    history: (r.history ?? [])
      .slice(-aop.AI_CHAT_HISTORY_MAX)
      .map((t) => ({ role: t.role, text: masker.mask(t.text) })),
    facts: (r.facts ?? []).map((f) => masker.mask(f)),
    masker,
  };
  aop.logScrub('ceo_free_chat', masker);
  return out;
}

/** Chế độ hồ sơ khi yêu cầu bật `stream: true`; không có thì đường `/advise` chạy như cũ. */
export const wantsChat = (body: unknown): boolean =>
  Boolean(body && typeof body === 'object' && (body as { stream?: unknown }).stream === true);
