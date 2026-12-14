import type { Milestone, SwitchState } from './types';
import type { CardAskId } from './answers';
import type { Gathered } from './figures';
import type { Estimates } from './sheet';
import type { Effect } from './money';
import { buys, cap, low, money, num, sum, whole } from './figures';
import { channelsOf, ONLINE } from './switches';
import { cardNumber } from './answers';

export type Dept = 'sales' | 'ops' | 'buy' | 'finance';

export interface Lever {
  dept: Dept;
  /** Named when the lever needs someone other than the four department heads. */
  role?: string;
  newHire?: boolean;
  name: string;
  effect: Effect;
  goal: string;
  why: string;
  weigh: string[];
  measure: string[];
  milestones: Milestone[];
  done: string;
  stop: string;
  dependency: string;
  risk: string;
  weekly: string[];
  /** The one question only this card needs. `now` is what the app assumes until it is answered. */
  ask: { id: CardAskId; question: string; example: string; chips: string[]; now?: string };
}

interface Ctx {
  g: Gathered;
  e: Estimates;
  /** How the trade calls its customers, its main bought input and its price. */
  who: string;
  input: string;
  price: string;
  unit: string;
  channel: string;
  other: string;
  /** Plan-year revenue before any change, and the gross margin on it. */
  revenue: number;
  margin: number;
  cogs: number;
  opex: number;
  /** One new person for a year, in billions. */
  salary: number;
}

type Kind =
  | 'outlets'
  | 'traffic'
  | 'channel'
  | 'upsell'
  | 'pipeline'
  | 'retain'
  | 'waste'
  | 'collect'
  | 'utilize'
  | 'price';

const none = { costs: [], capex: [], saving: 0, speed: 0, revenue: 0, margin: 0 };

const growth = (c: Ctx, amount: number, costs: Effect['costs']): Effect => ({
  ...none,
  revenue: amount,
  margin: c.margin,
  costs,
});

const steps = (rows: [string, string, string][], gate = 2): Milestone[] =>
  rows.map(([date, output, done], i) =>
    i === gate ? { date, output, done, gate: true } : { date, output, done },
  );

const quarterly = (label: string, amount: number): string =>
  `${label}: 0 → ${[0.1, 0.3, 0.6, 1].map((s) => money(amount * s)).join(', ')} cộng dồn theo quý`;

/** Monthly pay of a new person, in millions. */
const payOf = (c: Ctx): number => (c.salary * 1000) / 12;

const hire = (c: Ctx, label: string, monthly = payOf(c)) => ({
  label,
  amount: (monthly * 11) / 1000,
  from: 2,
});

const sellingWeeks = (c: Ctx): string[] => [
  `Tuần này có thêm mấy ${c.who} mới, ai đem về?`,
  `${cap(c.who)} nào hỏi mà chưa chốt, vướng chỗ nào?`,
  `Tiền bỏ ra cho ${c.who} mới đã hết bao nhiêu so với dự tính?`,
];

function outlets(c: Ctx, amount: number): Lever {
  return {
    dept: 'sales',
    newHire: true,
    name: `Mở thêm ${c.who} ở tỉnh mới`,
    effect: growth(c, amount, [
      hire(c, `Lương 1 người đi tìm ${c.who}`, cardNumber(c.g.owner, 'card-outlets')),
      { label: `Hàng mẫu và đi lại gặp ${c.who}`, amount: amount * 0.06, from: 2 },
    ]),
    goal: `Thêm ${money(amount)} doanh thu`,
    why: `Muốn tới đích phải có ${c.who} mới, vì ${c.who} qua ${c.channel} hiện tại không tự tăng đủ.`,
    weigh: [
      `Tuyển 1 người chuyên tìm ${c.who} ở tỉnh chưa có mặt (chọn)`,
      `Giao thêm việc tìm ${c.who} cho người đang bán, dễ bỏ dở vì họ đã kín việc`,
      `Không làm: doanh thu thiếu khoảng ${money(amount)} so với đích`,
    ],
    measure: [
      quarterly(`Doanh thu từ ${c.who} mới`, amount),
      `Giữ: ${c.who} cũ không bị giao trễ hơn trước`,
    ],
    milestones: steps([
      ['31/1', `Chốt 2 tỉnh và người đi tìm ${c.who}`, `Có tên người làm`],
      ['31/3', `10 ${c.who} mới dùng thử`, `Ít nhất 10 ${c.who} đã mua lần đầu`],
      ['30/6', `Xem ${c.who} mới có mua lại không`, `Một nửa số ${c.who} đó mua lần hai`],
      ['31/12', `Đủ số ${c.who} mới cho cả năm`, `Đạt ${money(amount)} cộng dồn`],
    ]),
    done: `Cuối năm ${c.who} mới đem về ${money(amount)} và vẫn đang mua`,
    stop: `Đến 30/6 dưới một nửa ${c.who} mới mua lại thì dừng tuyển thêm, giữ tiền lại`,
    dependency: `Cần đủ ${c.input} để giao thêm cho ${c.who} mới`,
    risk: `${cap(c.who)} mới đòi trả chậm lâu hơn ${c.who} cũ`,
    weekly: sellingWeeks(c),
    ask: {
      id: 'card-outlets',
      question: `Lương một người đi tìm ${c.who} một tháng khoảng mấy triệu?`,
      example: '“12 triệu”',
      chips: ['8 triệu', '12 triệu', '18 triệu', 'Chưa biết'],
      now: `${num(payOf(c))} triệu một tháng`,
    },
  };
}

