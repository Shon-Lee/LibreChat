import { aop, foldVietnamese } from 'librechat-data-provider';
import { periodRank } from './period';
import { toBillions } from './units';

type Fig = aop.DossierFigure;

/** Yếu tố của công ty mà một con số phải là quy mô của chính công ty: số người, công suất, mức thiệt của rủi ro. */
export const OWN_SCALE_IDS: readonly aop.ElementId[] = ['C3', 'C7', 'E2', 'G4'];

/** Số tiền của công ty lớn hơn bấy nhiêu lần tổng tài sản năm mới nhất ở C6 thì không phải quy mô của công ty. */
export const ASSET_MULTIPLE = 3;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Nhãn nói cả nước, cả ngành, cả thị trường hay thế giới: số đó là của nền kinh tế hay của ngành, không phải của công ty. */
const OUTSIDE = /\b(ca nuoc|toan quoc|toan nganh|ca nganh|trong nganh|cua nganh|binh quan nganh|toan cau|toan the gioi|tong thi truong|quy mo thi truong|thi truong (chung|viet nam|noi dia|the gioi|toan))\b/;

const ASSETS = /^tong tai san\b/;

export interface ScaleVerdict {
  figures: Fig[];
  dropped: Fig[];
}

/** Số mang nhãn phạm vi ngoài công ty bị bỏ khỏi yếu tố nói về quy mô công ty (C3, C7, E2, G4). Yếu tố khác không đổi. */
export function ownScaleFigures(id: aop.ElementId, figures: readonly Fig[]): ScaleVerdict {
  if (!OWN_SCALE_IDS.includes(id)) return { figures: [...figures], dropped: [] };
  const dropped = figures.filter((f) => OUTSIDE.test(fold(f.label)));
  return { figures: figures.filter((f) => !dropped.includes(f)), dropped };
}

export const OUTSIDE_NOTE = (dropped: readonly Fig[]): string =>
  `Số ${dropped.map((f) => `"${f.label}"`).join(', ')} nói cả nước hay cả ngành, không phải của công ty, nên đã bỏ khỏi dòng này.`;

/** Tổng tài sản của kỳ mới nhất ở C6, đổi ra tỷ đồng; chưa có thì không đoán. */
export function totalAssets(items: readonly aop.DossierItem[]): number | undefined {
  const rows = (items.find((i) => i.elementId === 'C6')?.figures ?? []).filter((f) => ASSETS.test(fold(f.label)) && toBillions(f) !== undefined);
  if (rows.length === 0) return undefined;
  const latest = Math.max(...rows.map((f) => periodRank(f.period)));
  return toBillions(rows.find((f) => periodRank(f.period) === latest) as Fig);
}

/** Số tiền ở G4, C7, E2 lớn hơn `ASSET_MULTIPLE` lần tổng tài sản: không phải quy mô của công ty. */
export function beyondAssets(id: aop.ElementId, figures: readonly Fig[], assets: number | undefined): ScaleVerdict {
  if (assets === undefined || assets <= 0 || !OWN_SCALE_IDS.includes(id)) return { figures: [...figures], dropped: [] };
  const dropped = figures.filter((f) => (toBillions(f) ?? 0) > assets * ASSET_MULTIPLE);
  return { figures: figures.filter((f) => !dropped.includes(f)), dropped };
}

export const BEYOND_NOTE = (dropped: readonly Fig[]): string =>
  `Số ${dropped.map((f) => `"${f.label}"`).join(', ')} lớn hơn ${ASSET_MULTIPLE} lần tổng tài sản của công ty ở C6, không phải quy mô của công ty, nên đã bỏ khỏi dòng này.`;

/** Áp phép kiểm tầm số tiền lên cả hồ sơ: chỉ yếu tố nói quy mô công ty, chỉ khi C6 có tổng tài sản. */
export function applyAssets(items: readonly aop.DossierItem[]): aop.DossierItem[] {
  const assets = totalAssets(items);
  if (assets === undefined) return [...items];
  return items.map((item) => {
    if (item.status === 'missing' || !item.figures?.length) return item;
    const verdict = beyondAssets(item.elementId, item.figures, assets);
    if (verdict.dropped.length === 0) return item;
    const { figures: _unused, ...rest } = item;
    return { ...rest, ...(verdict.figures.length ? { figures: verdict.figures } : {}), summary: `${BEYOND_NOTE(verdict.dropped)} ${item.summary}`.slice(0, 1200) };
  });
}
