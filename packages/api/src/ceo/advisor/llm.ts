import { z } from 'zod';
import {
  aop,
  CEO_FUNCTIONS,
  ceoPlanDraftSchema,
  ceoVisualBlockSchema,
  ceoWeeklyDraftSchema,
  formatCeoContextToon,
} from 'librechat-data-provider';
import type { CeoPlanDraft, CeoPlanContent, CeoAdvisorInsight } from 'librechat-data-provider';
import type { AdvisorInput, AdvisorTurn, CeoAdvisor } from './types';
import type { CeoSkillLoader } from '../skills/loader';
import { executeConsultingPlaybook, routeConsultingSkill } from '../skills';
import { accountRefusal } from '../ai/quota';
import { planChangeNote } from '../content';
import { CeoAdvisorError } from './types';
import { formatNumber } from './numbers';

export interface LlmAdvisorOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Quân sư rules (config/ceo-os/quan-su-prompt.md); the JSON reply contract is appended. */
  systemPrompt: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Distilled SKILL.md packages; the one matching the turn is added to the system messages. */
  skills?: CeoSkillLoader;
  /** Cited chunks from the company knowledge store, injected into every turn. */
  knowledge?: (input: AdvisorInput) => string | Promise<string>;
}

const money = z.number().finite().min(0).max(1e15);

export interface CeoPlanDeltaPatch {
  headline?: string;
  bottleneck?: string;
  notDo?: string[];
  targetPatches?: {
    targetId: string;
    title?: string;
    to?: number;
    budget?: number;
    ownerRole?: string;
  }[];
}

const planDeltaPatchSchema: z.ZodType<CeoPlanDeltaPatch> = z
  .object({
    headline: z.string().trim().min(1).max(300).optional(),
    bottleneck: z.string().trim().max(300).optional(),
    notDo: z.array(z.string().trim().min(1).max(200)).max(3).optional(),
    targetPatches: z
      .array(
        z.object({
          targetId: z.string().trim().min(1).max(40),
          title: z.string().trim().min(1).max(200).optional(),
          to: z.number().finite().optional(),
          budget: money.optional(),
          ownerRole: z.string().trim().min(1).max(40).optional(),
        }),
      )
      .min(1)
      .max(15)
      .optional(),
  })
  .refine(
    (patch) =>
      Boolean(
        patch.headline ||
          patch.bottleneck !== undefined ||
          patch.notDo?.length ||
          patch.targetPatches?.length,
      ),
    'EMPTY_PLAN_PATCH',
  );

const llmInsightSchema = z.object({
  kind: z.enum(['grill', 'debate', 'math']).optional(),
  skill: z
    .enum([
      'market-scan',
      'swot-tows',
      'options-gate',
      'sbsc-map',
      'apqc-breakdown',
      'grill-me',
      'diagnose',
      'triage-cash',
      'whale-curve',
      'capex-gate',
      'negotiate',
      'org-bonus',
    ])
    .optional(),
  badge: z.string().trim().min(1).max(80),
  headline: z.string().trim().min(1).max(300),
  metrics: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        value: z.string().trim().min(1).max(80),
        tone: z.enum(['good', 'warn', 'bad', 'neutral']).optional(),
        sub: z.string().trim().max(160).optional(),
      }),
    )
    .max(6)
    .optional(),
  copyScript: z
    .object({ title: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(1200) })
    .optional(),
  visualBlocks: z.array(ceoVisualBlockSchema).max(3).optional(),
});

