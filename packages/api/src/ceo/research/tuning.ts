import type { SectionKey } from './elements';
import { SECTION_SLICES } from './elements';

/**
 * Các núm giảm token và thời gian; để trống thì chạy đúng như trước đây.
 * `sliceSize`: số mục tối đa mỗi lượt tìm (lát to hơn thì ít lượt, ít lặp lại lời nhắc, nhưng mỗi lượt lâu hơn).
 * `lean`: lời nhắc rút gọn (luật chung ngắn hơn, cùng nội dung bắt buộc).
 */
export interface ResearchTuning {
  sliceSize?: number;
  lean?: boolean;
}

function whole(value: string | undefined, min: number, max: number): number | undefined {
  if (!value || !/^\d{1,3}$/.test(value.trim())) return undefined;
  const n = Number(value.trim());
  return n >= min && n <= max ? n : undefined;
}

export function researchTuningFromEnv(env: Record<string, string | undefined>): ResearchTuning {
  const sliceSize = whole(env.CEO_OS_RESEARCH_SLICE, 2, 16);
  const lean = /^(1|true|yes)$/i.test((env.CEO_OS_RESEARCH_LEAN ?? '').trim());
  return { ...(sliceSize ? { sliceSize } : {}), ...(lean ? { lean: true } : {}) };
}

/** Các lát của một nhóm; có `sliceSize` thì gộp lại thành lát cỡ đó, giữ thứ tự mục. */
export function slicesFor(key: SectionKey, tuning?: ResearchTuning): (typeof SECTION_SLICES)[SectionKey] {
  const base = SECTION_SLICES[key];
  const size = tuning?.sliceSize;
  if (!size) return base;
  const flat = base.flat();
  // Tổng hợp tách hai lát để chạy song song; lát lớn cho cả bước tổng hợp vào một lượt, lát nhỏ không tách thêm.
  if (key === 'synthesis') return size >= flat.length ? [flat] : base;
  const out: (typeof flat)[] = [];
  for (let i = 0; i < flat.length; i += size) out.push(flat.slice(i, i + size));
  return out;
}
