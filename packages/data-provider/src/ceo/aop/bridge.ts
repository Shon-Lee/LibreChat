import { itemKey } from './core';
import { sectorBridgeLabel } from './sector';
import type { BuildCtx, Getter } from './core';
import type { ArchetypeId } from './schema';

export interface BridgeItem {
  id: string;
  isNew: boolean;
  v0: number;
  p0: number;
  v1: number;
  p1: number;
}

export interface PvmBridge {
  base: number;
  volume: number;
  price: number;
  mix: number;
  newItem: number;
  closing: number;
  /** Chênh giữa cơ cấu nguyên và cơ cấu tính số thực, tối đa 1 đồng. */
  rounding: number;
  vol0: number;
  vol1: number;
}

const isNewLine = (it: BridgeItem): boolean => it.isNew || it.v0 === 0;

/**
 * Cầu nối giá, sản lượng, cơ cấu, ngách mới. Khép kín tuyệt đối:
 * base + volume + price + mix + newItem = closing, từng đồng một.
 * Cơ cấu nhận phần dư làm tròn nguyên, tối đa 1 đồng so với công thức số thực.
 */
export function computePvmBridge(items: BridgeItem[]): PvmBridge {
  const base = items.reduce((s, it) => s + it.v0 * it.p0, 0);
  const closing = items.reduce((s, it) => s + it.v1 * it.p1, 0);
  const old = items.filter((it) => !isNewLine(it));
  const fresh = items.filter(isNewLine);
  const V0 = old.reduce((s, it) => s + it.v0, 0);
  const V1 = old.reduce((s, it) => s + it.v1, 0);
  const rev0 = old.reduce((s, it) => s + it.v0 * it.p0, 0);
  const pbar0 = V0 > 0 ? rev0 / V0 : 0;
  const priceF = old.reduce((s, it) => s + (it.p1 - it.p0) * it.v1, 0);
  const volumeF = (V1 - V0) * pbar0;
  let mixF = 0;
  if (V0 > 0 && V1 > 0) {
    for (const it of old) {
      mixF += (it.v1 / V1 - it.v0 / V0) * V1 * (it.p0 - pbar0);
    }
  }
  const newItem = fresh.reduce((s, it) => s + it.v1 * it.p1 - it.v0 * it.p0, 0);
  const price = Math.round(priceF);
  const volume = Math.round(volumeF);
  const mix = closing - base - price - volume - newItem;
  return { base, volume, price, mix, newItem, closing, rounding: Math.abs(mix - mixF), vol0: V0, vol1: V1 };
}

export interface MrrBridge {
  opening: number;
  newSubs: number;
  expansion: number;
  contraction: number;
  churn: number;
  closing: number;
}

/** Cầu nối thuê bao: đầu kỳ + mới + mở rộng - hạ gói - rời bỏ = cuối kỳ. Hạ gói và rời bỏ mang dấu âm. */
export function computeMrrBridge(items: BridgeItem[]): MrrBridge {
  let opening = 0;
  let newSubs = 0;
  let expansion = 0;
  let contraction = 0;
  let churn = 0;
  for (const it of items) {
    opening += it.v0 * it.p0;
    if (isNewLine(it)) {
      newSubs += it.v1 * it.p1;
      churn -= it.v0 * it.p0;
      continue;
    }
    const kept = Math.min(it.v0, it.v1);
    newSubs += (it.v1 - kept) * it.p1;
    churn -= (it.v0 - kept) * it.p0;
    const priceMove = kept * (it.p1 - it.p0);
    if (priceMove >= 0) {
      expansion += priceMove;
    } else {
      contraction += priceMove;
    }
  }
  return { opening, newSubs, expansion, contraction, churn, closing: opening + newSubs + expansion + contraction + churn };
}

export interface MilestoneExtras {
  scopeChange: number;
  milestoneShift: number;
  billableExtra: number;
}

export interface MilestoneBridge {
  opening: number;
  lost: number;
  newWins: number;
  scope: number;
  shift: number;
  billable: number;
  closing: number;
}

