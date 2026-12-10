import type { CompanyResult } from './graph';
import type { ProvT } from './prov';
import { fmtMoney, fmtMonths, fmtNumber, fmtPct } from './format';
import { resolveProv } from './inputs';
import { describeProv } from './prov';

/**
 * Điểm xem lại kế hoạch (G7): "xem lại kế hoạch khi ...". Chỉ dựng từ hai nguồn có thật:
 *  - ngưỡng khẩu vị rủi ro (D) đã đo được, lấy đúng giới hạn của ngưỡng;
 *  - giả định có dòng tác động trong hồ sơ, lấy số hiện tại có nguồn cộng với mức lệch anh/chị chịu được.
 * Không có mức lệch của anh/chị thì không đặt số: điểm xem lại ghi "chưa có mức", không tự bịa.
 */
export interface ReviewTrigger {
  id: string;
  /** "Xem lại kế hoạch khi ..." */
  text: string;
  /** Mức kích hoạt, null nếu chưa có mức anh/chị chịu được. */
  at: number | null;
  /** Số hiện tại của kế hoạch tại điểm đó. */
  now: number;
  from: 'threshold' | 'driver';
  prov: ProvT;
  /** Mục hồ sơ mà số hiện tại lấy từ đó (A và B). */
  cite?: string;
}

const AFFECT_PHRASE: Record<string, { word: string; worseHigh: boolean }> = {
  'finance.interest': { word: 'lãi suất vay', worseHigh: true },
  'finance.fx': { word: 'tỷ giá', worseHigh: true },
  'cost.input': { word: 'giá nguyên liệu', worseHigh: true },
  'cost.wage': { word: 'lương', worseHigh: true },
  'cost.energy': { word: 'giá điện và năng lượng', worseHigh: true },
  'cost.rent': { word: 'tiền thuê', worseHigh: true },
  'revenue.price': { word: 'giá bán', worseHigh: false },
  'revenue.volume': { word: 'sản lượng bán', worseHigh: false },
};

function showValue(unit: string, v: number): string {
  switch (unit) {
    case 'dong':
      return fmtMoney(v);
    case 'ratio':
      return fmtPct(v, 1);
    case 'tháng':
      return fmtMonths(v);
    default:
      return fmtNumber(v, Number.isInteger(v) ? 0 : 2);
  }
}

export function reviewTriggers(result: CompanyResult): ReviewTrigger[] {
  const c = result.company;
  const out: ReviewTrigger[] = [];

  for (const t of c.thresholds) {
    if (t.unmeasured || !t.prov) {
      continue;
    }
    const now = result.get(`thr.${t.id}.value`);
    const verb = t.op === '>=' ? 'xuống dưới' : 'vượt quá';
    out.push({
      id: `trg.${t.id}`,
      text: `Xem lại kế hoạch khi ${t.label.replace(' (gợi ý)', '').toLowerCase()} ${verb} ${showValue(t.unit, t.limit)}${t.suggested ? ' (mức gợi ý)' : ''}`,
      at: t.limit,
      now,
      from: 'threshold',
      prov: t.prov,
    });
  }

  const tolerances = c.posture?.tolerances ?? {};
  for (const a of c.assumptions) {
    const phrase = a.affects ? AFFECT_PHRASE[a.affects] : undefined;
    if (!a.affects || !phrase) {
      continue;
    }
    const prov = resolveProv(a);
    const now = result.get(a.id);
    const tol = tolerances[a.id];
    const known = prov.status === 'sourced' || prov.status === 'owner';
    if (tol === undefined || !known) {
      out.push({
        id: `trg.${a.id}`,
        text: `Xem lại kế hoạch khi ${phrase.word} lệch khỏi ${showValue(a.unit, now)}: chưa có mức lệch anh/chị chịu được${known ? '' : ' và số hiện tại chưa có nguồn'}`,
        at: null,
        now,
        from: 'driver',
        prov,
        ...(prov.cite ? { cite: prov.cite } : {}),
      });
      continue;
    }
    const at = a.unit === 'ratio' ? now + (phrase.worseHigh ? tol : -tol) : now * (1 + (phrase.worseHigh ? tol : -tol));
    out.push({
      id: `trg.${a.id}`,
      text: `Xem lại kế hoạch khi ${phrase.word} ${phrase.worseHigh ? 'vượt' : 'xuống dưới'} ${showValue(a.unit, at)} (hiện ${showValue(a.unit, now)}, ${describeProv(prov)})`,
      at,
      now,
      from: 'driver',
      prov,
      ...(prov.cite ? { cite: prov.cite } : {}),
    });
  }
  return out;
}
