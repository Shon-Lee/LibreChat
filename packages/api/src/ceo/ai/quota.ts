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

/** Tin đã có một câu báo tạm dừng (việc tìm hiểu, báo một lần hay trả lời câu hỏi). */
export const isPauseLine = (text: string | undefined): boolean => Boolean(text) && aop.AI_QUOTA_LINES.some((line) => text!.includes(line));

/**
 * Câu báo cho một câu trả lời khi dịch vụ tạm dừng: `AI_QUOTA_NOTICE` lần đầu, `AI_QUOTA_ASK` khi tin trước của trợ lý
 * (`previous`) đã là câu báo tạm dừng, để cùng một ý không hiện hai lần liền nhau.
 */
export const pauseLine = (previous?: string): string => (isPauseLine(previous) ? aop.AI_QUOTA_ASK : aop.AI_QUOTA_NOTICE);

/**
 * Câu của đường trả lời bằng luật khi dịch vụ AI tạm dừng: giữ câu luật và thêm đúng một câu báo (`sentence`, mặc định
 * `AI_QUOTA_ASK`); không thêm khi tin đã có một câu báo, nên hai câu báo không bao giờ chồng trong một tin.
 * `replace` khi câu luật chỉ là "chưa hiểu" (luật không có gì để nói): chỉ còn câu báo, không để chủ tưởng mình hỏi sai.
 */
export function withPause(text: string, replace = false, sentence: string = aop.AI_QUOTA_ASK): string {
  const base = replace ? '' : text.trim();
  return isPauseLine(base) ? base : [base, sentence].filter(Boolean).join(' ');
}
