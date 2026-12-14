import type { Plan2, Plan2Input, Plan2Owner } from '../plan2';
import type { Dossier } from '../dossier';
import { makeEmptyFacts } from '../intake';
import { SECTORS } from '../sector';
import * as plan2 from '../plan2';

type Archetype = Plan2Input['profile']['archetype'];

interface Sample {
  name: string;
  archetype: Archetype;
  story: string;
  industry: string;
  channels: string;
  customers: string;
  revenue: number;
  grossMargin: number;
  fixedCost: number;
  cash: number;
  staff: number;
  target: number;
}

const SPICE: Sample = {
  name: 'Xưởng Gia Vị Thử',
  archetype: 'manufacturing_b2b',
  story: 'Xưởng làm gia vị đóng gói ở Cần Thơ, bán cho đại lý và siêu thị, đại lý trả sau',
  industry: 'thực phẩm, gia vị đóng gói',
  channels: 'đại lý, siêu thị, bán online',
  customers: 'đại lý, siêu thị, bếp ăn',
  revenue: 120,
  grossMargin: 30,
  fixedCost: 2.3,
  cash: 9,
  staff: 85,
  target: 145,
};

const BOOKS: Sample = {
  name: 'Kế Toán Thử',
  archetype: 'service_education',
  story: 'Công ty dịch vụ kế toán, thuế ở TP.HCM, khách trả trước gói theo quý',
  industry: 'dịch vụ kế toán thuế',
  channels: 'gói tháng, việc một lần',
  customers: 'doanh nghiệp nhỏ',
  revenue: 28,
  grossMargin: 59,
  fixedCost: 0.92,
  cash: 6,
  staff: 46,
  target: 34,
};

const EATERY: Sample = {
  name: 'Quán Ăn Thử',
  archetype: 'trade_retail',
  story: 'Chuỗi 3 quán ăn gia đình ở Đà Nẵng, khách trả ngay',
  industry: 'nhà hàng, quán ăn',
  channels: 'tại quán, giao hàng qua ứng dụng',
  customers: 'khách gia đình, dân văn phòng',
  revenue: 18,
  grossMargin: 62,
  fixedCost: 0.7,
  cash: 2.4,
  staff: 45,
  target: 22,
};

function inputOf(s: Sample, owner: Plan2Owner = {}): Plan2Input {
  const facts = makeEmptyFacts();
  const told = (key: keyof typeof facts, value: string | number) => {
    facts[key] = { ...facts[key], value, source: 'Anh/chị đã cho' };
  };
  told('name', s.name);
  told('revenue', s.revenue);
  told('grossMargin', s.grossMargin);
  told('fixedCost', s.fixedCost);
  told('staff', s.staff);
  return {
    profile: {
      archetype: s.archetype,
      sourceInput: s.story,
      story: s.story,
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: s.name,
      industry: s.industry,
      products: '',
      channels: s.channels,
      customers: s.customers,
      location: '',
      unitName: 'đơn',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts,
    owner: {
      cash: s.cash,
      target: s.target,
      loan: { balance: 0, yearly: 0 },
      payouts: [],
      ...owner,
    },
  };
}

const spice = plan2.build(inputOf(SPICE));
const books = plan2.build(inputOf(BOOKS));
const eatery = plan2.build(inputOf(EATERY));

const BUILT: [string, Plan2][] = [
  ['built spice factory', spice],
  ['built accounting service', books],
  ['built restaurant', eatery],
];
const ALL: [string, Plan2][] = [
  ['SAMPLE_A', plan2.SAMPLE_A],
  ['SAMPLE_B', plan2.SAMPLE_B],
  ...BUILT,
];

const PLACEHOLDER =
  /(?<!\p{L})X(?!\p{L})|TBD|\?\?|\[\s*\]|NaN|undefined|\bnull\b|Infinity|\$\{|chưa rõ/u;
const CARD_FIELDS = [
  'why',
  'weigh',
  'lead',
  'money',
  'measure',
  'milestones',
  'done',
  'stop',
  'dependency',
  'risk',
  'calc',
  'weekly',
] as const;

const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') {
    out.push(value);
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => strings(v, out));
  }
  return out;
};

const typed = (p: Plan2) => 1 + p.company.questions.filter((q) => !q.tapOnly).length;

describe.each(ALL)('plan2 rules: %s', (_, plan) => {
  it('asks the owner to type at most 6 answers, the sheet counting as one', () => {
    expect(typed(plan)).toBeLessThanOrEqual(6);
  });

  it('never asks for a number that the web already gave', () => {
    const fromWeb = plan.company.numbers.filter((n) => n.source === 'Web').map((n) => n.id);
    expect(plan.company.questions.filter((q) => fromWeb.includes(q.id))).toEqual([]);
  });

  it('gives every row that does not apply a reason', () => {
    for (const row of plan.company.notApplicable) {
      expect(row.reason.length).toBeGreaterThan(8);
    }
  });

  it('has 3 to 5 cards with all 12 fields filled', () => {
    const { cards } = plan.company.plan;
    expect(cards.length).toBeGreaterThanOrEqual(3);
    expect(cards.length).toBeLessThanOrEqual(5);
    for (const card of cards) {
      for (const field of CARD_FIELDS) {
        const values = strings(card.detail[field]);
        expect({ card: card.name, field, filled: values.length > 0 && values[0] !== '' }).toEqual({
          card: card.name,
          field,
          filled: true,
        });
      }
      expect(strings(card).filter((s) => PLACEHOLDER.test(s))).toEqual([]);
    }
  });
});

