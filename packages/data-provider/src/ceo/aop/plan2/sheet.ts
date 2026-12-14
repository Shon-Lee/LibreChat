import type {
  AnswerHow,
  NumberRow,
  Plan2Question,
  Plan2Threshold,
  Research,
  SourceTag,
  SwitchState,
} from './types';
import type { EstimateId, Figure, Gathered } from './figures';
import type { FactKey } from '../intake';
import { cap, low, money, num, rangeText, siteOf, sum, ty, whole } from './figures';
import { billed, channelsOf, seasonOf } from './switches';
import { extractStoryReceivableDays, getIntakeQuestionSpec } from '../intake';
import { dossierItemMap } from '../dossier';
import { MONEY_TERMS } from '../terms';

/** Numbers the cards are built on, beyond the ones `gather` already holds. */
export interface Estimates {
  receivableDays: Figure & { value: number };
  inventoryDays: Figure & { value: number };
  churn: Figure & { value: number };
  waste: Figure & { value: number };
  /** Customers' money held for work not yet done, in billions. */
  deferred: number;
  topCustomer: number;
}

/** The low and high end an estimate could really be, used to see whether it changes a decision. */
export function rangeOf(id: EstimateId, value: number): [number, number] {
  const ranges: Partial<Record<EstimateId, [number, number]>> = {
    churn: [8, 15],
    waste: [2, 5],
    directCost: [value - 5, value + 5],
    fixedCost: [value * 0.9, value * 1.1],
    staff: [value * 0.9, value * 1.1],
  };
  return ranges[id] ?? [value * 0.7, value * 1.3];
}

const assumed = (g: Gathered, id: string): number | undefined =>
  g.company.assumptions.find((a) => a.id === id)?.value;

export function estimatesOf(g: Gathered, state: SwitchState): Estimates {
  const edits = g.owner.numbers ?? {};
  const trade = low(g.sector.industry);
  const figure = (id: EstimateId, fallback: number, note: (v: number) => string) => {
    const said = edits[id];
    if (said != null) {
      return { value: said, source: 'Chu' as const, note: 'anh/chị đã sửa' };
    }
    return { value: fallback, source: 'Uoc' as const, note: note(fallback) };
  };
  const days = (v: number) => `${trade} thường ${whole(v * 0.7)} đến ${whole(v * 1.3)} ngày`;
  const revenue = g.revenue.value as number;
  const opening = g.results[1].has('wc.deferred.opening')
    ? g.results[1].get('wc.deferred.opening') / 1e9
    : 0;
  const top = assumed(g, 'top_client_revenue') ?? 0;
  const storyDso = extractStoryReceivableDays(g.input.profile);
  let receivableDays = figure('receivableDays', Math.round(assumed(g, 'dso_days') || 45), days);
  if (edits.receivableDays != null) {
    receivableDays = {
      value: edits.receivableDays,
      source: 'Chu' as const,
      note: 'anh/chị đã sửa',
    };
  } else if (storyDso != null) {
    receivableDays = { value: storyDso, source: 'Chu' as const, note: 'từ lời anh/chị kể' };
  }
  return {
    receivableDays,
    inventoryDays: figure('inventoryDays', Math.round(assumed(g, 'dio_days') || 60), days),
    churn: figure('churn', 12, () => `${trade} thường 8 đến 15%`),
    waste: figure('waste', 3, () => `${trade} thường 2 đến 5% tiền mua hàng`),
    deferred: state.payment.includes('prepaid') ? opening || revenue / 8 : 0,
    topCustomer: edits.topCustomer ?? (billed(state) ? (top / 1e9 / revenue) * 100 : 0),
  };
}

/** A figure as the owner gave it: the range they chose, or the exact amount. */
const said = (figure: Figure, exact: (value: number) => string): string =>
  figure.range ? cap(rangeText(figure.range)) : exact(figure.value as number);

