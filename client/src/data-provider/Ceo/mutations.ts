import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import type {
  CeoDoc,
  CeoFile,
  CeoPlanDoc,
  CeoCompany,
  CeoWeeklyDoc,
  CeoTargetPatch,
  CeoCompanyPatch,
  CeoCompanyInput,
  CeoWeeklyItemPatch,
  CeoSendMessageResult,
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

export function useCeoSendMessageMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    CeoSendMessageResult,
    unknown,
    { threadId?: string; text: string; fileIds?: string[] }
  >({
    mutationKey: [MutationKeys.ceoSendMessage, companyId],
    mutationFn: async ({ threadId, text, fileIds }) => {
      const id = threadId ?? (await dataService.createCeoThread(companyId)).id;
      return dataService.sendCeoMessage(companyId, id, { text, fileIds });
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
  return useMutation<CeoWeeklyDoc, unknown, string>({
    mutationKey: [MutationKeys.ceoLockDoc, companyId, 'weekly'],
    mutationFn: (planId) => dataService.createCeoWeekly(companyId, planId),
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