function traffic(c: Ctx, amount: number): Lever {
  const discount = cardNumber(c.g.owner, 'card-traffic') ?? 8;
  return {
    dept: 'sales',
    name: `Tăng lượt ${c.who} giờ vắng`,
    effect: growth(c, amount, [
      { label: `Khuyến mãi giờ vắng cho ${c.who}`, amount: (amount * discount) / 100, from: 1 },
    ]),
    goal: `Thêm ${money(amount)} doanh thu`,
    why: `Chỗ và người đã trả tiền cả ngày, thêm ${c.who} giờ vắng gần như không tốn thêm chi cố định.`,
    weigh: [
      `Kéo thêm ${c.who} giờ vắng tại chỗ đang có, bỏ ra ít (chọn)`,
      `Mở thêm chỗ mới cho ${c.who}, tốn tiền lớn và lâu thu lại`,
      `Không làm: giờ vắng vẫn trả đủ tiền thuê mà ít ${c.who}`,
    ],
    measure: [
      quarterly(`Doanh thu giờ vắng`, amount),
      `Giữ: ${c.who} giờ cao điểm không phải chờ lâu hơn`,
    ],
    milestones: steps([
      ['31/1', `Đếm ${c.who} theo giờ trong 2 tuần`, `Biết 3 khung giờ ít ${c.who} nhất`],
      ['28/2', `Chạy thử một ưu đãi cho ${c.who}`, `Có số trước và sau`],
      ['30/6', `Giữ ưu đãi nào đem thêm ${c.who}`, `Giờ vắng thêm ít nhất một phần mười ${c.who}`],
      ['31/12', `Đón ${c.who} giờ vắng thành nếp hàng ngày`, `Đạt ${money(amount)} cộng dồn`],
    ]),
    done: `Giờ vắng đem thêm ${money(amount)} mà ${c.who} giờ cao điểm không giảm`,
    stop: `Đến 30/6 ưu đãi chỉ kéo ${c.who} từ giờ đông sang thì dừng`,
    dependency: `Cần đủ người làm giờ vắng để phục vụ ${c.who}`,
    risk: `${cap(c.who)} quen giá giảm và không chịu trả giá cũ`,
    weekly: sellingWeeks(c),
    ask: {
      id: 'card-traffic',
      question: `Làm ưu đãi giờ vắng, cứ 100 đồng ${buys(c.who)} thêm thì bớt mấy đồng?`,
      example: '“10 đồng”',
      chips: ['5 đồng', '10 đồng', '20 đồng', 'Chưa biết'],
      now: `${num(discount)} đồng`,
    },
  };
}

