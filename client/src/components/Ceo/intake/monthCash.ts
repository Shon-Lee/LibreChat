import { aop } from 'librechat-data-provider';
import { isGuessedFact, rangeOf } from '../aop/evidence';

export type MonthCashKey = aop.MonthCashKey;

export interface MonthCashQuestion {
  key: MonthCashKey;
  /** Row label in the answer card. */
  label: string;
  /** The question as the advisor asks it. */
  ask: string;
  /** Why the advisor needs this number, in one sentence. */
  why: string;
  placeholder: string;
}

/** Asked in this order: the two numbers that decide payday first, then what can move it. */
export const MONTH_CASH_QUESTIONS: readonly MonthCashQuestion[] = [
  {
    key: 'cash',
    label: 'Tiền đang có',
    ask: 'Hôm nay trong tài khoản và két còn khoảng bao nhiêu tiền?',
    why: 'Đây là số đầu tiên để biết tháng này có đủ trả lương không.',
    placeholder: 'Ví dụ: 800 triệu hoặc 1,2 tỷ',
  },
  {
    key: 'spend',
    label: 'Chi mỗi tháng (lương và chi cố định)',
    ask: 'Mỗi tháng công ty chi khoảng bao nhiêu cho lương, tiền thuê, điện nước và lãi vay?',
    why: 'Khoản này phải trả dù tháng đó bán được hay không, nên tính trước tiên.',
    placeholder: 'Ví dụ: 450 triệu',
  },
  {
    key: 'receivable',
    label: 'Khách đang nợ, sắp thu trong tháng',
    ask: 'Khách đang nợ và hẹn trả trong tháng này khoảng bao nhiêu?',
    why: 'Biết khoản này mới nói được nên đòi ai trước để kịp trả lương.',
    placeholder: 'Ví dụ: 300 triệu',
  },
  {
    key: 'payable',
    label: 'Phải trả nhà cung cấp trong tháng',
    ask: 'Tháng này phải trả nhà cung cấp khoảng bao nhiêu?',
    why: 'Biết khoản này mới nói được nên trả ngay hay xin hoãn một phần.',
    placeholder: 'Ví dụ: 200 triệu',
  },
];

export type MonthCashStatus = 'known' | 'unknown' | 'unasked';

export interface MonthCashLine extends MonthCashQuestion {
  status: MonthCashStatus;
  /** In đồng; only set when the status is 'known'. */
  value: number | null;
  /** The range chip the owner tapped for this figure, such as "10 đến 20 tỷ". */
  picked?: string;
}

const FACT_FOR: Partial<Record<MonthCashKey, aop.FactKey>> = { cash: 'cash', spend: 'fixedCost' };

/** The fact a month-cash answer also updates, so every document reads the same number. */
export const factForMonthCash = (key: MonthCashKey): aop.FactKey | null => FACT_FOR[key] ?? null;

/**
 * Each line takes the owner's answer first. Cash and monthly spend fall back to a fact the owner
 * or a file already gave; an estimated fact never counts as an answer.
 */
export function readMonthCash(
  intake: Pick<aop.IntakeV2SessionState, 'monthCash' | 'facts'>,
): MonthCashLine[] {
  const answers = intake.monthCash ?? {};
  return MONTH_CASH_QUESTIONS.map((q) => {
    const factKey = FACT_FOR[q.key];
    const fact = factKey ? intake.facts[factKey] : undefined;
    const picked = rangeOf(fact);
    const tag = picked ? { picked } : {};
    if (q.key in answers) {
      const v = answers[q.key];
      return typeof v === 'number'
        ? { ...q, status: 'known', value: v, ...tag }
        : { ...q, status: 'unknown', value: null };
    }
    if (fact && !isGuessedFact(fact) && typeof fact.value === 'number') {
      return { ...q, status: 'known', value: Math.round(fact.value * 1e9), ...tag };
    }
    return { ...q, status: 'unasked', value: null };
  });
}

/** The next number to ask, or null when every line is answered or marked "chưa biết". */
export const nextMonthCashQuestion = (lines: readonly MonthCashLine[]): MonthCashLine | null =>
  lines.find((l) => l.status === 'unasked') ?? null;

/** Reads a typed amount as đồng. A bare 20 to 999 means triệu, as owners say "450" for 450 triệu. */
export function parseMonthCashAmount(raw: string): number | null {
  const billions = aop.parseFactAnswer('fixedCost', raw);
  if (billions === null || !Number.isFinite(billions) || billions < 0) {
    return null;
  }
  return Math.round(billions * 1e9);
}

