import { useMemo } from 'react';
import { computePlanMetrics } from 'librechat-data-provider';
import type {
  CeoPlanDoc,
  CeoOverview,
  CeoWeeklyDoc,
  CeoPlanMetrics,
} from 'librechat-data-provider';
import { useCeo } from '../context';

export interface PlanState {
  /** The locked plan of the company, when there is one. */
  lockedPlan: CeoPlanDoc | null;
  /** The plan the weekly tasks hang off: a draft never gets its own week. */
  weeklyPlan: CeoPlanDoc;
  weekly: CeoWeeklyDoc | null;
  metrics: CeoPlanMetrics;
  /** A newer draft of a locked plan, waiting for the owner to apply it. */
  pending: CeoPlanDoc | null;
  /** This draft revises the locked plan (applying it replaces that version). */
  isRevision: boolean;
}

export function usePlanState(
  doc: CeoPlanDoc,
  overview?: CeoOverview,
  weeklyOverride?: CeoWeeklyDoc,
): PlanState {
  const { company } = useCeo();
  const lockedPlan = overview?.plan?.status === 'locked' ? overview.plan : null;
  const weeklyPlan =
    doc.status === 'locked' || weeklyOverride?.content.planId === doc.id
      ? doc
      : (lockedPlan ?? doc);
  const current = weeklyOverride ?? overview?.weekly ?? null;
  const weekly = current && current.content.planId === weeklyPlan.id ? current : null;
  const plan = doc.content;
  const metrics = useMemo(
    () => computePlanMetrics(plan, company, weeklyPlan.id === doc.id ? weekly?.content : null),
    [plan, company, weekly, weeklyPlan.id, doc.id],
  );
  const pending =
    overview?.pendingPlan && overview.pendingPlan.id !== doc.id ? overview.pendingPlan : null;
  const isRevision =
    doc.status === 'draft' && lockedPlan != null && lockedPlan.seriesId === doc.seriesId;
  return { lockedPlan, weeklyPlan, weekly, metrics, pending, isRevision };
}

/** "Tuần 2 tháng 4 (06–12/04)" style label parts for a week starting on `weekOf` (Monday). */
export function weekParts(weekOf: string) {
  const [y, m, d] = weekOf.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(y, m - 1, d + 6);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    week: Math.floor((d - 1) / 7) + 1,
    month: m,
    from: pad(start.getDate()),
    to: `${pad(end.getDate())}/${pad(end.getMonth() + 1)}`,
  };
}
