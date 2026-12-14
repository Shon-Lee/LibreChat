import type {
  CalendarMonth,
  ChangeCard,
  DeptPage,
  KeepRow,
  Plan2Extra,
  Plan2Plan,
  RowState,
  ThresholdRow,
} from './types';
import type { ArtifactId } from '../intake';
import type { Core } from './cards';
import { buys, low, money, rangeText, num, signed, sum, ty, whole } from './figures';
import { dossierItemMap, ELEMENT_GROUP_SIZES } from '../dossier';
import { quarterShares } from './switches';

const QUARTERS = [0, 1, 2, 3];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const MISSING = 'chưa có số';
const COLUMN_NAMES = ['thận trọng', 'dự kiến', 'cao'];

/** The numbers more than one page reads. */
interface Frame {
  core: Core;
  cards: ChangeCard[];
  year: number;
  who: string;
  /** This year's revenue, the plain plan year, and the plan year with the cards. */
  now: number;
  plain: number;
  reach: number;
  unfilled: number;
  month: number;
  hasCash: boolean;
  below: number;
}

function frameOf(core: Core, cards: ChangeCard[]): Frame {
  const reach = core.walks[1].revenue;
  const unfilled = core.target === null ? 0 : Math.max(core.target - reach, 0);
  const hasCash = core.g.cash.value !== null;
  return {
    core,
    cards,
    year: core.g.year,
    who: low(core.g.sector.customer),
    now: core.g.revenue.value as number,
    plain: core.plain.revenue,
    reach,
    unfilled: unfilled < reach * 0.001 ? 0 : unfilled,
    month: core.g.fixedCost.value as number,
    hasCash,
    below: hasCash ? core.walks.findIndex((w) => w.min < core.threshold.value) : -1,
  };
}

function head(f: Frame) {
  const { core, cards, year, plain, reach, unfilled, hasCash } = f;
  const { g, target, gap } = core;
  const before = profitNow(f);
  const hires = core.cards.filter((c) => c.lever.newHire).length;
  const added = reach - plain;
  let title = 'Chưa có đích năm sau';
  if (target !== null && gap === 0) {
    title = 'Đà hiện tại đã đủ đích';
  } else if (target !== null && unfilled === 0) {
    title = `Còn thiếu ${ty(gap)}, đã có việc đứng sau`;
  } else if (target !== null) {
    title = `Còn thiếu ${ty(gap)}, trong đó ${ty(unfilled)} chưa có việc đứng sau`;
  }
  const staff = g.staff.value as number;
  return {
    kpis: [
      {
        label: 'Doanh thu đích',
        value: target === null ? MISSING : ty(target),
        sub: `Đà hiện tại ${ty(plain)}`,
        source: 'Chu' as const,
      },
      {
        label: 'Lãi trước thuế',
        value: ty(core.walks[1].profit),
        sub: `Năm nay khoảng ${ty(before.profit)}`,
        source: 'Tinh' as const,
      },
      {
        label: 'Tiền thấp nhất trong năm',
        value: hasCash ? money(core.walks[1].min) : MISSING,
        sub: hasCash
          ? `Tháng ${core.walks[1].minMonth}, ngưỡng ${money(core.threshold.value)}`
          : 'Cần số tiền trong tài khoản',
        source: 'Tinh' as const,
      },
      {
        label: 'Số người cuối năm',
        value: whole(staff + hires),
        sub: `Hiện ${whole(staff)}`,
        source: 'Tinh' as const,
      },
    ],
    gap: {
      title,
      body: `Cứ làm như hiện nay, năm ${year} đạt ${ty(plain)}. ${
        target === null ? 'Chưa có đích để so' : `Đích là ${ty(target)}`
      }. Các việc thay đổi góp thêm ${money(added)}.`,
      alternatives:
        unfilled > 0
          ? [
              `Hạ đích xuống ${ty(reach)}`,
              'Thêm một việc thay đổi và tiền đi kèm',
              'Giữ đích và ghi rõ phần chưa có việc đứng sau',
            ]
          : [],
    },
    fromTo: `Từ ${ty(f.now)} năm ${year - 1} đến ${ty(reach)} năm ${year}`,
    cardCap: `${cards.length} việc thay đổi; mỗi người dẫn tối đa 2 việc.`,
    rhythm:
      'Mỗi thứ Hai 30 phút hỏi theo thẻ; đầu tháng 1 giờ xem số; tháng 4, 7, 10 sửa kế hoạch; tháng 12 lập năm mới.',
  };
}