describe.each(BUILT)('plan2 build: %s', (_, plan) => {
  const { company } = plan;

  it('proposes a cash threshold of 1.5 months of spending and shows the sum', () => {
    const month = company.numbers.find((n) => n.id === 'fixedCost');
    const spend = parseFloat((month?.value ?? '').replace(',', '.'));
    expect(plan.extra.threshold).toBeCloseTo(spend * 1.5, 1);
    expect(company.threshold.why).toContain('1,5 ×');
    expect(company.plan.cash.threshold).toBe(plan.extra.threshold);
  });

  it('adds quarters to the year and channels to the total', () => {
    const num = (s: string) => parseFloat(s.replace(/\./g, '').replace(',', '.'));
    for (const row of [...company.plan.chan, company.plan.chanTot]) {
      const [, , q1, q2, q3, q4, year] = row;
      expect(Math.abs(num(q1) + num(q2) + num(q3) + num(q4) - num(year))).toBeLessThanOrEqual(0.21);
    }
    const rows = company.plan.chan.reduce((sum, row) => sum + num(row[6]), 0);
    expect(Math.abs(rows - num(company.plan.chanTot[6]))).toBeLessThanOrEqual(0.21);
  });

  it('puts card money in the budget and the cash walk', () => {
    const cardRows = company.plan.budget.filter((b) => b.item.startsWith('Thẻ'));
    expect(cardRows).toHaveLength(company.plan.cards.length);
    expect(company.plan.cash.free).toHaveLength(13);
  });

  it('carries the fixed cost the owner confirmed into the plan year', () => {
    const now = company.plan.pl.find((r) => r.name === 'Chi cố định')?.now;
    expect(company.plan.budget[0].recurring).toBe(now);
  });

  it('prints no empty movement in the cash walk or on a card', () => {
    const lines = [...company.plan.cashBridge, ...company.plan.cards.map((c) => c.detail.calc)];
    expect(lines.filter((l) => /[+−]0,0+ |(giảm|tăng) 0,0+ /.test(l))).toEqual([]);
  });

  it('says when each sum is paid and what stopping a card saves', () => {
    for (const { detail } of company.plan.cards) {
      expect(detail.money.filter((line) => !/tháng \d+/.test(line))).toEqual([]);
      expect(detail.stop).toMatch(/Dừng lúc đó còn giữ lại .* tỷ|không phải trả thêm/);
    }
  });

  it('compares the lowest cash of the year, not today, with the threshold', () => {
    const row = company.plan.thresholds[0];
    const low = company.plan.kpis.find((k) => k.label === 'Tiền thấp nhất trong năm');
    expect(row.current).toBe(low?.value);
  });

  it('asks a card its own question only when the owner opens it', () => {
    expect(company.plan.cards.every((c) => !c.detail.ask)).toBe(true);
  });

  it('passes its own checks once the owner has given cash and target', () => {
    expect(plan.checks.failures).toEqual([]);
    expect(plan.checks.draft).toBe(false);
  });

  it('uses no word the owner would have to look up', () => {
    const banned =
      /TOGAF|\b[A]DR\b|\bROI\b|\bKPI\b|\bOKR\b|\bSWOT\b|\u2014|\p{Extended_Pictographic}/u;
    expect(strings(plan).filter((s) => banned.test(s))).toEqual([]);
  });
});

describe('plan2 build: switches', () => {
  const names = (p: Plan2) => p.company.notApplicable.map((r) => r.name);

  it('infers the switches from the trade, not from a factory', () => {
    expect(spice.company.switchState).toMatchObject({
      stock: 'much',
      limit: 'machine',
      revenue: 'repeat',
    });
    expect(books.company.switchState).toMatchObject({
      stock: 'none',
      limit: 'people',
      revenue: 'recurring',
    });
    expect(eatery.company.switchState).toMatchObject({ stock: 'some', limit: 'space' });
    expect(eatery.company.switchState.payment).toEqual(['now']);
  });

  it('grows the online channel, not whichever channel is listed second', () => {
    const names = spice.company.plan.cards.map((c) => c.name);
    expect(names).toContain('Đẩy mạnh bán online');
  });

  it('marks the stock row as not applicable once the company holds no stock', () => {
    const changed = plan2.build(inputOf(EATERY, { switches: { stock: 'none' } }));
    expect(names(eatery)).not.toContain('Hàng trong kho');
    expect(names(changed)).toContain('Hàng trong kho');
    expect(changed.company.numbers.map((n) => n.id)).not.toContain('inventoryDays');
  });

  it('shows the receivable rows only when customers pay later', () => {
    const later = plan2.build(inputOf(EATERY, { switches: { payment: ['later'] } }));
    expect(names(eatery)).toContain('Tiền khách còn nợ');
    expect(names(later)).not.toContain('Tiền khách còn nợ');
    expect(later.company.numbers.map((n) => n.id)).toContain('receivableDays');
    expect(eatery.company.numbers.map((n) => n.id)).not.toContain('receivableDays');
  });

  it('shares no card or keep-work sentence between two industries', () => {
    const sentences = (p: Plan2) =>
      strings([p.company.plan.cards.map((c) => c.detail), p.company.plan.keep]).filter(
        (s) => s.split(' ').length >= 6,
      );
    const factory = new Set(sentences(spice));
    expect(sentences(eatery).filter((s) => factory.has(s))).toEqual([]);
    expect(sentences(books).filter((s) => factory.has(s))).toEqual([]);
  });
});

