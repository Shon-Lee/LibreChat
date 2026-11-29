import { z } from 'zod';

export const STRATEGY_LIMITS = {
  goals: 3,
  todayItems: 3,
  todayNumbers: 3,
  questionsPerHead: 4,
  ownerDecisions: 2,
  notebookActive: 200,
  companies: 20,
  heads: 50,
  ownerRequests: 120,
} as const;

const text = (max = 4000) =>
  z
    .string()
    .max(max * 2)
    // Bound canonical reordering before entering ICU's uninterruptible NFC call.
    .transform((value) => value.replace(/(\p{M}{4})\p{M}+/gu, '$1').normalize('NFC'))
    .pipe(z.string().max(max));
const nonempty = (max = 4000) =>
  text(max)
    .pipe(z.string().min(1))
    .refine((value) => value.trim().length > 0, 'NONEMPTY_TEXT_REQUIRED');
const label = nonempty(160).refine((value) => !/\p{Nd}/u.test(value), 'NUMERIC_LABEL');
const name = nonempty(160);
export const strategyIdSchema = z.string().regex(/^[a-f0-9]{24}$/);
export const strategyInstantSchema = z.string().datetime();
export const strategyDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }, 'ABSOLUTE_DATE_REQUIRED');
const week = strategyDaySchema.refine(
  (value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1,
  'MONDAY_REQUIRED',
);
export const strategyRoundWindowSchema = z
  .object({ weekOf: week, closesAt: strategyInstantSchema })
  .superRefine((value, ctx) => {
    const start = Date.parse(`${value.weekOf}T00:00:00+07:00`);
    if (Date.parse(value.closesAt) <= start || Date.parse(value.closesAt) > start + 14 * 86400000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['closesAt'],
        message: 'INVALID_CLOSE_DATE',
      });
    }
  });
const url = text(2048)
  .pipe(z.string().url())
  .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), 'HTTP_URL_REQUIRED');
export const strategyProvenanceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('web'), sourceId: strategyIdSchema }).strict(),
  z
    .object({
      kind: z.literal('estimate'),
      method: nonempty(),
      inputSourceIds: z.array(strategyIdSchema).max(20).optional(),
    })
    .strict(),
  z.object({ kind: z.literal('owner'), saidAt: strategyInstantSchema, quote: nonempty() }).strict(),
  z
    .object({
      kind: z.literal('company_data'),
      headId: strategyIdSchema,
      speakerName: name,
      saidAt: strategyInstantSchema,
      answerId: strategyIdSchema.optional(),
    })
    .strict(),
  /** The company's own papers: books, bank statements, quote log, its own survey. */
  z.object({ kind: z.literal('record'), title: name, outside: z.boolean().optional() }).strict(),
]);
export const strategyQuantitySchema = z
  .object({
    value: z.number().finite().min(-1e15).max(1e15),
    unit: name,
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    provenance: strategyProvenanceSchema,
  })
  .strict();
export const strategyNarrativeSchema = z
  .object({
    text: text(),
    numbers: z.array(strategyQuantitySchema).max(32),
  })
  .strict()
  .superRefine((value, ctx) => {
    const used = new Set<number>();
    const remainder = value.text.replace(/\{(\d+)\}/g, (fragment, index: string) => {
      const position = Number(index);
      if (String(position) !== index || position >= value.numbers.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['text'],
          message: 'UNRESOLVED_PLACEHOLDER',
          params: { substring: fragment },
        });
      }
      used.add(position);
      return '';
    });
    for (const match of remainder.matchAll(/\p{Nd}+/gu)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['text'],
        message: 'UNSOURCED_NUMBER',
        params: { substring: match[0] },
      });
    }
    value.numbers.forEach((_, index) => {
      if (!used.has(index)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['numbers', index],
          message: 'UNUSED_QUANTITY',
          params: { substring: `{${index}}` },
        });
      }
    });
  });
const ownerProvenance = z
  .object({ kind: z.literal('owner'), saidAt: strategyInstantSchema, quote: nonempty(8000) })
  .strict();
export const strategyOwnerTextSchema = z
  .object({ text: text(8000), provenance: ownerProvenance })
  .strict();
