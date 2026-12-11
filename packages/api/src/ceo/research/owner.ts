import { aop, foldVietnamese } from 'librechat-data-provider';

type Fig = aop.DossierFigure;

/** Mã hoàn toàn là lựa chọn của chủ: chỉ có thể là `owner`, `missing` hay `inferred` kèm `suggested` và căn cứ; không bao giờ `sourced`. */
export const OWNER_ONLY: readonly aop.ElementId[] = ['D2', 'D3', 'D7', 'D9', 'D10', 'E9', 'F3', 'F6', 'F8', 'G6'];

/** Mã nửa dữ kiện, nửa lựa chọn: hiện trạng có thể có nguồn, còn ngưỡng của chủ thì không. */
export const OWNER_PART: readonly aop.ElementId[] = ['D1', 'D4', 'D5', 'F1', 'G5'];

export const OWNER_NOTE = 'Đây là lựa chọn của chủ, chưa có câu trả lời của chủ nên chưa ghi gì.';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();
/** Nhãn nói ngưỡng hay mức chủ chấp nhận, muốn, chịu được: số đó là của chủ, không có trên trang nào. */
const THRESHOLD = /\b(nguong|chap nhan|chiu duoc|mong muon|khau vi|yen tam)\b/;

export interface OwnerVerdict {
  figures: Fig[];
  dropped: Fig[];
}

/** Ở mã nửa lựa chọn, số mang nhãn ngưỡng của chủ bị bỏ khỏi dòng có nguồn. Mã khác không đổi. */
export function ownerFigures(id: aop.ElementId, figures: readonly Fig[]): OwnerVerdict {
  if (!OWNER_PART.includes(id)) return { figures: [...figures], dropped: [] };
  const dropped = figures.filter((f) => THRESHOLD.test(fold(f.label)));
  return { figures: figures.filter((f) => !dropped.includes(f)), dropped };
}

export const THRESHOLD_NOTE = (dropped: readonly Fig[]): string => `Số ${dropped.map((f) => `"${f.label}"`).join(', ')} là mức của chủ, không có trên trang nguồn nào, nên đã bỏ; anh/chị cho biết mức này.`;