function profitNow(f: Frame) {
  const { g } = f.core;
  const gross = f.now * (1 - (g.directCost.value as number) / 100);
  const opex = f.month * 12;
  const depreciation = sum(g.baselines[1].depreciation);
  const interest = sum(g.baselines[1].interest);
  return { gross, opex, depreciation, interest, profit: gross - opex - depreciation - interest };
}

function basisOf(f: Frame) {
  const { g } = f.core;
  const held = g.cash.value === null ? MISSING : money(g.cash.value);
  return {
    basis: [
      {
        text: `Doanh thu năm nay ${g.revenue.range ? rangeText(g.revenue.range) : ty(f.now)}`,
        source: g.revenue.source,
      },
      { text: `Chi cố định mỗi tháng ${money(f.month)}`, source: g.fixedCost.source },
      {
        text: `Tiền đang có ${g.cash.range ? rangeText(g.cash.range) : held}`,
        source: g.cash.source,
      },
      {
        text: `Bán 100 đồng tốn ${whole(g.directCost.value as number)} đồng trực tiếp`,
        source: g.directCost.source,
      },
    ],
    basisOk: f.hasCash && f.core.target !== null,
  };
}

function channels(f: Frame) {
  const { g, walks } = f.core;
  const digits = f.reach < 50 ? 2 : 1;
  const items = g.company.items;
  const groups = items.map((item, i) => {
    const year = g.results[1].get(`item.${item.id.toLowerCase()}.revenue`) / 1e9;
    const share = quarterShares(item.seasonShare);
    return {
      name: item.group,
      now: (item.base.volume * item.base.netPrice) / 1e9,
      quarters: QUARTERS.map((q) => year * share[q]),
      index: i,
    };
  });
  const base = g.baselines[1].revenue;
  const column = QUARTERS.map((q) => sum(groups.map((r) => r.quarters[q])) || 1);
  const byGroup = new Map<string, { now: number; quarters: number[] }>();
  const scale = f.now / (sum(groups.map((r) => r.now)) || 1);
  for (const group of groups) {
    const row = byGroup.get(group.name) ?? { now: 0, quarters: [0, 0, 0, 0] };
    row.now += group.now * scale;
    QUARTERS.forEach((q) => {
      row.quarters[q] += (base[q] * group.quarters[q]) / column[q];
    });
    byGroup.set(group.name, row);
  }
  const rows = [...byGroup].map(([name, row]) => ({ name, ...row }));
  f.core.cards.forEach((card, i) => {
    if (card.revenue > 0) {
      rows.push({
        name: `Thẻ ${i + 1}: ${card.lever.name}`,
        now: 0,
        quarters: QUARTERS.map((q) => sum(card.months.revenue.slice(q * 3, q * 3 + 3))),
      });
    }
  });
  const line = (name: string, now: number, quarters: number[]) => [
    name,
    num(now, digits),
    ...quarters.map((v) => num(v, digits)),
    num(sum(quarters), digits),
  ];
  return {
    chanHead: ['Dòng doanh thu', 'Năm nay', 'Quý 1', 'Quý 2', 'Quý 3', 'Quý 4', `Năm ${f.year}`],
    chan: rows.map((r) => line(r.name, r.now, r.quarters)),
    chanTot: line('Tổng', f.now, walks[1].quarterRevenue),
    chanNote:
      'Dòng “Thẻ” là phần tăng thêm nhờ việc thay đổi, tính từ lúc việc bắt đầu có tác dụng.',
  };
}