function channel(c: Ctx, amount: number): Lever {
  const fee = cardNumber(c.g.owner, 'card-channel') ?? 10;
  const startsWithSell = /^bán\b/i.test(c.other);
  let channelLead = `Đường bán ${c.other}`;
  if (/^(?:đường bán|kênh)\b/i.test(c.other)) {
    channelLead = cap(c.other);
  } else if (startsWithSell) {
    channelLead = `Kênh ${c.other}`;
  }
  const viaOther = startsWithSell ? `từ ${c.other}` : `qua ${c.other}`;
  const competitorOther = startsWithSell ? `bên ${c.other}` : `bên bán qua ${c.other}`;
  return {
    dept: 'sales',
    role: `Người phụ trách ${c.other}`,
    name: `Đẩy mạnh ${c.other}`,
    effect: growth(c, amount, [
      { label: `Quảng cáo và phí cho ${c.other}`, amount: (amount * fee) / 100, from: 1 },
    ]),
    goal: `Thêm ${money(amount)} doanh thu`,
    why: `${channelLead} còn nhỏ so với ${c.channel}, thêm được ${c.who} mà không phải thêm chỗ.`,
    weigh: [
      `Giao một người lo riêng ${c.other} và đo từng tuần (chọn)`,
      `Giảm giá để kéo ${c.who}, nhanh nhưng mất lãi trên mỗi ${c.unit}`,
      `Không làm: ${c.who} đi tìm ${competitorOther} tốt hơn`,
    ],
    measure: [
      quarterly(`Doanh thu ${viaOther}`, amount),
      `Giữ: phí và quảng cáo không quá ${num(fee)} đồng trên 100 đồng ${c.who} trả`,
    ],
    milestones: steps([
      ['31/1', `Chọn người lo ${c.other} và ngân sách tháng`, `Có tên và số tiền`],
      ['31/3', `Làm lại phần giới thiệu cho ${c.who}`, `Đăng xong và có ${c.unit} đầu tiên`],
      [
        '30/6',
        `So tiền ${c.who} trả với phí bỏ ra`,
        `Mỗi đồng phí kéo về ít nhất ${num(50 / fee)} đồng từ ${c.who}`,
      ],
      ['31/12', `${cap(c.other)} chạy đều hàng tuần`, `Đạt ${money(amount)} cộng dồn`],
    ]),
    done: `${cap(c.other)} đem thêm ${money(amount)} và vẫn có lãi`,
    stop: `Đến 30/6 mỗi đồng phí thu về dưới ${num(50 / fee)} đồng từ ${c.who} thì dừng quảng cáo`,
    dependency: `Cần ${c.input} và người giao đủ cho đơn từ ${c.other}`,
    risk: `Bên trung gian tăng phí làm mỏng lãi của ${c.other}`,
    weekly: [
      `Tuần này ${c.other} được mấy đơn, thu bao nhiêu?`,
      `Phí và quảng cáo cho ${c.other} đã tiêu bao nhiêu?`,
      `${cap(c.who)} phàn nàn gì nhiều nhất về ${c.other}?`,
    ],
    ask: {
      id: 'card-channel',
      question: `Cứ 100 đồng ${startsWithSell ? c.other : `bán qua ${c.other}`}, phí và quảng cáo hết mấy đồng?`,
      example: '“15 đồng”',
      chips: ['5 đồng', '10 đồng', '20 đồng', 'Chưa biết'],
      now: `${num(fee)} đồng`,
    },
  };
}

function upsell(c: Ctx, amount: number): Lever {
  const bonus = cardNumber(c.g.owner, 'card-upsell') ?? 4;
  return {
    dept: 'ops',
    name: `Bán thêm cho ${c.who} đang mua`,
    effect: growth(c, amount, [
      { label: `Thưởng người mời thêm ${c.who}`, amount: (amount * bonus) / 100, from: 1 },
    ]),
    goal: `Thêm ${money(amount)} doanh thu`,
    why: `${cap(c.who)} đang mua đã tin công ty, mời thêm một thứ rẻ hơn tìm người mới.`,
    weigh: [
      `Gom thành gói mời thêm cho ${c.who} đang có (chọn)`,
      `Thêm hẳn nhiều loại mới, dễ tồn ${c.input} và rối việc`,
      `Không làm: mỗi ${c.who} vẫn mua như cũ, phải tìm thêm người mới`,
    ],
    measure: [quarterly(`Doanh thu bán thêm`, amount), `Giữ: số ${c.who} không mua nữa không tăng`],
    milestones: steps([
      ['31/1', `Chọn 2 thứ để mời thêm ${c.who}`, `Có giá và cách mời`],
      ['28/2', `Người tiếp ${c.who} tập cách mời`, `Ai cũng mời được`],
      ['30/6', `Xem bao nhiêu ${c.who} nhận lời`, `Cứ 10 ${c.who} được mời có 2 người mua`],
      ['31/12', `Mời thêm ${c.who} thành nếp hàng ngày`, `Đạt ${money(amount)} cộng dồn`],
    ]),
    done: `Mỗi ${buys(c.who)} nhiều hơn, thêm ${money(amount)} cả năm`,
    stop: `Đến 30/6 cứ 10 ${c.who} được mời mà chưa tới 1 người mua thì dừng`,
    dependency: `Cần người tiếp ${c.who} nhớ mời đúng lúc`,
    risk: `${cap(c.who)} thấy bị mời mua quá nhiều và khó chịu`,
    weekly: [
      `Tuần này mời thêm được mấy ${c.who}, mấy người mua?`,
      `Ai mời tốt nhất, họ nói gì với ${c.who}?`,
      `Mời thêm có làm ${c.who} phải chờ lâu hơn không?`,
    ],
    ask: {
      id: 'card-upsell',
      question: `${cap(buys(c.who))} thêm 100 đồng thì anh/chị thưởng người mời mấy đồng?`,
      example: '“5 đồng”',
      chips: ['2 đồng', '4 đồng', '8 đồng', 'Chưa biết'],
      now: `${num(bonus)} đồng`,
    },
  };
}

