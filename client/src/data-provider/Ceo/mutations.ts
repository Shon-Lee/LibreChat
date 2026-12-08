import axios from 'axios';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiBaseUrl, dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import type {
  CeoDoc,
  CeoFile,
  CeoPlanDoc,
  CeoCompany,
  CeoLeanPatch,
  CeoSkillMode,
  CeoWeeklyDoc,
  CeoTargetPatch,
  CeoStreamEvent,
  CeoCompanyPatch,
  CeoCompanyInput,
  CeoWeeklyItemPatch,
  CeoSendMessageResult,
  CeoFastOnboardInput,
  CeoFastOnboardResult,
  CeoFlowsPatch,
  CeoStrategyBlocks,
  CeoStrategyBlocksPatch,
  CeoWeeklyItemCreate,
  CeoWeeklyCreateInput,
  CeoMonthlyActualPatch,
  CeoDossierShareInfo,
  CeoDossierShareAction,
} from 'librechat-data-provider';
import type { QueryClient } from '@tanstack/react-query';

/** Every AI or owner change can move the pinned plan, the week list and the saved results. */
const invalidateCompany = (queryClient: QueryClient, companyId: string) =>
  Promise.all([
    queryClient.invalidateQueries([QueryKeys.ceoOverview, companyId]),
    queryClient.invalidateQueries([QueryKeys.ceoDocs, companyId]),
    queryClient.invalidateQueries([QueryKeys.ceoFiles, companyId]),
  ]);

const storeDoc = (queryClient: QueryClient, companyId: string, doc: CeoDoc) => {
  queryClient.setQueryData([QueryKeys.ceoDoc, companyId, doc.id], doc);
  return invalidateCompany(queryClient, companyId);
};

const STREAM_TIMEOUT_MS = 25_000;

function makeCodedError(code: string): Error {
  const err = new Error(code) as Error & { response?: { data?: { code?: string } } };
  err.response = { data: { code } };
  return err;
}

/**
 * Streams SSE advisor steps, AI co-cursor targets, text deltas, and final result.
 * Falls back cleanly to standard POST if ReadableStream/SSE is unavailable in test/proxy environments,
 * and aborts cleanly with CEO_CHAT_TIMEOUT if the stream stalls.
 */
export async function streamCeoMessage(
  companyId: string,
  threadId: string,
  body: { text: string; fileIds?: string[]; skillMode?: CeoSkillMode },
  onEvent?: (event: CeoStreamEvent) => void,
): Promise<CeoSendMessageResult> {
  if (typeof fetch !== 'function') {
    return dataService.sendCeoMessage(companyId, threadId, body);
  }
  const authHeader = axios.defaults.headers.common['Authorization'];
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  if (typeof authHeader === 'string' && authHeader.length > 0) {
    headers.Authorization = authHeader;
  }
  const streamUrl = `${apiBaseUrl()}/api/ceo/companies/${encodeURIComponent(companyId)}/threads/${encodeURIComponent(threadId)}/messages/stream`;
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), STREAM_TIMEOUT_MS);
  const resetTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), STREAM_TIMEOUT_MS);
  };

  try {
    const response = await fetch(streamUrl, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 404 || response.status === 405) {
        return dataService.sendCeoMessage(companyId, threadId, body);
      }
      let code = 'CEO_STREAM_ERROR';
      try {
        const errJson = (await response.json()) as { code?: unknown };
        if (typeof errJson?.code === 'string') {
          code = errJson.code;
        }
      } catch {
        /* non-json error body */
      }
      throw makeCodedError(code);
    }
    if (!response.body) {
      return dataService.sendCeoMessage(companyId, threadId, body);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: CeoSendMessageResult | null = null;
    let streamError: { code?: string } | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      resetTimer();
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';
      for (const chunk of chunks) {
        const dataLine = chunk
          .split('\n')
          .find((line) => line.startsWith('data: '))
          ?.slice(6)
          .trim();
        if (!dataLine) {
          continue;
        }
        try {
          const parsed = JSON.parse(dataLine) as CeoStreamEvent;
          onEvent?.(parsed);
          if (parsed.type === 'done') {
            finalResult = { thread: parsed.thread, doc: parsed.doc };
          } else if (parsed.type === 'error') {
            streamError = { code: parsed.code };
          }
        } catch {
          /* ignore malformed chunk */
        }
      }
    }

    if (streamError) {
      throw makeCodedError(streamError.code ?? 'CEO_STREAM_ERROR');
    }
    if (finalResult) {
      return finalResult;
    }
    return dataService.sendCeoMessage(companyId, threadId, body);
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw makeCodedError('CEO_CHAT_TIMEOUT');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function useCeoSendMessageMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoSendMessageResult,
    unknown,
    {
      threadId?: string;
      text: string;
      fileIds?: string[];
      skillMode?: CeoSkillMode;
      onStreamEvent?: (event: CeoStreamEvent) => void;
    }
  >({
    mutationKey: [MutationKeys.ceoSendMessage, companyId],
    mutationFn: async ({ threadId, text, fileIds, skillMode, onStreamEvent }) => {
      const id = threadId ?? (await dataService.createCeoThread(companyId)).id;
      const payload = {
        text,
        fileIds,
        ...(skillMode && skillMode !== 'auto' ? { skillMode } : {}),
      };
      if (onStreamEvent) {
        return streamCeoMessage(companyId, id, payload, onStreamEvent);
      }
      return dataService.sendCeoMessage(companyId, id, payload);
    },
    onSuccess: (result) => {
      queryClient.setQueryData([QueryKeys.ceoThread, companyId, result.thread.id], result.thread);
      queryClient.invalidateQueries([QueryKeys.ceoThreads, companyId]);
      queryClient.invalidateQueries([QueryKeys.ceoCompanies]);
      if (result.doc) {
        storeDoc(queryClient, companyId, result.doc);
      }
    },
  });
}