/** Cầu nối dự án: hợp đồng nền, mất, thắng mới, thay đổi phạm vi, dịch chuyển mốc, giờ billable thêm. */
export function computeMilestoneBridge(items: BridgeItem[], extras: MilestoneExtras): MilestoneBridge {
  let opening = 0;
  let lost = 0;
  let newWins = 0;
  let scope = extras.scopeChange;
  for (const it of items) {
    opening += it.v0 * it.p0;
    if (isNewLine(it)) {
      newWins += it.v1 * it.p1;
      lost -= it.v0 * it.p0;
      continue;
    }
    const kept = Math.min(it.v0, it.v1);
    lost -= (it.v0 - kept) * it.p0;
    newWins += (it.v1 - kept) * it.p1;
    scope += kept * (it.p1 - it.p0);
  }
  const shift = extras.milestoneShift;
  const billable = extras.billableExtra;
  return { opening, lost, newWins, scope, shift, billable, closing: opening + lost + newWins + scope + shift + billable };
}

export const BRIDGE_COMPONENTS = {
  pvm: ['volume', 'price', 'mix', 'newItem', 'deferral'],
  mrr: ['newSubs', 'expansion', 'contraction', 'churn', 'deferral'],
  milestone: ['lost', 'newWins', 'scope', 'shift', 'billable', 'deferral'],
} as const;

export const MILESTONE_ASSUMPTIONS = ['ms.scopeChange', 'ms.milestoneShift', 'ms.billableExtra'] as const;

const LABELS: Record<string, string> = {
  volume: 'Do số lượng',
  price: 'Do giá thực thu',
  mix: 'Do cơ cấu sản phẩm và dịch vụ',
  newItem: 'Do mảng mới',
  deferral: 'Do tính phần tiền khách đã trả trước vào doanh thu kỳ này',
  newSubs: 'Thuê bao mới',
  expansion: 'Mở rộng gói',
  contraction: 'Hạ gói',
  churn: 'Rời bỏ',
  lost: 'Hợp đồng mất',
  newWins: 'Hợp đồng ký mới',
  scope: 'Thay đổi phạm vi',
  shift: 'Dời đợt nghiệm thu',
  billable: 'Giờ tính phí tăng thêm',
};

/** Words each industry uses for the same revenue movements (student and tuition, order and item). */
const ARCHETYPE_LABELS: Partial<Record<ArchetypeId, Record<string, string>>> = {
  manufacturing_b2b: {
    volume: 'Do sản lượng',
    price: 'Do giá bán thực thu',
    mix: 'Do cơ cấu hàng bán',
    newItem: 'Do mặt hàng mới',
  },
  trade_retail: {
    volume: 'Do số đơn bán',
    price: 'Do giá bán thực thu',
    mix: 'Do cơ cấu mặt hàng',
    newItem: 'Do mặt hàng hoặc cửa hàng mới',
  },
  service_education: {
    volume: 'Do số học viên',
    price: 'Do học phí thực thu',
    mix: 'Do cơ cấu khóa học',
    newItem: 'Do khóa học mới',
    deferral: 'Do học phí thu trước chỉ ghi nhận dần theo tháng học',
  },
};

/** Nhãn một phần cầu doanh thu; công ty mang nhóm ngành (`sector`) nhận lời của ngành đó trước. */
export const bridgeLabel = (component: string, archetype?: ArchetypeId, sector?: string): string =>
  (archetype ? sectorBridgeLabel(component, sector, archetype) : undefined) ??
  (archetype ? ARCHETYPE_LABELS[archetype]?.[component] : undefined) ??
  LABELS[component] ??
  component;

