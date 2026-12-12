import type { Plan2Owner, Plan2Range } from './figures';
import type { Plan2 } from './types';
import { readCardAnswer, ruleOf, UNKNOWN } from './answers';
import { parseVietnameseNumber } from '../intake';

/** A patch for the owner's answers, or why the text could not be read, so the card can ask again. */
export type Plan2Read = { patch: Plan2Owner } | { patch: null; reason: string };

const NUMBER = '\\d+(?:[.,]\\d+)*';
const MILLIONS = '(?:triệu|tr)';
const BILLIONS = `(?:tỷ|tỉ|ty)(?:\\s*rưỡi|\\s+${NUMBER}\\s*${MILLIONS})?`;
const UNIT = `(?:${BILLIONS}|${MILLIONS}|đồng|vnđ|vnd|đ)(?!\\p{L})`;
const AMOUNT = `(?<![\\d.,])${NUMBER}\\s*${UNIT}`;
const ABOUT = '(?:(?:khoảng|tầm|chừng|độ|cỡ)\\s+)?';
const PERIOD = '(?:(?:mỗi|một|hằng|hàng)\\s+|/\\s*)(năm|tháng)';

const PARTS = new RegExp(
  `^(${NUMBER})\\s*(\\p{L}*)(?:\\s*(rưỡi)|\\s+(${NUMBER})\\s*${MILLIONS})?$`,
  'iu',
);
const CHIP_END = new RegExp(`^(dưới|trên)\\s+(${NUMBER})\\s*(tỷ|${MILLIONS})$`, 'iu');
const CHIP_SPAN = new RegExp(
  `^(${NUMBER})(?:\\s*(tỷ|${MILLIONS}))?\\s+đến\\s+(${NUMBER})\\s*(tỷ|${MILLIONS})$`,
  'iu',
);
const MONEY = new RegExp(`^${ABOUT}(${AMOUNT}|${NUMBER})[.!]?$`, 'iu');
const CHIP_AMOUNT = new RegExp(`:\\s*(${AMOUNT})$`, 'iu');
const PERCENT = new RegExp(`^(?:tăng\\s+)?(${NUMBER})\\s*(?:%|phần trăm)[.!]?$`, 'iu');
const MARKET = /^theo thị trường[.!]?$/iu;
const NO_DEBT = /^(?:không|chưa)(?:\s+(?:vay|nợ)(?:\s+ai)?)?[.!]?$/iu;
const DEBT = new RegExp(
  `^(?:(?:đang\\s+)?(?:còn|vay|nợ)(?:\\s+(?:nợ|vay))?(?:\\s+(?:ngân hàng|người thân))?\\s+)?` +
    `${ABOUT}(${AMOUNT})\\s*[,;]?\\s*(?:${PERIOD}\\s+)?trả(?:\\s+gốc)?\\s+${ABOUT}(${AMOUNT})` +
    `(?:\\s+gốc)?(?:\\s*${PERIOD})?[.!]?$`,
  'iu',
);
const NO_PAYOUT = /^không(?:\s+(?:rút|chia)(?:\s+(?:tiền|lãi|cổ tức))?)?[.!]?$/iu;
const PAYOUT_WORDS = /(?:rút|chia|lãi|vào|khoảng|tầm|chừng|tiền|cổ tức|[.!\s])/giu;
const PAYOUT_SPLIT = /\s*(?:;|,(?!\d)|\svà\s)\s*/u;
const MONTH = /tháng\s+(\d{1,2})(?!\d)/giu;

const SAY_MONEY = 'Em chưa đọc được số tiền. Anh/chị gõ một số kèm “tỷ” hoặc “triệu”.';
const SAY_TARGET = 'Em chưa đọc được đích. Anh/chị gõ “150 tỷ”, “Tăng 15%” hoặc “Theo thị trường”.';
const SAY_DEBT =
  'Em cần cả hai số: còn nợ bao nhiêu và mỗi năm trả gốc bao nhiêu, ví dụ “Còn 5 tỷ, mỗi năm trả 1 tỷ”.';
const SAY_PAYOUT =
  'Em cần cả tháng và số tiền của mỗi lần, ví dụ “Tháng 3 chia 1 tỷ”. Không rút thì gõ “Không rút”.';
const SAY_UNASKED = 'Em không có câu hỏi này trong bản kế hoạch.';

const refuse = (reason: string): Plan2Read => ({ patch: null, reason });
const round = (billions: number) => Math.round(billions * 1e9) / 1e9;

/** Tỷ from one amount. A bare number is taken only as zero or as a count of đồng. */
function billionsOf(amount: string): number | null {
  const found = PARTS.exec(amount);
  if (!found) {
    return null;
  }
  const [, digits, unit, half, millions] = found;
  const value = parseVietnameseNumber(digits);
  if (value === null) {
    return null;
  }
  const name = unit.toLowerCase();
  if (name === 'tỷ' || name === 'tỉ' || name === 'ty') {
    const extra = millions ? (parseVietnameseNumber(millions) ?? 0) / 1000 : 0;
    return round(value + (half ? 0.5 : 0) + extra);
  }
  if (half || millions) {
    return null;
  }
  if (name === 'triệu' || name === 'tr') {
    return round(value / 1000);
  }
  if (name === '' && value !== 0 && value < 1e6) {
    return null;
  }
  return round(value / 1e9);
}

function moneyOf(text: string): number | null {
  const found = MONEY.exec(text);
  return found ? billionsOf(found[1]) : null;
}

