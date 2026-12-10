import { useEffect, useMemo } from 'react';
import { aop } from 'librechat-data-provider';
import { applyKeyOf, effectiveDossier, ownerPosture } from './state';
import { resumeResearch, updateResearch } from './store';
import { useResearch } from './hooks';
import { useAopGraph } from '../aop';

/**
 * Keeps the plan in step with the research: joins a job a reload left running, and hands the engine
 * the dossier (with the owner's answers) each time either changes, once per change.
 */
export default function ResearchSync() {
  const { hostCompanyId, applyResearchDossier, result } = useAopGraph();
  const watched = useMemo(
    () =>
      aop
        .reviewTriggers(result)
        .filter((t) => t.from === 'driver')
        .map((t) => t.id.replace(/^trg\./, '')),
    [result],
  );
  const view = useResearch();
  const rec = view?.rec ?? null;
  const key = rec ? applyKeyOf(rec) : null;

  useEffect(() => {
    resumeResearch(hostCompanyId);
  }, [hostCompanyId]);

  useEffect(() => {
    if (!rec || !key || key === rec.appliedKey) {
      return;
    }
    const dossier = effectiveDossier(rec);
    if (!dossier) {
      return;
    }
    applyResearchDossier(dossier, ownerPosture(rec, watched));
    updateResearch(hostCompanyId, (r) => ({ ...r, appliedKey: key }));
  }, [rec, key, hostCompanyId, applyResearchDossier, watched]);

  return null;
}
