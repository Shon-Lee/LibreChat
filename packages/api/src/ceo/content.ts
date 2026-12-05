import { ceoPlanContentSchema, ceoWeeklyContentSchema } from 'librechat-data-provider';
import type {
  CeoPlanDraft,
  CeoPlanContent,
  CeoWeeklyDraft,
  CeoWeeklyContent,
} from 'librechat-data-provider';
import { formatValue } from './advisor/numbers';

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

type PlanShape = Pick<CeoPlanDraft, 'functions' | 'bottleneck'>;

/**
 * What changed between two plan versions, in numbers ("Đích Giao hàng đúng hẹn: 96% → 97%").
 * Up to three target changes, then the bottleneck; a generic note when nothing measurable moved.
 */
export function planChangeNote(previous: PlanShape, next: PlanShape): string {
  const before = new Map(
    previous.functions.flatMap((fn) => fn.targets.map((t) => [`${fn.key}:${t.title}`, t] as const)),
  );
  const changes: string[] = [];
  for (const fn of next.functions) {
    for (const target of fn.targets) {
      const old = before.get(`${fn.key}:${target.title}`);
      if (!old || old.to === target.to) {
        continue;
      }
      changes.push(
        `${target.title}: ${formatValue(old.to, old.unit)} → ${formatValue(target.to, target.unit)}`,
      );
    }
  }
  const notes = changes.slice(0, 3);
  if (changes.length > notes.length) {
    notes.push(`và ${changes.length - notes.length} mục tiêu khác`);
  }
  if (previous.bottleneck !== next.bottleneck && next.bottleneck) {
    notes.push('cập nhật lại chỗ đang kẹt');
  }
  return notes.length ? `Đổi ${notes.join('; ')}` : 'Lập lại kế hoạch';
}
