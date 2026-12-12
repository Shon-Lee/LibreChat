import { z } from 'zod';
import type { EstimateId, Plan2Owner } from './figures';
import { LIMIT_KINDS, PAYMENT_MODES, REVENUE_KINDS, STOCK_LEVELS } from './types';

/** The part of the owner's plan2 answers that is saved with the intake session. */
export type Plan2Saved = Pick<
  Plan2Owner,
  | 'switches'
  | 'target'
  | 'loan'
  | 'payouts'
  | 'leads'
  | 'cardAnswers'
  | 'numbers'
  | 'threshold'
  | 'fromRange'
>;

const ESTIMATE_IDS = [
  'directCost',
  'fixedCost',
  'staff',
  'topCustomer',
  'receivableDays',
  'inventoryDays',
  'waste',
  'churn',
] as const satisfies readonly EstimateId[];

const amount = z.number().finite().nonnegative();
const range = z.object({ low: amount, high: amount.nullable() }).nullable().optional();

export const Plan2SavedSchema: z.ZodType<Plan2Saved> = z.object({
  switches: z
    .object({
      stock: z.enum(STOCK_LEVELS),
      payment: z.array(z.enum(PAYMENT_MODES)),
      limit: z.enum(LIMIT_KINDS),
      revenue: z.enum(REVENUE_KINDS),
      season: z.boolean(),
      inputPrice: z.boolean(),
    })
    .partial()
    .optional(),
  target: amount.nullable().optional(),
  loan: z.object({ balance: amount, yearly: amount }).nullable().optional(),
  payouts: z
    .array(z.object({ month: z.number().int().min(1).max(12), amount }))
    .max(24)
    .nullable()
    .optional(),
  leads: z.record(z.string().regex(/^\d{1,2}$/), z.string().max(120)).optional(),
  cardAnswers: z
    .record(
      z
        .string()
        .max(40)
        .regex(/^card-[a-z]+$/),
      z.union([z.number().finite(), z.string().max(200)]),
    )
    .optional(),
  numbers: z.record(z.enum(ESTIMATE_IDS), amount).optional(),
  threshold: amount.optional(),
  fromRange: z.object({ revenue: range, cash: range }).optional(),
});
