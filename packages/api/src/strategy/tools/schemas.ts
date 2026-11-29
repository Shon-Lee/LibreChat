import { z } from 'zod';
import {
  strategyIdSchema as id,
  strategyNarrativeSchema,
  strategyQuantitySchema,
  strategyProvenanceSchema,
  strategyDataSchemas as data,
  strategyProposalSchema,
} from 'librechat-data-provider';
import type { StrategyData, StrategyProposal, StrategyText } from 'librechat-data-provider';
import type { StrategyToolName } from './names';

const [web, estimate, owner, companyData] = strategyProvenanceSchema.options;
const provenance = z
  .union([web, estimate, owner.extend({ saidAt: owner.shape.saidAt.optional() }), companyData])
  .pipe(strategyProvenanceSchema);
const quantity = strategyQuantitySchema.extend({ provenance });
const narrative = strategyNarrativeSchema
  .innerType()
  .extend({ numbers: z.array(quantity).max(32) })
  .superRefine((value, ctx) => {
    const parsed = strategyNarrativeSchema.safeParse(value);
    if (!parsed.success) parsed.error.issues.forEach((issue) => ctx.addIssue(issue));
  });

const patch = <T extends z.ZodRawShape>(schema: z.ZodObject<T>) =>
  schema
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
const note = data.notebook
  .extend({ text: narrative, provenance: provenance.optional() })
  .omit({ status: true });
const rule = data.rule.omit({ status: true }).extend({
  ifText: narrative,
  thenText: narrative,
  earlySignal: narrative,
});
const tier = quantity
  .extend({ year: z.number().int().min(1900).max(2200), note: narrative })
  .nullable();
const goal = data.goals.shape.goals
  .innerType()
  .element.extend({ title: narrative, target: quantity });
const option = data.options.innerType().shape.options.element.extend({
  summary: narrative,
  cost: narrative,
  gain: narrative,
  risk: narrative,
});
const options = data.options
  .innerType()
  .pick({ question: true, options: true, recommended: true })
  .extend({
    question: narrative,
    options: z.array(option).min(2).max(3),
  })
  .superRefine((value, ctx) => {
    const labels = value.options.map((entry) => entry.label);
    if (new Set(labels).size !== labels.length || !labels.includes(value.recommended)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'INVALID_OPTION_LABEL',
      });
    }
  });
const round = data.round
  .innerType()
  .omit({ status: true })
  .extend({
    questions: z
      .array(
        data.round.innerType().shape.questions.element.extend({
          items: z
            .array(z.object({ id, text: narrative }).strict())
            .min(1)
            .max(4),
        }),
      )
      .max(50),
  })
  .superRefine((value, ctx) => {
    const parsed = data.round.safeParse({ ...value, status: 'draft' });
    if (!parsed.success) parsed.error.issues.forEach((issue) => ctx.addIssue(issue));
  });
const todayItem = data.today.shape.items
  .innerType()
  .element.extend({
    title: narrative,
    recommendation: data.today.shape.items
      .innerType()
      .element.shape.recommendation.extend({ note: narrative, cost: quantity.nullable() }),
  })
  .omit({ status: true });

// Keep the declaration surface domain-sized instead of emitting the entire Zod expression tree.
type Advisor<T> = T extends StrategyText
  ? Extract<StrategyText, { numbers: unknown[] }>
  : T extends object
    ? { [K in keyof T]: Advisor<T[K]> }
    : T;
/** Storage permits owner quotes in display fields, including nested evidence and chart labels.
 * Tool prose must be narrative there too. A quantity may still cite owner testimony. */
function withoutOwnerText(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  if ('text' in value && typeof value.text === 'string' && 'provenance' in value) return false;
  return Object.values(value).every(withoutOwnerText);
}

function advisorTextOnly<T extends z.ZodTypeAny>(schema: T) {
  return schema.refine(
    (value: z.output<T>): value is z.output<T> & Advisor<z.output<T>> => withoutOwnerText(value),
    'ADVISOR_NARRATIVE_REQUIRED',
  );
}