/** The two ends a revenue or cash chip spells out. */
function chipRange(label: string): Plan2Range | null {
  const end = CHIP_END.exec(label);
  if (end) {
    const value = billionsOf(`${end[2]} ${end[3]}`);
    if (value === null) {
      return null;
    }
    return end[1].toLowerCase() === 'dưới' ? { low: 0, high: value } : { low: value, high: null };
  }
  const span = CHIP_SPAN.exec(label);
  if (!span) {
    return null;
  }
  const low = billionsOf(`${span[1]} ${span[2] ?? span[4]}`);
  const high = billionsOf(`${span[3]} ${span[4]}`);
  return low === null || high === null ? null : { low, high };
}

function figure(id: 'revenue' | 'cash', text: string, plan2: Plan2): Plan2Read {
  const question = plan2.company.questions.find((q) => q.id === id);
  const said = text.toLowerCase();
  const tapped = question?.chips.findIndex((c) => c.normalize('NFC').toLowerCase() === said) ?? -1;
  const chip = tapped < 0 ? undefined : question?.values?.[tapped];
  const value = chip === undefined ? moneyOf(text) : chip;
  if (chip === undefined && value === null && !UNKNOWN.test(text)) {
    return refuse(SAY_MONEY);
  }
  const range = question && chip != null ? chipRange(question.chips[tapped]) : null;
  return {
    patch:
      id === 'cash'
        ? { cash: value, fromRange: { cash: range } }
        : { revenue: value, fromRange: { revenue: range } },
  };
}

type TargetBase = NonNullable<Plan2['extra']['targetBase']>;

/** Next year's revenue at the market's pace, as the "Theo thị trường" chip sets it. */
const atMarket = (base: TargetBase): number => Math.floor(base.market * 1000) / 1000;

/** This year's revenue raised by `percent`, as a "Tăng 15%" chip sets it. */
const raised = (base: TargetBase, percent: number): number =>
  Math.round(base.revenue * (100 + percent) * 10) / 1000;

/** The targets the chips of the target question set, so a saved target tells a tap from typing. */
export const targetChipValues = (base: TargetBase): number[] => [
  atMarket(base),
  raised(base, 15),
  raised(base, 20),
];

function target(text: string, plan2: Plan2): Plan2Read {
  if (UNKNOWN.test(text)) {
    return { patch: { target: null } };
  }
  const base = plan2.extra.targetBase;
  const written = CHIP_AMOUNT.exec(text);
  const percent = PERCENT.exec(text);
  let value = written ? billionsOf(written[1]) : moneyOf(text);
  if (value === null && base && MARKET.test(text)) {
    value = atMarket(base);
  }
  if (value === null && base && percent) {
    value = raised(base, parseVietnameseNumber(percent[1]) ?? 0);
  }
  return value ? { patch: { target: value } } : refuse(SAY_TARGET);
}

function debt(text: string): Plan2Read {
  if (UNKNOWN.test(text)) {
    return { patch: { loan: null } };
  }
  if (NO_DEBT.test(text)) {
    return { patch: { loan: { balance: 0, yearly: 0 } } };
  }
  const found = DEBT.exec(text);
  if (!found) {
    return refuse(SAY_DEBT);
  }
  const [, owed, before, paid, after] = found;
  const balance = billionsOf(owed);
  const each = billionsOf(paid);
  if (balance === null || each === null || Boolean(before) === Boolean(after)) {
    return refuse(SAY_DEBT);
  }
  const monthly = (before ?? after).toLowerCase() === 'tháng';
  return { patch: { loan: { balance, yearly: monthly ? round(each * 12) : each } } };
}

function payoutOf(part: string): { month: number; amount: number } | null {
  const months = [...part.matchAll(MONTH)];
  const amounts = part.match(new RegExp(AMOUNT, 'giu')) ?? [];
  if (months.length !== 1 || amounts.length !== 1) {
    return null;
  }
  const month = Number(months[0][1]);
  const amount = billionsOf(amounts[0]);
  const rest = part.replace(months[0][0], '').replace(amounts[0], '').replace(PAYOUT_WORDS, '');
  return month >= 1 && month <= 12 && amount && rest === '' ? { month, amount } : null;
}

function payout(text: string): Plan2Read {
  if (UNKNOWN.test(text)) {
    return { patch: { payouts: null } };
  }
  if (NO_PAYOUT.test(text)) {
    return { patch: { payouts: [] } };
  }
  const payouts = text.split(PAYOUT_SPLIT).map(payoutOf);
  if (payouts.some((p) => p === null)) {
    return refuse(SAY_PAYOUT);
  }
  return { patch: { payouts: payouts as { month: number; amount: number }[] } };
}

function card(id: string, text: string): Plan2Read {
  const rule = ruleOf(id);
  if (!rule) {
    return refuse(SAY_UNASKED);
  }
  const reply = readCardAnswer(id, text);
  if (reply.state === 'unread') {
    return refuse(
      `Em chưa đọc được. Anh/chị gõ một con số đúng ý câu hỏi, ví dụ “${rule.say}”, hoặc “Chưa biết”.`,
    );
  }
  return { patch: { cardAnswers: { [id]: reply.state === 'number' ? reply.value : 'Chưa biết' } } };
}

/**
 * Turns a typed or tapped answer to a plan question into the owner's answers. It never guesses:
 * a figure without its unit, a half answer or a vague word comes back with a reason.
 * `cardAnswers` and `fromRange` in the patch hold only what was answered, so merge them by key.
 */
export function readAnswer(questionId: string, text: string, plan2: Plan2): Plan2Read {
  const said = text.trim().normalize('NFC').replace(/\s+/g, ' ');
  switch (questionId) {
    case 'revenue':
    case 'cash':
      return figure(questionId, said, plan2);
    case 'target':
      return target(said, plan2);
    case 'debt':
      return debt(said);
    case 'payout':
      return payout(said);
    default:
      return card(questionId, said);
  }
}