describe('plan2 build: a company known only from what the owner typed', () => {
  it('tags nothing as web when no address was given, even with "TP.HCM" in the story', () => {
    const tags = [...books.company.numbers, ...books.company.switches].map((n) => n.source);
    expect(tags).not.toContain('Web');
  });

  it('has no largest customer when diners pay at the table', () => {
    expect(eatery.company.numbers.map((n) => n.id)).not.toContain('topCustomer');
    expect(eatery.company.notApplicable.map((r) => r.name)).toContain('Khách lớn nhất');
  });
});

describe('plan2 build: estimates that go back to the owner', () => {
  const input = inputOf(EATERY);
  input.facts.fixedCost.value = null;
  const flagOf = (p: Plan2) => p.company.numbers.find((n) => n.id === 'fixedCost')?.flag;

  it('leaves an estimate alone when its range changes no decision', () => {
    expect(flagOf(plan2.build(input))).toBeUndefined();
  });

  it('flags an estimate whose range moves the cash across the threshold', () => {
    const before = plan2.build(input);
    const lowest = Math.min(...before.company.plan.cash.free.slice(1));
    const plan = plan2.build({ ...input, owner: { ...input.owner, threshold: lowest - 0.01 } });
    expect(flagOf(plan)).toContain('ngưỡng');
  });
});

describe('plan2 confirmRows: what the owner should confirm', () => {
  const idsOf = (p: Plan2) => plan2.confirmRows(p).map((r) => r.id);
  const revenueOf = (p: Plan2) => p.company.numbers.find((n) => n.id === 'revenue');
  const ranged = (low: number, high: number) =>
    plan2.build(
      inputOf(EATERY, { revenue: EATERY.revenue, fromRange: { revenue: { low, high } } }),
    );

  it('lists every estimate row with its id, label and current text', () => {
    const plan = plan2.build(inputOf(SPICE));
    const guessed = plan.company.numbers.filter((n) => n.source === 'Uoc');

    expect(guessed.length).toBeGreaterThan(0);
    expect(plan2.confirmRows(plan).map(({ id, label, text }) => ({ id, label, text }))).toEqual(
      guessed.map((n) => ({ id: n.id, label: n.name, text: n.value })),
    );
  });

  it('adds a chosen range whose ends could change a decision', () => {
    const plan = ranged(10, 30);

    expect(revenueOf(plan)?.source).toBe('Chon');
    expect(plan2.confirmRows(plan).find((r) => r.id === 'revenue')).toEqual({
      id: 'revenue',
      label: 'Doanh thu năm nay',
      text: revenueOf(plan)?.value,
      questionId: 'revenue',
    });
  });

  it('leaves out a chosen range too narrow to change anything', () => {
    const plan = ranged(17.999, 18.001);

    expect(revenueOf(plan)?.source).toBe('Chon');
    expect(idsOf(plan)).not.toContain('revenue');
  });

  it('drops the range row once its question is answered with an exact figure', () => {
    const plan = ranged(10, 30);
    const read = plan2.readAnswer('revenue', '18 tỷ', plan);
    const owner = inputOf(EATERY, {
      revenue: EATERY.revenue,
      fromRange: { revenue: { low: 10, high: 30 } },
    }).owner;

    expect(idsOf(plan2.build(inputOf(EATERY, { ...owner, ...read.patch })))).not.toContain(
      'revenue',
    );
  });

  it.each([
    ['churn', BOOKS, '20%'],
    ['waste', EATERY, '3 đồng'],
    ['receivableDays', SPICE, '45 ngày'],
  ])('gives the estimate row %s an id that readAnswer takes', (id, sample, answer) => {
    const plan = plan2.build(inputOf(sample));
    const row = plan2.confirmRows(plan).find((r) => r.id === id);
    const read = plan2.readAnswer(row?.questionId ?? '', answer, plan);

    expect(read.patch).not.toBeNull();
    expect(idsOf(plan2.build(inputOf(sample, { ...read.patch })))).not.toContain(id);
  });

  it('gives no question id to a row the owner can only edit on the sheet', () => {
    const input = inputOf(EATERY);
    input.facts.fixedCost.value = null;
    const row = plan2.confirmRows(plan2.build(input)).find((r) => r.id === 'fixedCost');

    expect(row?.questionId).toBeNull();
  });
});

describe.each(Object.values(SECTORS))('plan2 build with nothing told: $id', (sector) => {
  const facts = makeEmptyFacts();
  const plan = plan2.build({
    profile: {
      ...inputOf(EATERY).profile,
      archetype: sector.archetype,
      sourceInput: sector.industry,
      story: sector.industry,
      industry: sector.industry,
      channels: '',
      customers: '',
    },
    facts,
  });

  it('still gives 3 to 5 full cards and no placeholder anywhere', () => {
    expect(plan.company.plan.cards.length).toBeGreaterThanOrEqual(3);
    expect(plan.company.plan.cards.length).toBeLessThanOrEqual(5);
    expect(typed(plan)).toBeLessThanOrEqual(6);
    expect(strings(plan).filter((s) => PLACEHOLDER.test(s))).toEqual([]);
  });

  it('is a draft that says the cash and target are missing', () => {
    expect(plan.checks.draft).toBe(true);
    expect(plan.company.plan.cash.free).toEqual([]);
  });
});