function bridge(f: Frame) {
  const { core, now, plain, reach, year } = f;
  const cards = core.cards
    .map((c, i) => ({ label: `Thẻ ${i + 1}`, value: c.revenue }))
    .filter((c) => c.value > 0);
  const lost = now * (core.e.churn.value / 100);
  const market =
    core.state.revenue === 'recurring'
      ? [
          { label: 'Khách bỏ', value: -lost },
          { label: 'Khách mới theo nhịp cũ', value: plain - now + lost },
        ]
      : [{ label: 'Theo đà thị trường', value: plain - now }];
  const moves = [...market, ...cards];
  let running = now;
  const heights = [now, ...moves.map((m) => (running += m.value))];
  const start = { label: 'Năm nay', value: now, total: true };
  const end = { label: `Năm ${year}`, value: reach, total: true };
  return {
    bridgeHead: ['Phần', 'Doanh thu'],
    bridge: moves.map((m) => [m.label, `${signed(m.value)} tỷ`]),
    bridgeTot: [`Năm ${year}`, ty(reach)],
    fall: {
      min: Math.floor(Math.min(...heights, reach) * 0.8),
      max: Math.ceil(Math.max(...heights, reach, core.target ?? reach) * 1.05),
      unit: 'tỷ',
      target: core.target,
      steps: [start, ...moves, end],
    },
    bridgeSrc: [
      'Đà thị trường: theo mức tăng của ngành và lời anh/chị kể',
      'Thẻ: theo tiền và mốc của từng việc thay đổi',
    ],
  };
}

function keepRows(f: Frame): KeepRow[] {
  const { core, who, now, plain, month } = f;
  const { g, state, e } = core;
  const { roles, capacity } = g.sector;
  const input = low(g.sector.input);
  const util = g.results[1].has('capacity.util') ? g.results[1].get('capacity.util') : 0;
  const stock: KeepRow =
    state.stock === 'none'
      ? {
          dept: roles.buy,
          what: `Giữ giá mua ${input} ổn định để phục vụ ${who}`,
          now: `${whole(g.directCost.value as number)} đồng trên 100 đồng bán`,
          source: g.directCost.source,
          target: 'Không tăng thêm',
        }
      : {
          dept: roles.buy,
          what: `Mua đủ ${input} mà không để đọng tiền`,
          now:
            state.stock === 'much'
              ? `${whole(e.inventoryDays.value)} ngày trong kho`
              : `${num(e.waste.value)}% bị hỏng`,
          source: state.stock === 'much' ? e.inventoryDays.source : e.waste.source,
          target:
            state.stock === 'much'
              ? `không quá ${whole(e.inventoryDays.value)} ngày`
              : `không quá ${num(e.waste.value)}%`,
        };
  return [
    {
      dept: roles.sales,
      what: `Giữ ${who} đang mua quay lại đều`,
      now: `${ty(now)} một năm`,
      source: g.revenue.source,
      target: `${ty(plain)} theo đà`,
    },
    {
      dept: roles.ops,
      what: `Giữ ${capacity.resourceName} không quá tải khi ${who} đông`,
      now: `${whole(util * 100)}% sức`,
      source: 'Uoc',
      target: 'dưới 85% sức',
    },
    stock,
    {
      dept: roles.finance,
      what: `Ghi đủ thu chi và tiền của từng ${low(g.sector.itemUnit)}`,
      now: `chi cố định ${money(month)} một tháng`,
      source: g.fixedCost.source,
      target: `không quá ${money(month * 1.05)}`,
    },
  ];
}

function deptPage(f: Frame, keep: KeepRow[]): DeptPage {
  const first = f.cards[0];
  const mine = f.cards.filter((c) => c.lead === first.lead);
  const spent = sum(
    f.core.cards.filter((_, i) => f.cards[i].lead === first.lead).map((c) => c.recurring + c.capex),
  );
  const role = f.core.g.sector.roles[f.core.cards[0].lever.dept];
  const hires = f.core.cards.filter((c, i) => f.cards[i].lead === first.lead && c.lever.newHire);
  return {
    name: first.lead,
    goal: first.goal,
    lead: first.lead,
    help: 'Chủ công ty gỡ vướng về tiền và người',
    keep: keep.filter((k) => k.dept === role).map((k) => k.what),
    people: hires.length > 0 ? `Thêm ${hires.length} người` : 'Không thêm người',
    cost: `${money(spent)} cho việc đang dẫn`,
    week: mine.flatMap((c) => c.detail.weekly),
  };
}

