import type { EstimateId, Plan2Owner } from './figures';

interface Rule {
  /** Words the owner may write after the number. Any other word makes the answer unreadable. */
  unit: string;
  min: number;
  max: number;
  /** The row of the confirmation sheet this question is about, when there is one. */
  row?: EstimateId;
  /** An answer this question can read, shown when the owner's cannot be. */
  say: string;
}

const SALARY: Rule = {
  unit: '(?:triệu|tr)(?:\\s*(?:/|một|mỗi)\\s*tháng)?',
  min: 1,
  max: 500,
  say: '12 triệu',
};
const PER_HUNDRED = 'đồng|%|phần trăm';

/** The one question each kind of card asks, keyed by the id its answer is saved under. */
export const CARD_ASKS = {
  'card-outlets': SALARY,
  'card-pipeline': SALARY,
  'card-traffic': { unit: PER_HUNDRED, min: 0, max: 100, say: '8 đồng' },
  'card-channel': { unit: PER_HUNDRED, min: 1, max: 100, say: '10 đồng' },
  'card-upsell': { unit: PER_HUNDRED, min: 0, max: 100, say: '4 đồng' },
  'card-retain': { unit: '%|phần trăm|khách|người', min: 0, max: 100, row: 'churn', say: '20%' },
  'card-waste': { unit: PER_HUNDRED, min: 0, max: 100, row: 'waste', say: '3 đồng' },
  'card-collect': { unit: 'ngày|hôm', min: 0, max: 365, row: 'receivableDays', say: '45 ngày' },
  'card-utilize': { unit: 'giờ|%|phần trăm', min: 0, max: 50, say: '5 giờ' },
  'card-price': { unit: '%|phần trăm', min: 0.1, max: 30, say: '2%' },
} satisfies Record<string, Rule>;

export type CardAskId = keyof typeof CARD_ASKS;

export type CardReply =
  | { state: 'number'; value: number }
  | { state: 'unknown' }
  | { state: 'unread'; text: string };

export const UNKNOWN = /^(?:chưa|không)\s+(?:biết|rõ|nhớ)[.!]?$/iu;

export const ruleOf = (id: string): Rule | undefined =>
  Object.prototype.hasOwnProperty.call(CARD_ASKS, id) ? CARD_ASKS[id as CardAskId] : undefined;

/** Reads one number and nothing else: a range, another unit or a vague word is never guessed at. */
export function readCardAnswer(id: string, answer: number | string): CardReply {
  const rule = ruleOf(id);
  const text = String(answer).trim().normalize('NFC');
  if (UNKNOWN.test(text)) {
    return { state: 'unknown' };
  }
  const found =
    rule &&
    new RegExp(
      `^(?:(?:khoảng|tầm|chừng|độ|cỡ)\\s+)?(\\d+(?:[.,]\\d{1,2})?)\\s*(?:${rule.unit})?[.!]?$`,
      'iu',
    ).exec(text);
  const value = found ? Number(found[1].replace(',', '.')) : NaN;
  if (rule && value >= rule.min && value <= rule.max) {
    return { state: 'number', value };
  }
  return { state: 'unread', text };
}

/** The number the owner gave on a card, when the answer could be read. */
export function cardNumber(owner: Plan2Owner, id: CardAskId): number | undefined {
  const answer = owner.cardAnswers?.[id];
  const reply = answer === undefined ? null : readCardAnswer(id, answer);
  return reply?.state === 'number' ? reply.value : undefined;
}

/** Card answers about a sheet estimate count as edits of that row. A direct sheet edit wins. */
export function withCardRows(owner: Plan2Owner): Plan2Owner {
  const numbers = { ...owner.numbers };
  for (const id of Object.keys(CARD_ASKS) as CardAskId[]) {
    const { row }: Rule = CARD_ASKS[id];
    const value = cardNumber(owner, id);
    if (row && value !== undefined && numbers[row] === undefined) {
      numbers[row] = value;
    }
  }
  return { ...owner, numbers };
}

/** Whether the card still has to ask, and what the owner typed that could not be read. */
export function cardAsk(owner: Plan2Owner, id: CardAskId): { answer: string | null } | null {
  const { row }: Rule = CARD_ASKS[id];
  if (row && owner.numbers?.[row] !== undefined) {
    return null;
  }
  const answer = owner.cardAnswers?.[id];
  if (answer === undefined) {
    return { answer: null };
  }
  const reply = readCardAnswer(id, answer);
  return reply.state === 'unread' ? { answer: reply.text } : null;
}
