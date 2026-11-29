import type { StrategyKind } from 'librechat-data-provider';
import type { Model } from 'mongoose';
import type { StrategyStorage, StrategyOwnerStateStorage } from '~/schema/strategy';
import { createStrategySchema, strategyOwnerStateSchema } from '~/schema/strategy';
import { applyTenantIsolation } from './plugins/tenantIsolation';

type StrategyModelName =
  | 'StrategyCompany'
  | 'StrategySource'
  | 'StrategyNotebook'
  | 'StrategyClaim'
  | 'StrategyMarket'
  | 'StrategyGoals'
  | 'StrategyPage'
  | 'StrategyOptions'
  | 'StrategyRule'
  | 'StrategyHead'
  | 'StrategyRound'
  | 'StrategyAnswer'
  | 'StrategySummary'
  | 'StrategyToday'
  | 'StrategyBinding'
  | 'StrategyBlock';
export const strategyModelNames: Record<StrategyKind, StrategyModelName> = {
  company: 'StrategyCompany',
  source: 'StrategySource',
  notebook: 'StrategyNotebook',
  claim: 'StrategyClaim',
  market: 'StrategyMarket',
  goals: 'StrategyGoals',
  page: 'StrategyPage',
  options: 'StrategyOptions',
  rule: 'StrategyRule',
  head: 'StrategyHead',
  round: 'StrategyRound',
  answer: 'StrategyAnswer',
  summary: 'StrategySummary',
  today: 'StrategyToday',
  binding: 'StrategyBinding',
  block: 'StrategyBlock',
};
export type StrategyModels = Record<StrategyModelName, Model<StrategyStorage>> & {
  StrategyOwnerState: Model<StrategyOwnerStateStorage>;
};
export function createStrategyModels(mongoose: typeof import('mongoose')): StrategyModels {
  const models: Partial<StrategyModels> = {};
  for (const kind of Object.keys(strategyModelNames) as StrategyKind[]) {
    const name = strategyModelNames[kind];
    const schema = createStrategySchema(kind);
    applyTenantIsolation(schema);
    models[name] = mongoose.models[name] || mongoose.model<StrategyStorage>(name, schema);
  }
  applyTenantIsolation(strategyOwnerStateSchema);
  models.StrategyOwnerState =
    mongoose.models.StrategyOwnerState ||
    mongoose.model<StrategyOwnerStateStorage>('StrategyOwnerState', strategyOwnerStateSchema);
  return models as StrategyModels;
}
