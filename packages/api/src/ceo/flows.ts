import { foldVietnamese } from 'librechat-data-provider';
import type {
  CeoEaSystem,
  CeoEaException,
  CeoPlanContent,
  CeoFlowsPatch,
  CeoFlowPatchItem,
  CeoOperationalFlow,
  CeoWeeklyItemCreate,
} from 'librechat-data-provider';

export type FlowsPatchErrorCode = 'CEO_FLOW_NOT_FOUND' | 'CEO_FLOW_PATCH_NOT_FOUND';

export interface FlowsPatchValue {
  content: CeoPlanContent;
  /** Weekly task to append to the current week's tasks (set when a this_week patch is approved). */
  weeklyItem?: CeoWeeklyItemCreate;
}

export type FlowsPatchResult =
  | { ok: true; value: FlowsPatchValue }
  | { ok: false; error: { code: FlowsPatchErrorCode } };

export const CEO_HABIT_WEEKS = 4;
const notFlow = { ok: false, error: { code: 'CEO_FLOW_NOT_FOUND' } } as const;
const notPatch = { ok: false, error: { code: 'CEO_FLOW_PATCH_NOT_FOUND' } } as const;

function mapPatch(
  flows: CeoOperationalFlow[],
  patchId: string,
  fn: (patch: CeoFlowPatchItem) => CeoFlowPatchItem,
): { flows: CeoOperationalFlow[]; found?: CeoFlowPatchItem } {
  let found: CeoFlowPatchItem | undefined;
  const next = flows.map((flow) => {
    if (!flow.patches.some((patch) => patch.id === patchId)) {
      return flow;
    }
    return {
      ...flow,
      patches: flow.patches.map((patch) => {
        if (patch.id !== patchId) {
          return patch;
        }
        found = fn(patch);
        return found;
      }),
    };
  });
  return { flows: next, found };
}

const DAY_MS = 86_400_000;
const NEXT_MOVE = { planned: 'active', active: 'done', done: 'planned' } as const;

const clipText = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

/** Applies the four 7-stage decision-system mutations; null when a referenced id is missing. */
function applyEaPatch(ea: CeoEaSystem, patch: CeoFlowsPatch, nowIso: string): CeoEaSystem | null {
  let next = ea;
  const nowMs = Date.parse(nowIso);

  if (patch.selectDecisionOption) {
    const { decisionId, selectedOption } = patch.selectDecisionOption;
    if (!next.decisionRecords.some((record) => record.id === decisionId)) {
      return null;
    }
    next = {
      ...next,
      decisionRecords: next.decisionRecords.map((record) =>
        record.id === decisionId ? { ...record, selectedOption } : record,
      ),
    };
  }

  if (patch.toggleRoadmapMoveId) {
    const id = patch.toggleRoadmapMoveId;
    if (!next.roadmapMoves.some((move) => move.id === id)) {
      return null;
    }
    next = {
      ...next,
      roadmapMoves: next.roadmapMoves.map((move) =>
        move.id === id ? { ...move, status: NEXT_MOVE[move.status] } : move,
      ),
    };
  }

  if (patch.addException || patch.resolveException) {
    // An active exception past its date is shown as expired, never silently kept alive.
    next = {
      ...next,
      exceptions: next.exceptions.map((item) =>
        item.status === 'active' && Date.parse(item.expiresAt) < nowMs
          ? { ...item, status: 'expired' as const }
          : item,
      ),
    };
  }

  if (patch.addException) {
    const input = patch.addException;
    const key = foldVietnamese(input.ruleName);
    const repeats = next.exceptions.filter(
      (item) => item.flowSlug === input.flowSlug && foldVietnamese(item.ruleName) === key,
    );
    const used = new Set(next.exceptions.map((item) => item.id));
    let idx = next.exceptions.length + 1;
    while (used.has(`exc${idx}`)) {
      idx += 1;
    }
    const created: CeoEaException = {
      id: `exc${idx}`,
      flowSlug: input.flowSlug,
      ruleName: input.ruleName,
      businessReason: input.businessReason,
      exposureVnd: input.exposureVnd ?? 0,
      compensatingControl: input.compensatingControl,
      ownerRole: input.ownerRole,
      expiresAt: new Date(nowMs + (input.expiresDays ?? 30) * DAY_MS).toISOString(),
      repeatCount: Math.min(
        100,
        repeats.reduce((max, item) => Math.max(max, item.repeatCount), 0) + 1,
      ),
      status: 'active',
    };
    next = { ...next, exceptions: [...next.exceptions, created].slice(-50) };
  }

  if (patch.resolveException) {
    const { exceptionId, status } = patch.resolveException;
    const target = next.exceptions.find((item) => item.id === exceptionId);
    if (!target) {
      return null;
    }
    next = {
      ...next,
      exceptions: next.exceptions.map((item) =>
        item.id === exceptionId ? { ...item, status } : item,
      ),
    };
    if (status === 'promoted') {
      const note: CeoEaSystem['principles'][number] = {
        id: `from-${target.id}`,
        name: clipText(`Chuẩn mới: ${target.ruleName}`, 120),
        rule: clipText(target.compensatingControl, 300),
        rationale: clipText(target.businessReason, 360),
        startDoing: clipText(`Áp dụng chốt kiểm soát: ${target.compensatingControl}`, 300),
        stopDoing: clipText(`Dừng xin ngoại lệ lặp lại cho: ${target.ruleName}`, 300),
      };
      const exists = next.principles.some((item) => item.id === note.id);
      if (exists || next.principles.length < 10) {
        next = {
          ...next,
          principles: exists
            ? next.principles.map((item) => (item.id === note.id ? note : item))
            : [...next.principles, note],
        };
      }
    }
  }

  return next;
}

