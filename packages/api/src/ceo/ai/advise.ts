import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from './types';
import { isQuota, withPause } from './quota';
import { CeoAiError } from './types';

export const ADVISE_AI_TIMEOUT_MS = 60_000;

const SYSTEM = `Bạn là quân sư cho chủ một doanh nghiệp nhỏ ở Việt Nam. Trả lời câu hỏi của chủ bằng tiếng Việt thường, ngắn gọn (tối đa 120 từ), xưng "tôi", gọi "anh/chị".
Việc đầu tiên: đối chiếu điều câu hỏi cho là đúng (ví dụ "vì sao lỗ") với BỘ SỐ. Nếu bộ số cho thấy điều đó sai, câu đầu tiên của câu trả lời phải nói rõ là sai, kèm số (ví dụ "Kế hoạch hiện không lỗ: lãi ròng 631,2 triệu"), rồi mới giải thích.
Cấu trúc: một câu nói câu hỏi này nhằm mục đích gì; 2 hoặc 3 hướng làm, mỗi hướng một dòng bắt đầu bằng dấu gạch ngang; một câu cuối nói nên xem tiếp điều gì.
Quy tắc cứng:
- CHỈ được dùng các con số có trong BỘ SỐ bên dưới, viết đúng như trong đó. Không tự tính thêm, không làm tròn, không thêm số mới, không nêu số năm như 2026.
- Mỗi con số nêu ra phải đi kèm kỳ của nó, đúng như nhãn trong BỘ SỐ (ví dụ "doanh thu năm kế hoạch 29,4 tỷ", "doanh thu năm trước 28 tỷ"). Khi bộ số có hai kỳ trở lên (năm kế hoạch, năm trước), không viết "doanh thu 29,4 tỷ" trơ trọi; nhãn không nói kỳ nào thì không đoán kỳ.
- Danh sách viết mỗi ý một dòng riêng, dòng nào cũng bắt đầu bằng "- " (gạch ngang và một dấu cách). Không đánh số, không in đậm, không dùng định dạng nào khác.
- Không dùng chữ viết tắt như KPI, OKR, ROI, SWOT. Không dùng biểu tượng cảm xúc.
- Nếu bộ số chưa đủ để trả lời, nói rõ còn thiếu số nào.`;

export interface AdviseOutcome {
  answer: string;
  source: 'ai' | 'template';
  model?: string;
  code?: 'CEO_AI_QUOTA';
}

const ACRONYM = /\b(?:KPI|OKR|ROI|SWOT)\b/;
const ASKS_WHY_LOSS =
  /(?:vì sao|tại sao|sao|do đâu)[^?]*(?:(?<![\p{L}])lỗ(?![\p{L}])|thua lỗ|(?<![\p{L}])âm(?![\p{L}]))/iu;
const PROFIT_LABEL = /lãi ròng|lợi nhuận/iu;

/**
 * A question like "Vì sao năm kế hoạch lại lỗ?" can rest on a premise the numbers contradict. When the context
 * carries a net profit that is not negative, returns the sentence the answer must open with.
 */
export function falsePremiseSentence(question: string, ctx: aop.AiAdviseContext): string | null {
  if (!ASKS_WHY_LOSS.test(question)) return null;
  const profit = ctx.numbers.find((n) => PROFIT_LABEL.test(n.label));
  if (!profit || /^\s*[-\u2212]|(?<![\p{L}])(?:âm|lỗ)(?![\p{L}])/iu.test(profit.text)) return null;
  const label = profit.label.charAt(0).toLowerCase() + profit.label.slice(1);
  return `Kế hoạch hiện không lỗ: ${label} ${profit.text}.`;
}

function contextText(ctx: aop.AiAdviseContext): string {
  return [
    'BỘ SỐ (do động cơ tính):',
    ...ctx.numbers.map((n) => `- ${n.label}: ${n.text}`),
    ctx.trace.length ? '\nCÁCH TÍNH:' : '',
    ...ctx.trace.map((t) => `- ${t}`),
    ctx.sources.length ? '\nNGUỒN CỦA SỐ:' : '',
    ...ctx.sources.map((s) => `- ${s}`),
  ]
    .filter(Boolean)
    .join('\n');
}

