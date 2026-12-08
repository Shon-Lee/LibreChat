import { useQuery } from '@tanstack/react-query';
import { dataService, QueryKeys } from 'librechat-data-provider';
import type {
  CeoDoc,
  CeoFile,
  CeoStatus,
  CeoThread,
  CeoCompany,
  CeoOverview,
  CeoMcpManifest,
  CeoDocListParams,
  CeoThreadSummary,
  CeoFileListParams,
  CeoPublicDossierResponse,
} from 'librechat-data-provider';

export function useCeoStatusQuery() {
  return useQuery<CeoStatus>({
    queryKey: [QueryKeys.ceoStatus],
    queryFn: () => dataService.getCeoStatus(),
    staleTime: 5 * 60_000,
  });
}

export function useCeoMcpManifestQuery(enabled = true) {
  return useQuery<CeoMcpManifest>({
    queryKey: [QueryKeys.ceoStatus, 'mcp'],
    queryFn: () => dataService.getCeoMcpManifest(),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useCeoCompaniesQuery() {
  return useQuery<{ items: CeoCompany[] }>({
    queryKey: [QueryKeys.ceoCompanies],
    queryFn: () => dataService.listCeoCompanies(),
    staleTime: 60_000,
  });
}

export function useCeoOverviewQuery(companyId?: string) {
  return useQuery<CeoOverview>({
    queryKey: [QueryKeys.ceoOverview, companyId],
    queryFn: () => dataService.getCeoOverview(companyId ?? ''),
    enabled: Boolean(companyId),
    staleTime: 15_000,
  });
}

export function useCeoThreadsQuery(companyId?: string) {
  return useQuery<{ items: CeoThreadSummary[] }>({
    queryKey: [QueryKeys.ceoThreads, companyId],
    queryFn: () => dataService.listCeoThreads(companyId ?? ''),
    enabled: Boolean(companyId),
    staleTime: 15_000,
  });
}

export function useCeoThreadQuery(companyId?: string, threadId?: string) {
  return useQuery<CeoThread>({
    queryKey: [QueryKeys.ceoThread, companyId, threadId],
    queryFn: () => dataService.getCeoThread(companyId ?? '', threadId ?? ''),
    enabled: Boolean(companyId && threadId),
    staleTime: 15_000,
  });
}

export function useCeoDocsQuery(companyId?: string, params: CeoDocListParams = {}) {
  return useQuery<{ items: CeoDoc[] }>({
    queryKey: [QueryKeys.ceoDocs, companyId, params],
    queryFn: () => dataService.listCeoDocs(companyId ?? '', params),
    enabled: Boolean(companyId),
    staleTime: 15_000,
    keepPreviousData: true,
  });
}

export function useCeoDocQuery(companyId?: string, docId?: string) {
  return useQuery<CeoDoc>({
    queryKey: [QueryKeys.ceoDoc, companyId, docId],
    queryFn: () => dataService.getCeoDoc(companyId ?? '', docId ?? ''),
    enabled: Boolean(companyId && docId),
    staleTime: 15_000,
  });
}

export function useCeoFilesQuery(companyId?: string, params: CeoFileListParams = {}) {
  return useQuery<{ items: CeoFile[] }>({
    queryKey: [QueryKeys.ceoFiles, companyId, params],
    queryFn: () => dataService.listCeoFiles(companyId ?? '', params),
    enabled: Boolean(companyId),
    staleTime: 15_000,
    keepPreviousData: true,
  });
}

export function useCeoFileQuery(companyId?: string, fileId?: string) {
  return useQuery<CeoFile>({
    queryKey: [QueryKeys.ceoFile, companyId, fileId],
    queryFn: () => dataService.getCeoFile(companyId ?? '', fileId ?? ''),
    enabled: Boolean(companyId && fileId),
    staleTime: 5 * 60_000,
  });
}

/** Public, unauthenticated read of a shared strategy dossier (`/dossier/:token`). */
export function useCeoPublicDossierQuery(token: string | undefined) {
  return useQuery<CeoPublicDossierResponse>({
    queryKey: [QueryKeys.ceoPublicDossier, token],
    queryFn: () => dataService.getCeoPublicDossier(token ?? ''),
    enabled: Boolean(token),
    retry: false,
    refetchOnWindowFocus: false,
  });
}
