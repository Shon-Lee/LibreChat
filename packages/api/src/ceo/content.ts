import { ceoPlanContentSchema, ceoWeeklyContentSchema } from 'librechat-data-provider';
import type {
  CeoPlanDraft,
  CeoPlanContent,
  CeoWeeklyDraft,
  CeoWeeklyContent,
} from 'librechat-data-provider';

/** Plan content with code-assigned target ids (`sales-1`, `ops-2`, ...), validated. */
export function assignPlanIds(draft: CeoPlanDraft): CeoPlanContent {
  return ceoPlanContentSchema.parse({
    ...draft,
    functions: draft.functions.map((fn) => ({
      ...fn,
      targets: fn.targets.map((target, index) => ({ ...target, id: `${fn.key}-${index + 1}` })),
    })),
  });
}

/** Weekly content with item ids `w1..wn`, all suggested and untouched by the owner, validated. */
export function assignWeeklyIds(
  draft: CeoWeeklyDraft,
  meta: { weekOf: string; planId: string },
): CeoWeeklyContent {
  return ceoWeeklyContentSchema.parse({
    weekOf: meta.weekOf,
    planId: meta.planId,
    items: draft.items.map((item, index) => ({
      ...item,
      id: `w${index + 1}`,
      status: 'suggested',
      editedByOwner: false,
    })),
  });
}

/** `Việc tuần dd/mm` from the Monday `YYYY-MM-DD`. */
export function weeklyTitle(weekOf: string): string {
  const [, mm, dd] = weekOf.split('-');
  return `Việc tuần ${dd}/${mm}`;
}

export const planTitle = (year: number): string => `Kế hoạch năm ${year}`;