/** Plain template from the context alone, for when neither the model nor the table answer has anything. */
export function contextTemplate(ctx: aop.AiAdviseContext): string {
  const head = ctx.numbers.slice(0, 3).map((n) => `${n.label} ${n.text}`);
  return head.length
    ? `Theo bộ số đang mở: ${head.join('; ')}. Anh/chị hỏi cụ thể hơn về một khoản để tôi chỉ rõ cách tính và nguồn của nó.`
    : 'Tôi chưa có đủ số để trả lời câu này. Anh/chị cho tôi biết doanh thu, chi phí cố định và tiền mặt trước nhé.';
}

/**
 * The model writes the answer from the engine's numbers only; any number it adds that is not in the context
 * or the question gets one retry, then the table answer (`template`) replaces it.
 */
export async function adviseGrounded(
  ai: CeoAiClient | undefined,
  req: aop.AiAdviseRequest,
  template: () => string,
  timeoutMs: number = ADVISE_AI_TIMEOUT_MS,
  directory?: aop.PiiDirectory,
): Promise<AdviseOutcome> {
  const premise = falsePremiseSentence(req.question, req.context);
  const fallback = (): AdviseOutcome => ({
    answer: premise ? `${premise} ${template()}` : template(),
    source: 'template',
  });
  if (!ai) return fallback();
  const masker = aop.createPiiMasker(directory);
  const maskedReq = aop.sanitizeAiAdviseRequest(req, masker);
  aop.logScrub('ceo_advise', masker);
  const maskedPremise = premise ? masker.mask(premise) : null;
  const allowed = [
    maskedReq.question,
    ...maskedReq.context.numbers.flatMap((n) => [n.label, n.text]),
    ...maskedReq.context.trace,
    ...maskedReq.context.sources,
  ];
  const deadline = Date.now() + timeoutMs;
  let note = maskedPremise
    ? `\n\nKIỂM TIỀN ĐỀ: câu hỏi cho rằng kế hoạch lỗ, nhưng bộ số ghi ${maskedPremise.replace(/^Kế hoạch hiện không lỗ: /, '').replace(/\.$/, '')}. Mở đầu câu trả lời đúng bằng: "${maskedPremise}" rồi mới giải thích.`
    : '';
  let afterRefusal = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const run = await ai.text({
        system: SYSTEM,
        user: `${contextText(maskedReq.context)}\n\nCÂU HỎI CỦA CHỦ: ${maskedReq.question}${note}`,
        maxTokens: 500,
        timeoutMs: attempt === 0 ? Math.floor(left * 0.6) : left,
        effort: 'medium',
      });
      afterRefusal = afterRefusal || Boolean(run.afterRefusal);
      const answer = run.value.trim();
      const bad = answer ? aop.ungroundedNumbers(answer, allowed) : [0];
      const missesPremise =
        Boolean(maskedPremise) &&
        !/không lỗ|không phải lỗ|chưa lỗ|không âm/iu.test(answer.slice(0, 160));
      if (answer && !bad.length && !ACRONYM.test(answer) && !missesPremise) {
        return { answer: masker.restore(answer), source: 'ai', model: run.model };
      }
      note = `\n\nLần trước bạn nêu số không có trong bộ số (${bad.slice(0, 4).join(', ')}), dùng chữ viết tắt${missesPremise ? ' hoặc chưa nói tiền đề của câu hỏi là sai' : ''}. Viết lại, chỉ dùng số trong BỘ SỐ${maskedPremise ? ` và mở đầu bằng "${maskedPremise}"` : ''}.`;
    } catch (error) {
      if (!(error instanceof CeoAiError)) throw error;
      if (isQuota(error))
        return { ...fallback(), answer: withPause(fallback().answer), code: aop.AI_QUOTA_CODE };
      break;
    }
  }
  // The fallback model answered after the account was refused but nothing usable came of it: the pause is the reason.
  return afterRefusal ? { ...fallback(), answer: withPause(fallback().answer), code: aop.AI_QUOTA_CODE } : fallback();
}