export const strategyTextSchema = z.union([strategyNarrativeSchema, strategyOwnerTextSchema]);
export type StrategyText = z.infer<typeof strategyTextSchema>;
export type StrategyProvenance = z.infer<typeof strategyProvenanceSchema>;
export function strategyOwnerText(
  value: string,
  now: Date,
): z.infer<typeof strategyOwnerTextSchema> {
  const normalized = text(8000).parse(value);
  return strategyOwnerTextSchema.parse({
    text: normalized,
    provenance: { kind: 'owner', quote: normalized, saidAt: now.toISOString() },
  });
}
/** Compact handles for nested fields: the same runtime schemas with short declared types, so the
 *  emitted declaration of `strategyDataSchemas` stays under the compiler's serialization limit. */
type Loose<T> = z.ZodType<T, z.ZodTypeDef, unknown>;
const textField: Loose<StrategyText> = strategyTextSchema;
const quantityField: Loose<StrategyQuantity> = strategyQuantitySchema;
const provenanceField: Loose<StrategyProvenance> = strategyProvenanceSchema;
export const strategyParts = ['bottleneck', 'direction', 'notDoing', 'goals'] as const;
export const strategyProposalSchema = z
  .object({
    bottleneck: strategyNarrativeSchema.optional(),
    direction: strategyNarrativeSchema.optional(),
    notDoing: z.array(strategyNarrativeSchema).max(10).optional(),
    goals: z.array(strategyIdSchema).max(STRATEGY_LIMITS.goals).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PROPOSAL');
export type StrategyProposal = z.infer<typeof strategyProposalSchema>;
const decision = <T extends z.ZodTypeAny>(content: T) =>
  z
    .object({
      decided: z
        .object({ content, decidedAt: strategyInstantSchema, decidedBy: strategyIdSchema })
        .strict()
        .optional(),
      proposal: z.object({ content, proposedAt: strategyInstantSchema }).strict().optional(),
    })
    .strict();
const goalStatus = z.enum(['on_track', 'off_track', 'needs_decision', 'unknown']);
const optionLabel = z.enum(['A', 'B', 'C']);
const noteType = z.enum([
  'fact',
  'decision',
  'owner_claim',
  'promise',
  'open_question',
  'owner_preference',
]);
const ref = z
  .object({
    kind: z.enum(['claim', 'goal', 'options', 'if_then', 'round', 'notebook', 'strategy']),
    id: strategyIdSchema,
  })
  .strict();
const tone = z.enum(['green', 'amber', 'red', 'blue', 'neutral']);
/** A short coloured verdict or state, worded for this case ("Đúng một nửa", "rẻ hơn 22%"). */
const tag = z.object({ tone, text: textField }).strict();
const winds = z
  .object({
    up: z.array(textField).max(5),
    down: z.array(z.object({ text: textField, level: z.enum(['high', 'medium']) }).strict()).max(5),
  })
  .strict();
/** What sits behind a conclusion: sourced facts, the arithmetic, what is still unknown. */
const evidence = z
  .object({
    title: textField.optional(),
    conclusion: textField.optional(),
    waterfall: z
      .object({
        title: textField,
        confirmed: textField.optional(),
        rows: z
          .array(
            z
              .object({
                label: textField,
                quantity: quantityField,
                sign: z.enum(['start', 'minus', 'total']),
                note: textField.optional(),
              })
              .strict(),
          )
          .max(10),
      })
      .strict()
      .optional(),
    facts: z
      .array(
        z
          .object({
            label: textField,
            detail: textField.optional(),
            quantity: quantityField,
          })
          .strict(),
      )
      .max(12)
      .optional(),
    /** One line per step of the arithmetic; `**…**` marks the result. */
    calc: z.array(textField).max(8).optional(),
    calcNote: textField.optional(),
    unknowns: z
      .array(
        z
          .object({
            label: textField,
            detail: textField.optional(),
            state: z.enum(['none', 'partial']),
          })
          .strict(),
      )
      .max(8)
      .optional(),
    history: z
      .array(z.object({ lead: textField.optional(), text: textField }).strict())
      .max(8)
      .optional(),
  })
  .strict();
const tier = strategyQuantitySchema
  .extend({
    year: z.number().int().min(1900).max(2200),
    note: textField,
    scope: textField.optional(),
  })
  .nullable();
const goal = z
  .object({
    id: strategyIdSchema,
    title: textField,
    metric: name,
    target: quantityField,
    deadline: strategyDaySchema,
    ownerName: name,
    status: goalStatus,
    condition: textField.optional(),
    note: textField.optional(),
    progress: z
      .object({
        done: z.number().int().min(0).max(999),
        total: z.number().int().min(1).max(999),
      })
      .strict()
      .optional(),
  })
  .strict();
const blockRow = z.object({ label: textField, text: textField }).strict();
const uniqueIds = <T extends { id: string }>(values: T[]) =>
  new Set(values.map((value) => value.id)).size === values.length;
export const strategyDataSchemas = {
  company: z
    .object({
      name: text(160),
      industry: name.nullable(),
      region: name.nullable(),
      websiteUrl: url.optional(),
      ownerDescription: text(8000),
      ownerSaidAt: strategyInstantSchema,
      ownerProvenance: ownerProvenance.optional(),
      websiteText: text(20000),
      websiteSourceId: strategyIdSchema.optional(),
      profileSummary: strategyTextSchema.nullable(),
      activeAt: strategyInstantSchema,
      websiteFetch: z.enum(['not_requested', 'pending', 'ready', 'failed']),
      websiteFetchCode: text(64).optional(),
    })
    .strict()
    .superRefine((value, ctx) => {
      if (
        value.ownerDescription &&
        (value.ownerProvenance?.quote !== value.ownerDescription ||
          value.ownerProvenance?.saidAt !== value.ownerSaidAt)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ownerProvenance'],
          message: 'OWNER_ATTRIBUTION_REQUIRED',
        });
      }
    }),
  source: z
    .object({
      url,
      title: nonempty(500),
      publisher: name.optional(),
      publishedAt: strategyInstantSchema.optional(),
      accessedAt: strategyInstantSchema,
      snippet: text(),
    })
    .strict(),
  notebook: z
    .object({
      type: noteType,
      text: strategyTextSchema,
      quote: text().optional(),
      date: strategyInstantSchema,
      provenance: strategyProvenanceSchema.optional(),
      status: z.enum(['active', 'archived']),
      decisionRef: z
        .object({ kind: z.enum(['options', 'strategy']), id: strategyIdSchema })
        .strict()
        .optional(),
    })
    .strict(),
  claim: z
    .object({
      text: strategyOwnerTextSchema,
      saidAt: strategyInstantSchema,
      verdict: z.enum(['unchecked', 'true', 'false', 'insufficient']),
      evidence: z
        .array(
          z.object({ text: strategyTextSchema, provenance: strategyProvenanceSchema }).strict(),
        )
        .max(20),
      cheapCheck: strategyTextSchema,
      note: strategyTextSchema,
      /** The verdict in the case's own words, when the bare verdict says too little. */
      label: tag.optional(),
      doNow: textField.optional(),
      hedge: textField.optional(),
      assignee: name.optional(),
    })
    .strict(),
  market: z
    .object({
      tiers: z.object({ total: tier, reachable: tier, winnable_this_year: tier }).strict(),
      targetCustomers: z
        .array(
          z
            .object({
              id: strategyIdSchema,
              name,
              segment: name,
              why: strategyTextSchema,
              status: z.enum(['target', 'contacted', 'won', 'lost']),
              size: quantityField.optional(),
              handover: textField.optional(),
              distance: textField.optional(),
              incumbent: tag.optional(),
              ownerName: name.optional(),
              meetOn: strategyDaySchema.optional(),
              /** A summary line ("+ 5 more projects") rather than one customer. */
              muted: z.boolean().optional(),
            })
            .strict(),
        )
        .max(100)
        .refine(uniqueIds),
      lossLog: z
        .array(
          z
            .object({
              id: strategyIdSchema,
              customer: name,
              lostAt: strategyInstantSchema,
              reason: strategyTextSchema,
              amount: strategyQuantitySchema.optional(),
              competitor: name.optional(),
              gap: tag.optional(),
              lesson: textField.optional(),
            })
            .strict(),
        )
        .max(100)
        .refine(uniqueIds),
      countedOn: strategyDaySchema.optional(),
      reviewOn: strategyDaySchema.optional(),
      conclusion: textField.optional(),
      winds: winds.optional(),
      evidence: evidence.optional(),
      targetTitle: textField.optional(),
      targetNote: textField.optional(),
      targetFooter: textField.optional(),
      lossNote: textField.optional(),
      lossFooter: textField.optional(),
    })
    .strict(),
  goals: z
    .object({
      goals: z.array(goal).max(STRATEGY_LIMITS.goals).refine(uniqueIds),
      /** One line read across all goals ("all three hinge on on-time delivery"). */
      conclusion: textField.optional(),
    })
    .strict(),
  page: z
    .object({
      bottleneck: decision(strategyTextSchema),
      direction: decision(strategyTextSchema),
      notDoing: decision(z.array(strategyTextSchema).max(10)),
      goals: decision(z.array(strategyIdSchema).max(STRATEGY_LIMITS.goals)),
    })
    .strict(),
  options: z
    .object({
      question: strategyTextSchema,
      options: z
        .array(
          z
            .object({
              label: optionLabel,
              summary: strategyTextSchema,
              cost: strategyTextSchema,
              gain: textField.optional(),
              risk: strategyTextSchema,
              runway: textField.optional(),
              people: textField.optional(),
              fit: tag.optional(),
              evidence: textField.optional(),
            })
            .strict(),
        )
        .min(2)
        .max(3),
      caption: name.optional(),
      createdVia: z.literal('owner_form').optional(),
      /** What to watch if the recommended option is taken. */
      hedge: textField.optional(),
      recommended: optionLabel,
      status: z.enum(['proposed', 'decided', 'rejected']),
      decidedLabel: optionLabel.optional(),
      decidedAt: strategyInstantSchema.optional(),
      decidedBy: strategyIdSchema.optional(),
    })
    .strict()
    .superRefine((value, ctx) => {
      const labels = value.options.map((option) => option.label);
      if (
        new Set(labels).size !== labels.length ||
        !labels.includes(value.recommended) ||
        (value.decidedLabel && !labels.includes(value.decidedLabel))
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options'],
          message: 'INVALID_OPTION_LABEL',
        });
      }
      if (
        value.status === 'decided' &&
        (!value.decidedLabel || !value.decidedAt || !value.decidedBy)
      ) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'DECISION_REQUIRED' });
      }
    }),
  rule: z
    .object({
      ifText: strategyTextSchema,
      thenText: strategyTextSchema,
      earlySignal: strategyTextSchema,
      watcherName: name,
      status: z.enum(['watching', 'triggered', 'retired']),
      /** What is already prepared, so the action can start the day the signal shows. */
      prepared: textField.optional(),
      /** How close the signal is right now ("đang 85%"). */
      statusNote: textField.optional(),
    })
    .strict(),
  head: z
    .object({
      name,
      role: name,
      active: z.boolean(),
      email: text(254).pipe(z.string().email()).optional(),
    })
    .strict(),
  round: z
    .object({
      weekOf: week,
      status: z.enum(['draft', 'open', 'closed']),
      closesAt: strategyInstantSchema,
      questions: z
        .array(
          z
            .object({
              headId: strategyIdSchema,
              items: z
                .array(z.object({ id: strategyIdSchema, text: strategyTextSchema }).strict())
                .min(1)
                .max(STRATEGY_LIMITS.questionsPerHead)
                .refine(uniqueIds),
            })
            .strict(),
        )
        .max(STRATEGY_LIMITS.heads),
    })
    .strict()
    .superRefine((value, ctx) => {
      const heads = value.questions.map((group) => group.headId);
      const ids = value.questions.flatMap((group) => group.items.map((item) => item.id));
      if (new Set(heads).size !== heads.length || new Set(ids).size !== ids.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['questions'],
          message: 'DUPLICATE_QUESTION_OR_HEAD',
        });
      }
      const window = strategyRoundWindowSchema.safeParse(value);
      if (!window.success) {
        window.error.issues.forEach((issue) => ctx.addIssue(issue));
      }
    }),
  answer: z
    .object({
      roundId: strategyIdSchema,
      headId: strategyIdSchema,
      answers: z
        .array(z.object({ questionId: strategyIdSchema, text: nonempty() }).strict())
        .min(1)
        .max(STRATEGY_LIMITS.questionsPerHead),
      submittedAt: strategyInstantSchema,
      /** How the answer arrived: typed, spoken and transcribed, or pasted in by the owner. */
      via: z.enum(['typed', 'voice', 'pasted']).optional(),
    })
    .strict(),
  summary: z
    .object({
      roundId: strategyIdSchema,
      perGoal: z
        .array(
          z
            .object({
              goalId: strategyIdSchema,
              status: goalStatus,
              bullets: z.array(strategyTextSchema).max(5),
            })
            .strict(),
        )
        .max(STRATEGY_LIMITS.goals),
      flags: z
        .array(
          z
            .object({
              headId: strategyIdSchema,
              kind: z.enum(['missing', 'evasive', 'late']),
              note: strategyTextSchema,
            })
            .strict(),
        )
        .max(150),
      ownerDecisions: z.array(strategyTextSchema).max(STRATEGY_LIMITS.ownerDecisions),
    })
    .strict(),
  today: z
    .object({
      date: strategyDaySchema,
      items: z
        .array(
          z
            .object({
              id: strategyIdSchema,
              title: strategyTextSchema,
              recommendation: z
                .object({
                  who: name,
                  deadline: strategyDaySchema,
                  cost: strategyQuantitySchema.nullable(),
                  note: strategyTextSchema,
                  /** One line on why, or what follows from the result. */
                  why: textField.optional(),
                })
                .strict(),
              actionLabel: label,
              /** The second button: ask the advisor (default) or put it off. */
              secondary: z.enum(['ask', 'later']).optional(),
              ref,
              status: z.enum(['open', 'done', 'dismissed']),
            })
            .strict(),
        )
        .max(STRATEGY_LIMITS.todayItems)
        .refine(uniqueIds),
      keyNumbers: z
        .array(
          z
            .object({
              label,
              quantity: strategyQuantitySchema,
              note: textField.optional(),
            })
            .strict(),
        )
        .max(STRATEGY_LIMITS.todayNumbers),
    })
    .strict(),
  binding: z.object({ conversationId: z.string().uuid() }).strict(),
  /**
   * One block of the strategy page beyond the core parts: a conclusion with its numbers
   * (cash, the goal broken into weekly work, who customers choose, wins and losses, risks).
   * `lede` and `headline` blocks carry only a title: the one-line strategy and the core verdict.
   */
  block: z
    .object({
      slot: z.enum(['lede', 'headline', 'core', 'numbers', 'market', 'risks']),
      order: z.number().int().min(0).max(99),
      /** Also shown on the cash page. */
      money: z.boolean().optional(),
      icon: z
        .string()
        .regex(/^[a-z]{2,12}$/)
        .optional(),
      size: z.enum(['one', 'two', 'full']).optional(),
      title: textField,
      state: z
        .object({
          mark: z.enum(['done', 'prog', 'none']),
          text: textField,
          tone: tone.optional(),
        })
        .strict()
        .optional(),
      conclusion: textField.optional(),
      big: z.object({ quantity: quantityField, tag: tag.optional() }).strict().optional(),
      rows: z.array(blockRow).max(8).optional(),
      checks: z.array(blockRow).max(8).optional(),
      tiles: z
        .array(z.object({ label: textField, quantity: quantityField }).strict())
        .max(6)
        .optional(),
      chain: z
        .array(
          z
            .object({
              stage: textField,
              label: textField,
              quantity: quantityField,
              note: textField,
              tag: tag.optional(),
              mode: z.enum(['plain', 'short', 'act']),
            })
            .strict(),
        )
        .max(5)
        .optional(),
      grid: z
        .array(z.object({ label: textField, mode: z.enum(['push', 'hold', 'low']) }).strict())
        .max(12)
        .optional(),
      ranked: z
        .array(z.object({ tag, text: textField, share: quantityField }).strict())
        .max(8)
        .optional(),
      table: z
        .object({
          columns: z.array(textField).min(2).max(6),
          right: z.array(z.number().int().min(0).max(5)).max(6).optional(),
          rows: z
            .array(
              z
                .object({
                  cells: z.array(textField).min(2).max(6),
                  tag: tag.optional(),
                  self: z.boolean().optional(),
                  strong: z.boolean().optional(),
                })
                .strict(),
            )
            .max(12),
        })
        .strict()
        .optional(),
      risks: z
        .array(
          z
            .object({
              title: textField,
              detail: textField,
              level: z.enum(['now', 'high', 'medium']),
              tag,
            })
            .strict(),
        )
        .max(6)
        .optional(),
      winds: winds.optional(),
      chart: z
        .object({
          start: strategyDaySchema,
          today: z.number().int().min(0).max(23),
          floor: quantityField,
          series: z
            .array(
              z
                .object({
                  kind: z.enum(['actual', 'good', 'base', 'bad']),
                  from: z.number().int().min(0).max(23),
                  values: z.array(z.number().finite().min(-1e6).max(1e6)).min(1).max(24),
                  provenance: provenanceField,
                })
                .strict(),
            )
            .min(1)
            .max(4),
          alert: tag.optional(),
        })
        .strict()
        .optional(),
      callout: z
        .object({
          tone: z.enum(['amber', 'blue']),
          lead: textField,
          text: textField,
        })
        .strict()
        .optional(),
      footer: textField.optional(),
      /** Where the block's words and numbers come from, shown as chips under it. */
      sources: z.array(provenanceField).max(8).optional(),
      link: z
        .object({
          to: z.enum(['market', 'money', 'claims', 'options', 'if-then', 'check-ins']),
          label: textField,
        })
        .strict()
        .optional(),
      /** `lede` only: facts about the plan shown as pills, and the steps it went through. */
      pills: z
        .array(
          z
            .object({
              icon: z.string().regex(/^[a-z]{2,12}$/),
              text: textField,
            })
            .strict(),
        )
        .max(6)
        .optional(),
      steps: z
        .array(z.object({ text: textField, done: z.boolean() }).strict())
        .max(6)
        .optional(),
      evidence: evidence.optional(),
    })
    .strict(),
};
export type StrategyKind = keyof typeof strategyDataSchemas;
export type StrategyData<K extends StrategyKind> = z.infer<(typeof strategyDataSchemas)[K]>;
export type StrategyQuantity = z.infer<typeof strategyQuantitySchema>;
export type StrategyPart = (typeof strategyParts)[number];
export interface StrategyIdentity {
  ownerId: string;
  tenantId?: string;
}
export interface StrategyScope extends StrategyIdentity {
  companyId: string;
}
export interface StrategyBase extends StrategyScope {
  id: string;
  createdAt: string;
  updatedAt: string;
}
export type StrategyRecord<K extends StrategyKind> = StrategyBase & StrategyData<K>;
export type StrategyGoal = z.infer<typeof goal>;
/** What `GET /companies/:id/overview` sends: the goals list is flattened out of its record,
 *  and the company's single market record is sent as-is. */
