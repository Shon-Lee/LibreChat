import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { foldVietnamese } from 'librechat-data-provider';
import type {
  CeoCompany,
  CeoPlanDoc,
  CeoEaSystem,
  CeoFlowsPatch,
  CeoEaException,
  CeoEaRoadmapMove,
} from 'librechat-data-provider';
import { ensureClientEaSystem } from './synthesizeClientEaSystem';
import { useCeoFlowsPatchMutation } from '~/data-provider';

const DAY_MS = 86_400_000;
const NEXT_STATUS: Record<CeoEaRoadmapMove['status'], CeoEaRoadmapMove['status']> = {
  planned: 'active',
  active: 'done',
  done: 'planned',
};

/** Mirrors the server's decision-system patch so the screen answers before the round trip. */
export function applyLocalEaPatch(
  ea: CeoEaSystem,
  patch: CeoFlowsPatch,
  nowMs: number = Date.now(),
): CeoEaSystem {
  let next = ea;
  if (patch.selectDecisionOption) {
    const { decisionId, selectedOption } = patch.selectDecisionOption;
    next = {
      ...next,
      decisionRecords: next.decisionRecords.map((r) =>
        r.id === decisionId ? { ...r, selectedOption } : r,
      ),
    };
  }
  if (patch.toggleRoadmapMoveId) {
    const id = patch.toggleRoadmapMoveId;
    next = {
      ...next,
      roadmapMoves: next.roadmapMoves.map((m) =>
        m.id === id ? { ...m, status: NEXT_STATUS[m.status] } : m,
      ),
    };
  }
  if (patch.addException) {
    const input = patch.addException;
    const key = foldVietnamese(input.ruleName);
    const repeats = next.exceptions.filter(
      (e) => e.flowSlug === input.flowSlug && foldVietnamese(e.ruleName) === key,
    );
    const used = new Set(next.exceptions.map((e) => e.id));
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
      repeatCount: Math.min(100, repeats.reduce((max, e) => Math.max(max, e.repeatCount), 0) + 1),
      status: 'active',
    };
    next = { ...next, exceptions: [...next.exceptions, created].slice(-50) };
  }
  if (patch.resolveException) {
    const { exceptionId, status } = patch.resolveException;
    next = {
      ...next,
      exceptions: next.exceptions.map((e) => (e.id === exceptionId ? { ...e, status } : e)),
    };
  }
  return next;
}

/** An active exception past its date reads as expired, never silently kept alive. */
export function exceptionStatus(item: CeoEaException, nowMs: number = Date.now()) {
  if (item.status === 'active' && Date.parse(item.expiresAt) < nowMs) {
    return 'expired' as const;
  }
  return item.status;
}

export interface EaSendHandlers {
  onSuccess?: () => void;
  onError?: () => void;
}

/**
 * The plan's decision system with optimistic local edits. A stored system rolls back on a failed
 * save; a client-side draft (plan saved before the server built one) keeps the edit on screen.
 */
export function useEaSystem(company: CeoCompany, doc: CeoPlanDoc) {
  const base = useMemo(() => ensureClientEaSystem(company, doc), [company, doc]);
  const [ea, setEa] = useState<CeoEaSystem>(base.ea);
  const patchFlows = useCeoFlowsPatchMutation(company.id);
  const mutate = patchFlows.mutate;

  const baseRef = useRef(base);
  baseRef.current = base;
  const companyId = company.id;

  // Reset only when the plan (or company) really changes: hosts may rebuild the company object on
  // every render, and resetting on identity would loop.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    setEa(baseRef.current.ea);
  }, [doc, companyId]);

  const send = useCallback(
    (patch: CeoFlowsPatch, handlers: EaSendHandlers = {}) => {
      let previous: CeoEaSystem | null = null;
      setEa((current) => {
        previous = current;
        return applyLocalEaPatch(current, patch);
      });
      mutate(
        { docId: doc.id, patch },
        {
          onSuccess: () => handlers.onSuccess?.(),
          onError: () => {
            if (!base.synthesized && previous) {
              setEa(previous);
            }
            handlers.onError?.();
          },
        },
      );
    },
    [mutate, doc.id, base.synthesized],
  );

  return { ea, synthesized: base.synthesized, send, saving: patchFlows.isLoading === true };
}