describe('plan2 build: what the owner has not said', () => {
  it('marks the cash missing and keeps the plan a draft', () => {
    const plan = plan2.build(inputOf(EATERY, { cash: null }));
    expect(plan.company.questions.find((q) => q.id === 'cash')?.answer).toBeNull();
    expect(plan.checks.draft).toBe(true);
    expect(plan.checks.failures.map((f) => f.message).join(' ')).toContain('tiền trong tài khoản');
  });

  it('keeps the plan a draft without a target', () => {
    const plan = plan2.build(inputOf(EATERY, { target: null }));
    expect(plan.checks.draft).toBe(true);
    expect(plan.checks.failures.map((f) => f.message).join(' ')).toContain('đích');
  });

  it('asks a card question when the owner opens that card', () => {
    const plan = plan2.build(inputOf(EATERY, { openCard: 1 }));
    expect(plan.company.plan.cards[0].detail.ask?.length).toBeGreaterThan(0);
    expect(plan.company.plan.cards[1].detail.ask).toBeUndefined();
  });

  it('uses the names the owner gave for the card leads', () => {
    const plan = plan2.build(inputOf(EATERY, { leads: { 1: 'Chị Hạnh' } }));
    expect(plan.company.plan.cards[0].lead).toBe('Chị Hạnh');
  });

  it('takes a payout out of the cash in its month', () => {
    const paid = plan2.build(inputOf(EATERY, { payouts: [{ month: 6, amount: 1 }] }));
    const before = eatery.company.plan.cash.free;
    const after = paid.company.plan.cash.free;
    expect(after[5]).toBeCloseTo(before[5], 1);
    expect(after[6]).toBeCloseTo(before[6] - 1, 1);
  });

  it('writes a plan to stand on when a scenario falls below the threshold', () => {
    const plan = plan2.build(inputOf(EATERY, { payouts: [{ month: 3, amount: 3 }] }));
    expect(plan.company.plan.plays.length).toBeGreaterThan(0);
    expect(plan.company.plan.chat['sheet-7']?.[0].text).toContain('ngưỡng');
  });
});

describe('plan2 build: the target and how each answer came', () => {
  const howOf = (plan: Plan2, id: string) => plan.company.questions.find((q) => q.id === id)?.how;

  it('leaves the bridge without a target while the owner has set none', () => {
    const plan = plan2.build(inputOf(EATERY, { target: null }));
    expect(plan.company.plan.fall.target).toBeNull();
    expect(eatery.company.plan.fall.target).toBe(22);
  });

  it('marks typed figures "type", tapped choices "tap" and unanswered ones nothing', () => {
    const plan = plan2.build(inputOf(EATERY, { cash: null, target: null }));
    expect(howOf(plan, 'revenue')).toBe('type');
    expect(howOf(plan, 'cash')).toBeUndefined();
    expect(howOf(plan, 'debt')).toBe('tap');
    expect(howOf(plan, 'target')).toBeUndefined();
    expect(howOf(plan, 'payout')).toBe('tap');
    expect(plan.company.threshold.how).toBeUndefined();
    expect(howOf(eatery, 'cash')).toBe('type');
    expect(howOf(eatery, 'target')).toBe('type');
  });

  it('calls a target that equals a chip a tap', () => {
    const base = eatery.extra.targetBase;
    if (!base) {
      throw new Error('the sample has a target base');
    }
    const [atMarket] = plan2.targetChipValues(base);
    expect(howOf(plan2.build(inputOf(EATERY, { target: atMarket })), 'target')).toBe('tap');
  });
});

describe('plan2 build: web research', () => {
  const dossier: Dossier = {
    id: 'd1',
    host: 'quananthu.vn',
    companyName: EATERY.name,
    industry: { label: EATERY.industry, archetype: 'trade_retail' },
    createdAt: '2026-12-01T00:00:00.000Z',
    openQuestions: [],
    failures: [],
    items: [
      {
        elementId: 'C6',
        status: 'sourced',
        summary: 'Doanh thu năm 2026 của quán',
        figures: [{ label: 'Doanh thu thuần', value: 21, unit: 'tỷ đồng', period: '2026' }],
        sources: [{ title: 'Trang Giới thiệu', url: 'https://quananthu.vn/gioi-thieu' }],
      },
      {
        elementId: 'C3',
        status: 'sourced',
        summary: 'Quán có 52 người',
        figures: [{ label: 'Tổng số nhân sự', value: 52, unit: 'người', period: '2026' }],
        sources: [{ title: 'Trang Tuyển dụng', url: 'https://quananthu.vn/tuyen-dung' }],
      },
    ],
  };
  const input = inputOf(EATERY);
  input.facts.revenue.value = null;
  input.facts.staff.value = null;
  const plan = plan2.build({ ...input, dossier });
  const number = (id: string) => plan.company.numbers.find((n) => n.id === id);

  it('takes web numbers with their page and does not ask for them', () => {
    expect(number('staff')).toMatchObject({ source: 'Web', value: '52', note: 'Trang Tuyển dụng' });
    expect(number('revenue')).toMatchObject({ source: 'Web' });
    expect(plan.company.questions.map((q) => q.id)).not.toContain('revenue');
    expect(plan.company.research.found.map((f) => f.page)).toContain('Trang Tuyển dụng');
  });
});