function capacityOf(f: Frame) {
  const { core } = f;
  const { g, state, walks } = core;
  const { resourceName, unitLabel } = g.sector.capacity;
  const util = (g.results[1].has('capacity.util') && g.results[1].get('capacity.util')) || 0.75;
  const base = g.baselines[1].revenue;
  const load = QUARTERS.map((q) => (walks[1].quarterRevenue[q] / (sum(base) / 4)) * util * 100);
  const people = state.limit === 'people';
  const rows = people
    ? MONTHS.map((m) => ({ label: `T${m}`, value: Math.round(load[Math.floor((m - 1) / 3)]) }))
    : QUARTERS.map((q) => ({ label: `Quý ${q + 1}`, value: Math.round(load[q]) }));
  const top = Math.max(...rows.map((r) => r.value));
  const limit = people ? 85 : 100;
  return {
    capTitle: `Sức làm: ${resourceName}`,
    capUnit: `% ${unitLabel}`,
    cap: {
      kind: people ? ('m' as const) : ('q' as const),
      unit: '%',
      limit,
      limitLabel: `Mức đầy ${resourceName}`,
      rows,
      max: Math.max(120, top + 10),
      ...(people ? { band: [70, 85] as [number, number] } : {}),
    },
    capNote: `Lúc cao nhất dùng ${top}% ${resourceName}; ${
      top > limit ? `thiếu sức, cần tính việc ${low(g.sector.expand)}` : 'vẫn đủ sức'
    }.`,
  };
}

function peopleOf(f: Frame) {
  const { core } = f;
  const depts = core.g.company.staff;
  const hires = core.cards
    .map((c, i) => ({ n: i + 1, hire: c.lever.newHire }))
    .filter((c) => c.hire)
    .map((c) => c.n);
  const sales = Math.min(1, depts.length - 1);
  const people = depts.map((d, i) => {
    const extra = i === sales ? hires.length : 0;
    return {
      dept: d.name,
      now: whole(d.headcountBase),
      next: whole(d.headcountPlan + extra),
      reason:
        extra > 0 ? `Thêm ${extra} người theo thẻ ${hires.join(', ')}` : 'Theo số người đã định',
    };
  });
  return {
    people,
    peopleTot: {
      dept: 'Cả công ty',
      now: whole(sum(depts.map((d) => d.headcountBase))),
      next: whole(sum(depts.map((d) => d.headcountPlan)) + hires.length),
      reason: hires.length > 0 ? `${hires.length} người mới cho việc thay đổi` : 'Không tuyển thêm',
    },
  };
}

function budgetOf(f: Frame) {
  const { core } = f;
  const base = sum(core.g.baselines[1].opex);
  const rows = core.cards.map((c, i) => ({
    item: `Thẻ ${i + 1}: ${c.lever.name}`,
    recurring: money(c.recurring),
    capex: money(c.capex),
  }));
  return {
    budget: [{ item: 'Chi cố định đang có', recurring: money(base), capex: money(0) }, ...rows],
    budgetTot: {
      item: 'Tổng',
      recurring: money(base + sum(core.cards.map((c) => c.recurring))),
      capex: money(sum(core.cards.map((c) => c.capex))),
    },
  };
}

function profitOf(f: Frame) {
  const now = profitNow(f);
  const next = f.core.walks[1];
  const row = (name: string, a: number, b: number) => ({ name, now: money(a), next: money(b) });
  return {
    pl: [
      row('Doanh thu', f.now, next.revenue),
      row('Lãi gộp', now.gross, next.gross),
      row('Chi cố định', now.opex, next.opex),
      row('Khấu hao', now.depreciation, next.depreciation),
      row('Lãi vay', now.interest, next.interest),
    ],
    plTot: row('Lãi trước thuế', now.profit, next.profit),
  };
}