export function numberRows(g: Gathered, state: SwitchState, e: Estimates): NumberRow[] {
  const row = (
    id: string,
    name: string,
    value: string,
    figure: { note: string; source: SourceTag },
  ): NumberRow => ({ id, name, value, note: cap(figure.note), source: figure.source });
  const sheet = (id: string, name: string, value: string, source: SourceTag, note: string) =>
    row(id, name, value, { source, note });
  const util = g.results[1].has('capacity.util') ? g.results[1].get('capacity.util') : 0;
  const share = seasonOf(g);
  const peak = share.indexOf(Math.max(...share));
  const site = siteOf(g.input.profile.sourceInput);
  const channels = channelsOf(g);

  const rows: (NumberRow | false)[] = [
    row('staff', 'Số người', whole(g.staff.value as number), g.staff),
    row('revenue', 'Doanh thu năm nay', said(g.revenue, ty), g.revenue),
    g.cash?.range !== undefined &&
      row('cash', 'Tiền đang có', said(g.cash, money), g.cash as Figure),
    channels.length > 0 &&
      sheet(
        'channels',
        'Kênh bán',
        channels.join(', '),
        site ? 'Web' : 'Chu',
        site || 'anh/chị đã cho',
      ),
    row(
      'directCost',
      'Bán 100 đồng tốn bao nhiêu tiền trực tiếp',
      `${whole(g.directCost.value as number)} đồng`,
      g.directCost,
    ),
    row('fixedCost', 'Chi cố định mỗi tháng', money(g.fixedCost.value as number), g.fixedCost),
    e.topCustomer >= 1 &&
      sheet(
        'topCustomer',
        'Khách lớn nhất chiếm',
        `${whole(e.topCustomer)}% doanh thu`,
        g.owner.numbers?.topCustomer != null ? 'Chu' : 'Uoc',
        `mức thường gặp của ${low(g.sector.industry)}`,
      ),
    state.stock === 'much' &&
      row(
        'inventoryDays',
        'Hàng nằm trong kho',
        `${whole(e.inventoryDays.value)} ngày`,
        e.inventoryDays,
      ),
    state.stock === 'some' &&
      row('waste', 'Hàng hỏng, bỏ đi', `${num(e.waste.value)}% tiền mua hàng`, e.waste),
    state.payment.includes('later') &&
      row(
        'receivableDays',
        'Khách trả sau mấy ngày',
        `${whole(e.receivableDays.value)} ngày`,
        e.receivableDays,
      ),
    state.payment.includes('prepaid') &&
      sheet(
        'deferred',
        'Tiền khách trả trước đang giữ',
        money(e.deferred),
        'Tinh',
        'tiền gói đã thu nhưng việc chưa làm, khoảng 1/8 doanh thu năm',
      ),
    state.revenue === 'recurring' &&
      row('churn', 'Khách bỏ trong một năm', `${whole(e.churn.value)}%`, e.churn),
    util > 0 &&
      sheet(
        'capacity',
        'Đang dùng hết bao nhiêu sức',
        `${whole(util * 100)}% ${g.sector.capacity.resourceName}`,
        'Uoc',
        `sức tối đa của ${low(g.sector.industry)} theo số người đang có`,
      ),
    state.season &&
      sheet(
        'season',
        'Quý cao nhất',
        `Quý ${peak + 1}, ${whole((share[peak] / (sum(share) || 1)) * 100)}% cả năm`,
        'Uoc',
        `nhịp mùa thường gặp của ${low(g.sector.industry)}`,
      ),
  ];
  return rows.filter((r): r is NumberRow => Boolean(r));
}

export function researchOf(g: Gathered): Research {
  const { dossier } = g.input;
  const estimate = {
    name: 'Ước số còn thiếu theo ngành',
    note: g.sector.industry,
    state: 'done' as const,
  };
  if (!dossier) {
    return {
      steps: [{ name: 'Đọc lời anh/chị kể', note: 'Đã đọc', state: 'done' }, estimate],
      reading: [],
      found: [],
    };
  }
  const items = [...dossierItemMap(dossier).values()];
  const sourced = items.filter((item) => item.status === 'sourced');
  const urls = [...new Set(sourced.flatMap((item) => (item.sources ?? []).map((s) => s.url)))];
  const found = sourced.flatMap((item) =>
    (item.figures ?? [])
      .filter((fig) => fig.value !== undefined && item.sources?.[0])
      .map((fig) => ({
        text: `${fig.label}: ${num(fig.value as number)} ${fig.unit}`,
        source: 'Web' as const,
        page: item.sources?.[0].title ?? dossier.host,
      })),
  );
  return {
    steps: [
      { name: 'Đọc website công ty', note: `${urls.length} trang`, state: 'done' },
      { name: 'Đối chiếu số đã công bố', note: `${sourced.length} mục có nguồn`, state: 'done' },
      estimate,
    ],
    reading: urls.slice(0, 12),
    found: found.slice(0, 8),
  };
}

