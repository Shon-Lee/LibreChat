import { aop } from 'librechat-data-provider';

import { CeoAiError } from './types';

/** Thân phản hồi nói số dư, hạn mức, thanh toán hay khóa: nhà cung cấp từ chối vì tài khoản, không phải vì yêu cầu. */
const ACCOUNT = /insufficient[_ ]?(balance|quota|funds|credit)|balance|quota|billing|payment|credit|exhaust|api[_ -]?key|unauthori[sz]ed/i;

/**
 * Phản hồi lỗi của nhà cung cấp có phải do tài khoản (hết số dư, hết hạn mức, sai khóa) không. 401, 402, 403 luôn là vậy;
 * mã khác (429 ...) chỉ khi thân nói số dư hay hạn mức. Đọc tối đa 2.000 ký tự thân, không bao giờ đưa thân ra ngoài.
 */
export async function accountRefusal(res: Response): Promise<CeoAiError | null> {
  const text = await res.text().then((t) => t.slice(0, 2000), () => '');
  const account = [401, 402, 403].includes(res.status) || (res.status === 429 && /balance|quota|billing|credit|exhaust/i.test(text)) || (res.status >= 400 && res.status < 500 && ACCOUNT.test(text) && /insufficient|balance|quota|billing|api[_ -]?key/i.test(text));
  return account ? new CeoAiError('CEO_AI_QUOTA', `http ${res.status}`) : null;
}

export const isQuota = (error: unknown): boolean => error instanceof CeoAiError && error.code === 'CEO_AI_QUOTA';

/**
 * Câu của đường trả lời bằng luật khi dịch vụ AI tạm dừng: giữ câu luật và thêm đúng một lần câu lý do chung (`AI_QUOTA_REASON`).
 * `replace` khi câu luật chỉ là "chưa hiểu" (luật không có gì để nói): chỉ còn câu lý do, không để chủ tưởng mình hỏi sai.
 */
export function withPause(text: string, replace = false): string {
  const base = replace ? '' : text.trim();
  return base.includes(aop.AI_QUOTA_REASON) ? base : [base, aop.AI_QUOTA_REASON].filter(Boolean).join(' ');
}
