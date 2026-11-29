import { useQuery } from '@tanstack/react-query';
import { dataService, QueryKeys } from 'librechat-data-provider';
import type { StrategyOverview, StrategyRecord } from 'librechat-data-provider';
import type { UseQueryOptions } from '@tanstack/react-query';

export function useStrategyCompaniesQuery(
  config?: UseQueryOptions<{ items: StrategyRecord<'company'>[] }>,
) {
  return useQuery({
    queryKey: [QueryKeys.strategyCompanies],
    queryFn: () => dataService.listStrategyCompanies(),
    staleTime: 60_000,
    ...config,
  });
}

export function useStrategyActiveCompanyQuery(
  config?: UseQueryOptions<{ companyId: string | null }>,
) {
  return useQuery({
    queryKey: [QueryKeys.strategyActiveCompany],
    queryFn: () => dataService.getStrategyActiveCompany(),
    staleTime: 60_000,
    ...config,
  });
}

export function useStrategyOverviewQuery(
  companyId?: string | null,
  config?: UseQueryOptions<StrategyOverview>,
) {
  return useQuery({
    queryKey: [QueryKeys.strategyOverview, companyId],
    queryFn: () => dataService.getStrategyOverview(companyId ?? ''),
    enabled: Boolean(companyId) && (config?.enabled ?? true),
    staleTime: 30_000,
    ...config,
  });
}

export function useStrategyResourceQuery(
  companyId: string | null | undefined,
  resource: string,
  config?: UseQueryOptions<unknown>,
) {
  return useQuery({
    queryKey: [resourceKey(resource), companyId],
    queryFn: () => dataService.getStrategyResource(companyId ?? '', resource),
    enabled: Boolean(companyId) && (config?.enabled ?? true),
    staleTime: 30_000,
    ...config,
  });
}

export const resourceKey = (resource: string) => {
  const map: Record<string, QueryKeys> = {
    notebook: QueryKeys.strategyNotebook,
    claims: QueryKeys.strategyClaims,
    market: QueryKeys.strategyMarket,
    goals: QueryKeys.strategyGoals,
    'one-page': QueryKeys.strategyPage,
    options: QueryKeys.strategyOptions,
    'if-then': QueryKeys.strategyRules,
    heads: QueryKeys.strategyHeads,
    rounds: QueryKeys.strategyRounds,
    today: QueryKeys.strategyToday,
  };
  return map[resource] ?? QueryKeys.strategyOverview;
};