/** Applies one owner action to the plan's flows; a pure function so the handler only saves. */
export function applyFlowsPatch(
  content: CeoPlanContent,
  patch: CeoFlowsPatch,
  nowIso: string,
): FlowsPatchResult {
  let flows = content.flows ?? [];
  let dutyConflicts = content.dutyConflicts;
  let incentiveHazards = content.incentiveHazards;
  let weeklyItem: CeoWeeklyItemCreate | undefined;

  if (patch.upsertFlow) {
    const incoming = patch.upsertFlow;
    flows = flows.some((flow) => flow.slug === incoming.slug)
      ? flows.map((flow) => (flow.slug === incoming.slug ? incoming : flow))
      : [...flows, incoming];
  }

  if (patch.approvePatchId) {
    const owner = flows.find((flow) => flow.patches.some((p) => p.id === patch.approvePatchId));
    const result = mapPatch(flows, patch.approvePatchId, (item) => ({
      ...item,
      status: item.status === 'in_habit' ? item.status : 'approved',
      habitWeeksCompleted: Math.max(1, item.habitWeeksCompleted),
    }));
    if (!result.found || !owner) {
      return notPatch;
    }
    flows = result.flows;
    if (result.found.speed === 'this_week') {
      weeklyItem = {
        function: 'ops',
        title: result.found.weeklyTaskTitle || `Vá luồng: ${result.found.after}`.slice(0, 200),
        ownerRole: result.found.ownerRole.slice(0, 40),
        expectedResult: result.found.after.slice(0, 300),
        hoursLimit: Math.min(200, Math.max(1, result.found.hoursSavedPerWeek || 1)),
        moneyLimit: 0,
        status: 'accepted',
      };
    }
  }

  if (patch.advanceHabitPatchId) {
    const result = mapPatch(flows, patch.advanceHabitPatchId, (item) => {
      const done = Math.min(CEO_HABIT_WEEKS, item.habitWeeksCompleted + 1);
      return {
        ...item,
        habitWeeksCompleted: done,
        status: done >= CEO_HABIT_WEEKS ? 'in_habit' : item.status,
      };
    });
    if (!result.found) {
      return notPatch;
    }
    flows = result.flows;
  }

  if (patch.toggleDutyConflictId) {
    const id = patch.toggleDutyConflictId;
    if (!dutyConflicts?.some((item) => item.id === id)) {
      return notPatch;
    }
    dutyConflicts = dutyConflicts.map((item) =>
      item.id === id ? { ...item, resolved: !item.resolved } : item,
    );
  }

  if (patch.toggleIncentiveHazardId) {
    const id = patch.toggleIncentiveHazardId;
    if (!incentiveHazards?.some((item) => item.id === id)) {
      return notPatch;
    }
    incentiveHazards = incentiveHazards.map((item) =>
      item.id === id ? { ...item, applied: !item.applied } : item,
    );
  }

  if (patch.addIncident) {
    const input = patch.addIncident;
    if (!flows.some((flow) => flow.slug === input.flowSlug)) {
      return notFlow;
    }
    flows = flows.map((flow) => {
      if (flow.slug !== input.flowSlug) {
        return flow;
      }
      let idx = flow.incidents.length + 1;
      const used = new Set(flow.incidents.map((incident) => incident.id));
      while (used.has(`inc${idx}`)) {
        idx += 1;
      }
      return {
        ...flow,
        incidents: [
          ...flow.incidents,
          {
            id: `inc${idx}`,
            date: nowIso,
            stepOrder: input.stepOrder,
            note: input.note,
            amountVnd: input.amountVnd ?? 0,
            unexpected: input.unexpected ?? true,
            resolved: false,
          },
        ],
      };
    });
  }

  let eaSystem = content.eaSystem;
  if (
    patch.selectDecisionOption ||
    patch.toggleRoadmapMoveId ||
    patch.addException ||
    patch.resolveException
  ) {
    const applied = eaSystem ? applyEaPatch(eaSystem, patch, nowIso) : null;
    if (!applied) {
      return notPatch;
    }
    eaSystem = applied;
  }

  return {
    ok: true,
    value: {
      content: {
        ...content,
        flows,
        ...(eaSystem ? { eaSystem } : {}),
        ...(dutyConflicts ? { dutyConflicts } : {}),
        ...(incentiveHazards ? { incentiveHazards } : {}),
      },
      ...(weeklyItem ? { weeklyItem } : {}),
    },
  };
}
