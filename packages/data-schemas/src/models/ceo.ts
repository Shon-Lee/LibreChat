import type { Model } from 'mongoose';
import type {
  CeoAopStorage,
  CeoDocStorage,
  CeoFileStorage,
  CeoThreadStorage,
  CeoCompanyStorage,
} from '~/schema/ceo';
import {
  ceoAopSchema,
  ceoDocSchema,
  ceoFileSchema,
  ceoThreadSchema,
  ceoCompanySchema,
} from '~/schema/ceo';
import { applyTenantIsolation } from './plugins/tenantIsolation';

export interface CeoModels {
  CeoCompany: Model<CeoCompanyStorage>;
  CeoThread: Model<CeoThreadStorage>;
  CeoDoc: Model<CeoDocStorage>;
  CeoFile: Model<CeoFileStorage>;
  CeoAop: Model<CeoAopStorage>;
}

export function createCeoModels(mongoose: typeof import('mongoose')): CeoModels {
  applyTenantIsolation(ceoCompanySchema);
  applyTenantIsolation(ceoThreadSchema);
  applyTenantIsolation(ceoDocSchema);
  applyTenantIsolation(ceoFileSchema);
  applyTenantIsolation(ceoAopSchema);
  return {
    CeoCompany:
      mongoose.models.CeoCompany ||
      mongoose.model<CeoCompanyStorage>('CeoCompany', ceoCompanySchema),
    CeoThread:
      mongoose.models.CeoThread || mongoose.model<CeoThreadStorage>('CeoThread', ceoThreadSchema),
    CeoDoc: mongoose.models.CeoDoc || mongoose.model<CeoDocStorage>('CeoDoc', ceoDocSchema),
    CeoFile: mongoose.models.CeoFile || mongoose.model<CeoFileStorage>('CeoFile', ceoFileSchema),
    CeoAop: mongoose.models.CeoAop || mongoose.model<CeoAopStorage>('CeoAop', ceoAopSchema),
  };
}
