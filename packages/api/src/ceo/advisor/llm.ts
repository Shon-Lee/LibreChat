import { z } from 'zod';
import { CEO_FUNCTIONS, ceoPlanDraftSchema, ceoWeeklyDraftSchema } from 'librechat-data-provider';
import type { AdvisorInput, AdvisorTurn, CeoAdvisor } from './types';
import { CeoAdvisorError } from './types';

export interface LlmAdvisorOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Quân sư rules (config/ceo-os/quan-su-prompt.md); the JSON reply contract is appended. */
  systemPrompt: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const money = z.number().finite().min(0).max(1e15);

const advisorTurnSchema = z
  .object({
    text: z.string().trim().min(1).max(4000),
    action: z.enum(['none', 'plan', 'weekly', 'revise_plan', 'lean']),
    plan: ceoPlanDraftSchema.nullish(),
    weekly: ceoWeeklyDraftSchema.nullish(),
    changeNote: z.string().trim().max(600).nullish(),
    quickReplies: z.array(z.string().trim().min(1).max(80)).max(3).nullish(),
    companyPatch: z
      .object({
        headcount: z.number().int().min(0).max(100000),
        revenueLastYear: money,
        cashOnHand: money,
        monthlyFixedCost: money,
      })
      .partial()
      .nullish(),
  })
  .superRefine((turn, ctx) => {
    if ((turn.action === 'plan' || turn.action === 'revise_plan') && !turn.plan) {
      ctx.addIssue({ code: 'custom', message: 'PLAN_REQUIRED', path: ['plan'] });
    }
    if (turn.action === 'weekly' && !turn.weekly) {
      ctx.addIssue({ code: 'custom', message: 'WEEKLY_REQUIRED', path: ['weekly'] });
    }
  });

const num = { type: 'number' };
const str = { type: 'string' };
const milestone = {
  type: 'object',
  properties: { month: { type: 'integer', minimum: 1, maximum: 12 }, text: str, value: num },
  required: ['month', 'text'],
};
const target = {
  type: 'object',
  properties: {
    title: str,
    metric: str,
    unit: str,
    from: { type: ['number', 'null'] },
    to: num,
    ownerRole: str,
    budget: num,
    milestones: { type: 'array', items: milestone, minItems: 1, maxItems: 12 },
    source: { enum: ['file', 'owner', 'estimate'] },
    sourceNote: str,
  },
  required: [
    'title',
    'metric',
    'unit',
    'from',
    'to',
    'ownerRole',
    'budget',
    'milestones',
    'source',
  ],
};

