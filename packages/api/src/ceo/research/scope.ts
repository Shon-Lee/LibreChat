import { foldVietnamese } from 'librechat-data-provider';
import type { aop } from 'librechat-data-provider';

/** Phạm vi doanh thu (phép kiểm `scope`): thuần là sau giảm trừ, gộp là trước giảm trừ, chưa rõ là nhãn không nói. */
export type RevenueScope = 'net' | 'gross' | 'unstated';

/** Các yếu tố của công ty mà nhãn doanh thu phải nói thuần hay gộp. */
export const SCOPE_ELEMENTS: readonly aop.ElementId[] = ['C5', 'C6', 'C12'];

const REVENUE = /^(ke hoach |muc tieu |chi tieu |du kien )?(tong )?doanh (thu|so)\b/;
const GROSS = /\bgop\b|^(ke hoach |muc tieu |chi tieu |du kien )?tong doanh thu|chua tru|truoc (khi )?(tru|giam)/;

/** Nhãn của một số doanh thu thì cho biết thuần, gộp hay chưa rõ; nhãn không phải doanh thu (lãi gộp, giá vốn, tỷ lệ) thì undefined. */
export function revenueScope(label: string): RevenueScope | undefined {
  const text = foldVietnamese(label).toLowerCase().trim();
  if (!REVENUE.test(text) || /\b(ty le|ty trong|bien|tang truong)\b/.test(text)) return undefined;
  if (/\b(thuan|net)\b/.test(text)) return 'net';
  return GROSS.test(text) ? 'gross' : 'unstated';
}

/** Các nhãn doanh thu chưa nói thuần hay gộp, không trùng. */
export function unstatedRevenue(figures: readonly aop.DossierFigure[]): string[] {
  return [...new Set(figures.filter((f) => revenueScope(f.label) === 'unstated').map((f) => f.label))];
}

/** Câu ghi vào dòng khi doanh thu chưa nói thuần hay gộp. */
export function unstatedNote(labels: readonly string[]): string {
  return `Doanh thu chưa ghi rõ là thuần hay gộp (${labels.slice(0, 3).join('; ')}): chưa so với số doanh thu khác cho tới khi rõ.`;
}

const PLANNED = /\b(ke hoach|muc tieu|chi tieu|du kien)\b/;

const annual = (f: aop.DossierFigure): boolean => f.value !== undefined && /^\d{4}$/.test(f.period);

/**
 * Doanh thu kế hoạch (C12) và doanh thu thực hiện của năm (C6) không cùng phạm vi thì không so được tiến độ.
 * Trả câu nói rõ chỗ khác để đưa vào lượt tổng hợp; cùng phạm vi, hay thiếu một bên thì không có gì.
 */
export function scopeMismatch(items: readonly aop.DossierItem[]): string | undefined {
  const scopes = (id: aop.ElementId, plan: boolean): Set<RevenueScope> =>
    new Set(
      (items.find((i) => i.elementId === id)?.figures ?? [])
        .filter((f) => annual(f) && (id === 'C12' || PLANNED.test(foldVietnamese(f.label).toLowerCase()) === plan))
        .flatMap((f) => revenueScope(f.label) ?? []),
    );
  const planned = scopes('C12', true);
  const actual = scopes('C6', false);
  if (!planned.size || !actual.size) return undefined;
  if ([...planned].some((s) => s !== 'unstated' && actual.has(s))) return undefined;
  const word: Record<RevenueScope, string> = { net: 'thuần', gross: 'gộp', unstated: 'chưa rõ thuần hay gộp' };
  return `Doanh thu kế hoạch ở C12 là ${[...planned].map((s) => word[s]).join(', ')}, doanh thu thực hiện ở C6 là ${[...actual].map((s) => word[s]).join(', ')}: không so trực tiếp tiến độ kế hoạch; so cùng loại hoặc nói rõ chỗ khác.`;
}