function pipeline(c: Ctx, amount: number): Lever {
  return {
    dept: 'sales',
    newHire: true,
    name: `Ký thêm hợp đồng với ${c.who} mới`,
    effect: growth(c, amount, [
      hire(c, `Lương 1 người đi chào ${c.who}`, cardNumber(c.g.owner, 'card-pipeline')),
      { label: `Đi lại và làm hồ sơ chào ${c.who}`, amount: amount * 0.03, from: 1 },
    ]),
    goal: `Thêm ${money(amount)} doanh thu`,
    why: `Việc tới từ từng hợp đồng, muốn thêm ${money(amount)} thì phải có nhiều ${c.who} đang chờ ký hơn.`,
    weigh: [
      `Một người chuyên đi chào ${c.who} mới mỗi tuần (chọn)`,
      `Chỉ chờ ${c.who} cũ giới thiệu, không biết bao giờ có`,
      `Không làm: hết hợp đồng cũ là đội làm ngồi chờ ${c.who}`,
    ],
    measure: [
      quarterly(`Giá trị ký mới với ${c.who}`, amount),
      `Giữ: không ký việc lãi mỏng hơn mức của ${c.who} hiện tại`,
    ],
    milestones: steps([
      ['31/1', `Danh sách 30 ${c.who} nên chào`, `Có tên người liên hệ ở từng ${c.who}`],
      ['31/3', `10 bản chào giá gửi ${c.who}`, `${cap(c.who)} đã nhận ít nhất 10 bản`],
      ['30/6', `Hợp đồng đầu tiên với ${c.who} mới`, `Đã ký ít nhất 2 ${c.unit}`],
      ['31/12', `Đủ giá trị ký mới với ${c.who}`, `Đạt ${money(amount)} cộng dồn`],
    ]),
    done: `Ký thêm ${money(amount)} với ${c.who} mới và làm kịp tiến độ`,
    stop: `Đến 30/6 chưa ký được hợp đồng nào với ${c.who} mới thì dừng người chào`,
    dependency: `Cần đội làm còn chỗ nhận thêm việc của ${c.who}`,
    risk: `${cap(c.who)} mới trả chậm, công ty phải ứng tiền làm trước`,
    weekly: sellingWeeks(c),
    ask: {
      id: 'card-pipeline',
      question: `Lương một người đi chào ${c.who} một tháng khoảng mấy triệu?`,
      example: '“15 triệu”',
      chips: ['10 triệu', '15 triệu', '25 triệu', 'Chưa biết'],
      now: `${num(payOf(c))} triệu một tháng`,
    },
  };
}