function cashOf(f: Frame) {
  const { core, year, hasCash } = f;
  const { walks, flows, threshold, g } = core;
  const round = (v: number) => Math.round(v * 100) / 100;
  const free = hasCash ? walks[1].free.map(round) : [];
  const acct = flows.deferred > 0 ? free.map((v) => round(v + flows.deferred)) : undefined;
  const series = {
    free,
    ...(acct && hasCash ? { acct } : {}),
    threshold: threshold.value,
    max: Math.ceil(Math.max(threshold.value, ...free, ...(acct ?? [])) * 1.15),
    thLabel: `Ngưỡng ${money(threshold.value)}`,
  };
  const title = `Tiền trong tài khoản năm ${year}`;
  if (!hasCash) {
    return {
      cashTitle: title,
      cash: series,
      cashBridge: [
        'Cần số tiền đang có để vẽ dòng tiền. Anh/chị điền ở dòng "Tiền đang có" trên trang Hôm nay.',
      ],
    };
  }
  const walk = walks[1];
  const open = walk.free[0];
  const close = walk.free[12];
  const earned = walk.profit + walk.depreciation - Math.max(walk.profit, 0) * flows.taxRate;
  const invest = sum(core.cards.map((c) => c.capex));
  const repaid = flows.repay * 12;
  const taken = sum(flows.payouts);
  const rest = close - open - earned + invest + repaid + taken;
  const moves: [string, number][] = [
    ['Lãi sau thuế cộng khấu hao', earned],
    ['Đầu tư theo thẻ', -invest],
    ['Trả gốc vay', -repaid],
    ['Rút, chia', -taken],
    ['Thay đổi kho, khách nợ và tiền trả người bán', rest],
  ];
  return {
    cashTitle: title,
    cash: series,
    cashBridge: [
      `Đầu năm: ${money(open)}${g.cash.source === 'Chu' ? '' : ' (ước)'}`,
      ...moves
        .filter(([, value]) => Math.abs(value) >= 0.05)
        .map(([label, value]) => `${label}: ${signed(value)} tỷ`),
      `Cuối năm: ${money(close)}`,
    ],
  };
}

function thresholdsOf(f: Frame): ThresholdRow[] {
  const { core, now, hasCash } = f;
  const { g, state, e, threshold, walks, target } = core;
  const direct = g.directCost.value as number;
  let cashState: RowState = 'wait';
  if (hasCash) {
    cashState = walks[1].min >= threshold.value ? 'ok' : 'bad';
  }
  const stockRow = (): ThresholdRow => {
    if (state.stock === 'much') {
      return {
        name: 'Hàng nằm trong kho',
        limit: `Không quá ${whole(e.inventoryDays.value + 10)} ngày`,
        current: `${whole(e.inventoryDays.value)} ngày`,
        state: 'ok',
        why: 'Hàng nằm lâu là tiền bị giữ trong kho.',
      };
    }
    if (state.stock === 'some') {
      return {
        name: 'Hàng hỏng, bỏ đi',
        limit: `Không quá ${num(e.waste.value + 1)}% tiền mua`,
        current: `${num(e.waste.value)}%`,
        state: 'ok',
        why: 'Hỏng nhiều hơn mức này là lãi bị ăn mòn.',
      };
    }
    if (state.revenue === 'recurring') {
      return {
        name: 'Khách bỏ trong một năm',
        limit: `Không quá ${whole(e.churn.value)}%`,
        current: `${whole(e.churn.value)}%`,
        state: 'ok',
        why: 'Khách bỏ nhiều hơn thì doanh thu đích không còn đúng.',
      };
    }
    return {
      name: 'Khách trả chậm',
      limit: `Không quá ${whole(e.receivableDays.value + 15)} ngày`,
      current: state.payment.includes('later') ? `${whole(e.receivableDays.value)} ngày` : MISSING,
      state: 'ok',
      why: 'Trả chậm thêm là tiền của công ty nằm ở khách.',
    };
  };
  const showDays = state.stock !== 'none' || state.revenue === 'recurring';
  const last: ThresholdRow =
    e.topCustomer >= 1
      ? {
          name: 'Khách lớn nhất chiếm',
          limit: 'Không quá 30% doanh thu',
          current: `${whole(e.topCustomer)}%`,
          state: e.topCustomer > 30 ? 'bad' : 'ok',
          why: 'Mất một khách chiếm quá nhiều là kế hoạch đổ.',
        }
      : {
          name: 'Mức dùng sức làm',
          limit: 'Không quá 85%',
          current: `${whole((g.results[1].has('capacity.util') ? g.results[1].get('capacity.util') : 0) * 100)}%`,
          state: 'ok',
          why: `Đầy quá thì ${low(g.sector.customer)} phải chờ.`,
        };
  return [
    {
      name: 'Tiền thấp nhất trong tài khoản',
      limit: `Ít nhất ${money(threshold.value)}`,
      current: hasCash ? money(walks[1].min) : MISSING,
      state: cashState,
      why: threshold.row.why,
    },
    {
      name: 'Doanh thu cộng dồn so với đích',
      limit: 'Không thấp hơn mốc quá 10%',
      current: target === null ? MISSING : ty(now),
      state: 'wait',
      why: 'Lệch quá một phần mười thì sửa kế hoạch ở lần xem quý.',
    },
    {
      name: 'Bán 100 đồng tốn trực tiếp',
      limit: `Không quá ${whole(direct + 2)} đồng`,
      current: `${whole(direct)} đồng`,
      state: 'ok',
      why: 'Mỗi đồng tăng thêm ở đây trừ thẳng vào lãi.',
    },
    ...(showDays || state.payment.includes('later') ? [stockRow()] : []),
    last,
  ];
}

