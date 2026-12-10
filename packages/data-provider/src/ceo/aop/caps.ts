import type { EvalOpts, CompanyResult } from './graph';
import type { CompanyT } from './schema';
import { fmtMoney, fmtNumber } from './format';
import { evaluateCompany } from './graph';

/**
 * Ràng buộc cứng (E). Kế hoạch hay phương án nào vượt một trần thì bị gắn cờ, và cờ nêu đúng tên trần đó.
 * E1 vốn, E2 công suất, E3 con người, E5 khung thời gian, E9 sức của đội quản lý.
 */
export const CAP_NAMES = {
  E1: 'Vốn dùng được',
  E2: 'Công suất',
  E3: 'Con người',
  E5: 'Khung thời gian',
  E9: 'Sức của đội quản lý',
} as const;
export type CapId = keyof typeof CAP_NAMES;

export interface CapFlag {
  cap: CapId;
  /** Tên trần, ví dụ "Vốn dùng được". */
  name: string;
  /** Câu đọc được: nêu mã, tên trần, mức cần và mức có. */
  message: string;
  /** Mức kế hoạch cần. Với E5 là số việc vi phạm. */
  needed: number;
  /** Mức trần. */
  limit: number;
}

const flag = (cap: CapId, message: string, needed: number, limit: number): CapFlag => ({
  cap,
  name: CAP_NAMES[cap],
  message: `Vượt trần ${cap} ${CAP_NAMES[cap]}: ${message}`,
  needed,
  limit,
});

/** Vốn đầu tư trong kế hoạch: các dòng ngân sách đầu tư cộng vốn mở rộng đã chọn. */
export function plannedCapex(r: CompanyResult): number {
  const c = r.company;
  const lines = c.budget.filter((b) => b.isCapex).reduce((s, b) => s + b.amount, 0);
  const expand = c.capacity.expandOptions.reduce((s, o) => {
    const id = `expand.${o.id}`;
    return r.has(id) && Math.round(r.get(id)) > 0 ? s + o.capex : s;
  }, 0);
  return lines + expand;
}

/** Số người tuyển thêm trong kế hoạch so với đầu năm. */
export function plannedHires(c: CompanyT): number {
  return c.staff.reduce((s, d) => s + Math.max(0, d.headcountPlan - d.headcountBase), 0);
}

/** Việc lớn: có dòng đầu tư gắn với việc đó, hoặc là việc mở rộng năng lực đã bật. */
export function bigActivities(r: CompanyResult): string[] {
  const c = r.company;
  const expandOn = new Set(
    c.capacity.expandOptions
      .map((o) => `expand.${o.id}`)
      .filter((id) => r.has(id) && Math.round(r.get(id)) > 0),
  );
  return c.calendar
    .filter(
      (a) =>
        c.budget.some((b) => b.isCapex && b.activityId === a.id) || a.nodeIds.some((n) => expandOn.has(n)),
    )
    .map((a) => a.id);
}

/**
 * Kiểm mọi trần của một kịch bản đã tính. Công ty không khai báo trần nào thì chỉ có E2 (công suất)
 * vì trần công suất vốn nằm sẵn trong mô hình.
 */
export function checkCaps(r: CompanyResult): CapFlag[] {
  const c = r.company;
  const caps = c.caps;
  const flags: CapFlag[] = [];

  if (r.has('capacity.breach') && r.get('capacity.breach') === 1) {
    const first = r.get('capacity.firstBreachMonth');
    const n = r.get('capacity.breachMonths');
    flags.push(
      flag(
        'E2',
        `${n} tháng vượt trần ${c.capacity.resourceName}, đầu tiên là tháng ${first}`,
        n,
        0,
      ),
    );
  }
  if (!caps) {
    return flags;
  }

  if (caps.capital) {
    const room = caps.capital.loanHeadroom + caps.capital.equityCall;
    const total = caps.capital.usableCash + room;
    const capex = plannedCapex(r);
    if (capex > total) {
      flags.push(
        flag(
          'E1',
          `đầu tư ${fmtMoney(capex)} lớn hơn vốn dùng được ${fmtMoney(total)} (tiền ${fmtMoney(caps.capital.usableCash)}, hạn mức vay còn lại ${fmtMoney(caps.capital.loanHeadroom)}${caps.capital.equityCall ? `, gọi thêm vốn ${fmtMoney(caps.capital.equityCall)}` : ''})`,
          capex,
          total,
        ),
      );
    }
    const gap = Math.max(0, -r.get('cash.minBalance'));
    if (gap > room) {
      flags.push(
        flag('E1', `tiền thiếu tới ${fmtMoney(gap)} trong năm, hạn mức vay và vốn gọi thêm chỉ có ${fmtMoney(room)}`, gap, room),
      );
    }
  }

  if (caps.hiring) {
    const hires = plannedHires(c);
    if (hires > caps.hiring.maxNewHires) {
      flags.push(
        flag('E3', `tuyển thêm ${fmtNumber(hires)} người, trần là ${fmtNumber(caps.hiring.maxNewHires)} người`, hires, caps.hiring.maxNewHires),
      );
    }
  }

  const inWindow = (m: number, w: { startMonth: number; endMonth: number }): boolean =>
    w.startMonth <= w.endMonth ? m >= w.startMonth && m <= w.endMonth : m >= w.startMonth || m <= w.endMonth;
  for (const w of caps.windows) {
    if (w.forbids === 'launch') {
      for (const a of c.calendar) {
        if (inWindow(a.startMonth, w)) {
          flags.push(
            flag('E5', `việc "${a.label}" bắt đầu tháng ${a.startMonth}, trong khoảng "${w.label}" (tháng ${w.startMonth} đến ${w.endMonth}) không được khởi động việc mới`, 1, 0),
          );
        }
      }
    } else {
      for (const b of c.budget.filter((x) => x.isCapex)) {
        if (inWindow(b.startMonth, w)) {
          flags.push(
            flag('E5', `khoản đầu tư "${b.label}" chi từ tháng ${b.startMonth}, trong khoảng "${w.label}" (tháng ${w.startMonth} đến ${w.endMonth}) không được chi`, 1, 0),
          );
        }
      }
    }
  }

  if (caps.initiatives) {
    const big = new Set(bigActivities(r));
    const now = c.calendar.filter((a) => big.has(a.id) && a.startMonth <= caps.initiatives!.nowMonths);
    if (now.length > caps.initiatives.max) {
      flags.push(
        flag(
          'E9',
          `${now.length} việc lớn làm ngay (${now.map((a) => a.label).join(', ')}), đội quản lý gánh tối đa ${caps.initiatives.max}`,
          now.length,
          caps.initiatives.max,
        ),
      );
    }
  }
  return flags;
}

/** Tính một phương án (kịch bản, ghi đè) rồi kiểm các trần. Dùng để chấm từng phương án trước khi đưa cho chủ. */
export function checkOption(company: CompanyT, opts: EvalOpts = {}): { result: CompanyResult; flags: CapFlag[] } {
  const result = evaluateCompany(company, opts);
  return { result, flags: checkCaps(result) };
}