function retain(c: Ctx, amount: number): Lever {
  const leaving = c.e.churn.value;
  return {
    dept: 'sales',
    newHire: true,
    name: `Giữ ${c.who} ở lại lâu hơn`,
    effect: growth(c, amount, [
      hire(c, `Lương 1 người chăm ${c.who}`),
      { label: `Quà và buổi gặp ${c.who}`, amount: amount * 0.05, from: 1 },
    ]),
    goal: `Giữ lại ${money(amount)} doanh thu`,
    why: `Mỗi năm khoảng ${whole(leaving)}% ${c.who} không mua tiếp, giữ được một phần là khỏi phải tìm người bù.`,
    weigh: [
      `Một người gọi hỏi ${c.who} trước khi hết kỳ (chọn)`,
      `Giảm giá cho ${c.who} sắp bỏ, mất lãi mà chưa biết vì sao họ đi`,
      `Không làm: vẫn mất khoảng ${whole(leaving)}% ${c.who} mỗi năm`,
    ],
    measure: [
      `${cap(c.who)} bỏ trong năm: ${whole(leaving)}% → ${[1, 2, 3, 4].map((q) => `${num(leaving * (1 - q * 0.1))}%`).join(', ')}`,
      `Giữ: tiền giảm giá cho ${c.who} không tăng`,
    ],
    milestones: steps([
      ['31/1', `Danh sách ${c.who} sắp hết kỳ từng tháng`, `Đủ tên ${c.who} và ngày hết kỳ`],
      ['28/2', `Hỏi 20 ${c.who} đã bỏ vì sao`, `Có 3 lý do ${c.who} bỏ hay gặp`],
      ['30/6', `Sửa xong lý do đầu tiên khiến ${c.who} bỏ`, `Tỷ lệ ${c.who} bỏ giảm thấy rõ`],
      ['31/12', `Gọi ${c.who} trước kỳ thành nếp hàng ngày`, `Giữ thêm ${money(amount)}`],
    ]),
    done: `${cap(c.who)} bỏ còn dưới ${num(leaving * 0.7)}% một năm`,
    stop: `Đến 30/6 tỷ lệ ${c.who} bỏ không giảm thì dừng và hỏi lại lý do`,
    dependency: `Cần sổ ghi ngày hết kỳ của từng ${c.who}`,
    risk: `${cap(c.who)} đi vì giá, chăm sóc thêm không giữ được`,
    weekly: [
      `Tuần này ${c.who} nào hết kỳ, đã gọi chưa?`,
      `${cap(c.who)} nào vừa bỏ, vì lý do gì?`,
      `Lý do bỏ nào của ${c.who} đang được sửa?`,
    ],
    ask: {
      id: 'card-retain',
      question: `Cứ 100 ${c.who} thì một năm mấy ${c.who} không mua tiếp?`,
      example: '“10%”',
      chips: ['5%', '10%', '20%', 'Chưa biết'],
    },
  };
}

function waste(c: Ctx): Lever {
  const share = c.e.waste.value;
  const saving = c.cogs * (share / 100) * 0.4;
  return {
    dept: 'buy',
    name: `Giảm ${c.input} bị hỏng`,
    effect: {
      ...none,
      saving,
      costs: [
        { label: `Cân, sổ và chỗ cất ${c.input}`, amount: saving * 0.2, from: 1, once: true },
      ],
    },
    goal: `Bớt mất ${money(saving)}`,
    why: `Khoảng ${num(share)}% tiền mua ${c.input} bị hỏng hoặc thừa, bớt được là lãi ngay.`,
    weigh: [
      `Cân và ghi ${c.input} hỏng mỗi ngày (chọn)`,
      `Ép giá người bán ${c.input}, dễ nhận hàng xấu hơn`,
      `Không làm: tiếp tục mất khoảng ${money(c.cogs * (share / 100))} tiền ${c.input} mỗi năm`,
    ],
    measure: [
      `Phần ${c.input} hỏng: ${num(share)}% → ${[0.9, 0.8, 0.7, 0.6].map((s) => `${num(share * s)}%`).join(', ')}`,
      `Giữ: không lúc nào thiếu ${c.input} để làm`,
    ],
    milestones: steps([
      ['31/1', `Bắt đầu cân và ghi ${c.input} hỏng`, `Ghi đủ 2 tuần liền`],
      ['31/3', `Tìm ra 3 chỗ làm hỏng ${c.input} nhiều nhất`, `Có số tiền từng chỗ`],
      ['30/6', `Sửa xong chỗ làm hỏng ${c.input} nhiều nhất`, `Phần hỏng ${c.input} giảm thấy rõ`],
      ['31/12', `Ghi ${c.input} hỏng thành việc hàng ngày`, `Bớt mất ${money(saving)}`],
    ]),
    done: `${cap(c.input)} hỏng còn dưới ${num(share * 0.6)}% tiền mua`,
    stop: `Đến 30/6 phần ${c.input} hỏng không giảm thì thôi mua thêm đồ cất`,
    dependency: `Cần người nhận ${c.input} chịu ghi sổ mỗi ngày`,
    risk: `Mua ít quá để khỏi hỏng rồi thiếu ${c.input}`,
    weekly: [
      `Tuần này ${c.input} hỏng bao nhiêu tiền?`,
      `Chỗ nào làm hỏng ${c.input} nhiều nhất?`,
      `Có lúc nào thiếu ${c.input} phải mua gấp không?`,
    ],
    ask: {
      id: 'card-waste',
      question: `Mua 100 đồng ${c.input}, hỏng hoặc bỏ đi khoảng mấy đồng?`,
      example: '“3 đồng”',
      chips: ['1 đồng', '3 đồng', '6 đồng', 'Chưa biết'],
    },
  };
}