function scenariosOf(f: Frame) {
  const { core, hasCash, below, who } = f;
  const { walks, threshold } = core;
  const row = (name: string, value: (i: number) => string) => ({
    name,
    conservative: value(0),
    base: value(1),
    stretch: value(2),
  });
  const first = core.cards[0].lever.name;
  let plays = [
    `Nếu ${buys(who)} chậm hơn mốc 2 tháng liền thì dừng chi mới của các thẻ`,
    `Việc “${first}” đến mốc 30/6 không đạt thì chuyển tiền còn lại về dự phòng`,
  ];
  if (below >= 0) {
    const short = threshold.value - walks[below].min;
    const paid = core.flows.payouts.findIndex((p) => p > 0);
    plays = [
      ...(paid >= 0
        ? [`Lùi khoản rút, chia của tháng ${paid + 1} sang quý 4 và chỉ rút khi tiền trên ngưỡng`]
        : []),
      `Hoãn chi mới của việc “${first}” cho tới khi tiền trên ngưỡng`,
      `Thu xếp sẵn một khoản vay ngắn hạn khoảng ${money(short)} trước tháng ${walks[below].minMonth}`,
    ];
  }
  return {
    scen: [
      row('Doanh thu', (i) => ty(walks[i].revenue)),
      row('Lãi trước thuế', (i) => ty(walks[i].profit)),
      row('Tiền thấp nhất', (i) => (hasCash ? money(walks[i].min) : MISSING)),
    ],
    scenBad: below,
    scenHow: [
      'Thận trọng: việc thay đổi chỉ đạt 6 phần 10, thị trường chậm hơn',
      'Dự kiến: đúng như mốc trên các thẻ',
      'Cao: việc thay đổi đạt hơn mốc 2 phần 10',
    ],
    plays,
  };
}

function calendarOf(f: Frame): CalendarMonth[] {
  const reviews: Record<number, string> = {
    4: 'Sửa kế hoạch theo quý 1',
    7: 'Sửa kế hoạch theo quý 2',
    10: 'Sửa kế hoạch theo quý 3',
    12: 'Lập kế hoạch năm sau',
  };
  return MONTHS.map((month) => {
    const due = f.cards.flatMap((card) =>
      card.detail.milestones
        .filter((m) => Number(m.date.split('/')[1]) === month)
        .map((m) => `Thẻ ${card.n}: ${m.output}`),
    );
    const review = reviews[month];
    const text = [...(review ? [review] : []), ...due].join('; ') || 'Họp tháng, xem số';
    return { month: `Tháng ${month}`, text, ...(review ? { big: true } : {}) };
  });
}

function meetOf(f: Frame) {
  const { core, hasCash } = f;
  const row = (label: string, plan: string) => ({
    label,
    plan,
    actual: 'chưa có',
    state: 'wait' as const,
    stateLabel: 'Chờ số thật',
  });
  return {
    month: 'Tháng 4',
    rows: [
      row('Doanh thu cộng dồn', ty(core.walks[1].quarterRevenue[0])),
      row('Tiền trong tài khoản', hasCash ? money(core.walks[1].free[3]) : MISSING),
      ...f.cards.map((c) => row(`Thẻ ${c.n}`, c.detail.milestones[1].output)),
    ],
    asks: f.cards.map((c) => `Thẻ ${c.n}: mốc ${c.detail.milestones[1].date} xong chưa?`),
  };
}