export type StrategyOverview = {
  company: StrategyRecord<'company'>;
  today: StrategyRecord<'today'> | null;
  goals: { items: StrategyGoal[]; conclusion?: StrategyText };
  strategy: StrategyRecord<'page'> | null;
  market: StrategyRecord<'market'> | null;
  claims: { items: StrategyRecord<'claim'>[] };
  options: { items: StrategyRecord<'options'>[] };
  ifThens: { items: StrategyRecord<'rule'>[] };
  notebook: { items: StrategyRecord<'notebook'>[] };
  heads: { items: StrategyRecord<'head'>[] };
  round: StrategyRecord<'round'> | null;
  answers: { items: StrategyRecord<'answer'>[] };
  summary: StrategyRecord<'summary'> | null;
  blocks: { items: StrategyRecord<'block'>[] };
  conversationId?: string | null;
  agent: { ready: boolean };
};
export type StrategyResult<T> = { ok: true; value: T } | { ok: false; error: { code: string } };
export interface StrategyListOptions {
  limit: number;
  status?: string;
  type?: string;
  verdict?: string;
  roundId?: string;
}

const patch = <T extends z.AnyZodObject>(schema: T) =>
  schema
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
const companyInput = z
  .object({
    name: text(160).optional(),
    industry: name.optional(),
    region: name.optional(),
    websiteUrl: url.optional(),
    ownerDescription: nonempty(8000).optional(),
  })
  .strict();
