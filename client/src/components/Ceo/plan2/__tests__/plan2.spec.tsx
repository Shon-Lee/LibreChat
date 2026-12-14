import { useState } from 'react';
import { aop } from 'librechat-data-provider';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Plan2Host, Plan2Ui } from '../index';
import { Plan2Screens, SAMPLES, finishedUi, initialUi, realUi, sampleOfSite } from '../index';
import { cashLow, hasCash, thRows } from '../model';
import { CapRows, CashChart, Waterfall, niceStep } from '../charts';
import { QuestionView } from '../Question';
import { DOCS } from '../labels';

type Plan2 = aop.plan2.Plan2;

const BANNED =
  /\b(TOGAF|ADM|ABB|SBB|ARB|ADR|CAPEX|OPEX|TCO|ROI|SLA|POC|SBSC|APQC|COSO|SOX|ERM|KRI|KCI|RAROC|RCSA|TOWS|SWOT|TAM|SAM|SOM|OKR|KPI)\b/;

function Harness({ plan, start, host = {} }: { plan: Plan2; start: Plan2Ui; host?: Plan2Host }) {
  const [ui, setUi] = useState(start);
  return <Plan2Screens plan={plan} ui={ui} onUi={(update) => setUi(update)} host={host} />;
}

/** A company the owner described but whose bank balance and target are not given yet. */
function builtWithoutCash(more: aop.plan2.Plan2Owner = {}): Plan2 {
  const facts = aop.makeEmptyFacts();
  const told = (key: aop.FactKey, value: string | number) => {
    facts[key] = { ...facts[key], value, source: 'Anh/chị đã cho' };
  };
  told('name', 'Quán Ăn Thử');
  told('revenue', 18);
  told('grossMargin', 62);
  told('fixedCost', 0.7);
  told('staff', 45);
  const story = 'Chuỗi 3 quán ăn gia đình ở Đà Nẵng, khách trả ngay';
  return aop.plan2.build({
    profile: {
      archetype: 'trade_retail',
      sourceInput: story,
      story,
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: 'Quán Ăn Thử',
      industry: 'nhà hàng, quán ăn',
      products: '',
      channels: 'tại quán, giao hàng qua ứng dụng',
      customers: 'khách gia đình, dân văn phòng',
      location: '',
      unitName: 'đơn',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts,
    owner: { cash: null, target: null, loan: { balance: 0, yearly: 0 }, payouts: [], ...more },
  });
}

/** Text, aria-labels and titles: every place the banned words must not reach. */
function visibleWords(root: HTMLElement): string {
  const attrs = Array.from(root.querySelectorAll('[aria-label],[title],[placeholder]')).map((el) =>
    [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('placeholder')]
      .filter(Boolean)
      .join(' '),
  );
  return `${root.textContent ?? ''} ${attrs.join(' ')}`;
}

describe('sampleOfSite', () => {
  it('opens the two sample companies by their site, with or without scheme and slash', () => {
    expect(sampleOfSite(SAMPLES.a.company.site)).toBe('a');
    expect(sampleOfSite(`https://www.${SAMPLES.b.company.site}/`)).toBe('b');
    expect(sampleOfSite(` ${SAMPLES.a.company.site.toUpperCase()} `)).toBe('a');
  });

  it('leaves every other site to the normal intake', () => {
    expect(sampleOfSite('baobiphuan.vn')).toBeNull();
    expect(sampleOfSite('')).toBeNull();
    expect(sampleOfSite(`${SAMPLES.a.company.site}.example.com`)).toBeNull();
  });
});

describe('plan2 sample flow', () => {
  it('goes from the filled sheet through the questions to the 11 documents', () => {
    const plan = SAMPLES.a;
    const { container } = render(<Harness plan={plan} start={initialUi(3)} />);

    const nav = container.querySelectorAll('.p2-side [data-artifact-id]');
    expect(nav).toHaveLength(DOCS.length);
    expect(Array.from(nav).filter((b) => !(b as HTMLButtonElement).disabled)).toHaveLength(1);

    fireEvent.click(screen.getAllByRole('button', { name: 'Xác nhận cả bảng' })[0]);
    for (let i = 0; i < plan.company.questions.length; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Để sau, tạm dùng số ước' }));
    }
    fireEvent.click(screen.getByRole('button', { name: `Đúng, ${plan.company.threshold.value}` }));

    const open = container.querySelectorAll('.p2-side [data-artifact-id]:not([disabled])');
    expect(open).toHaveLength(DOCS.length);
    fireEvent.click(container.querySelector(`[data-artifact-id="${DOCS[9].id}"]`) as Element);
    expect(screen.getByRole('heading', { level: 1, name: DOCS[9].full })).toBeInTheDocument();
  });

  it.each([
    ['a', SAMPLES.a],
    ['b', SAMPLES.b],
  ])('keeps the banned shorthand out of every document of sample %s', (_key, plan) => {
    const { container } = render(<Harness plan={plan} start={finishedUi(plan)} />);
    for (const d of DOCS) {
      fireEvent.click(container.querySelector(`[data-artifact-id="${d.id}"]`) as Element);
      expect(visibleWords(container)).not.toMatch(BANNED);
    }
  });
});

describe('a plan built without the bank balance', () => {
  const plan = builtWithoutCash();

  it('is a draft with no month-by-month cash', () => {
    expect(plan.checks.draft).toBe(true);
    expect(hasCash(plan)).toBe(false);
    expect(cashLow(plan.company.plan.cash)).toBe('');
    const ui = finishedUi(plan);
    expect(thRows(plan, ui)[0]).toEqual(plan.company.plan.thresholds[0]);
  });

  it('says it is a draft and why, in plain words', () => {
    const { container } = render(<Harness plan={plan} start={finishedUi(plan)} />);
    fireEvent.click(container.querySelector(`[data-artifact-id="${DOCS[0].id}"]`) as Element);
    expect(screen.getByText(/^Bản nháp · /)).toBeInTheDocument();
    const banner = screen.getByText('Bản này còn là bản nháp vì:').closest('.p2-banner');
    for (const f of plan.checks.failures) {
      expect(within(banner as HTMLElement).getByText(f.message)).toBeInTheDocument();
    }
  });

  it('explains the missing cash instead of drawing an empty chart', () => {
    const { container } = render(<Harness plan={plan} start={finishedUi(plan)} />);
    fireEvent.click(container.querySelector(`[data-artifact-id="${DOCS[9].id}"]`) as Element);
    expect(screen.getByText(plan.company.plan.cashBridge[0])).toBeInTheDocument();
    expect(container.querySelector('.p2-ch')).toBeNull();
    expect(visibleWords(container)).not.toMatch(BANNED);
    expect(visibleWords(container)).not.toMatch(/NaN|undefined/);
  });

  it('renders every document without inventing a figure', () => {
    const { container } = render(<Harness plan={plan} start={finishedUi(plan)} />);
    for (const d of DOCS) {
      fireEvent.click(container.querySelector(`[data-artifact-id="${d.id}"]`) as Element);
      expect(visibleWords(container)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
});

describe('the question on an open change card', () => {
  const askOn = (plan: Plan2) => plan.company.plan.cards[0].detail.ask?.[0];
  const id = askOn(builtWithoutCash({ openCard: 1 }))?.id ?? '';

  it('asks only on the card the owner opened', () => {
    expect(id).toMatch(/^card-/);
    expect(askOn(builtWithoutCash())).toBeUndefined();
  });

  it('sends a tap or a typed answer by the question id', () => {
    const plan = builtWithoutCash({ openCard: 1 });
    const onCardAnswer = jest.fn();
    render(
      <Harness
        plan={plan}
        start={{ ...finishedUi(plan), doc: 7, card: 1 }}
        host={{ onCardAnswer }}
      />,
    );
    expect(screen.getByText('Thẻ này cần anh/chị trả lời')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chưa biết' }));
    expect(onCardAnswer).toHaveBeenLastCalledWith(id, 'Chưa biết');
    fireEvent.change(screen.getByLabelText(askOn(plan)?.question ?? ''), {
      target: { value: '15 triệu' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(onCardAnswer).toHaveBeenLastCalledWith(id, '15 triệu');
  });

  it('asks again when it could not read the answer, and closes on "Chưa biết"', () => {
    const unread = builtWithoutCash({ openCard: 1, cardAnswers: { [id]: 'để hỏi kế toán' } });
    expect(askOn(unread)?.answer).toBe('để hỏi kế toán');
    render(
      <Harness
        plan={unread}
        start={{ ...finishedUi(unread), doc: 7, card: 1 }}
        host={{ onCardAnswer: jest.fn() }}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Em chưa đọc được “để hỏi kế toán”');

    expect(
      askOn(builtWithoutCash({ openCard: 1, cardAnswers: { [id]: 'Chưa biết' } })),
    ).toBeUndefined();
  });
});

describe('the cash chart', () => {
  const H = 240;
  const T = 16;
  const B = 30;

  it('keeps months below zero inside the plot, with a few round gridlines', () => {
    const free = [
      1325, -801, -1527.9, 255.5, -426.4, 1401.9, 720, 2593.3, 1956.3, 3829.6, 2149.4, 5489.9,
      4897.8,
    ];
    const { container } = render(
      <CashChart cash={{ free, threshold: 0.33, max: 6314, thLabel: 'Ngưỡng 0,33 tỷ' }} />,
    );
    const ys = [...container.querySelectorAll('circle')].map((c) => Number(c.getAttribute('cy')));
    expect(ys).toHaveLength(free.length);
    ys.forEach((y) => {
      expect(y).toBeGreaterThanOrEqual(T - 0.01);
      expect(y).toBeLessThanOrEqual(H - B + 0.01);
    });
    const lines = container.querySelectorAll('.gridln');
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.length).toBeLessThan(10);
  });

  it('steps by 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(8)).toBe(2);
    expect(niceStep(7841.8)).toBe(2000);
    expect(niceStep(0)).toBe(1);
  });
});

describe('a host banner', () => {
  it('takes the place of the draft and estimate banners', () => {
    const plan = builtWithoutCash();
    render(
      <Harness
        plan={plan}
        start={{ ...finishedUi(plan), doc: 9 }}
        host={{ banner: <p>Một banner duy nhất</p> }}
      />,
    );
    expect(screen.getByText('Một banner duy nhất')).toBeInTheDocument();
    expect(screen.queryByText('Bản này còn là bản nháp vì:')).not.toBeInTheDocument();
  });
});

describe('the waterfall from this year to next', () => {
  /** A real company's bridge: the engine's sums, with every float tail they carry. */
  const fall = {
    min: 11,
    max: 18,
    unit: 'tỷ',
    target: null,
    steps: [
      { label: 'Năm nay', value: 14, total: true },
      { label: 'Theo đà thị trường', value: 0.5972963920000005 },
      { label: 'Thẻ 1', value: 1.16778371136 },
      { label: 'Khách mới theo nhịp cũ', value: 0.29194592784 },
      { label: 'Thẻ 4', value: 0.21895944588 },
      { label: 'Năm 2027', value: 17.151823260599997, total: true },
    ],
  };
  const texts = (root: HTMLElement) =>
    [...root.querySelectorAll('svg text')].map((t) => t.textContent ?? '');

  it('rounds every label the way the other charts do', () => {
    const { container } = render(<Waterfall fall={fall} />);
    const all = texts(container);
    all.forEach((t) => expect(t).not.toMatch(/\d,\d{2,}/));
    expect(all).toEqual(expect.arrayContaining(['14', '+0,6', '+1,2', '+0,3', '+0,2', '17,2']));
  });

  it('puts a category name too wide for its slot on two lines', () => {
    const { container } = render(<Waterfall fall={fall} />);
    const long = [...container.querySelectorAll('svg text')].find(
      (t) => t.textContent?.replace(/\s+/g, ' ').trim() === 'Khách mới theo nhịp cũ',
    );
    expect(long?.querySelectorAll('tspan')).toHaveLength(2);
  });

  it('draws the target line only for a target the owner set', () => {
    const { container, rerender } = render(<Waterfall fall={fall} />);
    expect(container.querySelector('.ln-target')).toBeNull();
    expect(container.textContent).not.toMatch(/Đích anh\/chị đặt/);
    rerender(<Waterfall fall={{ ...fall, target: 16.27598547708 }} />);
    expect(container.querySelector('.ln-target')).not.toBeNull();
    expect(screen.getByText('Đích anh/chị đặt: 16,3')).toBeInTheDocument();
  });
});

describe('a plan whose owner set no target', () => {
  it('never says "Đích anh/chị đặt" on the sheet that explains the revenue', () => {
    const plan = builtWithoutCash();
    const { container } = render(
      <Harness
        plan={plan}
        start={{ ...finishedUi(plan), doc: DOCS.findIndex((d) => d.id === 'sheet-2') }}
      />,
    );
    expect(container.querySelector('.p2-ch')).not.toBeNull();
    expect(visibleWords(container)).not.toMatch(/Đích anh\/chị đặt/);
  });
});

describe('the answers table', () => {
  const rowOf = (container: HTMLElement, question: string) =>
    [...container.querySelectorAll('tr')].find((tr) => tr.textContent?.startsWith(question));
  const howOf = (row: Element | undefined) => row?.querySelectorAll('td')[2]?.textContent;

  it('says "gõ" only for a typed answer, "bấm" only for a tap, and makes nothing up', () => {
    const plan = builtWithoutCash();
    const data = DOCS.findIndex((d) => d.id === 'data-chat');
    const { container } = render(
      <Harness plan={plan} start={{ ...finishedUi(plan), doc: data }} />,
    );
    const q = (id: string) => plan.company.questions.find((x) => x.id === id)?.question ?? '';
    expect(howOf(rowOf(container, q('revenue')))).toBe('gõ');
    expect(howOf(rowOf(container, q('cash')))).toBe('chưa');
    expect(howOf(rowOf(container, q('debt')))).toBe('bấm');
    expect(howOf(rowOf(container, q('target')))).toBe('chưa');
    expect(howOf(rowOf(container, q('payout')))).toBe('bấm');
    expect(howOf(rowOf(container, 'Tiền không nên xuống dưới bao nhiêu?'))).toBe('chưa');
  });

  it('tells a tapped target from a typed one', () => {
    const base = builtWithoutCash().extra.targetBase;
    const tapped = Math.round((base?.revenue ?? 0) * 115 * 10) / 1000;
    for (const [target, how] of [
      [tapped, 'bấm'],
      [tapped + 1, 'gõ'],
    ] as const) {
      const plan = builtWithoutCash({ target });
      expect(plan.company.questions.find((x) => x.id === 'target')?.how).toBe(
        how === 'bấm' ? 'tap' : 'type',
      );
    }
  });
});

describe('real company UI and charts', () => {
  it('never marks unconfirmed industry estimates as "anh/chị đã xác nhận" on a real company', () => {
    const plan = builtWithoutCash();
    const data = DOCS.findIndex((d) => d.id === 'data-chat');
    const { container } = render(<Harness plan={plan} start={{ ...realUi(plan), doc: data }} />);
    expect(visibleWords(container)).not.toContain('anh/chị đã xác nhận');
    expect(visibleWords(container)).toContain('chưa xác nhận');
  });

  it('prints "%" on real-company quarterly capacity bars and " t" on Sample A', () => {
    const plan = builtWithoutCash();
    const { container, rerender } = render(<CapRows cap={plan.company.plan.cap} />);
    const vals = [...container.querySelectorAll('.p2-cap-v')].map((el) => el.textContent ?? '');
    expect(vals.length).toBeGreaterThan(0);
    expect(vals.every((v) => v.endsWith('%'))).toBe(true);
    expect(vals.some((v) => /\bt\b/.test(v))).toBe(false);

    rerender(<CapRows cap={SAMPLES.a.company.plan.cap} />);
    const sampleVals = [...container.querySelectorAll('.p2-cap-v')].map(
      (el) => el.textContent ?? '',
    );
    expect(sampleVals.every((v) => v.endsWith(' t'))).toBe(true);
  });

  it('lifts waterfall value labels clear of a close target line and includes a mobile scroll hint', () => {
    const fall: aop.plan2.Fall = {
      min: 12,
      max: 20,
      unit: 'tỷ',
      target: 18,
      steps: [
        { label: 'Năm nay', value: 14.6, total: true },
        { label: 'Thẻ 1', value: 2.8 },
        { label: 'Thẻ 2', value: 0.2 },
        { label: 'Kế hoạch', value: 17.6, total: true },
      ],
    };
    const { container } = render(<Waterfall fall={fall} />);
    const targetLine = container.querySelector('.ln-target');
    expect(targetLine).not.toBeNull();
    const ty = Number(targetLine?.getAttribute('y1'));
    const totalLabel = [...container.querySelectorAll('text.wf-val')].find(
      (el) => el.textContent === '17,6',
    );
    expect(totalLabel).toBeDefined();
    expect(Number(totalLabel?.getAttribute('y'))).toBeLessThan(ty - 4);
    expect(container.querySelector('.p2-chart-hint')).toHaveTextContent(
      'Vuốt ngang để xem hết biểu đồ',
    );
  });

  it('ignores Enter while Vietnamese Telex IME is composing in QuestionView', () => {
    const onAnswer = jest.fn();
    const q = builtWithoutCash().company.questions[0];
    render(
      <QuestionView
        q={q}
        index={0}
        total={5}
        prefill="25 tỷ"
        typed={0}
        left="4 câu nữa"
        onAnswer={onAnswer}
      />,
    );
    const input = screen.getByRole('textbox');
    const prevented = !fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    expect(prevented).toBe(true);
    expect(onAnswer).not.toHaveBeenCalled();

    const normalPrevented = !fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    expect(normalPrevented).toBe(false);
  });
});
