import type { Plan2Input, Plan2Owner } from '../plan2';
import { makeEmptyFacts } from '../intake';
import * as plan2 from '../plan2';

function inputOf(owner: Plan2Owner = {}): Plan2Input {
  const facts = makeEmptyFacts();
  const told = (key: keyof typeof facts, value: string | number) => {
    facts[key] = { ...facts[key], value, source: 'Anh/chị đã cho' };
  };
  told('name', 'Xưởng Gia Vị Thử');
  told('revenue', 120);
  told('grossMargin', 30);
  told('fixedCost', 2.3);
  told('staff', 85);
  return {
    profile: {
      archetype: 'manufacturing_b2b',
      sourceInput: 'Xưởng làm gia vị, đại lý trả sau',
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: 'Xưởng Gia Vị Thử',
      industry: 'thực phẩm, gia vị đóng gói',
      products: '',
      channels: 'đại lý, siêu thị, bán online',
      customers: 'đại lý, siêu thị',
      location: '',
      unitName: 'đơn',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts,
    owner,
  };
}

const PLAN = plan2.build(inputOf());
const question = (id: string) => {
  const found = PLAN.company.questions.find((q) => q.id === id);
  if (!found) {
    throw new Error(`the plan does not ask ${id}`);
  }
  return found;
};
const patchOf = (id: string, text: string, plan = PLAN) => plan2.readAnswer(id, text, plan).patch;
const refusal = { patch: null, reason: expect.stringMatching(/^Em .{20,}/) };
const read = (id: string, text: string) => plan2.readAnswer(id, text, PLAN);

describe('plan2 readAnswer: money the owner types', () => {
  it.each<[string, number]>([
    ['35 tỷ', 35],
    ['2,5 tỷ', 2.5],
    ['khoảng 800 triệu', 0.8],
    ['1 tỷ 200 triệu', 1.2],
    ['1 tỷ rưỡi', 1.5],
    ['900.000.000 đồng', 0.9],
  ])('reads "%s"', (text, value) => {
    expect(patchOf('cash', text)).toEqual({ cash: value, fromRange: { cash: null } });
    expect(patchOf('revenue', text)).toEqual({ revenue: value, fromRange: { revenue: null } });
  });

  it.each(['500', 'nhiều lắm', '10 đến 15 tỷ', 'gần 1 tỷ hoặc 2 tỷ', '3 tỷ tháng 6'])(
    'asks again instead of guessing from "%s"',
    (text) => {
      expect(read('cash', text)).toEqual(refusal);
      expect(read('revenue', text)).toEqual(refusal);
    },
  );

  it.each(['revenue', 'cash'])('reads every chip the %s question offers', (id) => {
    const { chips, values } = question(id);
    expect(values).toHaveLength(chips.length);
    chips.forEach((chip, i) => {
      const value = values?.[i] ?? null;
      const patch = patchOf(id, chip) as Plan2Owner;
      expect(patch).toMatchObject({ [id]: value });
      const range = patch.fromRange?.[id as 'revenue' | 'cash'];
      if (value === null) {
        expect(range).toBeNull();
        return;
      }
      expect(range?.low).toBeLessThanOrEqual(value);
      expect(range?.high ?? Infinity).toBeGreaterThanOrEqual(value);
    });
    expect(values?.some((v) => v === null)).toBe(true);
    expect(values?.some((v) => typeof v === 'number')).toBe(true);
  });
});

describe('plan2 readAnswer: a range the owner taps', () => {
  const chips = ['Dưới 500 triệu', '200 đến 350 triệu', '200 triệu đến 0,5 tỷ', 'Trên 1.000 tỷ'];
  const offered = {
    ...PLAN,
    company: {
      ...PLAN.company,
      questions: [{ ...question('cash'), chips, values: [0.3, 0.27, 0.35, 1200] }],
    },
  };

  it.each<[string, number, number | null]>([
    ['Dưới 500 triệu', 0, 0.5],
    ['200 đến 350 triệu', 0.2, 0.35],
    ['200 triệu đến 0,5 tỷ', 0.2, 0.5],
    ['Trên 1.000 tỷ', 1000, null],
  ])('reads the two ends of "%s"', (chip, low, high) => {
    expect(patchOf('cash', chip, offered)).toMatchObject({ fromRange: { cash: { low, high } } });
  });
});

describe('plan2 build: a figure chosen as a range', () => {
  const chosen = {
    revenue: 120,
    cash: 8,
    target: 140,
    fromRange: { revenue: { low: 100, high: 150 }, cash: { low: 5, high: 10 } },
  };
  const ranged = plan2.build(inputOf(chosen));
  const rowOf = (plan: plan2.Plan2, id: string) => plan.company.numbers.find((n) => n.id === id);
  const answerOf = (plan: plan2.Plan2, id: string) =>
    plan.company.questions.find((q) => q.id === id)?.answer;

  it('shows the range the owner chose, never the figure the app computes with as exact', () => {
    expect(rowOf(ranged, 'revenue')).toMatchObject({
      value: '100 tỷ đến 150 tỷ',
      source: 'Chon',
      note: 'Anh/chị đã chọn khoảng này, app tính bằng 120 tỷ',
    });
    expect(rowOf(ranged, 'cash')).toMatchObject({ value: '5 tỷ đến 10 tỷ', source: 'Chon' });
    expect(answerOf(ranged, 'revenue')).toBe('100 tỷ đến 150 tỷ');
    expect(answerOf(ranged, 'cash')).toBe('5 tỷ đến 10 tỷ');
  });

  it('asks the owner to look again when an end of the range changes a decision', () => {
    expect(rowOf(ranged, 'revenue')?.flag).toMatch(/^Nếu doanh thu năm nay thật ra là /);
    expect(
      rowOf(plan2.build(inputOf({ ...chosen, fromRange: undefined })), 'revenue')?.flag,
    ).toBeUndefined();
  });

  it('counts each chosen range among the figures still to firm up', () => {
    const typed = plan2.build(inputOf({ ...chosen, fromRange: undefined }));
    expect(ranged.company.plan.estimateCount).toBe(typed.company.plan.estimateCount + 2);
  });

  const statedAsRange = (owner: Plan2Owner): plan2.Plan2 => {
    const input = inputOf(owner);
    input.facts.revenue = { ...input.facts.revenue, value: 125, range: { low: 100, high: 150 } };
    return plan2.build(input);
  };

  it('keeps a range the intake stored on the fact', () => {
    const plan = statedAsRange({ target: 140 });
    expect(rowOf(plan, 'revenue')).toMatchObject({
      value: '100 tỷ đến 150 tỷ',
      source: 'Chon',
      note: 'Anh/chị đã chọn khoảng này, app tính bằng 125 tỷ',
    });
    expect(rowOf(plan, 'revenue')?.flag).toMatch(/^Nếu doanh thu năm nay thật ra là /);
  });

  it('takes a figure typed on the plan over the range stored on the fact', () => {
    expect(rowOf(statedAsRange({ revenue: 120, target: 140 }), 'revenue')?.source).toBe('Chu');
  });

  it.each<[string, Plan2Owner]>([
    ['typed afterwards', { ...chosen, fromRange: { revenue: null, cash: null } }],
    ['changed to a figure outside it', { ...chosen, revenue: 90, cash: 12 }],
  ])('treats a figure %s as exact', (_, owner) => {
    const plan = plan2.build(inputOf(owner));
    expect(rowOf(plan, 'revenue')?.source).toBe('Chu');
    expect(rowOf(plan, 'cash')).toBeUndefined();
  });
});

describe('plan2 readAnswer: target', () => {
  const market = PLAN.extra.targetBase?.market as number;

  it('raises this year by the percent the owner taps', () => {
    expect(question('target').chips).toEqual(['Theo thị trường', 'Tăng 15%', 'Tăng 20%']);
    expect(patchOf('target', 'Tăng 15%')).toEqual({ target: 138 });
    expect(patchOf('target', 'Tăng 20%')).toEqual({ target: 144 });
    expect(patchOf('target', 'tăng 10 phần trăm')).toEqual({ target: 132 });
  });

  it('takes the market pace as the target that leaves no gap', () => {
    const owner = patchOf('target', 'Theo thị trường') as Plan2Owner;
    expect(Math.abs((owner.target as number) - market)).toBeLessThan(0.002);
    expect(plan2.build(inputOf(owner)).company.plan.gap.title).toBe('Đà hiện tại đã đủ đích');
  });

  it('reads a typed figure and the figure a sample chip spells out', () => {
    expect(patchOf('target', '145 tỷ')).toEqual({ target: 145 });
    for (const sample of [plan2.SAMPLE_A, plan2.SAMPLE_B]) {
      const chips = sample.company.questions.find((q) => q.id === 'target')?.chips ?? [];
      expect(chips.length).toBeGreaterThan(0);
      for (const chip of chips) {
        const written = Number(/:\s*([\d,]+) tỷ/.exec(chip)?.[1].replace(',', '.'));
        expect(patchOf('target', chip, sample)).toEqual({ target: written });
      }
    }
  });

  it('records that the owner does not know yet', () => {
    expect(patchOf('target', 'Chưa biết')).toEqual({ target: null });
  });

  it.each(['145', 'gấp đôi', 'tăng mạnh', '0 đồng'])('asks again after "%s"', (text) =>
    expect(read('target', text)).toEqual(refusal),
  );
});

describe('plan2 readAnswer: debt', () => {
  it.each(['Không vay', 'không nợ', 'không'])('reads "%s" as no debt', (text) => {
    expect(patchOf('debt', text)).toEqual({ loan: { balance: 0, yearly: 0 } });
  });

  it.each<[string, number, number]>([
    ['Còn 5 tỷ mỗi năm trả 1 tỷ', 5, 1],
    ['Còn 5 tỷ, mỗi năm trả 1 tỷ', 5, 1],
    ['Vay 8 tỷ, mỗi năm trả 2 tỷ gốc', 8, 2],
    ['còn nợ 600 triệu, trả 20 triệu mỗi tháng', 0.6, 0.24],
  ])('reads "%s"', (text, balance, yearly) => {
    expect(patchOf('debt', text)).toEqual({ loan: { balance, yearly } });
  });

  it.each(['Có vay', 'còn 5 tỷ', 'mỗi năm trả 1 tỷ', 'còn 5 tỷ, lãi 1 tỷ mỗi năm', '5 tỷ 1 tỷ'])(
    'asks again after "%s"',
    (text) => expect(read('debt', text)).toEqual(refusal),
  );
});

describe('plan2 readAnswer: payout', () => {
  it.each(['Không rút', 'không chia', 'không'])('reads "%s" as nothing taken out', (text) => {
    expect(patchOf('payout', text)).toEqual({ payouts: [] });
  });

  it.each<[string, { month: number; amount: number }[]]>([
    ['2 tỷ tháng 6', [{ month: 6, amount: 2 }]],
    ['Tháng 3 chia 1 tỷ', [{ month: 3, amount: 1 }]],
    [
      'tháng 3 rút 500 triệu, tháng 12 chia 1 tỷ',
      [
        { month: 3, amount: 0.5 },
        { month: 12, amount: 1 },
      ],
    ],
  ])('reads "%s"', (text, payouts) => {
    expect(patchOf('payout', text)).toEqual({ payouts });
  });

  it.each([
    'Có rút',
    '2 tỷ',
    'tháng 6',
    'mỗi tháng 100 triệu',
    'cuối năm 1 tỷ',
    '2 tỷ tháng 13',
    'tháng 6 và tháng 12 mỗi lần 1 tỷ',
  ])('asks again after "%s"', (text) => expect(read('payout', text)).toEqual(refusal));
});

describe("plan2 readAnswer: a card's own question", () => {
  const cards = PLAN.company.plan.cards.map(
    (card) =>
      plan2.build(inputOf({ openCard: card.n })).company.plan.cards[card.n - 1].detail.ask?.[0],
  );

  it('reads every chip each card offers, and the plan stops asking', () => {
    PLAN.company.plan.cards.forEach((card, i) => {
      const ask = cards[i];
      expect(ask).toBeDefined();
      for (const chip of ask?.chips ?? []) {
        const patch = patchOf(ask?.id as string, chip) as Plan2Owner;
        expect(Object.keys(patch.cardAnswers ?? {})).toEqual([ask?.id]);
        const next = plan2.build(inputOf({ ...patch, openCard: card.n }));
        expect(next.company.plan.cards[card.n - 1].detail.ask).toBeUndefined();
      }
    });
  });

  it('keeps the number, or that the owner does not know', () => {
    expect(patchOf('card-waste', '2,5 đồng')).toEqual({ cardAnswers: { 'card-waste': 2.5 } });
    expect(patchOf('card-collect', 'chưa biết')).toEqual({
      cardAnswers: { 'card-collect': 'Chưa biết' },
    });
  });

  it.each(['10-15', 'nhiều', '3 tỷ'])('asks again after "%s"', (text) =>
    expect(read('card-waste', text)).toEqual(refusal),
  );

  it('does not answer a question it does not know', () => {
    expect(read('card-nothing', '5')).toEqual(refusal);
    expect(read('something', '5 tỷ')).toEqual(refusal);
  });
});
