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
  const weekly =
    current &&
    (current.content.planId === weeklyPlan.id ||
      (current === overview?.weekly && Boolean(weeklyPlan.seriesId)))
      ? current
      : null;
  /**
   * One workload source for Kế hoạch năm, Bộ máy and the reader: every version of the plan series
   * counts this week's tasks, so a draft never shows a lighter load than the plan it revises.
   */
  const sameSeries = weeklyPlan.id === doc.id || weeklyPlan.seriesId === doc.seriesId;
  const load = sameSeries ? weekly?.content : null;
  const plan = doc.content;
  const metrics = useMemo(() => computePlanMetrics(plan, company, load), [plan, company, load]);
  const pending =
    overview?.pendingPlan && overview.pendingPlan.id !== doc.id ? overview.pendingPlan : null;
  const isRevision =
    doc.status === 'draft' && lockedPlan != null && lockedPlan.seriesId === doc.seriesId;
  return { lockedPlan, weeklyPlan, weekly, metrics, pending, isRevision };
}

/** `30/11` and `06/12`: the first and last day of the week starting on `weekOf` (Monday). */
export function weekParts(weekOf: string) {
  const [y, m, d] = weekOf.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(y, m - 1, d + 6);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    from: `${pad(start.getDate())}/${pad(start.getMonth() + 1)}`,
    to: `${pad(end.getDate())}/${pad(end.getMonth() + 1)}`,
  };
}