describe("plan2 build: the owner's answer to a card's own question", () => {
  const SAMPLES: [string, Sample][] = [
    ['spice factory', SPICE],
    ['accounting service', BOOKS],
    ['restaurant', EATERY],
  ];

  const cardsOf = (p: Plan2) => p.company.plan.cards;
  /** The question each card of one company asks when the owner opens it. */
  const asksOf = (s: Sample, owner: Plan2Owner = {}) =>
    cardsOf(plan2.build(inputOf(s, owner))).map((card) => {
      const opened = plan2.build(inputOf(s, { ...owner, openCard: card.n }));
      return { n: card.n, name: card.name, ask: cardsOf(opened)[card.n - 1].detail.ask?.[0] };
    });
  const findAsk = (id: string) => {
    for (const [, sample] of SAMPLES) {
      const hit = asksOf(sample).find((a) => a.ask?.id === id);
      if (hit) {
        return { sample, ...hit };
      }
    }
    throw new Error(`no sample company has a card asking ${id}`);
  };
  const answered = (id: string, value: number | string) => {
    const { sample, name } = findAsk(id);
    const before = plan2.build(inputOf(sample));
    const after = plan2.build(inputOf(sample, { cardAnswers: { [id]: value } }));
    const cardIn = (p: Plan2) => cardsOf(p).find((c) => c.name === name);
    const opened = () => {
      const n = cardIn(after)?.n;
      const plan = plan2.build(inputOf(sample, { cardAnswers: { [id]: value }, openCard: n }));
      return cardIn(plan)?.detail.ask?.[0];
    };
    return { sample, name, before, after, card: cardIn(before), moved: cardIn(after), opened };
  };
  const rowOf = (p: Plan2, id: string) => p.company.numbers.find((n) => n.id === id);

  it.each(SAMPLES)('gives every card of the %s a question a tap can answer', (_, sample) => {
    for (const { n, ask } of asksOf(sample)) {
      expect(ask?.id).toMatch(/^card-[a-z]+$/);
      const chips = ask?.chips ?? [];
      expect(chips[chips.length - 1]).toBe('Chưa biết');
      expect(chips.length).toBeGreaterThan(2);
      for (const chip of chips) {
        const owner = { cardAnswers: { [ask?.id as string]: chip }, openCard: n };
        const plan = plan2.build(inputOf(sample, owner));
        expect(cardsOf(plan)[n - 1].detail.ask).toBeUndefined();
      }
    }
  });

  it('moves the sheet row, the card and the cash when the answer is a sheet estimate', () => {
    const { before, after, card, moved, opened } = answered('card-retain', 4);
    expect(rowOf(before, 'churn')?.source).toBe('Uoc');
    expect(rowOf(after, 'churn')).toMatchObject({ source: 'Chu', value: '4%' });
    expect(moved?.detail.why).toContain('4%');
    expect(moved?.goal).not.toBe(card?.goal);
    expect(moved?.money).not.toBe(card?.money);
    expect(after.company.plan.cash).not.toEqual(before.company.plan.cash);
    expect(opened()).toBeUndefined();
  });

  it("does not take the answer about who leaves for the new person's salary", () => {
    const { card, moved } = answered('card-retain', 4);
    const salary = (c: typeof card) => c?.detail.money.find((line) => line.startsWith('Lương'));
    expect(salary(moved)).toBe(salary(card));
  });

  it.each<[string, Sample, Plan2Owner]>([
    ['card-outlets', SPICE, { switches: { revenue: 'repeat' } }],
    ['card-pipeline', SPICE, { switches: { revenue: 'contract' } }],
  ])('pays the new person what the owner said (%s)', (id, sample, owner) => {
    const before = plan2.build(inputOf(sample, owner));
    const after = plan2.build(inputOf(sample, { ...owner, cardAnswers: { [id]: '30 triệu' } }));
    const asking = asksOf(sample, owner).find((a) => a.ask?.id === id);
    const salary = (p: Plan2) =>
      cardsOf(p)
        .find((c) => c.name === asking?.name)
        ?.detail.money.find((line) => line.startsWith('Lương'));
    expect(salary(after)).toContain('0,33 tỷ');
    expect(salary(before)).not.toContain('0,33 tỷ');
    expect(after.company.plan.cash).not.toEqual(before.company.plan.cash);
  });

  it('moves a card and the cash for an estimate the sheet of that company does not list', () => {
    const { before, after, card, moved, opened } = answered('card-waste', 12);
    expect(moved?.goal).not.toBe(card?.goal);
    expect(moved?.money).not.toBe(card?.money);
    expect(after.company.plan.cash).not.toEqual(before.company.plan.cash);
    expect(opened()).toBeUndefined();
  });

  it('moves the collection card and the cash by the days the owner gave', () => {
    const { after, moved } = answered('card-collect', '60 ngày');
    expect(rowOf(after, 'receivableDays')?.source).toBe('Chu');
    expect(moved?.detail.why).toContain('60 ngày');
    expect(moved?.detail.done).toContain('45 ngày');
  });

  it("moves only that card's money, the budget and the cash for a figure of the card's own", () => {
    const { before, after, name, card, moved, opened } = answered('card-channel', '25 đồng');
    expect(moved?.money).not.toBe(card?.money);
    expect(moved?.detail.calc).not.toBe(card?.detail.calc);
    expect(after.company.plan.cash).not.toEqual(before.company.plan.cash);
    const budgetOf = (p: Plan2) => p.company.plan.budget.map((b) => b.recurring).join();
    expect(budgetOf(after)).not.toBe(budgetOf(before));
    const others = (p: Plan2) =>
      cardsOf(p)
        .filter((c) => c.name !== name)
        .map((c) => [c.name, c.money, c.goal]);
    expect(others(after)).toEqual(others(before));
    expect(opened()).toBeUndefined();
  });

  it('keeps the estimate and stops asking when the owner does not know', () => {
    const { before, after, opened } = answered('card-waste', 'Chưa biết');
    expect(after.company.numbers).toEqual(before.company.numbers);
    expect(cardsOf(after)).toEqual(cardsOf(before));
    expect(opened()).toBeUndefined();
  });

  it.each(['-5', 'khoảng 10 đến 15', 'một ít', '2 tỷ', '1.500'])(
    'guesses no number from "%s" and keeps asking',
    (text) => {
      const { before, after, opened } = answered('card-waste', text);
      expect(after.company.numbers).toEqual(before.company.numbers);
      expect(cardsOf(after)).toEqual(cardsOf(before));
      expect(opened()?.answer).toBe(text);
    },
  );

  it('drops the card when the owner says there is nothing to fix', () => {
    const { after, moved } = answered('card-waste', 0);
    expect(moved).toBeUndefined();
    expect(cardsOf(after).length).toBeGreaterThanOrEqual(3);
  });

  it('lets a number the owner already corrected on the sheet win over the card answer', () => {
    const { sample, name } = findAsk('card-retain');
    const owner = { numbers: { churn: 9 }, cardAnswers: { 'card-retain': 20 } };
    const plan = plan2.build(inputOf(sample, owner));
    expect(rowOf(plan, 'churn')?.value).toBe('9%');
    const n = cardsOf(plan).find((c) => c.name === name)?.n;
    const opened = plan2.build(inputOf(sample, { ...owner, openCard: n }));
    expect(cardsOf(opened)[(n as number) - 1].detail.ask).toBeUndefined();
  });
});

