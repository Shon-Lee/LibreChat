import type { NotApplicableRow, SwitchAuto, SwitchCard, SwitchId, SwitchState } from './types';
import type { Gathered } from './figures';
import type { SectorId } from '../sector';
import { LIMIT_KINDS, PAYMENT_MODES, REVENUE_KINDS, STOCK_LEVELS } from './types';
import { cap, low, siteOf } from './figures';

type Trade = Omit<SwitchState, 'season'>;

const trade = (
  stock: Trade['stock'],
  payment: Trade['payment'][number],
  limit: Trade['limit'],
  revenue: Trade['revenue'],
  inputPrice: boolean,
): Trade => ({ stock, payment: [payment], limit, revenue, inputPrice });

/** The eight common kinds of business in section 1A, per sector. */
const TRADES: Record<SectorId, Trade> = {
  manufacturing: trade('much', 'later', 'machine', 'repeat', true),
  garment: trade('much', 'later', 'machine', 'repeat', true),
  mechanical: trade('much', 'later', 'machine', 'contract', true),
  food_processing: trade('much', 'later', 'machine', 'repeat', true),
  agri_trade: trade('much', 'later', 'fleet', 'repeat', true),
  trade: trade('much', 'later', 'fleet', 'repeat', false),
  distribution: trade('much', 'later', 'fleet', 'repeat', false),
  retail: trade('much', 'now', 'space', 'repeat', false),
  restaurant: trade('some', 'now', 'space', 'repeat', true),
  education: trade('none', 'prepaid', 'people', 'recurring', false),
  clinic: trade('some', 'now', 'people', 'repeat', false),
  spa: trade('some', 'now', 'space', 'repeat', false),
  service: trade('none', 'later', 'people', 'contract', false),
  construction: trade('some', 'milestone', 'crew', 'contract', true),
  transport: trade('none', 'later', 'fleet', 'repeat', true),
  agency: trade('none', 'later', 'people', 'contract', false),
  saas: trade('none', 'prepaid', 'cash', 'recurring', false),
};

const PAYMENT_WORDS: [Trade['payment'][number], RegExp][] = [
  ['prepaid', /trả trước|học phí|đóng trước|thu trước/i],
  ['later', /trả sau|trả chậm|công nợ|đại lý|siêu thị|gối đầu/i],
  ['milestone', /nghiệm thu|công trình/i],
  ['now', /trả ngay|bán online|trực tuyến|ứng dụng|trên sàn/i],
];

export const STOCK_LABELS = ['Không giữ', 'Giữ ít', 'Giữ nhiều'];
export const PAYMENT_LABELS = ['Trả ngay', 'Trả sau', 'Trả trước', 'Theo đợt nghiệm thu'];
export const LIMIT_LABELS = ['Máy và ca', 'Người', 'Chỗ', 'Đội làm', 'Xe và kho', 'Tiền'];
export const REVENUE_LABELS = [
  'Nhiều đơn nhỏ lặp lại',
  'Vài hợp đồng lớn',
  'Trả đều theo tháng, khóa',
];

const LIMIT_NOUNS = ['máy và ca', 'người', 'chỗ', 'đội làm', 'xe và kho', 'tiền'];

export const ONLINE = /online|trực tuyến|trên mạng|ứng dụng|sàn/i;

export const channelsOf = (g: Gathered): string[] =>
  g.input.profile.channels
    .split(/[,;]/)
    .map((c) => c.trim())
    .filter(Boolean);

const textOf = (g: Gathered): string => {
  const { profile } = g.input;
  return [profile.story, profile.sourceInput, profile.industry, profile.customers, profile.channels]
    .filter(Boolean)
    .join('. ');
};

/** The words of the company's own description that show how customers pay. */
function paymentEvidence(text: string): { modes: Trade['payment']; words: string[] } {
  const modes: Trade['payment'] = [];
  const words: string[] = [];
  for (const [mode, pattern] of PAYMENT_WORDS) {
    const hit = pattern.exec(text);
    if (hit) {
      modes.push(mode);
      words.push(low(hit[0]));
    }
  }
  if (/khách trả ngay/i.test(text)) {
    return { modes: ['now'], words: ['khách trả ngay'] };
  }
  return { modes, words };
}

/** Selling in subscriptions; "đóng gói" (packaging) is not one. */
const SUBSCRIPTION =
  /(?:theo|trả|mua) gói|gói (?:tháng|quý|năm|trả trước|dịch vụ)|theo tháng|thuê bao/i;

export const quarterShares = (share: number[]): number[] =>
  share.length === 4
    ? share
    : [0, 1, 2, 3].map((q) => share[q * 3] + share[q * 3 + 1] + share[q * 3 + 2]);

export function seasonOf(g: Gathered): number[] {
  const items = g.company.items;
  const value = (i: number) => items[i].plan.volume * items[i].plan.netPrice;
  const total = items.reduce((s, _, i) => s + value(i), 0) || 1;
  return [0, 1, 2, 3].map(
    (q) => items.reduce((s, it, i) => s + quarterShares(it.seasonShare)[q] * value(i), 0) / total,
  );
}

export function switchState(g: Gathered): SwitchState {
  const text = textOf(g);
  const usual = TRADES[g.sector.id];
  const evidence = paymentEvidence(text);
  const share = seasonOf(g);
  const monthly = usual.revenue !== 'recurring' && SUBSCRIPTION.test(text);
  const inferred: SwitchState = {
    ...usual,
    payment: evidence.modes.length > 0 ? evidence.modes : usual.payment,
    revenue: monthly ? 'recurring' : usual.revenue,
    season: Math.max(...share) - Math.min(...share) >= 0.03,
  };
  return { ...inferred, ...g.owner.switches };
}

