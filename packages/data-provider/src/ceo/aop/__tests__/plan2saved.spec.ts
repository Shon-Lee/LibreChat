import type { Plan2Saved } from '../plan2';
import { createInitialIntakeV2State, IntakeV2SessionSchema } from '../intake';

const session = (plan2Owner?: unknown) => ({
  ...createInitialIntakeV2State(),
  ...(plan2Owner === undefined ? {} : { plan2Owner }),
});

const FULL: Plan2Saved = {
  switches: { stock: 'much', payment: ['later', 'prepaid'], season: true },
  target: 145,
  loan: { balance: 5, yearly: 1 },
  payouts: [{ month: 6, amount: 2 }],
  leads: { 2: 'Chị Lan' },
  cardAnswers: { 'card-waste': '3 đồng', 'card-retain': 10 },
  numbers: { waste: 3, fixedCost: 2.4 },
  threshold: 4,
  fromRange: { revenue: { low: 100, high: 150 }, cash: null },
};

describe('plan2 answers saved with the intake session', () => {
  it.each<[string, Plan2Saved]>([
    ['every answer', FULL],
    ['skipped questions', { target: null, loan: null, payouts: null }],
    ['the "không vay" and "không rút" taps', { loan: { balance: 0, yearly: 0 }, payouts: [] }],
  ])('keeps %s', (_, saved) => {
    expect(IntakeV2SessionSchema.parse(session(saved)).plan2Owner).toEqual(saved);
  });

  it('leaves a session that never held them as it was', () => {
    expect(IntakeV2SessionSchema.parse(session())).not.toHaveProperty('plan2Owner');
  });

  it.each<[string, unknown]>([
    ['a month outside the year', { payouts: [{ month: 13, amount: 1 }] }],
    ['an estimate the sheet does not have', { numbers: { profit: 3 } }],
    ['a negative debt', { loan: { balance: -1, yearly: 0 } }],
    ['a card key that is not a card question', { cardAnswers: { $where: 'x' } }],
    ['an endless answer', { cardAnswers: { 'card-waste': 'a'.repeat(500) } }],
  ])('rejects %s', (_, saved) => {
    expect(IntakeV2SessionSchema.safeParse(session(saved)).success).toBe(false);
  });
});