type Note = Advisor<Omit<StrategyData<'notebook'>, 'status'>>;
type Rule = Advisor<Omit<StrategyData<'rule'>, 'status'>>;
interface StrategyToolInputs {
  get_company_context: Record<string, never>;
  update_company_profile: {
    profileSummary: z.output<typeof strategyNarrativeSchema>;
    industry?: StrategyData<'company'>['industry'];
    region?: StrategyData<'company'>['region'];
  };
  add_notebook_entries: { entries: Note[] };
  update_notebook_entry: {
    entryId: string;
    patch: Partial<Note & Pick<StrategyData<'notebook'>, 'status'>>;
  };
  add_source: StrategyData<'source'>;
  upsert_claim: Advisor<Omit<StrategyData<'claim'>, 'text' | 'saidAt'>> & {
    claimId?: string;
    quote: string;
  };
  set_market: Advisor<StrategyData<'market'>>;
  set_goals: Advisor<StrategyData<'goals'>>;
  set_strategy_page: StrategyProposal;
  propose_options: Advisor<Pick<StrategyData<'options'>, 'question' | 'options' | 'recommended'>>;
  add_if_then: Rule;
  update_if_then: { ruleId: string; patch: Partial<Rule & Pick<StrategyData<'rule'>, 'status'>> };
  create_checkin_round: Advisor<Omit<StrategyData<'round'>, 'status'>>;
  get_checkin_answers: { roundId: string; limit?: number };
  save_checkin_summary: Advisor<StrategyData<'summary'>>;
  set_today: Advisor<Omit<StrategyData<'today'>, 'items'>> & {
    items: Advisor<Omit<StrategyData<'today'>['items'][number], 'status'>>[];
  };
}

/** Domain-only advisor DTOs. OwnerText and approval/status fields never enter these schemas. */
export const strategyToolSchemas: {
  [K in StrategyToolName]: z.ZodType<StrategyToolInputs[K], z.ZodTypeDef, unknown>;
} = {
  get_company_context: z.object({}).strict(),
  update_company_profile: z
    .object({
      profileSummary: narrative,
      industry: data.company.innerType().shape.industry.optional(),
      region: data.company.innerType().shape.region.optional(),
    })
    .strict(),
  add_notebook_entries: z.object({ entries: z.array(note).min(1).max(20) }).strict(),
  update_notebook_entry: z
    .object({ entryId: id, patch: patch(note.extend({ status: z.enum(['active', 'archived']) })) })
    .strict(),
  add_source: data.source,
  upsert_claim: advisorTextOnly(
    data.claim.omit({ text: true, saidAt: true }).extend({
      claimId: id.optional(),
      quote: z
        .string()
        .min(1)
        .max(4000)
        .refine((value) => value.trim().length > 0, 'NONEMPTY_TEXT_REQUIRED'),
      evidence: z
        .array(data.claim.shape.evidence.element.extend({ text: narrative, provenance }))
        .max(20),
      cheapCheck: narrative,
      note: narrative,
    }),
  ),
  set_market: advisorTextOnly(
    data.market.extend({
      tiers: z.object({ total: tier, reachable: tier, winnable_this_year: tier }).strict(),
      targetCustomers: z
        .array(data.market.shape.targetCustomers.innerType().element.extend({ why: narrative }))
        .max(100)
        .refine(
          (values) => new Set(values.map((value) => value.id)).size === values.length,
          'DUPLICATE_ID',
        ),
      lossLog: z
        .array(
          data.market.shape.lossLog
            .innerType()
            .element.extend({ reason: narrative, amount: quantity.optional() }),
        )
        .max(100)
        .refine(
          (values) => new Set(values.map((value) => value.id)).size === values.length,
          'DUPLICATE_ID',
        ),
    }),
  ),
  set_goals: advisorTextOnly(
    z
      .object({
        goals: z
          .array(goal)
          .max(3)
          .refine(
            (values) => new Set(values.map((value) => value.id)).size === values.length,
            'DUPLICATE_ID',
          ),
      })
      .strict(),
  ),
  set_strategy_page: strategyProposalSchema,
  propose_options: advisorTextOnly(options),
  add_if_then: advisorTextOnly(rule),
  update_if_then: advisorTextOnly(
    z
      .object({ ruleId: id, patch: patch(rule.extend({ status: data.rule.shape.status })) })
      .strict(),
  ),
  create_checkin_round: round,
  get_checkin_answers: z
    .object({ roundId: id, limit: z.number().int().min(1).max(100).optional() })
    .strict(),
  save_checkin_summary: data.summary.extend({
    perGoal: z
      .array(data.summary.shape.perGoal.element.extend({ bullets: z.array(narrative).max(5) }))
      .max(3),
    flags: z.array(data.summary.shape.flags.element.extend({ note: narrative })).max(150),
    ownerDecisions: z.array(narrative).max(2),
  }),
  set_today: advisorTextOnly(
    data.today.extend({
      keyNumbers: z.array(data.today.shape.keyNumbers.element.extend({ quantity })).max(3),
      items: z
        .array(todayItem)
        .max(3)
        .refine(
          (values) => new Set(values.map((value) => value.id)).size === values.length,
          'DUPLICATE_ID',
        ),
    }),
  ),
};
export { STRATEGY_TOOL_NAMES, STRATEGY_AGENT_ID } from './names';
export type { StrategyToolName } from './names';
// Fixed product ceilings from tech-spec §4, rather than deployment tuning knobs.
export const STRATEGY_INPUT_BYTES: number = 128 * 1024;
export const STRATEGY_CONTEXT_BYTES: number = 32 * 1024;
export const STRATEGY_RESULT_BYTES: number = 128 * 1024;
