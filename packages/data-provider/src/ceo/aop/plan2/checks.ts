import type { Plan2, Plan2Check, Plan2Company } from './types';
import type { Core } from './cards';

/** Words the owner would have to look up. */
const JARGON = /TOGAF|\bADR\b|\bROI\b|\bKPI\b|\bOKR\b|\bSWOT\b|\bWBS\b/;
/** The first milestone of a card falls within six weeks of the start of the year. */
const FIRST_DUE_DAYS = 42;

const figure = (s: string): number =>
  parseFloat(s.replace('−', '-').replace(/\./g, '').replace(',', '.'));

const dayOfYear = (date: string): number => {
  const [day, month] = date.split('/').map(Number);
  return (month - 1) * 30.4 + day;
};

function adds(rows: string[][]): boolean {
  return rows.every((row) => {
    const [q1, q2, q3, q4, year] = row.slice(2).map(figure);
    return Math.abs(q1 + q2 + q3 + q4 - year) <= 0.21;
  });
}

const wrote = (value: unknown): boolean =>
  Array.isArray(value) ? value.length > 0 : Boolean(value);

/** The checks of section 7 of the framework that one company's plan can be held to. */
export function checkPlan(core: Core, company: Plan2Company): Plan2['checks'] {
  const failures: Plan2Check[] = [];
  const fail = (id: number, message: string) => failures.push({ id, message });
  const { plan } = company;

  if (!adds([...plan.chan, plan.chanTot])) {
    fail(1, 'Cộng các quý không khớp với cả năm.');
  }
  if (core.target === null) {
    fail(2, 'Chưa có đích năm sau, nên chưa biết còn thiếu bao nhiêu.');
  }
  for (const card of plan.cards) {
    const { detail } = card;
    const empty = Object.values(detail).some((value) => !wrote(value));
    if (empty || dayOfYear(detail.milestones[0]?.date ?? '31/12') > FIRST_DUE_DAYS) {
      fail(3, `Thẻ ${card.n} còn ô trống hoặc mốc đầu xa quá 6 tuần.`);
    }
  }
  if (plan.budget.length !== plan.cards.length + 1) {
    fail(4, 'Tiền của các thẻ chưa vào đủ ngân sách.');
  }
  if (core.g.cash.value === null) {
    fail(5, 'Chưa có số tiền trong tài khoản, nên chưa so được với ngưỡng.');
  } else if (plan.scenBad >= 0 && plan.plays.length === 0) {
    fail(5, 'Tiền xuống dưới ngưỡng mà chưa viết cách xoay.');
  }
  if (company.numbers.some((n) => !n.source)) {
    fail(6, 'Có số chưa ghi lấy từ đâu.');
  }
  if (JARGON.test(JSON.stringify(company))) {
    fail(8, 'Có chữ chuyên môn chưa giải thích.');
  }
  const ids = new Set(company.numbers.map((n) => n.id));
  const { switchState } = company;
  if (
    (switchState.stock === 'none' && (ids.has('inventoryDays') || ids.has('waste'))) ||
    (!switchState.payment.includes('later') && ids.has('receivableDays'))
  ) {
    fail(9, 'Có dòng không áp dụng cho công ty này.');
  }
  return { draft: failures.length > 0, failures };
}