function collect(c: Ctx): Lever {
  const days = c.e.receivableDays.value;
  const faster = Math.round(days * 0.25);
  const speed = (c.revenue * faster) / 365;
  return {
    dept: 'finance',
    name: `Thu tiền ${c.who} nhanh hơn`,
    effect: {
      ...none,
      speed,
      costs: [{ label: `Thưởng người đi đòi tiền ${c.who}`, amount: speed * 0.02, from: 1 }],
    },
    goal: `Thu về sớm ${money(speed)}`,
    why: `${cap(c.who)} trả sau khoảng ${whole(days)} ngày, bớt ${faster} ngày là có thêm ${money(speed)} tiền mặt.`,
    weigh: [
      `Nhắc hạn đều và ngừng giao cho ${c.who} quá hạn (chọn)`,
      `Giảm giá cho ${c.who} trả sớm, mất lãi trên mọi đơn`,
      `Không làm: tiền vẫn nằm ở ${c.who}, công ty phải vay bù`,
    ],
    measure: [
      `Số ngày ${c.who} trả: ${whole(days)} → ${[1, 2, 3, 4].map((q) => whole(days - (faster * q) / 4)).join(', ')} ngày`,
      `Giữ: không mất ${c.who} tốt vì đòi gắt`,
    ],
    milestones: steps([
      ['31/1', `Danh sách ${c.who} nợ theo số ngày`, `Biết ${c.who} nào quá hạn bao lâu`],
      ['28/2', `Gửi hạn mới cho từng ${c.who}`, `${cap(c.who)} đã nhận và ký`],
      ['30/6', `Ngừng giao cho ${c.who} quá hạn lâu`, `Nợ quá hạn của ${c.who} giảm một nửa`],
      ['31/12', `Nhắc hạn ${c.who} thành việc hàng tuần`, `Thu sớm được ${money(speed)}`],
    ]),
    done: `${cap(c.who)} trả trong ${whole(days - faster)} ngày`,
    stop: `Đến 30/6 ${c.who} bỏ đi nhiều hơn số tiền thu sớm thì nới lại hạn`,
    dependency: `Cần kế toán gửi số nợ từng ${c.who} mỗi tuần`,
    risk: `${cap(c.who)} lớn không chịu hạn mới`,
    weekly: [
      `Tuần này ${c.who} nào quá hạn, bao nhiêu tiền?`,
      `Đã nhắc ${c.who} nào, họ hẹn ngày nào trả?`,
      `Có ${c.who} nào cần ngừng giao thêm không?`,
    ],
    ask: {
      id: 'card-collect',
      question: `${cap(c.who)} đang trả tiền sau khoảng mấy ngày?`,
      example: '“45 ngày”',
      chips: ['15 ngày', '30 ngày', '60 ngày', 'Chưa biết'],
    },
  };
}

const idleHours = (g: Gathered): number => cardNumber(g.owner, 'card-utilize') ?? 5;

