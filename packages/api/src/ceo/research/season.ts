import { aop, foldVietnamese } from 'librechat-data-provider';
import { toBillions } from './units';
import { viNumber } from './tidy';

type Fig = aop.DossierFigure;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();
const QUARTER = /^Q([1-4])\/(\d{4})$/i;
/** Doanh thu của một quý riêng: không phải lũy kế, không phải doanh thu gộp, tài chính hay khác. */
const REVENUE = /\bdoanh thu\b/;
const NOT_QUARTER = /\b(luy ke|gop|truoc giam tru|tai chinh|khac|noi bo|cong ty me|rieng|ke hoach|du kien|muc tieu|tang|giam|ty le|ty trong)\b/;

/** Dấu của phần riêng công ty đã ghi vào B4: lần chạy lại không ghi hai lần. */
export const SEASON_MARK = 'Với công ty này: doanh thu thuần theo quý';

interface Quarter {
  key: number;
  name: string;
  value: number;
}

/** Doanh thu thuần của từng quý riêng lẻ ở C6, đổi ra tỷ đồng; một quý có hai dòng thì dòng "doanh thu thuần" đứng trước dòng "doanh thu". */
function quarters(figures: readonly Fig[]): Map<number, Quarter> {
  const best = new Map<number, { quarter: Quarter; net: boolean }>();
  for (const f of figures) {
    const m = QUARTER.exec(f.period.trim());
    const billions = toBillions(f);
    if (!m || billions === undefined || billions <= 0) continue;
    const label = fold(f.label);
    if (!REVENUE.test(label) || NOT_QUARTER.test(label)) continue;
    const key = Number(m[2]) * 4 + Number(m[1]) - 1;
    const net = /\bdoanh thu thuan\b/.test(label);
    const held = best.get(key);
    if (held && (held.net || !net)) continue;
    best.set(key, { quarter: { key, name: `Q${m[1]}/${m[2]}`, value: billions }, net });
  }
  return new Map([...best].map(([k, v]) => [k, v.quarter]));
}

/**
 * B4 phần của chính công ty: bốn quý liền nhau mới nhất có doanh thu thuần riêng lẻ ở C6, tỷ trọng của từng quý trong bốn quý,
 * quý cao nhất và thấp nhất. Code tính từ báo cáo tài chính quý đã đọc; không đủ bốn quý liền nhau thì không có gì để nói về mùa vụ.
 */
export function seasonItem(items: readonly aop.DossierItem[]): aop.DossierItem | undefined {
  const c6 = items.find((i) => i.elementId === 'C6');
  if (!c6 || c6.status === 'missing' || !c6.figures?.length || !c6.sources?.length) return undefined;
  const byKey = quarters(c6.figures);
  const newest = [...byKey.keys()].sort((a, b) => b - a).find((k) => [1, 2, 3].every((back) => byKey.has(k - back)));
  if (newest === undefined) return undefined;
  const window = [3, 2, 1, 0].map((back) => byKey.get(newest - back) as Quarter);
  const total = window.reduce((sum, q) => sum + q.value, 0);
  const share = (q: Quarter): number => Math.round((q.value / total) * 1000) / 10;
  const peak = window.reduce((a, b) => (b.value > a.value ? b : a));
  const low = window.reduce((a, b) => (b.value < a.value ? b : a));
  if (peak === low) return undefined;
  const summary = `${SEASON_MARK} của chính công ty (C6), bốn quý từ ${window[0].name} đến ${window[3].name}: quý cao nhất là ${peak.name} chiếm ${viNumber(share(peak))}%, quý thấp nhất là ${low.name} chiếm ${viNumber(share(low))}%. Số do code tính từ báo cáo tài chính quý đã đọc.`;
  return {
    elementId: 'B4',
    status: 'sourced',
    summary,
    sources: c6.sources.slice(0, 4),
    figures: window.map((q) => ({ label: 'Tỷ trọng doanh thu thuần của quý trong bốn quý', value: share(q), unit: '%', period: q.name })),
  };
}
