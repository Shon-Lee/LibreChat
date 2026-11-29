import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import type { StrategyPart } from 'librechat-data-provider';
import { resourceKey } from './queries';

const invalidateCompany = (queryClient: ReturnType<typeof useQueryClient>, companyId?: string) => {
  queryClient.invalidateQueries([QueryKeys.strategyOverview, companyId]);
  queryClient.invalidateQueries([QueryKeys.strategyCompanies]);
};

export function useCreateStrategyCompanyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyCreateCompany],
    mutationFn: dataService.createStrategyCompany,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries([QueryKeys.strategyCompanies]),
        queryClient.invalidateQueries([QueryKeys.strategyActiveCompany]),
      ]),
  });
}

export function useSelectStrategyCompanyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategySelectCompany],
    mutationFn: (companyId: string) => dataService.setStrategyActiveCompany(companyId),
    onSuccess: () => {
      queryClient.invalidateQueries([QueryKeys.strategyActiveCompany]);
      queryClient.invalidateQueries([QueryKeys.strategyOverview]);
    },
  });
}

export function useStrategyNotebookPatchMutation(companyId: string) {
  return useStrategyPatchMutation(companyId, 'notebook', MutationKeys.strategyNotebookPatch);
}

export function useStrategyNotebookDeleteMutation(companyId: string) {
  return useStrategyDeleteMutation(companyId, 'notebook', MutationKeys.strategyNotebookDelete);
}

export function useStrategyPageDecideMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyPageDecide],
    mutationFn: (parts: StrategyPart[]) => dataService.decideStrategyPage(companyId, parts),
    onSuccess: () => invalidateCompany(queryClient, companyId),
  });
}

export function useStrategyOptionDecideMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyOptionDecide],
    mutationFn: ({ optionId, label }: { optionId: string; label: 'A' | 'B' | 'C' }) =>
      dataService.decideStrategyOption(companyId, optionId, label),
    onSuccess: () => invalidateCompany(queryClient, companyId),
  });
}

export function useStrategyOptionRejectMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyOptionReject],
    mutationFn: (optionId: string) => dataService.rejectStrategyOption(companyId, optionId),
    onSuccess: () => invalidateCompany(queryClient, companyId),
  });
}

export function useStrategyResourceCreateMutation(companyId: string, resource: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: unknown) =>
      dataService.createStrategyResource(companyId, resource, payload),
    /** Pages read the overview, so a new record has to refresh it too, not only its own list. */
    onSuccess: () => {
      queryClient.invalidateQueries([resourceKey(resource), companyId]);
      invalidateCompany(queryClient, companyId);
    },
  });
}

export function useStrategyResourcePatchMutation(companyId: string, resource: string) {
  return useStrategyPatchMutation(companyId, resource, MutationKeys.strategyRulePatch);
}

export function useStrategyResourceDeleteMutation(companyId: string, resource: string) {
  return useStrategyDeleteMutation(companyId, resource, MutationKeys.strategyRuleDelete);
}

export function useStrategyHeadCreateMutation(companyId: string) {
  return useStrategyResourceCreateMutation(companyId, 'heads');
}
export function useStrategyHeadPatchMutation(companyId: string) {
  return useStrategyPatchMutation(companyId, 'heads', MutationKeys.strategyHeadPatch);
}
export function useStrategyHeadDeleteMutation(companyId: string) {
  return useStrategyDeleteMutation(companyId, 'heads', MutationKeys.strategyHeadDelete);
}
export function useStrategyRoundCreateMutation(companyId: string) {
  return useStrategyResourceCreateMutation(companyId, 'rounds');
}
export function useStrategyRoundPatchMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyRoundPatch],
    mutationFn: ({ roundId, payload }: { roundId: string; payload: unknown }) =>
      dataService.patchStrategyRound(companyId, roundId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries([QueryKeys.strategyRounds, companyId]);
      invalidateCompany(queryClient, companyId);
    },
  });
}
export function useStrategyRoundDeleteMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyRoundDelete],
    mutationFn: (roundId: string) => dataService.deleteStrategyRound(companyId, roundId),
    onSuccess: () => queryClient.invalidateQueries([QueryKeys.strategyRounds, companyId]),
  });
}
export function useStrategyRoundOpenMutation(companyId: string) {
  return useRoundActionMutation(companyId, 'open', MutationKeys.strategyRoundOpen);
}
export function useStrategyRoundCloseMutation(companyId: string) {
  return useRoundActionMutation(companyId, 'close', MutationKeys.strategyRoundClose);
}
export function useStrategyTodayItemMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyTodayPatch],
    mutationFn: ({
      boardId,
      itemId,
      status,
    }: {
      boardId: string;
      itemId: string;
      status: 'done' | 'dismissed';
    }) => dataService.patchStrategyTodayItem(companyId, boardId, itemId, status),
    onSuccess: () => invalidateCompany(queryClient, companyId),
  });
}

export function useStrategyWebsiteRefreshMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => dataService.refreshStrategyWebsite(companyId),
    onSuccess: () => {
      queryClient.invalidateQueries([QueryKeys.strategyOverview, companyId]);
      queryClient.invalidateQueries([QueryKeys.strategyCompanies]);
    },
  });
}

function useStrategyPatchMutation(companyId: string, resource: string, mutationKey: MutationKeys) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [mutationKey],
    mutationFn: ({ itemId, payload }: { itemId: string; payload: unknown }) =>
      dataService.patchStrategyResource(companyId, resource, itemId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries([resourceKey(resource), companyId]);
      invalidateCompany(queryClient, companyId);
    },
  });
}

function useStrategyDeleteMutation(companyId: string, resource: string, mutationKey: MutationKeys) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [mutationKey],
    mutationFn: (itemId: string) => dataService.deleteStrategyResource(companyId, resource, itemId),
    onSuccess: () => {
      queryClient.invalidateQueries([resourceKey(resource), companyId]);
      invalidateCompany(queryClient, companyId);
    },
  });
}

function useRoundActionMutation(
  companyId: string,
  action: 'open' | 'close',
  mutationKey: MutationKeys,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [mutationKey],
    mutationFn: (roundId: string) =>
      action === 'open'
        ? dataService.openStrategyRound(companyId, roundId)
        : dataService.closeStrategyRound(companyId, roundId),
    onSuccess: () => invalidateCompany(queryClient, companyId),
  });
}

export function useStrategyHeadTokenMutation(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MutationKeys.strategyHeadToken, companyId],
    cacheTime: 0,
    mutationFn: async ({
      headId,
      revoke,
    }: {
      headId: string;
      revoke?: boolean;
    }): Promise<{ url: string } | { revoked: boolean }> =>
      revoke
        ? dataService.revokeStrategyHeadToken(companyId, headId)
        : dataService.rotateStrategyHeadToken(companyId, headId),
    onSuccess: () => invalidateCompany(queryClient, companyId),
  });
}