function utilize(c: Ctx): Lever {
  /** Half of the waiting and redone hours can be taken out. */
  const saving = (c.opex * idleHours(c.g)) / 200;
  return {
    dept: 'ops',
    name: `Xếp lại giờ làm cho ${c.who}`,
    effect: {
      ...none,
      saving,
      costs: [
        { label: `Công xếp lại lịch phục vụ ${c.who}`, amount: saving * 0.15, from: 1, once: true },
      ],
    },
    goal: `Bớt chi ${money(saving)}`,
    why: `Người là thứ hết trước, bớt giờ chờ và làm lại thì phục vụ thêm ${c.who} mà chưa phải tuyển.`,
    weigh: [
      `Ghi giờ theo từng ${c.who} rồi xếp lại lịch (chọn)`,
      `Tuyển thêm người phục vụ ${c.who}, tăng chi cố định`,
      `Không làm: người vẫn kín giờ mà thu từ ${c.who} không tăng`,
    ],
    measure: [
      `Chi bớt được nhờ xếp giờ cho ${c.who}: 0 → ${[0.1, 0.3, 0.6, 1].map((s) => money(saving * s)).join(', ')} theo quý`,
      `Giữ: ${c.who} không bị trả việc trễ`,
    ],
    milestones: steps([
      ['31/1', `Ghi giờ làm theo từng ${c.who}`, `Ghi đủ 2 tuần liền`],
      ['31/3', `Tìm 3 việc tốn giờ nhất khi làm cho ${c.who}`, `Có số giờ từng việc`],
      ['30/6', `Lịch mới chạy cho mọi ${c.who}`, `Không còn làm thêm cuối tuần vì ${c.who}`],
      ['31/12', `Ghi giờ theo ${c.who} thành nếp hàng ngày`, `Bớt chi ${money(saving)}`],
    ]),
    done: `Cùng số người phục vụ được nhiều ${c.who} hơn, bớt chi ${money(saving)}`,
    stop: `Đến 30/6 ghi giờ không ra chỗ nào bớt được thì bỏ việc ghi theo ${c.who}`,
    dependency: `Cần mọi người chịu ghi giờ cho từng ${c.who}`,
    risk: `Người phục vụ ${c.who} thấy bị soi và nghỉ`,
    weekly: [
      `Tuần này ${c.who} nào tốn giờ hơn mức?`,
      `Ai đang quá tải, ai còn giờ nhận thêm ${c.who}?`,
      `Việc nào cho ${c.who} phải làm lại?`,
    ],
    ask: {
      id: 'card-utilize',
      question: `Trong 100 giờ làm cho ${c.who}, mấy giờ là ngồi chờ hoặc làm lại?`,
      example: '“8 giờ”',
      chips: ['3 giờ', '5 giờ', '10 giờ', 'Chưa biết'],
      now: `${num(idleHours(c.g))} giờ`,
    },
  };
}

function price(c: Ctx): Lever {
  const rise = cardNumber(c.g.owner, 'card-price') ?? 1.5;
  const amount = (c.revenue * rise) / 100;
  return {
    dept: 'finance',
    name: `Chỉnh ${c.price} đúng với giá trị`,
    effect: {
      ...growth(c, amount, [
        { label: `Công tính lại ${c.price}`, amount: amount * 0.05, from: 1, once: true },
      ]),
      margin: 1,
    },
    goal: `Thêm ${money(amount)} doanh thu`,
    why: `Tăng ${c.price} chỗ đang lãi mỏng thêm được ${money(amount)} mà không phải bán thêm ${c.unit} nào.`,
    weigh: [
      `Chỉnh ${c.price} từng phần, xem ${c.who} phản ứng (chọn)`,
      `Tăng đều mọi ${c.price} một lần, dễ mất ${c.who} nhạy giá`,
      `Không làm: ${c.price} lãi mỏng tiếp tục ăn vào chi cố định`,
    ],
    measure: [quarterly(`Thu thêm nhờ ${c.price}`, amount), `Giữ: số ${c.who} không giảm`],
    milestones: steps([
      ['31/1', `Bảng lãi theo từng ${c.unit}`, `Biết chỗ nào lãi mỏng`],
      ['28/2', `${cap(c.price)} mới cho chỗ lãi mỏng nhất`, `Đã báo ${c.who}`],
      ['30/6', `Xem ${c.who} có mua ít đi không`, `Số ${c.who} giữ được trên chín phần mười`],
      ['31/12', `${cap(c.price)} mới áp dụng đủ`, `Đạt ${money(amount)} cộng dồn`],
    ]),
    done: `${cap(c.price)} mới chạy đủ và ${c.who} vẫn ở lại`,
    stop: `Đến 30/6 mất hơn một phần mười ${c.who} thì quay về ${c.price} cũ`,
    dependency: `Cần số tiền bỏ ra cho từng ${c.unit}`,
    risk: `Bên khác giữ giá và kéo ${c.who} đi`,
    weekly: [
      `Tuần này ${c.who} nói gì về ${c.price}?`,
      `${cap(c.unit)} nào bán chậm đi sau khi chỉnh giá?`,
      `Đã chỉnh được bao nhiêu phần ${c.price}?`,
    ],
    ask: {
      id: 'card-price',
      question: `${cap(c.price)} tăng được mấy phần trăm mà ${c.who} vẫn ở lại?`,
      example: '“3%”',
      chips: ['1%', '2%', '5%', 'Chưa biết'],
      now: `${num(rise)}%`,
    },
  };
}