/** "800 triệu", "1,2 tỷ": no trailing ",0". */
export function cashMoney(dong: number): string {
  return aop.fmtMoney(dong).replace(/,0 /, ' ');
}

export type MonthCashVerdictKind = 'pending' | 'short' | 'collect' | 'enough';

export interface MonthCashVerdict {
  kind: MonthCashVerdictKind;
  /** One-line answer: enough or short, and by how much. */
  headline: string;
  /** What to collect or put off first. */
  steps: string[];
  /** Numbers left out of the answer because the owner does not have them yet. */
  caveats: string[];
}

const valueOf = (lines: readonly MonthCashLine[], key: MonthCashKey): number | null =>
  lines.find((l) => l.key === key && l.status === 'known')?.value ?? null;

/**
 * The answer to "tháng này đủ tiền không". Needs cash and monthly spend; receivables and supplier
 * payments refine it, and a missing one is named instead of assumed to be zero.
 */
export function monthCashVerdict(lines: readonly MonthCashLine[]): MonthCashVerdict {
  const cash = valueOf(lines, 'cash');
  const spend = valueOf(lines, 'spend');
  const receivable = valueOf(lines, 'receivable');
  const payable = valueOf(lines, 'payable');

  if (cash === null || spend === null) {
    const missing = lines
      .filter((l) => (l.key === 'cash' || l.key === 'spend') && l.status !== 'known')
      .map((l) => l.label.split(' (')[0].toLowerCase());
    return {
      kind: 'pending',
      headline: 'Chưa đủ số để kết luận',
      steps: [],
      caveats: [`Cần ít nhất ${missing.join(' và ')} để biết tháng này đủ hay thiếu.`],
    };
  }

  const caveats: string[] = [];
  if (receivable === null) {
    caveats.push('Chưa tính tiền khách sắp trả vì anh/chị chưa có số này.');
  }
  if (payable === null) {
    caveats.push('Chưa tính tiền phải trả nhà cung cấp vì anh/chị chưa có số này.');
  }

  const owed = payable ?? 0;
  const withoutCollecting = cash - spend - owed;
  const afterCollecting = withoutCollecting + (receivable ?? 0);
  const scope = payable === null ? ' để trả lương và chi cố định' : '';

  if (afterCollecting < 0) {
    const gap = -afterCollecting;
    const steps = ['Trả lương trước, các khoản khác xếp sau.'];
    if (receivable !== null && receivable > 0) {
      steps.push(`Đòi đủ ${cashMoney(receivable)} khách đang nợ trước ngày trả lương.`);
    }
    if (payable !== null && payable > 0) {
      steps.push(`Xin nhà cung cấp hoãn ${cashMoney(Math.min(payable, gap))} sang tháng sau.`);
    }
    if (payable === null || payable < gap) {
      const rest = payable === null ? gap : gap - payable;
      steps.push(`Còn ${cashMoney(rest)} phải lo bằng vay ngắn hạn hoặc cắt bớt chi cố định.`);
    }
    return {
      kind: 'short',
      headline:
        receivable !== null && receivable > 0
          ? `Thiếu ${cashMoney(gap)}${scope} tháng này, kể cả khi thu hết khách nợ.`
          : `Thiếu ${cashMoney(gap)}${scope} tháng này.`,
      steps,
      caveats,
    };
  }

  if (withoutCollecting < 0) {
    const need = -withoutCollecting;
    const steps = [
      `Thu trước: đòi ít nhất ${cashMoney(need)} trong ${cashMoney(receivable ?? 0)} khách đang nợ, trước ngày trả lương.`,
    ];
    if (payable !== null && payable > 0) {
      steps.push(
        `Nếu khách trả chậm, xin nhà cung cấp hoãn ${cashMoney(Math.min(payable, need))}.`,
      );
    }
    return {
      kind: 'collect',
      headline: `Đủ${scope || ' tiền'} nếu thu được ${cashMoney(need)} từ khách nợ; chưa thu thì thiếu ${cashMoney(need)}.`,
      steps,
      caveats,
    };
  }

  const steps = ['Chưa cần hoãn khoản nào.'];
  if (receivable !== null && receivable > 0) {
    steps.push(`Vẫn nên thu ${cashMoney(receivable)} khách đang nợ để giữ phần đệm.`);
  }
  return {
    kind: 'enough',
    headline: `Đủ${scope || ' tiền'} tháng này, còn dư ${cashMoney(withoutCollecting)}${receivable !== null && receivable > 0 ? ' chưa kể tiền khách trả' : ''}.`,
    steps,
    caveats,
  };
}
