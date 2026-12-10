import { z } from 'zod';

/**
 * Nguồn gốc của mọi số đi vào bộ máy: có nguồn (báo cáo, website), suy ra (có cơ sở),
 * anh/chị nói, hoặc chưa có. Cùng bốn mức với hồ sơ nghiên cứu (dossier.ts).
 */
export const PROV_STATUS = ['sourced', 'inferred', 'owner', 'missing'] as const;
export type ProvStatus = (typeof PROV_STATUS)[number];

export const ProvSource = z.object({
  title: z.string(),
  url: z.string(),
  page: z.number().int().positive().optional(),
});
export type ProvSourceT = z.infer<typeof ProvSource>;

export const Prov = z.object({
  status: z.enum(PROV_STATUS),
  /** Cơ sở của số suy ra, hoặc ghi chú ngắn. Số suy ra luôn có cơ sở. */
  basis: z.string().optional(),
  source: ProvSource.optional(),
  /** Mã yếu tố trong hồ sơ (A1 đến G7) mà số này lấy từ đó. */
  cite: z.string().optional(),
});
export type ProvT = z.infer<typeof Prov>;

/** Khoảng số: anh/chị chỉ biết "8 đến 12 tỷ" thì giữ nguyên khoảng, không ép thành một số. */
export const Range = z
  .object({ low: z.number(), high: z.number() })
  .refine((r) => r.low <= r.high, { message: 'khoảng phải có đầu thấp không lớn hơn đầu cao' });
export type RangeT = z.infer<typeof Range>;

export const DEFAULT_BASIS = 'mặc định của nhóm ngành';

export const PROV_LABEL: Record<ProvStatus, string> = {
  sourced: 'có nguồn',
  inferred: 'suy ra',
  owner: 'anh/chị nói',
  missing: 'chưa có',
};

export const rangeMid = (r: RangeT): number => (r.low + r.high) / 2;

export function makeRange(a: number, b: number): RangeT {
  return a <= b ? { low: a, high: b } : { low: b, high: a };
}

export const isRange = (r: RangeT | undefined): r is RangeT => Boolean(r) && (r as RangeT).high > (r as RangeT).low;

export const ownerProv = (basis?: string): ProvT => ({ status: 'owner', ...(basis ? { basis } : {}) });
export const inferredProv = (basis: string, cite?: string): ProvT => ({
  status: 'inferred',
  basis,
  ...(cite ? { cite } : {}),
});
export const missingProv = (basis?: string): ProvT => ({ status: 'missing', ...(basis ? { basis } : {}) });

/** Dòng ngắn nói số này từ đâu ra, để hiện cạnh mọi số của kế hoạch. */
export function describeProv(p: ProvT): string {
  const head = PROV_LABEL[p.status];
  const src = p.source ? `${p.source.title}${p.source.page ? `, trang ${p.source.page}` : ''}` : '';
  const parts = [src, p.basis ? p.basis : '', p.cite ? `mục ${p.cite}` : ''].filter(Boolean);
  return parts.length ? `${head}: ${parts.join('; ')}` : head;
}