/** Response JSON schema sent to the model; the Zod schemas above remain the authority. */
const ceoTurnJsonSchema = {
  type: 'object',
  properties: {
    text: str,
    action: { enum: ['none', 'plan', 'weekly', 'revise_plan', 'lean'] },
    changeNote: str,
    quickReplies: { type: 'array', items: str, maxItems: 3 },
    companyPatch: {
      type: 'object',
      properties: { headcount: num, revenueLastYear: num, cashOnHand: num, monthlyFixedCost: num },
    },
    plan: {
      type: 'object',
      properties: {
        year: { type: 'integer' },
        headline: str,
        bottleneck: str,
        notDo: { type: 'array', items: str, maxItems: 3 },
        functions: {
          type: 'array',
          minItems: 5,
          maxItems: 5,
          items: {
            type: 'object',
            properties: {
              key: { enum: [...CEO_FUNCTIONS] },
              focus: str,
              targets: { type: 'array', items: target, minItems: 1, maxItems: 3 },
            },
            required: ['key', 'focus', 'targets'],
          },
        },
        roles: {
          type: 'array',
          items: {
            type: 'object',
            properties: { key: str, name: str, headcount: { type: 'integer' }, monthlyCost: num },
            required: ['key', 'name', 'headcount', 'monthlyCost'],
          },
        },
        routines: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              roleKey: str,
              function: { enum: [...CEO_FUNCTIONS] },
              title: str,
              hoursPerWeek: num,
              automatable: { type: 'boolean' },
            },
            required: ['roleKey', 'function', 'title', 'hoursPerWeek'],
          },
        },
        leanIdeas: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              kind: { enum: ['merge', 'automate', 'no_hire'] },
              title: str,
              detail: str,
              roleKeys: { type: 'array', items: str },
              hoursSavedPerWeek: num,
              moneySavedPerMonth: num,
            },
            required: [
              'kind',
              'title',
              'detail',
              'roleKeys',
              'hoursSavedPerWeek',
              'moneySavedPerMonth',
            ],
          },
        },
        assumptions: {
          type: 'array',
          items: {
            type: 'object',
            properties: { text: str, source: { enum: ['file', 'owner', 'estimate'] } },
            required: ['text', 'source'],
          },
        },
      },
      required: [
        'year',
        'headline',
        'bottleneck',
        'notDo',
        'functions',
        'roles',
        'routines',
        'leanIdeas',
        'assumptions',
      ],
    },
    weekly: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          maxItems: 15,
          items: {
            type: 'object',
            properties: {
              function: { enum: [...CEO_FUNCTIONS] },
              title: str,
              ownerRole: str,
              expectedResult: str,
              hoursLimit: num,
              moneyLimit: num,
              targetId: str,
            },
            required: [
              'function',
              'title',
              'ownerRole',
              'expectedResult',
              'hoursLimit',
              'moneyLimit',
            ],
          },
        },
      },
      required: ['items'],
    },
  },
  required: ['text', 'action'],
};

