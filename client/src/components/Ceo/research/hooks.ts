import { useMemo } from 'react';
import { aop } from 'librechat-data-provider';
import type { ResearchRecord } from './state';
import type { ShownStatus } from './Status';
import { recomputeDirections, retryResearch, useResearchRecord } from './store';
import { retryGroupOf, unreadIds } from './state';
import { useAopGraph } from '../aop';

/** The host the company in progress was read from, or null for a story or a file. */
export function intakeHost(profile: Pick<aop.IntakeCompanyProfile, 'sourceInput'>): string | null {
  const raw = profile.sourceInput ?? '';
  const { url } = aop.splitIntakeInput(raw);
  return url ? aop.extractUrlHostname(url) : null;
}

export interface ResearchView {
  companyId: string;
  rec: ResearchRecord;
  items: Map<aop.ElementId, aop.DossierItem>;
  unread: Map<aop.ElementId, aop.DossierFailure>;
  statusOf: (id: aop.ElementId) => ShownStatus;
  retry: (group: aop.DossierGroup) => void;
  retryAll: () => void;
  /** Reruns synthesis with the numbers the owner gave for the F4 kinds that waited for them. */
  recompute: () => void;
}

/** Derived lookups over one record: the line of each element and the status it shows. */
export function viewOf(companyId: string, rec: ResearchRecord): ResearchView {
  const items = aop.dossierItemMap({ items: rec.items });
  const unread = unreadIds(rec.failures, rec.items);
  const statusOf = (id: aop.ElementId): ShownStatus => {
    // A row the server wrote only to say the read failed is unread, not "chưa có".
    if (unread.has(id)) {
      return 'unread';
    }
    const item = items.get(id);
    if (item) {
      return item.status;
    }
    return rec.status === 'running' ? 'pending' : 'missing';
  };
  return {
    companyId,
    rec,
    items,
    unread,
    statusOf,
    retry: (group) => retryResearch(companyId, [retryGroupOf(group)]),
    retryAll: () =>
      retryResearch(companyId, [...new Set(rec.failures.map((f) => retryGroupOf(f.group)))]),
    recompute: () => recomputeDirections(companyId),
  };
}

/**
 * The research of the company on screen. A record for another site (an earlier link, a sample) is not
 * shown, so the documents never mix two companies.
 */
export function useResearch(): ResearchView | null {
  const { hostCompanyId, intakeV2 } = useAopGraph();
  const rec = useResearchRecord(hostCompanyId);
  const host = intakeHost(intakeV2.profile);
  return useMemo(
    () => (rec && host && rec.host === host ? viewOf(hostCompanyId, rec) : null),
    [rec, host, hostCompanyId],
  );
}