const advisorTurnSchema = z
  .object({
    text: z.string().trim().min(1).max(4000),
    action: z.enum(['none', 'plan', 'weekly', 'revise_plan', 'patch_plan', 'lean']),
    plan: ceoPlanDraftSchema.nullish(),
    planPatch: planDeltaPatchSchema.nullish(),
    weekly: ceoWeeklyDraftSchema.nullish(),
    changeNote: z.string().trim().max(600).nullish(),
    quickReplies: z.array(z.string().trim().min(1).max(80)).max(3).nullish(),
    insight: llmInsightSchema.nullish(),
    visualBlocks: z.array(ceoVisualBlockSchema).max(3).nullish(),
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
    if (turn.action === 'patch_plan' && !turn.planPatch) {
      ctx.addIssue({ code: 'custom', message: 'PLAN_PATCH_REQUIRED', path: ['planPatch'] });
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
    action: { enum: ['none', 'plan', 'weekly', 'revise_plan', 'patch_plan', 'lean'] },
    changeNote: str,
    quickReplies: { type: 'array', items: str, maxItems: 3 },
    insight: {
      type: 'object',
      properties: {
        badge: str,
        headline: str,
        visualBlocks: { type: 'array', maxItems: 3, items: { type: 'object' } },
      },
    },
    visualBlocks: { type: 'array', maxItems: 3, items: { type: 'object' } },
    companyPatch: {
      type: 'object',
      properties: { headcount: num, revenueLastYear: num, cashOnHand: num, monthlyFixedCost: num },
    },
    planPatch: {
      type: 'object',
      properties: {
        headline: str,
        bottleneck: str,
        notDo: { type: 'array', items: str, maxItems: 3 },
        targetPatches: {
          type: 'array',
          maxItems: 15,
          items: {
            type: 'object',
            properties: {
              targetId: str,
              title: str,
              to: num,
              budget: num,
              ownerRole: str,
            },
            required: ['targetId'],
          },
        },
      },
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
- "action": "plan" khi lập mới kế hoạch năm (kèm "plan" đủ 5 mảng sales, marketing, ops, finance, people; mỗi mảng 1–3 đích có số, vai phụ trách là "key" trong "roles", mốc theo tháng, ngân sách VND/năm; "bottleneck" là 1 câu nói nút thắt lớn nhất năm nay, có số); "patch_plan" (ƯU TIÊN ĐỂ TIẾT KIỆM TOKEN khi đã có kế hoạch và chỉ đổi vài đích/hướng đi/nút thắt: chỉ gửi "planPatch.targetPatches" theo "targetId" như "sales-1", không cần lặp lại cả kế hoạch); "revise_plan" khi thay đổi toàn bộ cấu trúc kế hoạch; "weekly" khi chủ hỏi việc tuần này và kế hoạch đã khóa (kèm "weekly.items", tối đa 3 việc mỗi mảng, tổng tối đa 15); "lean" khi chủ hỏi về bộ máy, tuyển người; còn lại "none".
- Ngữ cảnh công ty & kế hoạch được nén dạng bảng TOON (#CONG_TY, #KE_HOACH, #DICH_NAM, #VIEC_DINH_KY, #SO_TU_TEP) để gọn token.
- Không tự cộng tổng, không tính số tháng tiền còn đủ hay giờ làm của từng vai: app tự tính. Chỉ đưa số gốc (đích, ngân sách, giờ mỗi việc lặp lại).
- Số chủ vừa nói về công ty (doanh thu năm trước, số người, tiền mặt, chi phí cố định/tháng) thì ghi vào "companyPatch" bằng VND hoặc số người.
- "quickReplies": tối đa 3 câu trả lời ngắn chủ có thể bấm.
- Nguồn của mỗi đích: "file" nếu lấy từ file chủ gửi, "owner" nếu chủ nói, "estimate" nếu em ước.
`;

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Deterministic delta merger: expands a compact `planPatch` (~120 tokens) into a full validated `CeoPlanDraft`. */
export function applyPlanDelta(base: CeoPlanContent, patch: CeoPlanDeltaPatch): CeoPlanDraft {
  const byId = new Map((patch.targetPatches ?? []).map((p) => [p.targetId, p]));
  const functions = base.functions.map((fn) => ({
    key: fn.key,
    focus: fn.focus,
    targets: fn.targets.map((tg) => {
      const hit = byId.get(tg.id);
      const { id: _id, ...rest } = tg;
      if (!hit) {
        return rest;
      }
      const nextTo = hit.to ?? tg.to;
      const oldTo = tg.to;
      const from = tg.from;
      const digits = Number.isInteger(oldTo) && Number.isInteger(nextTo) ? 0 : 1;
      const scale = (val: number) => {
        if (from == null) {
          return oldTo === 0 ? val : (val * nextTo) / oldTo;
        }
        return oldTo === from ? val : from + ((val - from) * (nextTo - from)) / (oldTo - from);
      };
      const milestones =
        hit.to !== undefined && hit.to !== oldTo
          ? tg.milestones.map((ms) => {
              if (ms.value == null) {
                return ms;
              }
              const scaled = Math.round(scale(ms.value) * 10 ** digits) / 10 ** digits;
              return {
                ...ms,
                value: scaled,
                text: ms.text.replace(formatNumber(ms.value), formatNumber(scaled)),
              };
            })
          : tg.milestones;
      return {
        ...rest,
        ...(hit.title ? { title: hit.title } : {}),
        ...(hit.to !== undefined ? { to: hit.to } : {}),
        ...(hit.budget !== undefined ? { budget: hit.budget } : {}),
        ...(hit.ownerRole ? { ownerRole: hit.ownerRole } : {}),
        source: 'owner' as const,
        milestones,
      };
    }),
  }));

  const nextBottleneck = patch.bottleneck ?? base.bottleneck;
  return {
    year: base.year,
    headline: patch.headline ?? base.headline,
    ...(nextBottleneck !== undefined ? { bottleneck: nextBottleneck } : {}),
    notDo: patch.notDo ?? base.notDo,
    functions,
    roles: base.roles,
    routines: base.routines,
    leanIdeas: base.leanIdeas,
    assumptions: base.assumptions,
    ...(base.leanDecisions ? { leanDecisions: base.leanDecisions } : {}),
  };
}

export function contextMessage(input: AdvisorInput): string {
  const current = input.pendingPlan ?? input.plan;
  return formatCeoContextToon({
    today: input.now.toISOString().slice(0, 10),
    company: input.company,
    plan: current ? { status: current.status, content: current.content } : null,
    lockedPlanExists: input.plan?.status === 'locked',
    files: input.files,
  });
}

function normalize(
  turn: z.infer<typeof advisorTurnSchema>,
  basePlan: CeoPlanContent | null,
): AdvisorTurn | null {
  if (turn.action === 'patch_plan') {
    if (!basePlan || !turn.planPatch) {
      return null;
    }
    const merged = applyPlanDelta(basePlan, turn.planPatch);
    const parsedDraft = ceoPlanDraftSchema.safeParse(merged);
    if (!parsedDraft.success) {
      return null;
    }
    const note = turn.changeNote || planChangeNote(basePlan, parsedDraft.data);
    return {
      text: turn.text,
      action: 'revise_plan',
      plan: parsedDraft.data,
      changeNote: note,
      ...(turn.quickReplies?.length ? { quickReplies: turn.quickReplies } : {}),
      ...(turn.companyPatch && Object.keys(turn.companyPatch).length
        ? { companyPatch: turn.companyPatch }
        : {}),
    };
  }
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

/**
 * The model's own insight wins over the deterministic playbook insight; blocks the model sent
 * alone are attached to the playbook insight, which stays as the fallback.
 */
function resolveInsight(
  turn: z.infer<typeof advisorTurnSchema>,
  fallback: CeoAdvisorInsight | undefined,
): CeoAdvisorInsight | undefined {
  if (turn.insight) {
    const { kind, skill, ...rest } = turn.insight;
    return {
      ...rest,
      kind: kind ?? fallback?.kind ?? 'math',
      skill: skill ?? fallback?.skill ?? 'diagnose',
    };
  }
  if (turn.visualBlocks?.length && fallback) {
    return { ...fallback, visualBlocks: turn.visualBlocks };
  }
  return fallback;
}

const ADVISOR_TEXT_CAP = 8_000;
const ADVISOR_FILE_SUMMARY_CAP = 8_000;
const ADVISOR_HISTORY_TURN_CAP = 4_000;

function neutralAdvisorFileLabel(rawName: string, index: number): string {
  const extMatch = /(\.[a-z0-9]{1,8})$/i.exec(String(rawName ?? '').trim());
  return extMatch ? `Tệp ${index + 1} (${extMatch[1].toLowerCase()})` : `Tệp ${index + 1}`;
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
      // Balance, quota or key refused: not an advisor fault, so the caller shows the pause message, not a wrong answer.
      const refused = await accountRefusal(response);
      if (refused) throw refused;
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
      const boundedText = aop.capOutboundMaskText(input.text, ADVISOR_TEXT_CAP);
      const boundedHistory = input.history.map((m) => ({
        ...m,
        text: aop.capOutboundMaskText(m.text, ADVISOR_HISTORY_TURN_CAP),
      }));
      // MN-2 & MN-3: Tên tệp gốc không bao giờ gửi ra ngoài (thay bằng "Tệp 1 (.pdf)"...); tóm tắt được giới hạn độ dài trước khi che PII.
      const neutralFiles = input.files.map((f, idx) => ({
        ...f,
        name: neutralAdvisorFileLabel(f.name, idx),
        summary: aop.capOutboundMaskText(f.summary ?? '', ADVISOR_FILE_SUMMARY_CAP),
      }));
      const boundedInput: AdvisorInput = {
        ...input,
        text: boundedText,
        history: boundedHistory,
        files: neutralFiles,
      };
      const current = boundedInput.pendingPlan ?? boundedInput.plan;
      const route = routeConsultingSkill({
        text: boundedText,
        explicitMode: boundedInput.skillMode,
        history: boundedHistory,
      });
      const executed = executeConsultingPlaybook({
        route,
        company: boundedInput.company,
        plan: current,
        files: neutralFiles,
        text: boundedText,
      });
      const skillPrompt =
        options.skills?.promptFor({
          text: boundedText,
          mode: executed?.skill ?? route.matchedSkill,
        }) ?? '';
      const masker = aop.createPiiMasker({
        companyNames: boundedInput.company.name ? [boundedInput.company.name] : [],
      });
      const maskedForKnowledge: AdvisorInput = {
        ...boundedInput,
        company: aop.maskValue(masker, boundedInput.company),
        history: boundedHistory.map((m) => ({ ...m, text: masker.mask(m.text) })),
        files: neutralFiles.map((f) => aop.maskValue(masker, f)),
        text: masker.mask(boundedText),
      };
      const knowledgePrompt = aop.capOutboundMaskText(
        (await options.knowledge?.(maskedForKnowledge)) ?? '',
        aop.MAX_OUTBOUND_MASK_CHARS,
      );
      const grillInterviewActive = executed?.skill === 'grill-me' && (route.grillBranch ?? 1) <= 4;

      const rawMessages: ChatMessage[] = [
        { role: 'system', content: `${options.systemPrompt}\n${CEO_OS_INSTRUCTION}` },
        {
          role: 'system',
          content: aop.capOutboundMaskText(
            contextMessage(boundedInput),
            aop.MAX_OUTBOUND_MASK_CHARS,
          ),
        },
        ...(knowledgePrompt ? [{ role: 'system' as const, content: knowledgePrompt }] : []),
        ...(skillPrompt ? [{ role: 'system' as const, content: skillPrompt }] : []),
        ...(executed
          ? [
              {
                role: 'system' as const,
                content: aop.capOutboundMaskText(
                  [
                    '## KỸ NĂNG TƯ VẤN & SỐ TOÁN TẤT ĐỊNH ĐƯỢC MCP NẠP CHO LƯỢT NÀY',
                    executed.playbookPrompt,
                    grillInterviewActive
                      ? 'BẮT BUỘC đặt "action": "none" ở lượt này vì đang phỏng vấn Phản biện thẳng (hỏi đúng 1 câu, chưa sinh kế hoạch).'
                      : '',
                  ]
                    .filter(Boolean)
                    .join('\n'),
                  aop.MAX_OUTBOUND_MASK_CHARS,
                ),
              },
            ]
          : []),
        ...boundedHistory.map(
          (message): ChatMessage => ({
            role: message.role === 'owner' ? 'user' : 'assistant',
            content: message.text,
          }),
        ),
        { role: 'user', content: boundedText },
      ];
      const messages: ChatMessage[] = rawMessages.map((msg, idx) =>
        idx === 0
          ? msg
          : { ...msg, content: masker.mask(aop.capOutboundMaskText(msg.content)) },
      );
      aop.logScrub('ceo_advisor_llm', masker);
      for (let attempt = 0; attempt < 2; attempt++) {
        const raw = aop.restoreValue(
          masker,
          await call(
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
          ),
        );
        const parsed = advisorTurnSchema.safeParse(raw);
        if (parsed.success) {
          const normalized = normalize(parsed.data, current?.content ?? null);
          if (normalized) {
            const llmInsight = resolveInsight(parsed.data, executed?.demoReply.insight);
            if (executed) {
              return {
                ...normalized,
                ...(grillInterviewActive
                  ? { action: 'none', plan: undefined, weekly: undefined }
                  : {}),
                quickReplies: normalized.quickReplies?.length
                  ? normalized.quickReplies
                  : executed.demoReply.quickReplies,
                ...(llmInsight ? { insight: llmInsight } : {}),
                stepLabels: executed.stepLabels,
              };
            }
            return llmInsight ? { ...normalized, insight: llmInsight } : normalized;
          }
        }
      }
      throw new CeoAdvisorError('CEO_ADVISOR_INVALID', 'advisor reply failed validation twice');
    },
  };
}
