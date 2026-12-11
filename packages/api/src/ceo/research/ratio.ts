import { viNumber, viApprox } from './tidy';

/**
 * Các phép tính code làm từ con số hằng ngày chủ nói (câu hỏi của `questions.ts`): mỗi hàm trả một câu tiếng Việt thường,
 * phép tính viết ra đúng một lần, hoặc `undefined` khi đầu vào không dùng được (âm, bằng 0, không phải số).
 */
const ok = (...n: (number | undefined)[]): boolean => n.every((v) => v !== undefined && Number.isFinite(v));
const n2 = viNumber;

/** Bán 100 đồng thì tiền hàng hết `costPer100` đồng: phần còn lại là lãi gộp; có doanh thu thì ra luôn tiền lãi gộp cả năm. */
export function grossFromCost(costPer100: number, revenueBillions?: number): string | undefined {
  if (!ok(costPer100) || costPer100 < 0 || costPer100 > 100) return undefined;
  const left = 100 - costPer100;
  const head = `Bán 100 đồng thì còn ${n2(left)} đồng sau tiền hàng (100 - ${n2(costPer100)}), tức lãi gộp ${n2(left)}%`;
  if (!ok(revenueBillions) || (revenueBillions as number) <= 0) return `${head}.`;
  const rev = revenueBillions as number;
  return `${head}; với doanh thu ${n2(rev)} tỷ đồng thì lãi gộp cả năm khoảng ${viApprox((rev * left) / 100)} tỷ đồng (${n2(rev)} × ${n2(left)}%).`;
}

/** Khách nợ `owed` trên doanh thu một năm `revenue` (cùng đơn vị): trung bình khách trả sau bao nhiêu ngày. */
export function receivableDays(owed: number, revenue: number): string | undefined {
  if (!ok(owed, revenue) || owed < 0 || revenue <= 0) return undefined;
  return `Khách đang nợ ${n2(owed)} trên doanh thu ${n2(revenue)} một năm: ${n2(owed)} ÷ ${n2(revenue)} × 365 = khoảng ${viApprox((owed / revenue) * 365)} ngày, tức khách trả tiền sau chừng ấy ngày.`;
}

/** Tiền công ty phải ứng ra để chạy việc: hàng trong kho cộng tiền khách nợ, trừ tiền còn nợ nhà cung cấp. */
export function workingMoney(stock: number, owed: number, supplierDebt: number): string | undefined {
  if (!ok(stock, owed, supplierDebt) || stock < 0 || owed < 0 || supplierDebt < 0) return undefined;
  const need = stock + owed - supplierDebt;
  const sum = `${n2(stock)} (hàng trong kho) + ${n2(owed)} (khách nợ) - ${n2(supplierDebt)} (nợ nhà cung cấp) = ${n2(need)}`;
  return need >= 0
    ? `${sum}: đó là số tiền công ty đang phải ứng ra để chạy việc kinh doanh.`
    : `${sum}: nhà cung cấp đang cho chịu nhiều hơn số tiền công ty bị giữ trong hàng và công nợ.`;
}

/** Nợ `debt` so với vốn `equity` và mức ngân hàng cho phép `limitTimes` lần: còn dư bao nhiêu trước khi chạm mức đó. */
export function loanRoom(debt: number, equity: number, limitTimes: number): string | undefined {
  if (!ok(debt, equity, limitTimes) || debt < 0 || equity <= 0 || limitTimes <= 0) return undefined;
  const now = debt / equity;
  const room = limitTimes * equity - debt;
  const base = `Nợ ${n2(debt)} trên vốn ${n2(equity)} là ${n2(now)} lần, ngân hàng cho phép ${n2(limitTimes)} lần`;
  return room >= 0
    ? `${base}: còn vay thêm được tối đa ${n2(room)} (${n2(limitTimes)} × ${n2(equity)} - ${n2(debt)}) trước khi chạm mức đó.`
    : `${base}: đã vượt mức ${n2(-room)} (${n2(debt)} - ${n2(limitTimes)} × ${n2(equity)}), cần hỏi ngân hàng trước khi vay thêm.`;
}

/** Tiền dùng được `cash` chia cho tiền chi mỗi tháng `monthly` (cùng đơn vị): trụ được mấy tháng nếu không thu thêm đồng nào. */
export function runwayMonths(cash: number, monthly: number): string | undefined {
  if (!ok(cash, monthly) || cash < 0 || monthly <= 0) return undefined;
  return `Tiền dùng được ${n2(cash)} chia tiền chi mỗi tháng ${n2(monthly)} = khoảng ${viApprox(cash / monthly)} tháng nếu không thu thêm đồng nào.`;
}

/** Nguyên liệu chiếm `sharePct`% tiền hàng; giá tăng `risePct`%: lãi gộp mất bao nhiêu đồng trên mỗi 100 đồng bán. */
export function inputShock(costPer100: number, sharePct: number, risePct: number): string | undefined {
  if (!ok(costPer100, sharePct, risePct) || costPer100 < 0 || costPer100 > 100 || sharePct < 0 || sharePct > 100) return undefined;
  const lost = (costPer100 * sharePct * risePct) / 10000;
  return `Tiền hàng ${n2(costPer100)} đồng trên mỗi 100 đồng bán, nguyên liệu này chiếm ${n2(sharePct)}%, giá tăng ${n2(risePct)}%: ${n2(costPer100)} × ${n2(sharePct)}% × ${n2(risePct)}% = ${viApprox(lost)} đồng, lãi gộp giảm chừng ấy trên mỗi 100 đồng bán.`;
}

/** Doanh thu một năm chia cho số người: mỗi người làm ra bao nhiêu triệu đồng. */
export function perPerson(revenueBillions: number, people: number): string | undefined {
  if (!ok(revenueBillions, people) || revenueBillions < 0 || people <= 0) return undefined;
  return `Doanh thu ${n2(revenueBillions)} tỷ đồng chia ${n2(people)} người = khoảng ${viApprox((revenueBillions * 1000) / people)} triệu đồng mỗi người một năm.`;
}