export const CEO_OS_INSTRUCTION = `
## CEO OS: cách trả lời trong app này
Luôn trả về đúng 1 đối tượng JSON theo lược đồ "ceo_turn", không kèm chữ nào ngoài JSON.
- "text": lời em nói với chủ, theo các luật ở trên (câu đầu là kết luận, tiếng Việt đời thường).
- "action": "plan" khi lập kế hoạch năm (kèm "plan" đủ 5 mảng sales, marketing, ops, finance, people; mỗi mảng 1–3 đích có số, vai phụ trách là "key" trong "roles", mốc theo tháng, ngân sách VND/năm; "bottleneck" là 1 câu nói nút thắt lớn nhất năm nay, có số, ví dụ "15% đơn giao trễ (mất ~4,2 tỷ) và khâu chốt giờ giao đang chồng chéo giữa bán hàng và xưởng."); "revise_plan" khi chủ đổi một đích của kế hoạch đang có (kèm "plan" đầy đủ đã sửa và "changeNote" dạng "Đổi đích Doanh thu: 21,5 tỷ → 25 tỷ"); "weekly" khi chủ hỏi việc tuần này và kế hoạch đã khóa (kèm "weekly.items", tối đa 3 việc mỗi mảng, tổng tối đa 15); "lean" khi chủ hỏi về bộ máy, tuyển người; còn lại "none".
- Không tự cộng tổng, không tính số tháng tiền còn đủ hay giờ làm của từng vai: app tự tính. Chỉ đưa số gốc (đích, ngân sách, giờ mỗi việc lặp lại).
- Số chủ vừa nói về công ty (doanh thu năm trước, số người, tiền mặt, chi phí cố định/tháng) thì ghi vào "companyPatch" bằng VND hoặc số người.
- "quickReplies": tối đa 3 câu trả lời ngắn chủ có thể bấm.
- Nguồn của mỗi đích: "file" nếu lấy từ file chủ gửi, "owner" nếu chủ nói, "estimate" nếu em ước.
`;

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function contextMessage(input: AdvisorInput): string {
  const current = input.pendingPlan ?? input.plan;
  return [
    `Hôm nay: ${input.now.toISOString().slice(0, 10)}`,
    `Hồ sơ công ty: ${JSON.stringify({
      name: input.company.name,
      industry: input.company.industry,
      region: input.company.region,
      headcount: input.company.headcount,
      revenueLastYear: input.company.revenueLastYear,
      cashOnHand: input.company.cashOnHand,
      monthlyFixedCost: input.company.monthlyFixedCost,
      description: input.company.description,
      roles: input.company.roles,
    })}`,
    current
      ? `Kế hoạch hiện tại (${current.status === 'locked' ? 'đã khóa' : 'bản nháp'}): ${JSON.stringify(current.content)}`
      : 'Chưa có kế hoạch năm.',
    input.plan?.status === 'locked'
      ? 'Kế hoạch đã khóa: được chia việc tuần.'
      : 'Kế hoạch chưa khóa: chưa chia việc tuần.',
    input.files.length
      ? `File chủ vừa gửi: ${JSON.stringify(
          input.files.map(({ name, readStatus, summary, numbers, note }) => ({
            name,
            readStatus,
            summary,
            numbers,
            note,
          })),
        )}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function normalize(turn: z.infer<typeof advisorTurnSchema>): AdvisorTurn {
  return {
    text: turn.text,
    action: turn.action,
    ...(turn.plan ? { plan: turn.plan } : {}),
    ...(turn.weekly ? { weekly: turn.weekly } : {}),
    ...(turn.changeNote ? { changeNote: turn.changeNote } : {}),
    ...(turn.quickReplies?.length ? { quickReplies: turn.quickReplies } : {}),
    ...(turn.companyPatch && Object.keys(turn.companyPatch).length
      ? { companyPatch: turn.companyPatch }
      : {}),
  };
}

/** Real advisor: OpenAI-compatible chat completions with a JSON reply validated by Zod. */
export function createLlmAdvisor(options: LlmAdvisorOptions): CeoAdvisor {
  const doFetch = options.fetch ?? fetch;
  const url = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const timeoutMs = options.timeoutMs ?? 90000;

  async function call(messages: ChatMessage[]): Promise<unknown> {
    let response: Response;
    try {
      response = await doFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          model: options.model,
          messages,
          temperature: 0.3,
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'ceo_turn', schema: ceoTurnJsonSchema, strict: false },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new CeoAdvisorError('CEO_ADVISOR_UNAVAILABLE', 'advisor request failed');
    }
    if (!response.ok) {
      throw new CeoAdvisorError('CEO_ADVISOR_UNAVAILABLE', `advisor HTTP ${response.status}`);
    }
    try {
      const body = (await response.json()) as {
        choices?: { message?: { content?: unknown } }[];
      };
      const content = body.choices?.[0]?.message?.content;
      return typeof content === 'string' ? JSON.parse(content) : undefined;
    } catch {
      return undefined;
    }
  }

  return {
    mode: 'ai',
    async reply(input) {
      const messages: ChatMessage[] = [
        { role: 'system', content: `${options.systemPrompt}\n${CEO_OS_INSTRUCTION}` },
        { role: 'system', content: contextMessage(input) },
        ...input.history.map(
          (message): ChatMessage => ({
            role: message.role === 'owner' ? 'user' : 'assistant',
            content: message.text,
          }),
        ),
        { role: 'user', content: input.text },
      ];
      for (let attempt = 0; attempt < 2; attempt++) {
        const raw = await call(
          attempt === 0
            ? messages
            : [
                ...messages,
                {
                  role: 'system',
                  content:
                    'Lần trước JSON sai lược đồ "ceo_turn". Trả lại đúng 1 đối tượng JSON hợp lệ.',
                },
              ],
        );
        const parsed = advisorTurnSchema.safeParse(raw);
        if (parsed.success) {
          return normalize(parsed.data);
        }
      }
      throw new CeoAdvisorError('CEO_ADVISOR_INVALID', 'advisor reply failed validation twice');
    },
  };
}