function pendingOf(f: Frame): string[] {
  return [
    ...(f.hasCash ? [] : ['Số tiền trong tài khoản']),
    ...(f.core.target === null ? ['Đích doanh thu năm sau'] : []),
    ...f.cards.filter((c) => c.status.state === 'wait').map((c) => `Tên người dẫn thẻ ${c.n}`),
  ];
}

export function planOf(core: Core, cards: ChangeCard[], estimateCount: number): Plan2Plan {
  const f = frameOf(core, cards);
  const top = head(f);
  const keep = keepRows(f);
  const scenarios = scenariosOf(f);
  const pending = pendingOf(f);
  const { g, walks, threshold } = core;
  const risks = g.input.dossier
    ? [...dossierItemMap(g.input.dossier).values()]
        .flatMap((item) => item.entries ?? [])
        .flatMap((x) => (x.kind === 'risk' && x.polarity === 'risk' ? [x.title] : []))
    : g.company.riskOpps.filter((r) => r.kind === 'risk').map((r) => r.title);
  const bad = scenarios.scenBad;
  const cashLine =
    bad >= 0
      ? `Ở kịch bản ${COLUMN_NAMES[bad]} tiền thấp nhất ${money(walks[bad].min)}, dưới ngưỡng ${money(threshold.value)}. App đã viết sẵn cách xoay.`
      : `Cả ba kịch bản tiền đều trên ngưỡng ${money(threshold.value)}.`;
  const line = (text: string, ...chips: string[]) => [{ text, chips }];

  return {
    ...top,
    risks: (risks.length > 0 ? risks : cards.map((c) => c.detail.risk)).slice(0, 3),
    estimateCount,
    ...basisOf(f),
    ...channels(f),
    ...bridge(f),
    keep,
    cards,
    dept: deptPage(f, keep),
    ...capacityOf(f),
    ...peopleOf(f),
    ...budgetOf(f),
    ...profitOf(f),
    ...cashOf(f),
    thresholds: thresholdsOf(f),
    ...scenarios,
    riskTable: cards.map((c, i) => ({
      risk: c.detail.risk,
      loss: `${money(core.cards[i].revenue || core.cards[i].lever.effect.saving || core.cards[i].lever.effect.speed)} không đạt`,
      block: c.detail.stop,
      watch: c.detail.weekly[0],
    })),
    cal: calendarOf(f),
    meet: meetOf(f),
    assume: [
      {
        text: `Theo đà hiện nay doanh thu năm ${f.year} là ${ty(f.plain)}`,
        source: 'Uoc',
      },
      {
        text: 'Việc thay đổi có tác dụng dần: quý 1 một phần mười, quý 4 bốn phần mười',
        source: 'Tinh',
      },
      { text: `Thuế thu nhập ${whole(core.flows.taxRate * 100)}% trên lãi`, source: 'Uoc' },
    ],
    pending,
    chat: {
      today: line(top.gap.title, 'Xem phần thiếu', 'Xem việc thay đổi'),
      'data-chat': line(
        pending.length > 0
          ? `Còn ${pending.length} điều cần anh/chị cho biết.`
          : 'Không còn điều gì đang chờ anh/chị.',
        ...pending.slice(0, 3),
      ),
      'sheet-6': line(
        `Ngưỡng tiền đề nghị ${money(threshold.value)}. Anh/chị thấy ổn chưa?`,
        'Ổn',
        'Đổi số',
      ),
      'sheet-7': line(cashLine, 'Xem cách xoay'),
    },
  };
}

