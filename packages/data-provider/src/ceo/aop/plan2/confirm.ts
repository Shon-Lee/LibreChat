import type { ConfirmRow, Plan2 } from './types';
import { CARD_ASKS, ruleOf } from './answers';

/** The id `readAnswer` takes for a sheet row: its plan question, else the card question about it. */
function questionOf(rowId: string, plan: Plan2): string | null {
  if (plan.company.questions.some((q) => q.id === rowId)) {
    return rowId;
  }
  return Object.keys(CARD_ASKS).find((id) => ruleOf(id)?.row === rowId) ?? null;
}

/**
 * The sheet rows the owner should confirm, in sheet order: every industry estimate, and a chosen
 * range only when `build` flagged it because narrowing it could change a decision.
 */
export function confirmRows(plan: Plan2): ConfirmRow[] {
  return plan.company.numbers
    .filter((row) => row.source === 'Uoc' || (row.source === 'Chon' && row.flag !== undefined))
    .map((row) => ({
      id: row.id,
      label: row.name,
      text: row.value,
      questionId: questionOf(row.id, plan),
    }));
}