const ruleInput = z
  .object({ ifText: nonempty(), thenText: nonempty(), earlySignal: nonempty(), watcherName: name })
  .strict();
const headInput = z
  .object({ name, role: name, email: text(254).pipe(z.string().email()).optional() })
  .strict();
const roundBase = z
  .object({
    weekOf: week,
    closesAt: strategyInstantSchema.optional(),
    questions: z
      .array(
        z
          .object({
            headId: strategyIdSchema,
            items: z
              .array(z.object({ id: strategyIdSchema, text: nonempty() }).strict())
              .min(1)
              .max(STRATEGY_LIMITS.questionsPerHead),
          })
          .strict(),
      )
      .max(STRATEGY_LIMITS.heads),
  })
  .strict();
const roundInput = roundBase.refine((value) => {
  const heads = value.questions.map((group) => group.headId);
  const questionIds = value.questions.flatMap((group) => group.items.map((item) => item.id));
  return new Set(heads).size === heads.length && new Set(questionIds).size === questionIds.length;
}, 'DUPLICATE_QUESTION_OR_HEAD');
export const strategyOwnerSchemas = {
  companyCreate: companyInput.refine(
    (value) => value.websiteUrl || value.ownerDescription,
    'DESCRIPTION_OR_URL_REQUIRED',
  ),
  companyPatch: patch(companyInput),
  active: z.object({ companyId: strategyIdSchema }).strict(),
  notebookPatch: patch(
    z
      .object({
        text: nonempty(),
        quote: nonempty(),
        date: strategyInstantSchema,
        status: z.enum(['active', 'archived']),
      })
      .strict(),
  ),
  claimCreate: z.object({ text: nonempty(), saidAt: strategyInstantSchema }).strict(),
  ruleCreate: ruleInput,
  rulePatch: patch(ruleInput.extend({ status: z.enum(['watching', 'triggered', 'retired']) })),
  headCreate: headInput,
  headPatch: patch(
    headInput.extend({ active: z.boolean(), email: headInput.shape.email.nullable() }),
  ),
  roundCreate: roundInput,
  roundPatch: patch(roundBase),
  pageDecide: z
    .object({
      parts: z
        .array(z.enum(strategyParts))
        .min(1)
        .max(4)
        .refine((parts) => new Set(parts).size === parts.length),
    })
    .strict(),
  optionCreate: z
    .object({
      question: nonempty(500),
      optionA: nonempty(500),
      optionB: nonempty(500),
      preferred: z.enum(['A', 'B']),
    })
    .strict()
    .refine((input) => input.optionA.trim() !== input.optionB.trim(), 'DISTINCT_OPTIONS_REQUIRED'),
  optionDecide: z.object({ label: optionLabel }).strict(),
  todayPatch: z.object({ status: z.enum(['done', 'dismissed']) }).strict(),
  empty: z.object({}).strict(),
};
export const strategyListSchema = z
  .object({
    limit: z
      .string()
      .regex(/^[1-9]\d?0?$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(100))
      .optional()
      .default('50'),
  })
  .strict();
export function strategyBusinessDay(now: Date): string {
  return new Date(now.valueOf() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function strategyBusinessWeek(now: Date): string {
  const day = strategyBusinessDay(now);
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

/** Stored records and server-merged candidates must satisfy the domain contract. */
export class StrategyInvariantError extends Error {
  constructor() {
    super('Invalid Strategy record');
    this.name = 'StrategyInvariantError';
  }
}

export function parseStrategyInvariant<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown,
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new StrategyInvariantError();
  }
  return result.data;
}

export const strategyPublicSubmissionSchema = z
  .object({
    roundId: strategyIdSchema,
    answers: strategyDataSchemas.answer.shape.answers,
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.answers.map((answer) => answer.questionId)).size === value.answers.length,
    'DUPLICATE_QUESTION',
  );
export type StrategyPublicSubmission = z.infer<typeof strategyPublicSubmissionSchema>;
export interface StrategyPublicCheckin {
  headName: string;
  companyName: string;
  roundId: string;
  weekOf: string;
  questions: { id: string; text: string }[];
}
export interface StrategyPublicReceipt {
  receiptId: string;
  submittedAt: string;
}