interface Cards {
  switches: SwitchCard[];
  auto: SwitchAuto[];
}

export function switchCards(g: Gathered, state: SwitchState): Cards {
  const { sector, owner } = g;
  const { profile } = g.input;
  const industry = low(sector.industry);
  const usual = `Công ty ${industry} thường như vậy.`;
  const source = (id: keyof SwitchState, seen: boolean) => {
    if (owner.switches?.[id] !== undefined) {
      return 'Chu' as const;
    }
    if (!seen) {
      return 'Uoc' as const;
    }
    return siteOf(profile.sourceInput) ? ('Web' as const) : ('Chu' as const);
  };

  const evidence = paymentEvidence(textOf(g));
  const online = channelsOf(g).find((c) => ONLINE.test(c));
  const who = (mode: Trade['payment'][number]) =>
    mode === 'now' && online ? cap(online) : cap(sector.customer);
  const payment: SwitchCard = {
    id: 'payment',
    name: 'Khách trả',
    question:
      'Khách thường trả lúc nào: ngay khi mua, sau một thời gian, trả trước rồi mình làm sau, hay trả theo từng đợt xong việc?',
    ...(state.payment.length > 1
      ? {
          parts: state.payment.map((mode) => ({
            who: who(mode),
            options: PAYMENT_LABELS,
            pick: PAYMENT_MODES.indexOf(mode),
          })),
        }
      : { options: PAYMENT_LABELS, pick: PAYMENT_MODES.indexOf(state.payment[0]) }),
    why:
      evidence.words.length > 0
        ? `Lời giới thiệu công ty có chữ “${evidence.words.join('”, “')}”.`
        : usual,
    source: source('payment', evidence.words.length > 0),
  };

  const switches: SwitchCard[] = [
    {
      id: 'stock',
      name: 'Giữ hàng',
      question: 'Anh/chị có phải bỏ tiền mua hàng hay nguyên liệu để sẵn trong kho không?',
      options: STOCK_LABELS,
      pick: STOCK_LEVELS.indexOf(state.stock),
      why:
        state.stock === 'none'
          ? `Công ty ${industry} bán công việc, không trữ hàng để bán.`
          : `Công ty ${industry} phải mua ${sector.input} trước khi có tiền của ${sector.customer}.`,
      source: source('stock', false),
    },
    payment,
    {
      id: 'limit',
      name: 'Giới hạn',
      question:
        'Nếu mai khách đông gấp đôi, cái gì hết trước: máy, người, chỗ, đội làm, xe, hay tiền?',
      options: LIMIT_LABELS,
      pick: LIMIT_KINDS.indexOf(state.limit),
      why: `Với ${industry}, ${sector.capacity.resourceName} thường hết trước.`,
      source: source('limit', false),
    },
    {
      id: 'revenue',
      name: 'Doanh thu',
      question:
        'Tiền vào chủ yếu từ nhiều đơn nhỏ, vài hợp đồng lớn, hay khách trả đều mỗi tháng hoặc mỗi khóa?',
      options: REVENUE_LABELS,
      pick: REVENUE_KINDS.indexOf(state.revenue),
      why: `${cap(sector.customers)}.`,
      source: source('revenue', false),
    },
  ];

  const share = seasonOf(g);
  const peak = share.indexOf(Math.max(...share)) + 1;
  const auto: SwitchAuto[] = [
    {
      id: 'season',
      name: 'Mùa',
      value: state.season ? `Có. Quý ${peak} cao nhất` : 'Đều trong năm',
      source: source('season', false),
      question: 'Tiền vào có dồn vào vài tháng không?',
    },
    {
      id: 'inputPrice',
      name: 'Giá đầu vào',
      value: state.inputPrice ? `Lên xuống mạnh: ${sector.input}` : 'Không lên xuống mạnh',
      source: source('inputPrice', false),
      question: 'Giá đầu vào có lên xuống mạnh không?',
    },
  ];
  return { switches, auto };
}

/** Rows a switch setting rules out, each with the reason in plain words. */
/** Only customers who are billed can owe enough for one of them to matter. */
export const billed = (state: SwitchState): boolean =>
  state.payment.includes('later') || state.payment.includes('milestone');

export function notApplicable(state: SwitchState): NotApplicableRow[] {
  const limit = LIMIT_NOUNS[LIMIT_KINDS.indexOf(state.limit)];
  const rows: [boolean, string, string, SwitchId][] = [
    [state.stock === 'none', 'Hàng trong kho', 'công ty không giữ hàng', 'stock'],
    [!state.payment.includes('later'), 'Tiền khách còn nợ', 'khách không trả sau', 'payment'],
    [!billed(state), 'Khách lớn nhất', 'khách trả từng lần, không ai chiếm phần lớn', 'payment'],
    [
      !state.payment.includes('prepaid'),
      'Tiền khách trả trước',
      'khách không trả trước',
      'payment',
    ],
    [
      !state.payment.includes('milestone'),
      'Hợp đồng đang thi công',
      'công ty không thu tiền theo đợt nghiệm thu',
      'payment',
    ],
    [!state.inputPrice, 'Giá nguyên liệu', 'công tắc giá đầu vào đang tắt', 'inputPrice'],
    [state.limit !== 'machine', 'Tăng ca máy', `giới hạn là ${limit}, không phải máy`, 'limit'],
  ];
  return rows.filter(([out]) => out).map(([, name, reason, id]) => ({ name, reason, switch: id }));
}
