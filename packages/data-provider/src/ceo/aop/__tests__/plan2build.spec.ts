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
