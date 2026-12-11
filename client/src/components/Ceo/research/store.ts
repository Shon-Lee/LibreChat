import { getDefaultStore, useAtomValue } from 'jotai';
import type { ResearchEvent, ResearchBody, RetryGroup } from './stream';
import type { ResearchRecord } from './state';
import {
  RESEARCH_SEED_UNAVAILABLE_CODE,
  RESEARCH_SEED_UNAVAILABLE_MESSAGE,
  ResearchHttpError,
  followResearch,
  postResearch,
  snapshotResearch,
} from './stream';
import { applyEvent, applySnapshot, newRecord, ownerKindAnswers, startRetry } from './state';
import { createStorageAtom } from '~/store/jotai-utils';

/** Research per host company, kept across reloads so a running job is joined again through GET. */
export const researchAtom = createStorageAtom<Record<string, ResearchRecord>>('ceoOs:research', {});

const LOST_LINE = 'Mất kết nối khi đang tìm. Phần đã có vẫn giữ; bấm Thử lại để tìm tiếp.';
const RESUME_TRIES = 4;
const RESUME_WAIT_MS = 2500;

const runs = new Map<string, AbortController>();

const store = () => getDefaultStore();

export function readRecord(companyId: string): ResearchRecord | null {
  return store().get(researchAtom)[companyId] ?? null;
}

function update(companyId: string, fn: (rec: ResearchRecord) => ResearchRecord) {
  store().set(researchAtom, (all) => {
    const cur = all[companyId];
    if (!cur) {
      return all;
    }
    const next = fn(cur);
    return next === cur ? all : { ...all, [companyId]: next };
  });
}

export function useResearchRecord(companyId: string): ResearchRecord | null {
  return useAtomValue(researchAtom)[companyId] ?? null;
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

const isRunning = (companyId: string) => readRecord(companyId)?.status === 'running';

/**
 * Follows the job until it ends: a stream that closes early is joined again through GET ?stream=1, then
 * the snapshot. A job that still has not ended after a few tries is left as a lost-connection line.
 */
async function drive(
  companyId: string,
  first: (onEvent: (e: ResearchEvent) => void, signal: AbortSignal) => Promise<void>,
) {
  runs.get(companyId)?.abort();
  const ctrl = new AbortController();
  runs.set(companyId, ctrl);
  const onEvent = (event: ResearchEvent) => {
    if (!ctrl.signal.aborted) {
      update(companyId, (rec) => applyEvent(rec, event));
    }
  };
  try {
    await first(onEvent, ctrl.signal);
    for (let attempt = 0; attempt < RESUME_TRIES && isRunning(companyId); attempt++) {
      const jobId = readRecord(companyId)?.jobId;
      if (!jobId || ctrl.signal.aborted) {
        break;
      }
      if (attempt > 0) {
        await wait(RESUME_WAIT_MS, ctrl.signal);
      }
      await followResearch(companyId, jobId, onEvent, ctrl.signal);
      if (isRunning(companyId) && !ctrl.signal.aborted) {
        const snap = await snapshotResearch(companyId, jobId, ctrl.signal);
        update(companyId, (rec) => applySnapshot(rec, snap));
      }
    }
    if (isRunning(companyId) && !ctrl.signal.aborted) {
      update(companyId, (rec) => ({ ...rec, status: 'error', message: LOST_LINE, retrying: [] }));
    }
  } catch (error) {
    if (ctrl.signal.aborted) {
      return;
    }
    let errorMessage = LOST_LINE;
    if (error instanceof ResearchHttpError) {
      if (error.code === RESEARCH_SEED_UNAVAILABLE_CODE) {
        errorMessage = RESEARCH_SEED_UNAVAILABLE_MESSAGE;
      } else if (error.status === 404) {
        errorMessage = 'Việc tìm trước đã hết hạn. Bấm Thử lại để tìm lại.';
      }
    }
    update(companyId, (rec) =>
      rec.status === 'running'
        ? {
            ...rec,
            status: 'error',
            message: errorMessage,
            retrying: [],
          }
        : rec,
    );
  } finally {
    if (runs.get(companyId) === ctrl) {
      runs.delete(companyId);
    }
  }
}

/** Starts research for a pasted website. A new link replaces the earlier record for this company. */
export function startResearch(companyId: string, url: string, host: string): void {
  store().set(researchAtom, (all) => ({ ...all, [companyId]: newRecord(url, host, Date.now()) }));
  void drive(companyId, (onEvent, signal) => postResearch(companyId, { url }, onEvent, signal));
}

/** Joins a job left running by a reload; does nothing when this tab already follows it. */
export function resumeResearch(companyId: string): void {
  const rec = readRecord(companyId);
  if (!rec || rec.status !== 'running' || runs.has(companyId)) {
    return;
  }
  if (rec.jobId) {
    const jobId = rec.jobId;
    void drive(companyId, (onEvent, signal) => followResearch(companyId, jobId, onEvent, signal));
    return;
  }
  // The job id never arrived: posting the same link joins the job the server is running for it.
  void drive(companyId, (onEvent, signal) =>
    postResearch(companyId, { url: rec.url }, onEvent, signal),
  );
}

/**
 * "Thử lại": reruns only the failed groups on a new job that keeps the rest of the dossier. A server
 * that does not take `retry` yet answers 400; the whole research then runs again. A rerun that writes
 * the directions again carries the numbers the owner gave for the F4 kinds that waited for them.
 */
export function retryResearch(companyId: string, groups: RetryGroup[]): void {
  const rec = readRecord(companyId);
  if (!rec) {
    return;
  }
  const ownerAnswers = groups.includes('synthesis') ? ownerKindAnswers(rec) : [];
  const extra: Pick<ResearchBody, 'ownerAnswers'> = ownerAnswers.length > 0 ? { ownerAnswers } : {};
  const partial = groups.length > 0 && rec.dossier != null;
  update(companyId, (r) => startRetry(r, groups));
  const body: ResearchBody = partial
    ? { url: rec.url, retry: groups, ...(rec.jobId ? { jobId: rec.jobId } : {}), ...extra }
    : { url: rec.url, ...(rec.status === 'done' ? { refresh: true } : {}), ...extra };
  void drive(companyId, async (onEvent, signal) => {
    try {
      await postResearch(companyId, body, onEvent, signal);
    } catch (error) {
      if (partial && error instanceof ResearchHttpError && error.status === 400) {
        await postResearch(companyId, { url: rec.url, ...extra }, onEvent, signal);
        return;
      }
      throw error;
    }
  });
}

/**
 * "Tính lại hướng đi": reruns synthesis with the numbers the owner gave for the F4 kinds that waited for
 * them; the server reranks those kinds and keeps the rest of the dossier.
 */
export function recomputeDirections(companyId: string): void {
  retryResearch(companyId, ['synthesis']);
}

export function clearResearch(companyId: string): void {
  runs.get(companyId)?.abort();
  runs.delete(companyId);
  store().set(researchAtom, (all) => {
    if (!(companyId in all)) {
      return all;
    }
    const next = { ...all };
    delete next[companyId];
    return next;
  });
}

export function updateResearch(
  companyId: string,
  fn: (rec: ResearchRecord) => ResearchRecord,
): void {
  update(companyId, fn);
}
