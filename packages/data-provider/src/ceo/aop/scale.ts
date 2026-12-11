import type { AiScaleHint, AiWebsiteMeta } from './ai';
import type { ScaleInfoT } from './ext';
import type { ProvT } from './prov';
import { DEFAULT_BASIS, inferredProv, missingProv } from './prov';

/**
 * Quy mô: bộ máy chạy cho cả tiệm 5 người lẫn tập đoàn hàng chục nghìn người. Số người
 * của công ty niêm yết hoặc tập đoàn là số công bố, không bao giờ là số ước theo ngành.
 */
export interface ScaleHints {
  /** Công ty niêm yết hoặc có báo cáo thường niên công bố. */
  listed?: boolean;
  /** Tập đoàn nhiều công ty thành viên. */
  group?: boolean;
  /** Số người tối thiểu đọc được từ website hoặc hồ sơ ("hơn 300 nhân viên"). */
  staffFloor?: number;
  factories?: number;
  branches?: number;
}

/**
 * Sàn số người cho mỗi điểm hoạt động, để số ước không thấp hơn những gì điểm đó cần để chạy.
 * Đây là mức tối thiểu cho một nhà máy hoặc một chi nhánh, không phải số người thật của điểm.
 */
export const FLOOR_PER_FACTORY = 60;
export const FLOOR_PER_BRANCH = 5;

export function classifyScale(h: ScaleHints = {}): ScaleInfoT['kind'] {
  if (h.listed) {
    return 'listed';
  }
  return h.group ? 'group' : 'private';
}

export const isLargeKind = (kind: ScaleInfoT['kind']): boolean => kind !== 'private';

/** Số người tối thiểu mà các gợi ý đã nêu buộc phải có. 0 nếu không có gợi ý nào. */
export function staffFloorOf(h: ScaleHints = {}): number {
  return Math.max(
    0,
    Math.round(h.staffFloor ?? 0),
    Math.round((h.factories ?? 0) * FLOOR_PER_FACTORY + (h.branches ?? 0) * FLOOR_PER_BRANCH),
  );
}

export function hasAnchor(h: ScaleHints, revenueTold: boolean): boolean {
  return revenueTold || staffFloorOf(h) > 0;
}

export interface StaffEstimate {
  /** null: không ước. Anh/chị hoặc hồ sơ phải cho số thật. */
  value: number | null;
  prov: ProvT;
}

/**
 * Ước số người khi chưa ai cho số thật. Chỉ ước cho công ty nhỏ có điểm tựa (doanh thu đã nói
 * hoặc gợi ý số điểm hoạt động), và không thấp hơn sàn của các điểm hoạt động đã nêu.
 */
export function estimateStaff(
  revenueTy: number | null,
  perHeadTy: number,
  h: ScaleHints = {},
  revenueTold = true,
): StaffEstimate {
  const kind = classifyScale(h);
  if (isLargeKind(kind)) {
    return { value: null, prov: missingProv('công ty niêm yết hoặc tập đoàn: lấy số công bố, không ước theo ngành') };
  }
  const floor = staffFloorOf(h);
  const fromRevenue = revenueTold && revenueTy && revenueTy > 0 ? Math.round(revenueTy / perHeadTy) : 0;
  if (floor === 0 && fromRevenue === 0) {
    return { value: null, prov: missingProv('chưa có doanh thu hay gợi ý nào để ước, cần anh/chị cho số') };
  }
  const value = Math.max(floor, fromRevenue, 1);
  const parts = [DEFAULT_BASIS];
  if (floor > 0 && floor >= fromRevenue) {
    parts.push(`không thấp hơn ${floor} người theo số nhà máy, chi nhánh hoặc số người đã nêu`);
  }
  return { value, prov: inferredProv(parts.join(', ')) };
}

const STEPS = [2, 2, 2.5] as const;

/**
 * Thang gợi ý dài thêm cho đến khi vượt quy mô: doanh thu cả nghìn tỷ cũng có khoảng để chọn,
 * không bị cắt ở mức "trên 2.500".
 */
export function extendLadder(ladder: number[], scale: number): number[] {
  const out = [...ladder];
  let i = 0;
  while (out[out.length - 1] < scale * 4 && out.length < ladder.length + 40) {
    out.push(out[out.length - 1] * STEPS[i % STEPS.length]);
    i += 1;
  }
  return out;
}

/** Nhãn số cho thang: dấu phẩy thập phân, dấu chấm ngăn nghìn ("1.000", "138.855", "2,5"). */
export function ladderNum(n: number): string {
  const rounded = n >= 1000 ? Math.round(n) : Math.round(n * 100) / 100;
  const [int, frac] = String(rounded).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return frac ? `${grouped},${frac}` : grouped;
}

/** Phần hồ sơ gợi ý quy mô cho câu hỏi: số người đã biết hoặc sàn, doanh thu đã công bố. */
export interface IntakeScaleHints extends ScaleHints {
  /** Doanh thu năm đã biết từ hồ sơ hoặc website, tỷ đồng. */
  revenueBillions?: number;
  /** Số người đã biết từ hồ sơ hoặc website. */
  staff?: number;
}

/** Quy mô trang website nêu hoặc cho thấy, đổi sang gợi ý quy mô của câu hỏi: cửa hàng và chi nhánh cùng là điểm hoạt động. */
export function websiteScaleHints(meta: Pick<AiWebsiteMeta, 'scaleHints' | 'size'> | null | undefined): IntakeScaleHints {
  const hints = meta?.scaleHints ?? [];
  const value = (kind: AiScaleHint['kind']): number => Math.max(0, ...hints.filter((h) => h.kind === kind).map((h) => h.value));
  const staff = hints.find((h) => h.kind === 'staff' && h.value > 0);
  const factories = value('factories');
  const premises = Math.max(value('branches'), value('stores'));
  return {
    ...(meta?.size?.listed ? { listed: true } : {}),
    ...(meta?.size?.group ? { group: true } : {}),
    ...(staff ? (staff.floor ? { staffFloor: staff.value } : { staff: staff.value }) : {}),
    ...(factories ? { factories } : {}),
    ...(premises ? { branches: premises } : {}),
  };
}

/** True khi trang cho thấy công ty không nhỏ: niêm yết, tập đoàn, hoặc nêu số người, nhà máy, cửa hàng. Khi đó không ước số người và doanh thu theo ngành. */
export const showsSize = (h: IntakeScaleHints | null | undefined): boolean =>
  Boolean(h && (h.listed || h.group || (h.staff ?? 0) > 0 || staffFloorOf(h) > 0));