export function extraOf(core: Core, cards: ChangeCard[], numberCount: number): Plan2Extra {
  const f = frameOf(core, cards);
  const { g, state, e, target, threshold, walks } = core;
  const { dossier } = g.input;
  const items = dossier ? [...dossierItemMap(dossier).values()] : [];
  const filled = items.filter((item) => item.status !== 'missing');
  const letters = Object.keys(ELEMENT_GROUP_SIZES);
  const guard = core.cards.findIndex((c) => c.lever.effect.saving + c.lever.effect.speed > 0);
  const added = f.reach - f.plain;
  const waiting = cards.filter((c) => c.status.state === 'wait');
  const warn: Plan2Extra['warn'] = {};
  if (waiting.length > 0) {
    warn['sheet-4'] = `Thẻ ${waiting[0].n} chờ tên người dẫn`;
  }
  if (f.below >= 0) {
    warn['sheet-7'] = `Kịch bản ${COLUMN_NAMES[f.below]}: tiền dưới ngưỡng`;
  }
  const cogs = walks[1].revenue - walks[1].gross;
  const margin = walks[1].gross / (walks[1].revenue || 1);
  const sliders: Plan2Extra['sliders'] = [];
  const toProfit = { label: `Lãi trước thuế ${f.year}`, base: 'profit' as const };
  if (state.payment.includes('later') && f.hasCash) {
    const days = Math.round(e.receivableDays.value);
    sliders.push({
      label: 'Số ngày khách trả tiền sau giao hàng',
      min: Math.round(days * 0.6),
      max: days * 2,
      value: days,
      unit: ' ngày',
      upGood: false,
      effect: {
        label: 'Tiền thấp nhất trong năm',
        base: 'cashMin',
        at: days,
        perUnit: -walks[1].revenue / 365,
        badBelow: threshold.value,
        badNote: ' · dưới ngưỡng',
      },
    });
  } else {
    const churn = state.revenue === 'recurring';
    const value = Math.round(churn ? e.churn.value : (g.directCost.value as number));
    sliders.push({
      label: churn ? 'Khách bỏ trong một năm' : 'Bán 100 đồng tốn trực tiếp',
      min: value - (churn ? 6 : 8),
      max: value + (churn ? 12 : 8),
      value,
      unit: churn ? '%' : ' đồng',
      upGood: false,
      effect: {
        ...toProfit,
        at: value,
        perUnit: (-walks[1].revenue / 100) * (churn ? margin * 0.5 : 1),
      },
    });
  }
  sliders.push(
    state.inputPrice
      ? {
          label: `Giá ${low(g.sector.input)} tăng`,
          min: 0,
          max: 30,
          value: 0,
          unit: '%',
          upGood: false,
          effect: { ...toProfit, at: 0, perUnit: -cogs / 200 },
        }
      : {
          label: 'Doanh thu đạt so với kế hoạch',
          min: 80,
          max: 110,
          value: 100,
          unit: '%',
          upGood: true,
          effect: { ...toProfit, at: 100, perUnit: walks[1].gross / 100, badBelow: 0 },
        },
  );
  const reachText = ty(f.reach);
  const aim = target === null ? MISSING : ty(target);
  const flagDocs: ArtifactId[] = ['today', 'data-chat', 'sheet-6', 'sheet-7'];
  return {
    targetBase: { revenue: f.now, market: f.plain },
    threshold: threshold.value,
    leakCard: guard + 1,
    bars: letters.map(
      (letter) => filled.filter((item) => item.elementId.startsWith(letter)).length,
    ),
    have: `${filled.length} trên 87 mục`,
    time: 'chưa đo',
    done: `${cards.length} việc thay đổi, ${numberCount} số đã điền`,
    pick:
      f.unfilled > 0
        ? [`Lấy ${reachText} làm đích`, `Giữ ${aim}, thêm việc`]
        : ['Đúng, làm theo', 'Tôi muốn sửa đích'],
    picked: `Đã lấy ${f.unfilled > 0 ? reachText : aim} làm đích.`,
    pickedKeep:
      f.unfilled > 0
        ? `Giữ đích ${aim}. Anh/chị cho biết thêm việc gì để lấp ${ty(f.unfilled)}.`
        : `Giữ đích ${aim}.`,
    flagDocs,
    warn,
    market: [
      {
        label: `Đà của ngành ${low(g.sector.industry)}`,
        value: `${signed((f.plain / f.now - 1) * 100)}%`,
        note: 'một năm',
        source: 'Uoc',
      },
      {
        label: 'Nếu chỉ theo đà hiện nay',
        value: ty(f.plain),
        note: `năm ${f.year}, chưa có việc thay đổi`,
        source: 'Tinh',
      },
      { label: 'Đích', value: aim, note: '', source: 'Chon' },
      {
        label: 'Cao hơn đà hiện nay',
        value: money(added),
        note: `${cards.length} việc thay đổi đứng sau`,
        source: 'Tinh',
      },
    ],
    sliders,
  };
}
