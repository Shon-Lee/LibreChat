import { buildEnglishCenter } from './english';
import { buildPhuAn } from './phuan';
import { buildRetailChain } from './retail';
import type { CompanyT } from '../schema';

export { buildEnglishCenter, buildPhuAn, buildRetailChain };

export const PRESET_IDS = ['phu-an', 'english-center', 'retail-chain'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

const BUILDERS: Record<PresetId, () => CompanyT> = {
  'phu-an': buildPhuAn,
  'english-center': buildEnglishCenter,
  'retail-chain': buildRetailChain,
};

export const buildPreset = (id: PresetId): CompanyT => BUILDERS[id]();
export const buildAllPresets = (): Record<PresetId, CompanyT> => ({
  'phu-an': buildPhuAn(),
  'english-center': buildEnglishCenter(),
  'retail-chain': buildRetailChain(),
});