export function questionsOf(g: Gathered): Plan2Question[] {
  const { owner, year } = g;
  const { profile, facts } = g.input;
  /** A range stands for a chip the owner tapped; an exact figure is one they typed. */
  const howOf = (figure: Figure): AnswerHow => (figure.range ? 'tap' : 'type');
  const spec = (
    id: FactKey,
    short: string,
    answer: string | null,
    how?: AnswerHow,
  ): Plan2Question => {
    const s = getIntakeQuestionSpec(id, profile, facts);
    return {
      id,
      short,
      question: s.title,
      why: s.explain,
      example: `“${s.example}”`,
      chips: s.chips.map((c) => c.label),
      values: s.chips.map((c) => (c.isEstimate || typeof c.value !== 'number' ? null : c.value)),
      answer,
      computes: s.computes,
      ...(answer !== null && how ? { how } : {}),
    };
  };
  const { loan, payouts, target } = owner;
  const paid = payouts?.map((p) => `Tháng ${p.month}: ${money(p.amount)}`).join(', ');
  let debt: string | null = null;
  if (loan) {
    debt =
      loan.balance === 0
        ? 'Không vay'
        : `Còn ${money(loan.balance)}, mỗi năm trả ${money(loan.yearly)}`;
  }
  const questions: (Plan2Question | false)[] = [
    g.revenue.source !== 'Web' &&
      spec(
        'revenue',
        'Doanh thu',
        g.revenue.source === 'Chu' || g.revenue.range ? said(g.revenue, ty) : null,
        howOf(g.revenue),
      ),
    spec('cash', 'Tiền đang có', g.cash.value === null ? null : said(g.cash, money), howOf(g.cash)),
    {
      id: 'debt',
      short: 'Nợ vay',
      question:
        'Công ty đang còn nợ ngân hàng hay người thân bao nhiêu, mỗi năm trả gốc bao nhiêu?',
      why: MONEY_TERMS.debt.meaning,
      example: '“Còn 5 tỷ, mỗi năm trả 1 tỷ”',
      chips: ['Không vay', 'Có vay'],
      answer: debt,
      computes: 'Trừ tiền trả gốc từng tháng khỏi tiền trong tài khoản.',
      tapOnly: loan?.balance === 0,
      ...(loan ? { how: loan.balance === 0 ? ('tap' as const) : ('type' as const) } : {}),
    },
    {
      id: 'target',
      short: 'Đích năm sau',
      question: `Năm ${year} anh/chị muốn doanh thu đạt bao nhiêu?`,
      why: 'Đích là việc anh/chị quyết. App chỉ tính xem cần làm thêm gì để tới đó.',
      example: `“${ty(Math.round((g.revenue.value as number) * 1.2))}”`,
      chips: ['Theo thị trường', 'Tăng 15%', 'Tăng 20%'],
      answer: target ? ty(target) : null,
      computes: 'So đích với đà hiện tại để biết còn thiếu bao nhiêu và cần mấy việc thay đổi.',
    },
    {
      id: 'payout',
      short: 'Rút, chia',
      question: `Trong năm ${year} anh/chị có định rút tiền hay chia lãi không, vào tháng nào?`,
      why: 'Tiền rút ra làm tiền trong tài khoản giảm đúng tháng đó.',
      example: '“Tháng 3 chia 1 tỷ”',
      chips: ['Không rút', 'Có rút'],
      answer: payouts ? paid || 'Không rút' : null,
      computes: 'Trừ đúng tháng rút rồi so tiền còn lại với ngưỡng.',
      ...(payouts ? { how: payouts.length === 0 ? ('tap' as const) : ('type' as const) } : {}),
    },
  ];
  return questions.filter((q): q is Plan2Question => Boolean(q));
}

export function thresholdOf(g: Gathered): { value: number; row: Plan2Threshold } {
  const month = g.fixedCost.value as number;
  const proposed = Math.round(month * 150) / 100;
  const value = g.owner.threshold ?? proposed;
  const sumShown = `1,5 × ${money(month)} chi cố định mỗi tháng = ${money(proposed)}`;
  return {
    value,
    row: {
      value: `Ít nhất ${money(value)}`,
      why: g.owner.threshold === undefined ? sumShown : `Anh/chị đặt. App đề nghị ${sumShown}.`,
      ...(g.owner.threshold === undefined ? {} : { how: 'type' as const }),
    },
  };
}