/**
 * Splits a combined channel label like "bán trực tiếp tại cửa hàng và bán trực tuyến" into two
 * distinct channels so the expansion card never compares a channel with itself.
 */
function pickChannelPair(raw: string[]): { channel: string; other: string } {
  const parts: string[] = [];
  for (const item of raw) {
    const split = item
      .split(/\s+và\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
    if (split.length === 2 && ONLINE.test(split[0]) !== ONLINE.test(split[1])) {
      parts.push(...split);
    } else {
      parts.push(item);
    }
  }
  const primary = low(parts[0] ?? 'đường bán đang có');
  const norm = primary.toLowerCase();
  const distinct = parts.map((p) => low(p)).filter((p) => p.toLowerCase() !== norm);
  const other =
    distinct.find((p) => ONLINE.test(p)) ??
    distinct[0] ??
    (ONLINE.test(primary) ? 'khách mua sỉ và đối tác' : 'bán trên mạng');
  return { channel: primary, other };
}

function ctxOf(g: Gathered, e: Estimates): Ctx {
  const base = g.baselines[1];
  const revenue = sum(base.revenue);
  const gross = sum(base.gross);
  const pay = g.company.staff.map((s) => s.monthlyCostPerHead).filter((v) => v > 0);
  const { channel: mainChannel, other } = pickChannelPair(channelsOf(g));
  return {
    g,
    e,
    who: low(g.sector.customer),
    input: low(g.sector.input),
    price: low(g.sector.priceWord),
    unit: low(g.sector.itemUnit),
    channel: mainChannel,
    other,
    revenue,
    margin: gross / (revenue || 1),
    cogs: revenue - gross,
    opex: sum(base.opex),
    salary: (pay.length ? (sum(pay) / pay.length) * 12 : 144e6) / 1e9,
  };
}

/** Three to five changes: enough selling changes to close the gap, then one or two that guard profit. */
export function pickLevers(g: Gathered, state: SwitchState, e: Estimates, gap: number): Lever[] {
  const c = ctxOf(g, e);
  const R = c.revenue;
  const outward: [Kind, number, (c: Ctx, amount: number) => Lever] =
    state.limit === 'space' ? ['traffic', 0.08, traffic] : ['outlets', 0.08, outlets];
  const selling: Record<SwitchState['revenue'], [Kind, number, typeof outlets][]> = {
    recurring: [
      ['retain', (e.churn.value / 100) * 0.35, retain],
      ['upsell', 0.05, upsell],
      ['channel', 0.06, channel],
    ],
    contract: [
      ['pipeline', 0.1, pipeline],
      ['upsell', 0.05, upsell],
      ['channel', 0.06, channel],
    ],
    repeat: [outward, ['channel', 0.06, channel], ['upsell', 0.05, upsell]],
  };
  let left = Math.max(gap, 0);
  const picked: Lever[] = [];
  for (const [kind, rate, make] of selling[state.revenue]) {
    if (kind === 'retain' && e.churn.value === 0) {
      continue;
    }
    if (picked.length >= 2 && left <= 0) {
      break;
    }
    const amount = Math.max(Math.min(rate * R, left), 0.02 * R);
    picked.push(make(c, amount));
    left -= amount;
  }

  /** A card with nothing left to fix is not offered. */
  const guards: ((c: Ctx) => Lever)[] = [];
  if (state.stock !== 'none' && e.waste.value > 0) {
    guards.push(waste);
  }
  if (state.payment.includes('later') && Math.round(e.receivableDays.value * 0.25) > 0) {
    guards.push(collect);
  }
  if (state.limit === 'people' && idleHours(g) > 0) {
    guards.push(utilize);
  }
  guards.push(price);
  const room = 5 - picked.length;
  const wanted = Math.min(room, Math.max(3 - picked.length, state.stock === 'much' ? 2 : 1));
  return [...picked, ...guards.slice(0, wanted).map((make) => make(c))];
}