export function useCeoLockDocMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoDoc, unknown, string>({
    mutationKey: [MutationKeys.ceoLockDoc, companyId],
    mutationFn: (docId) => dataService.lockCeoDoc(companyId, docId),
    onSuccess: (doc) => {
      queryClient.invalidateQueries([QueryKeys.ceoDoc, companyId]);
      return storeDoc(queryClient, companyId, doc);
    },
  });
}

export function useCeoCreateWeeklyMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoWeeklyDoc,
    unknown,
    string | { planId: string; input?: CeoWeeklyCreateInput }
  >({
    mutationKey: [MutationKeys.ceoLockDoc, companyId, 'weekly'],
    mutationFn: (arg) => {
      if (typeof arg === 'string') {
        return dataService.createCeoWeekly(companyId, arg);
      }
      return dataService.createCeoWeekly(companyId, arg.planId, arg.input);
    },
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoPatchTargetMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoPlanDoc,
    unknown,
    { docId: string; targetId: string; patch: CeoTargetPatch }
  >({
    mutationKey: [MutationKeys.ceoPatchTarget, companyId],
    mutationFn: ({ docId, targetId, patch }) =>
      dataService.patchCeoTarget(companyId, docId, targetId, patch),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoPatchLeanMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoPlanDoc, unknown, { docId: string; patch: CeoLeanPatch }>({
    mutationKey: [MutationKeys.ceoPatchTarget, companyId, 'lean'],
    mutationFn: ({ docId, patch }) => dataService.patchCeoLean(companyId, docId, patch),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

/** Mirrors the server for the cheap owner taps so the UI answers before the round trip. */
function previewBlocksPatch(
  blocks: CeoStrategyBlocks | undefined,
  patch: CeoStrategyBlocksPatch,
): CeoStrategyBlocks | undefined {
  if (!blocks) {
    return blocks;
  }
  const next: CeoStrategyBlocks = { ...blocks };
  if (patch.sbscLocked !== undefined) {
    next.sbscLocked = patch.sbscLocked;
  }
  if (patch.executionLocked !== undefined) {
    next.executionLocked = patch.executionLocked;
  }
  if (patch.locked !== undefined && patch.blockKey && patch.blockKey in next) {
    const key = patch.blockKey as 'market' | 'swot' | 'options';
    const block = next[key];
    if (block) {
      const { lockedAt: _prevLockedAt, ...rest } = block;
      next[key] = (
        patch.locked
          ? { ...rest, locked: true, lockedAt: new Date().toISOString() }
          : { ...rest, locked: false }
      ) as never;
    }
  }
  if (next.options && patch.selectedOptionKey) {
    next.options = { ...next.options, selectedKey: patch.selectedOptionKey };
  }
  if (next.options && patch.toggleTriggerId) {
    next.options = {
      ...next.options,
      ifThenRules: next.options.ifThenRules.map((rule) =>
        rule.id === patch.toggleTriggerId
          ? { ...rule, status: rule.status === 'triggered' ? 'watching' : 'triggered' }
          : rule,
      ),
    };
  }
  if (next.market && patch.takeawayRule) {
    next.market = { ...next.market, takeawayRule: patch.takeawayRule };
  }
  return next;
}

export function useCeoPatchBlocksMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoPlanDoc,
    unknown,
    { docId: string; patch: CeoStrategyBlocksPatch },
    { previous?: CeoDoc }
  >({
    mutationKey: [MutationKeys.ceoPatchBlocks, companyId],
    mutationFn: ({ docId, patch }) => dataService.patchCeoBlocks(companyId, docId, patch),
    onMutate: async ({ docId, patch }) => {
      const key = [QueryKeys.ceoDoc, companyId, docId];
      await queryClient.cancelQueries(key);
      const previous = queryClient.getQueryData<CeoDoc>(key);
      if (previous?.kind === 'annual_plan') {
        queryClient.setQueryData<CeoDoc>(key, {
          ...previous,
          content: {
            ...previous.content,
            strategyBlocks: previewBlocksPatch(previous.content.strategyBlocks, patch),
          },
        });
      }
      return { previous };
    },
    onError: (_error, { docId }, context) => {
      if (context?.previous) {
        queryClient.setQueryData([QueryKeys.ceoDoc, companyId, docId], context.previous);
      }
      return invalidateCompany(queryClient, companyId);
    },
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoFlowsPatchMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoPlanDoc, unknown, { docId: string; patch: CeoFlowsPatch }>({
    mutationKey: [MutationKeys.ceoPatchFlows, companyId],
    mutationFn: ({ docId, patch }) => dataService.patchCeoFlows(companyId, docId, patch),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoFastOnboardMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoFastOnboardResult, unknown, CeoFastOnboardInput>({
    mutationKey: [MutationKeys.ceoFastOnboard, companyId],
    mutationFn: (input) => dataService.fastOnboardCeoCompany(companyId, input),
    onSuccess: ({ thread, doc }) => {
      queryClient.setQueryData([QueryKeys.ceoThread, companyId, thread.id], thread);
      return Promise.all([
        queryClient.invalidateQueries([QueryKeys.ceoCompanies]),
        storeDoc(queryClient, companyId, doc),
        queryClient.invalidateQueries([QueryKeys.ceoThreads, companyId]),
      ]);
    },
  });
}

export function useCeoPatchActualsMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoPlanDoc, unknown, { docId: string; patch: CeoMonthlyActualPatch }>({
    mutationKey: [MutationKeys.ceoPatchTarget, companyId, 'actuals'],
    mutationFn: ({ docId, patch }) => dataService.patchCeoActuals(companyId, docId, patch),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoPatchItemMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoWeeklyDoc,
    unknown,
    { docId: string; itemId: string; patch: CeoWeeklyItemPatch }
  >({
    mutationKey: [MutationKeys.ceoPatchItem, companyId],
    mutationFn: ({ docId, itemId, patch }) =>
      dataService.patchCeoWeeklyItem(companyId, docId, itemId, patch),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoCreateItemMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoWeeklyDoc, unknown, { docId: string; input: CeoWeeklyItemCreate }>({
    mutationKey: [MutationKeys.ceoPatchItem, companyId, 'create'],
    mutationFn: ({ docId, input }) => dataService.createCeoWeeklyItem(companyId, docId, input),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoAcceptAllItemsMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoWeeklyDoc, unknown, string>({
    mutationKey: [MutationKeys.ceoPatchItem, companyId, 'accept-all'],
    mutationFn: (docId) => dataService.acceptAllCeoWeeklyItems(companyId, docId),
    onSuccess: (doc) => storeDoc(queryClient, companyId, doc),
  });
}

export function useCeoUploadFileMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoFile, unknown, File>({
    mutationKey: [MutationKeys.ceoUploadFile, companyId],
    mutationFn: (file) => {
      const form = new FormData();
      form.append('file', file, file.name);
      return dataService.uploadCeoFile(companyId, form);
    },
    onSuccess: (file) => {
      queryClient.setQueryData([QueryKeys.ceoFile, companyId, file.id], file);
      return queryClient.invalidateQueries([QueryKeys.ceoFiles, companyId]);
    },
  });
}

export function useCeoCreateCompanyMutation() {
  const queryClient = useQueryClient();
  return useMutation<CeoCompany, unknown, CeoCompanyInput>({
    mutationKey: [MutationKeys.ceoSaveCompany],
    mutationFn: (input) => dataService.createCeoCompany(input),
    onSuccess: () => queryClient.invalidateQueries([QueryKeys.ceoCompanies]),
  });
}

export function useCeoPatchCompanyMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<CeoCompany, unknown, CeoCompanyPatch>({
    mutationKey: [MutationKeys.ceoSaveCompany, companyId],
    mutationFn: (patch) => dataService.patchCeoCompany(companyId, patch),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries([QueryKeys.ceoCompanies]),
        queryClient.invalidateQueries([QueryKeys.ceoOverview, companyId]),
      ]),
  });
}

/** Enables, rotates or revokes the public `/dossier/:token` link of a plan's strategy dossier. */
export function useCeoDossierShareMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoDossierShareInfo,
    unknown,
    { docId: string; action: CeoDossierShareAction['action'] }
  >({
    mutationKey: [MutationKeys.ceoDossierShare, companyId],
    mutationFn: ({ docId, action }) =>
      dataService.manageCeoDossierShare(companyId, docId, { action }),
    onSuccess: (_info, { docId }) =>
      Promise.all([
        queryClient.invalidateQueries([QueryKeys.ceoOverview, companyId]),
        queryClient.invalidateQueries([QueryKeys.ceoDoc, companyId, docId]),
        queryClient.invalidateQueries([QueryKeys.ceoDocs, companyId]),
      ]),
  });
}