/** The facts PNJ's session held on 12/12/2026: research figures beside industry guesses sized for a 25 tỷ company. */
function pnjInput(): Plan2Input {
  const facts = makeEmptyFacts('Công nợ khách chưa thu', 'sản phẩm');
  const put = (key: keyof typeof facts, value: string | number, source: string) => {
    facts[key] = { ...facts[key], value, source };
  };
  const research = (cite: string) => `Hồ sơ nghiên cứu, mục ${cite}`;
  const guess = 'Ước theo ngành';
  put('name', 'Công ty Cổ phần Vàng Bạc Đá Quý Phú Nhuận (PNJ)', 'Từ website công khai');
  put('revenue', 35410.6, research('C6'));
  put('grossMargin', 21.7, research('C6'));
  put('fixedCost', 0.221, guess);
  put('cash', 1325, research('E1'));
  put('wc', 3.7, guess);
  put('staff', 8164, research('C3'));
  put('volume', 18.4, guess);
  return {
    profile: {
      archetype: 'manufacturing_b2b',
      sourceInput: 'pnj.com.vn',
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: 'Công ty Cổ phần Vàng Bạc Đá Quý Phú Nhuận (PNJ)',
      industry: 'Chế tác và bán lẻ trang sức vàng bạc đá quý',
      products: 'Trang sức vàng, bạc và đá quý; vàng miếng',
      channels: 'Chuỗi cửa hàng bán lẻ, bán sỉ và bán trực tuyến',
      customers: 'Người mua trang sức và vàng tích trữ',
      location: 'TP. Hồ Chí Minh',
      unitName: 'sản phẩm',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts,
  };
}

describe('plan2 build: industry guesses that do not fit the company', () => {
  const walkOf = (input: Plan2Input) => plan2.build(input).company.plan.cash.free;
  const without = (input: Plan2Input, key: 'wc' | 'volume'): Plan2Input => ({
    ...input,
    facts: { ...input.facts, [key]: { ...input.facts[key], value: null, source: '' } },
  });
  const guessed = (s: Sample, key: 'wc' | 'volume' | 'fixedCost', value: number): Plan2Input => {
    const input = inputOf(s);
    input.facts[key] = { ...input.facts[key], value, source: 'Ước theo ngành' };
    return input;
  };

  it("keeps PNJ's cash walk free of the month swings and the negative floor", () => {
    const walk = walkOf(pnjInput());
    const steps = walk.slice(1).map((v, i) => Math.abs(v - walk[i]));
    expect(Math.min(...walk)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(1325);
  });

  it('does not use a fixed-cost guess that cannot pay the salaries of 8.164 people', () => {
    const plan = plan2.build(pnjInput());
    const row = plan.company.numbers.find((n) => n.id === 'fixedCost');
    expect(row?.source).toBe('Uoc');
    const shown = parseFloat((row?.value ?? '0').replace(/\./g, '').replace(',', '.'));
    expect(shown).toBeGreaterThan(8164 * 0.006);
  });

  it('keeps a fixed-cost guess that does cover the salaries', () => {
    const plan = plan2.build(guessed(SPICE, 'fixedCost', 2.3));
    const row = plan.company.numbers.find((n) => n.id === 'fixedCost');
    expect(row).toMatchObject({ source: 'Uoc', value: expect.stringContaining('2,3') });
  });

  it.each(['wc', 'volume'] as const)('walks the same cash with or without a guessed %s', (key) => {
    const input = guessed(SPICE, key, 0.5);
    expect(walkOf(input)).toEqual(walkOf(without(input, key)));
  });

  it('still opens the walk with the receivables the owner told', () => {
    const input = inputOf(SPICE);
    input.facts.wc = { ...input.facts.wc, value: 0.5, source: 'Anh/chị đã cho' };
    expect(walkOf(input)).not.toEqual(walkOf(without(input, 'wc')));
  });
});

describe('plan2 build: the customer word in sentences', () => {
  it('does not write "mua mua" when the sector calls customers "khách mua"', () => {
    const shop = plan2.build(
      inputOf({
        ...EATERY,
        name: 'Cửa Hàng Thử',
        story: 'Hai cửa hàng bán lẻ đồ gia dụng ở Biên Hòa, khách trả ngay',
        industry: 'bán lẻ đồ gia dụng',
        channels: 'tại cửa hàng, bán online',
        customers: 'khách mua lẻ',
      }),
    );
    const text = strings(shop);
    expect(text.some((t) => /khách mua/.test(t))).toBe(true);
    expect(text.filter((t) => /mua mua/i.test(t))).toEqual([]);
  });

  it('splits a combined retail channel string so card 2 never compares a channel with itself', () => {
    const retail = plan2.build(
      inputOf({
        ...EATERY,
        name: 'Bán Lẻ Thử',
        story: 'Chuỗi cửa hàng bán lẻ đồ gia dụng và bán trực tuyến',
        industry: 'bán lẻ đồ gia dụng',
        channels: 'bán trực tiếp tại cửa hàng và bán trực tuyến',
        customers: 'khách mua lẻ',
      }),
    );
    const channelCard = retail.company.plan.cards.find((c) => /trực tuyến/i.test(c.name));
    expect(channelCard).toBeDefined();
    expect(channelCard?.detail.why).not.toMatch(/Đường bán bán/i);
    expect(channelCard?.detail.why).toContain('bán trực tuyến');
    expect(channelCard?.detail.why).toContain('so với bán trực tiếp tại cửa hàng');
    expect(channelCard?.detail.why).not.toMatch(/so với .*bán trực tuyến/i);
  });

  it('reads explicit customer payment days from the story and tags them as owner-provided', () => {
    const garment = plan2.build(
      inputOf({
        ...SPICE,
        name: 'Xưởng May Thử',
        story: 'Xưởng may mặc gia công 45 người, khách đại lý trả sau 45 ngày.',
        industry: 'may mặc',
        channels: 'đại lý, nhãn hàng',
        customers: 'đại lý và nhãn hàng',
      }),
    );
    const row = garment.company.numbers.find((n) => n.id === 'receivableDays');
    expect(row).toMatchObject({
      value: '45 ngày',
      source: 'Chu',
      note: 'Từ lời anh/chị kể',
    });
  });

  it('marks built capacity charts with "%" unit so quarterly real companies do not show tonnes', () => {
    expect(spice.company.plan.cap.unit).toBe('%');
    expect(eatery.company.plan.cap.unit).toBe('%');
    expect(plan2.SAMPLE_A.company.plan.cap.unit).toBe(' t');
    expect(plan2.SAMPLE_B.company.plan.cap.unit).toBe('%');
  });
});

describe('plan2 build: all 17 sectors and extreme numeric inputs', () => {
  const SECTOR_STORIES: Array<[string, Archetype, string]> = [
    [
      'manufacturing',
      'manufacturing_b2b',
      'Nhà máy sản xuất bao bì carton ở Bình Dương, bán cho đại lý và nhà máy, khách trả sau 45 ngày',
    ],
    [
      'garment',
      'manufacturing_b2b',
      'Xưởng may mặc gia công 45 người ở Bình Dương, khách đại lý trả sau 45 ngày',
    ],
    [
      'mechanical',
      'manufacturing_b2b',
      'Xưởng cơ khí chính xác gia công khuôn mẫu ở Đồng Nai, làm theo đơn đặt hàng',
    ],
    [
      'food_processing',
      'manufacturing_b2b',
      'Xưởng chế biến thực phẩm đóng gói ở Cần Thơ, bán đại lý và siêu thị, khách trả chậm 30 ngày',
    ],
    [
      'agri_trade',
      'trade_retail',
      'Công ty thu mua và xuất khẩu nông sản cà phê ở Đắk Lắk, giao sỉ cho đối tác',
    ],
    [
      'trade',
      'trade_retail',
      'Công ty thương mại phân phối vật tư xây dựng ở Hà Nội, bán cho đại lý và công trình',
    ],
    [
      'distribution',
      'trade_retail',
      'Nhà phân phối hàng tiêu dùng FMCG ở TP.HCM, bán qua 80 đại lý và tạp hóa',
    ],
    [
      'retail',
      'trade_retail',
      'Chuỗi cửa hàng bán lẻ đồ gia dụng và bán trực tuyến ở TP.HCM, khách mua lẻ trả ngay',
    ],
    [
      'restaurant',
      'trade_retail',
      'Chuỗi 3 nhà hàng ăn uống gia đình ở Đà Nẵng, khách ăn tại chỗ trả ngay và đặt qua ứng dụng',
    ],
    [
      'education',
      'service_education',
      'Trung tâm tiếng Anh 2 cơ sở ở Hà Nội, học viên đóng học phí theo khóa trước 3 tháng',
    ],
    [
      'clinic',
      'service_education',
      'Phòng khám nha khoa tư nhân ở TP.HCM, khách đặt lịch và trả ngay từng lần khám',
    ],
    [
      'spa',
      'service_education',
      'Chuỗi 2 spa chăm sóc da ở TP.HCM, khách mua gói liệu trình trả trước và trả lẻ',
    ],
    [
      'service',
      'project_agency',
      'Công ty dịch vụ kế toán thuế doanh nghiệp ở TP.HCM, thu phí đều hàng tháng và dịch vụ quyết toán',
    ],
    [
      'construction',
      'project_agency',
      'Công ty xây dựng nội thất công trình ở Hà Nội, thu tiền theo đợt nghiệm thu',
    ],
    [
      'transport',
      'manufacturing_b2b',
      'Công ty vận tải hàng hóa đường bộ 20 xe tải ở Hải Phòng, khách doanh nghiệp trả sau 30 ngày',
    ],
    [
      'agency',
      'project_agency',
      'Công ty dịch vụ quảng cáo truyền thông digital ở TP.HCM, thu theo hợp đồng chiến dịch và tháng',
    ],
    [
      'saas',
      'saas',
      'Công ty phần mềm quản lý bán hàng SaaS ở Hà Nội, khách hàng doanh nghiệp trả phí thuê bao hàng tháng',
    ],
  ];

  const FAULT =
    /\b(TOGAF|ADM|ABB|SBB|ARB|ADR|CAPEX|OPEX|TCO|ROI|SLA|POC|SBSC|APQC|COSO|SOX|ERM|KRI|KCI|RAROC|RCSA|TOWS|SWOT|TAM|SAM|SOM|OKR|KPI)\b|NaN|Infinity|undefined|\bnull\b|!|\.,|mua mua|Đường bán bán/i;

  it('builds cleanly across all 17 sectors without NaN, copy faults, or tonne unit leaks', () => {
    for (const [sector, archetype, story] of SECTOR_STORIES) {
      const built = plan2.build(
        inputOf(
          {
            ...SPICE,
            name: `Công ty ${sector}`,
            archetype,
            story,
            industry: sector,
            revenue: 25,
            staff: 30,
            grossMargin: 32,
            fixedCost: 0.45,
            cash: 3,
            target: 30,
          },
          { target: 30 },
        ),
      );
      expect(built.company.plan.cap.unit).toBe('%');
      const all = strings(built);
      const bad = all.filter((t) => FAULT.test(t));
      expect({ sector, bad }).toEqual({ sector, bad: [] });
    }
  });

  it('survives extreme numeric boundary inputs without NaN, Infinity, or crashes', () => {
    const extremes: Array<{
      name: string;
      revenue?: number;
      staff?: number;
      grossMargin?: number;
      fixedCost?: number;
      cash?: number;
      owner?: Plan2Owner;
    }> = [
      { name: 'rev-0', revenue: 0, staff: 5, grossMargin: 30, fixedCost: 0.1, cash: 0.5 },
      { name: 'rev-tiny', revenue: 0.01, staff: 1, grossMargin: 40, fixedCost: 0.001, cash: 0.01 },
      { name: 'gm-0', revenue: 10, staff: 10, grossMargin: 0, fixedCost: 0.1, cash: 1 },
      { name: 'gm-99', revenue: 10, staff: 10, grossMargin: 99, fixedCost: 0.1, cash: 1 },
      { name: 'fixed-0', revenue: 10, staff: 0, grossMargin: 30, fixedCost: 0, cash: 0 },
      {
        name: 'payout-over-cash',
        revenue: 15,
        staff: 10,
        grossMargin: 25,
        fixedCost: 0.2,
        cash: 0.5,
        owner: { payout: 5, target: 30 },
      },
      {
        name: 'loan-over-rev',
        revenue: 5,
        staff: 8,
        grossMargin: 25,
        fixedCost: 0.1,
        cash: 0.5,
        owner: { loan: 20 },
      },
      { name: 'all-empty' },
    ];

    for (const ex of extremes) {
      const facts = makeEmptyFacts();
      const set = (key: keyof typeof facts, value: string | number | undefined) => {
        if (value !== undefined) {
          facts[key] = { ...facts[key], value, source: 'Anh/chị đã cho' };
        }
      };
      set('name', `Biên ${ex.name}`);
      set('revenue', ex.revenue);
      set('staff', ex.staff);
      set('grossMargin', ex.grossMargin);
      set('fixedCost', ex.fixedCost);
      set('cash', ex.cash);

      const built = plan2.build({
        profile: {
          archetype: 'manufacturing_b2b',
          sourceInput: 'Xưởng gia công cơ khí nhỏ',
          story: 'Xưởng gia công cơ khí nhỏ',
          isSimulatedWebsite: false,
          unreachableUrl: false,
          name: `Biên ${ex.name}`,
          industry: 'cơ khí',
          products: '',
          channels: '',
          customers: '',
          wcLabel: 'Công nợ khách chưa thu',
          unitName: 'đơn hàng',
        },
        facts,
        owner: ex.owner ?? {},
      });
      const bad = strings(built).filter((t) => FAULT.test(t));
      expect({ case: ex.name, bad }).toEqual({ case: ex.name, bad: [] });
    }
  });
});
