import { Company } from '../schema';
import { getAdapter } from '../adapters';
import type { CompanyInput, CompanyT, ArchetypeId } from '../schema';

export interface Snap {
  volume: number;
  listPrice: number;
  discountRate: number;
  channelFeeRate: number;
  netPrice: number;
  unitCost: number;
}

/** Ảnh chụp một dòng hàng: giá thực thu suy ra từ giá niêm yết, chiết khấu và phí kênh. */
export function snap(volume: number, list: number, discount: number, fee: number, unitCost: number): Snap {
  return {
    volume: Math.round(volume),
    listPrice: list,
    discountRate: discount,
    channelFeeRate: fee,
    netPrice: Math.round(list * (1 - discount) * (1 - fee)),
    unitCost: Math.round(unitCost),
  };
}

export const assume = (
  id: string,
  label: string,
  unit: string,
  value: number,
  min: number,
  max: number,
  note?: string,
): CompanyInput['assumptions'][number] => ({ id, label, unit, value, min, max, source: 'preset', ...(note ? { note } : {}) });

export const EMPTY_MEMORY = (): CompanyInput['memory'] => ({ overrides: [], decisions: [], notes: [], tasks: [] });

export const sumTo1 = (raw: number[]): number[] => {
  const total = raw.reduce((s, v) => s + v, 0);
  const out = raw.map((v) => Math.round((v / total) * 10000) / 10000);
  out[out.length - 1] = Math.round((1 - out.slice(0, -1).reduce((s, v) => s + v, 0)) * 10000) / 10000;
  return out;
};

/** Hoàn thiện một doanh nghiệp mẫu: gắn ngưỡng mặc định của ngành rồi kiểm bằng Zod. */
export function finish(archetype: ArchetypeId, draft: Omit<CompanyInput, 'archetype' | 'thresholds'> & { thresholds?: CompanyInput['thresholds'] }): CompanyT {
  const thresholds = draft.thresholds ?? getAdapter(archetype).defaultThresholds;
  return Company.parse({ ...draft, archetype, thresholds });
}