export function buildBridge(ctx: BuildCtx): void {
  const { company, add, dep, adapter } = ctx;
  const kind = adapter.bridgeKind;
  const keys = company.items.map((it) => itemKey(it.id));
  // Không có mặt hàng mới thì không có phần "do mặt hàng mới": bỏ hẳn dòng đó thay vì hiện số 0.
  const hasNew = company.items.some((it) => it.isNew);
  const itemDeps: string[] = [];
  for (const x of keys) {
    itemDeps.push(`item.${x}.volume`, `item.${x}.price`);
  }
  const readItems = (g: Getter): BridgeItem[] =>
    company.items.map((it, i) => ({
      id: it.id,
      isNew: it.isNew,
      v0: it.base.volume,
      p0: it.base.netPrice,
      v1: g(`item.${keys[i]}.volume`),
      p1: g(`item.${keys[i]}.price`),
    }));
  const baseRevenue = company.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
  const extraDeps = kind === 'milestone' ? dep(...MILESTONE_ASSUMPTIONS) : [];
  const readExtras = (g: Getter): MilestoneExtras => ({
    scopeChange: ctx.val(g, 'ms.scopeChange', 0),
    milestoneShift: ctx.val(g, 'ms.milestoneShift', 0),
    billableExtra: ctx.val(g, 'ms.billableExtra', 0),
  });
  const revIds = keys.map((x) => `item.${x}.revenue`);
  const bookedIds = keys.map((x) => `item.${x}.booked`);

  add({ id: 'bridge.base', label: 'Doanh thu năm gốc', unit: 'dong', tier: 2, deps: [], integer: true, compute: () => baseRevenue });

  const comp = (id: string, unit: string, pick: (g: Getter) => number, deps: string[]): void => {
    add({ id: `bridge.${id}`, label: bridgeLabel(id, company.archetype, company.sector), unit, tier: 3, deps, integer: unit === 'dong', compute: pick });
  };

  if (kind === 'pvm') {
    comp('volume', 'dong', (g) => computePvmBridge(readItems(g)).volume, itemDeps);
    comp('price', 'dong', (g) => computePvmBridge(readItems(g)).price, itemDeps);
    comp('mix', 'dong', (g) => computePvmBridge(readItems(g)).mix, itemDeps);
    if (hasNew) {
      comp('newItem', 'dong', (g) => computePvmBridge(readItems(g)).newItem, itemDeps);
    }
    comp('rounding', 'dong', (g) => computePvmBridge(readItems(g)).rounding, itemDeps);
    comp('vol0', 'unit', (g) => computePvmBridge(readItems(g)).vol0, itemDeps);
    comp('vol1', 'unit', (g) => computePvmBridge(readItems(g)).vol1, itemDeps);
  } else if (kind === 'mrr') {
    comp('newSubs', 'dong', (g) => computeMrrBridge(readItems(g)).newSubs, itemDeps);
    comp('expansion', 'dong', (g) => computeMrrBridge(readItems(g)).expansion, itemDeps);
    comp('contraction', 'dong', (g) => computeMrrBridge(readItems(g)).contraction, itemDeps);
    comp('churn', 'dong', (g) => computeMrrBridge(readItems(g)).churn, itemDeps);
  } else {
    const d = [...itemDeps, ...extraDeps];
    comp('lost', 'dong', (g) => computeMilestoneBridge(readItems(g), readExtras(g)).lost, d);
    comp('newWins', 'dong', (g) => computeMilestoneBridge(readItems(g), readExtras(g)).newWins, d);
    comp('scope', 'dong', (g) => computeMilestoneBridge(readItems(g), readExtras(g)).scope, d);
    comp('shift', 'dong', (g) => computeMilestoneBridge(readItems(g), readExtras(g)).shift, d);
    comp('billable', 'dong', (g) => computeMilestoneBridge(readItems(g), readExtras(g)).billable, d);
  }
  comp('deferral', 'dong', (g) => revIds.reduce((s, id) => s + g(id), 0) - bookedIds.reduce((s, id) => s + g(id), 0), [...revIds, ...bookedIds]);

  const parts = BRIDGE_COMPONENTS[kind].filter((c) => c !== 'newItem' || hasNew).map((c) => `bridge.${c}`);
  add({
    id: 'bridge.total',
    label: 'Tổng chênh lệch doanh thu',
    unit: 'dong',
    tier: 3,
    deps: parts,
    integer: true,
    compute: (g) => parts.reduce((s, id) => s + g(id), 0),
  });
  add({
    id: 'bridge.closing',
    label: 'Doanh thu kế hoạch theo cầu nối',
    unit: 'dong',
    tier: 3,
    deps: ['bridge.base', 'bridge.total'],
    integer: true,
    compute: (g) => g('bridge.base') + g('bridge.total'),
  });
  add({
    id: 'bridge.gap',
    label: 'Sai lệch cầu nối so với lãi lỗ',
    unit: 'dong',
    tier: 5,
    deps: ['bridge.closing', 'pl.revenue'],
    integer: true,
    compute: (g) => g('bridge.closing') - g('pl.revenue'),
  });
}
