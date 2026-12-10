import { buildBridge } from './bridge';
import { buildCapacity } from './capacity';
import { buildCash } from './cash';
import { getAdapter } from './adapters';
import { AopGraphError, itemKey, monthCum, monthId, splitMonth, recognizeStep, legacySpill, MONTHS } from './core';
import type { BuildCtx, NodeSpec } from './core';
import type { ProvT } from './prov';
import type { CompanyT, ProvenanceSource, RiskOppT, ScenarioId } from './schema';

export { AopGraphError } from './core';
export type { NodeSpec } from './core';

export interface NodeProvenance {
  source: ProvenanceSource;
  batchId?: string;
  lockedBy?: string;
  /** Nguồn gốc chi tiết của giả định (có nguồn, suy ra, anh/chị nói) và mục hồ sơ nó lấy từ. */
  prov?: ProvT;
}

export interface Modifier {
  delta: number;
  mode: 'add' | 'mul';
  by: string;
}

/**
 * Kiểm không chu trình và trả thứ tự topo (T0 đến T8).
 * Lỗi: nút trùng, phụ thuộc thiếu, vòng, hoặc nút phụ thuộc vào tầng cao hơn.
 */
export function assertAcyclic(specs: NodeSpec[]): { order: string[]; tiers: Record<string, number> } {
  const byId = new Map<string, NodeSpec>();
  for (const s of specs) {
    if (byId.has(s.id)) {
      throw new AopGraphError('duplicate', `Nút trùng mã: ${s.id}`);
    }
    byId.set(s.id, s);
  }
  const indeg = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const s of specs) {
    indeg.set(s.id, 0);
  }
  for (const s of specs) {
    for (const d of s.deps) {
      if (!byId.has(d)) {
        throw new AopGraphError('missing_dep', `Nút ${s.id} cần nút chưa có: ${d}`);
      }
      indeg.set(s.id, (indeg.get(s.id) ?? 0) + 1);
      const list = children.get(d);
      if (list) {
        list.push(s.id);
      } else {
        children.set(d, [s.id]);
      }
    }
  }
  const queue: string[] = [];
  for (const s of specs) {
    if (indeg.get(s.id) === 0) {
      queue.push(s.id);
    }
  }
  const order: string[] = [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    order.push(id);
    for (const c of children.get(id) ?? []) {
      const left = (indeg.get(c) ?? 0) - 1;
      indeg.set(c, left);
      if (left === 0) {
        queue.push(c);
      }
    }
  }
  if (order.length !== specs.length) {
    const stuck = specs.filter((s) => (indeg.get(s.id) ?? 0) > 0).map((s) => s.id);
    throw new AopGraphError('cycle', `Đồ thị có vòng quanh: ${stuck.slice(0, 5).join(', ')}`);
  }
  const tiers: Record<string, number> = {};
  for (const id of order) {
    const s = byId.get(id) as NodeSpec;
    const depMax = s.deps.reduce((m, d) => Math.max(m, tiers[d]), 0);
    if (s.tier < 0) {
      tiers[id] = depMax;
    } else {
      if (depMax > s.tier) {
        throw new AopGraphError('tier', `Nút ${id} ở tầng ${s.tier} đọc nút tầng ${depMax}`);
      }
      tiers[id] = s.tier;
    }
  }
  return { order, tiers };
}

export interface EvalOpts {
  scenarioId?: ScenarioId;
  /** Khóa giá trị của nút (giả định hoặc nút trung gian). Thắng cả kịch bản và rủi ro. */
  overrides?: Record<string, number>;
  /** Bật tắt rủi ro cơ hội theo mã, không sửa dữ liệu công ty. */
  riskOn?: Record<string, boolean>;
  ignoreRisks?: boolean;
  ignoreMemory?: boolean;
}

export interface CompanyResult {
  company: CompanyT;
  scenarioId: ScenarioId;
  order: string[];
  tiers: Record<string, number>;
  values: Record<string, number>;
  specs: Record<string, NodeSpec>;
  /** Truy vết nguồn gốc dữ liệu đến từng nút trên đồ thị (P4c). */
  provenance: Record<string, NodeProvenance>;
  /** Nút bị CEO khóa giá trị. */
  locked: string[];
  /** Nút bị rủi ro cơ hội bật tác động. */
  modified: string[];
  has: (id: string) => boolean;
  get: (id: string) => number;
}

function applyModifiers(value: number, mods: Modifier[] | undefined): number {
  if (!mods) {
    return value;
  }
  let v = value;
  for (const m of mods) {
    v = m.mode === 'add' ? v + m.delta : v * (1 + m.delta);
  }
  return v;
}

function riskIsOn(r: RiskOppT, opts: EvalOpts): boolean {
  if (opts.ignoreRisks) {
    return false;
  }
  const flag = opts.riskOn?.[r.id];
  return flag === undefined ? r.on : flag;
}

function buildItemNodes(ctx: BuildCtx): void {
  const { company, add, dep, val } = ctx;
  for (const item of company.items) {
    const x = itemKey(item.id);
    const cum = monthCum(item.seasonShare);
    const serviceCost = item.serviceCostPerUnit;

    add({
      id: `item.${x}.price`,
      label: `Giá thực thu ${item.name}`,
      unit: 'dong',
      tier: 1,
      deps: dep('price_delta'),
      integer: true,
      compute: (g) => Math.round(item.plan.netPrice * (1 + val(g, 'price_delta', 0))),
    });
    add({
      id: `item.${x}.unitCost`,
      label: `Giá vốn mỗi đơn vị ${item.name}`,
      unit: 'dong',
      tier: 1,
      deps: dep(
        'input_cost_delta',
        'input_cost_share',
        'input_cost_passthrough',
        'fx_delta',
        'fx_import_share',
        'energy_cost_delta',
        'energy_cost_share',
      ),
      integer: true,
      compute: (g) => {
        const delta = val(g, 'input_cost_delta', 0);
        const share = val(g, 'input_cost_share', 0);
        const pass = val(g, 'input_cost_passthrough', 0);
        // Tỷ giá chạm phần hàng nhập, giá năng lượng chạm phần năng lượng trong giá vốn; thiếu tỷ trọng thì không tác động.
        const fx = val(g, 'fx_delta', 0) * val(g, 'fx_import_share', 0);
        const energy = val(g, 'energy_cost_delta', 0) * val(g, 'energy_cost_share', 0);
        return Math.round(item.plan.unitCost * (1 + delta * share * (1 - pass) + fx * (1 - pass) + energy));
      },
    });
    const driverFactors = item.volumeDriver ? item.volumeDriver.factors : [];
    const growthDeps = !item.volumeDriver && !item.isNew && item.plan.volume > 0 ? dep('existing_growth_delta') : [];
    const returnDeps = item.returnable ? dep('ops.returnRate') : [];
    add({
      id: `item.${x}.demand`,
      label: `Nhu cầu ${item.name}`,
      unit: 'unit',
      tier: 1,
      deps: [...driverFactors, ...growthDeps, ...returnDeps],
      integer: true,
      compute: (g) => {
        let d: number;
        if (item.volumeDriver) {
          d = item.volumeDriver.perUnit;
          for (const f of item.volumeDriver.factors) {
            d *= g(f);
          }
        } else if (item.plan.volume === 0) {
          d = 0;
        } else {
          d = item.plan.volume;
          if (!item.isNew) {
            d *= 1 + val(g, 'existing_growth_delta', 0);
          }
        }
        if (item.returnable) {
          d *= 1 - val(g, 'ops.returnRate', 0);
        }
        return Math.max(0, Math.round(d));
      },
    });
    add({
      id: `item.${x}.unitMargin`,
      label: `Biên mỗi đơn vị ${item.name}`,
      unit: 'dong',
      tier: 1,
      deps: [`item.${x}.price`, `item.${x}.unitCost`],
      integer: true,
      compute: (g) => g(`item.${x}.price`) - g(`item.${x}.unitCost`) - serviceCost,
    });
    for (const k of MONTHS) {
      add({
        id: monthId(`item.${x}.demand`, k),
        label: `Nhu cầu ${item.name} tháng ${k}`,
        unit: 'unit',
        tier: 1,
        deps: [`item.${x}.demand`],
        integer: true,
        compute: (g) => splitMonth(g(`item.${x}.demand`), cum, k),
      });
    }
  }
}

function buildItemSales(ctx: BuildCtx): void {
  const { company, add } = ctx;
  for (const item of company.items) {
    const x = itemKey(item.id);
    const serviceCost = item.serviceCostPerUnit;
    const cum = monthCum(item.seasonShare);
    const S = item.billing.mode === 'upfront' ? item.billing.serviceMonths : 1;
    const upfront = item.billing.mode === 'upfront';
    // Tiền thu trước và giá vốn thu trước của năm gốc còn ghi nhận dồn sang năm kế hoạch.
    const legacy = upfront ? legacySpill(item.base.volume, item.base.netPrice, cum, S).byMonth : MONTHS.map(() => 0);
    const followsUpfront = upfront && item.costFollowsRevenue;
    const legacyCost = followsUpfront
      ? legacySpill(item.base.volume, item.base.unitCost + serviceCost, cum, S).byMonth
      : MONTHS.map(() => 0);
    for (const k of MONTHS) {
      add({
        id: monthId(`item.${x}.volume`, k),
        label: `Sản lượng bán ${item.name} tháng ${k}`,
        unit: 'unit',
        tier: 3,
        deps: [monthId(`item.${x}.demand`, k), monthId('capacity.factor', k)],
        integer: true,
        compute: (g) => {
          const d = g(monthId(`item.${x}.demand`, k));
          const f = g(monthId('capacity.factor', k));
          return f >= 1 ? d : Math.floor(d * f + 1e-9);
        },
      });
      add({
        id: monthId(`item.${x}.booked`, k),
        label: `Doanh số ${item.name} tháng ${k}`,
        unit: 'dong',
        tier: 3,
        deps: [monthId(`item.${x}.volume`, k), `item.${x}.price`],
        integer: true,
        compute: (g) => g(monthId(`item.${x}.volume`, k)) * g(`item.${x}.price`),
      });
      if (followsUpfront) {
        add({
          id: monthId(`item.${x}.bookedCost`, k),
          label: `Giá vốn phát sinh ${item.name} tháng ${k}`,
          unit: 'dong',
          tier: 3,
          deps: [monthId(`item.${x}.volume`, k), `item.${x}.unitCost`],
          integer: true,
          compute: (g) => g(monthId(`item.${x}.volume`, k)) * (g(`item.${x}.unitCost`) + serviceCost),
        });
      }
    }
    for (const k of MONTHS) {
      if (!upfront) {
        add({
          id: monthId(`item.${x}.revenue`, k),
          label: `Doanh thu ${item.name} tháng ${k}`,
          unit: 'dong',
          tier: 3,
          deps: [monthId(`item.${x}.booked`, k)],
          integer: true,
          compute: (g) => g(monthId(`item.${x}.booked`, k)),
        });
      } else {
        const deps: string[] = [];
        for (let j = Math.max(1, k - S + 1); j <= k; j++) {
          deps.push(monthId(`item.${x}.booked`, j));
        }
        add({
          id: monthId(`item.${x}.revenue`, k),
          label: `Doanh thu ghi nhận ${item.name} tháng ${k}`,
          unit: 'dong',
          tier: 3,
          deps,
          integer: true,
          compute: (g) => {
            let r = legacy[k - 1];
            for (let j = Math.max(1, k - S + 1); j <= k; j++) {
              r += recognizeStep(g(monthId(`item.${x}.booked`, j)), S, k - j);
            }
            return r;
          },
        });
      }
      if (followsUpfront) {
        const costDeps: string[] = [];
        for (let j = Math.max(1, k - S + 1); j <= k; j++) {
          costDeps.push(monthId(`item.${x}.bookedCost`, j));
        }
        add({
          id: monthId(`item.${x}.cogs`, k),
          label: `Giá vốn ${item.name} tháng ${k}`,
          unit: 'dong',
          tier: 3,
          deps: costDeps,
          integer: true,
          compute: (g) => {
            let c = legacyCost[k - 1];
            for (let j = Math.max(1, k - S + 1); j <= k; j++) {
              c += recognizeStep(g(monthId(`item.${x}.bookedCost`, j)), S, k - j);
            }
            return c;
          },
        });
      } else {
        const followsNonUpfront = item.costFollowsRevenue && item.plan.netPrice > 0;
        add({
          id: monthId(`item.${x}.cogs`, k),
          label: `Giá vốn ${item.name} tháng ${k}`,
          unit: 'dong',
          tier: 3,
          deps: followsNonUpfront
            ? [monthId(`item.${x}.revenue`, k), `item.${x}.unitCost`]
            : [monthId(`item.${x}.volume`, k), `item.${x}.unitCost`],
          integer: true,
          compute: (g) =>
            followsNonUpfront
              ? Math.round((g(monthId(`item.${x}.revenue`, k)) * (g(`item.${x}.unitCost`) + serviceCost)) / item.plan.netPrice)
              : g(monthId(`item.${x}.volume`, k)) * (g(`item.${x}.unitCost`) + serviceCost),
        });
      }
    }
    const annual = (prefix: string, label: string, unit: string, tier: number): void => {
      const ids = MONTHS.map((k) => monthId(`item.${x}.${prefix}`, k));
      add({
        id: `item.${x}.${prefix}`,
        label,
        unit,
        tier,
        deps: ids,
        integer: true,
        compute: (g) => ids.reduce((s, id) => s + g(id), 0),
      });
    };
    annual('volume', `Sản lượng bán ${item.name}`, 'unit', 3);
    annual('booked', `Doanh số ${item.name}`, 'dong', 3);
    annual('revenue', `Doanh thu ${item.name}`, 'dong', 3);
    annual('cogs', `Giá vốn ${item.name}`, 'dong', 3);
    add({
      id: `item.${x}.blocked`,
      label: `Sản lượng bị chặn ${item.name}`,
      unit: 'unit',
      tier: 3,
      deps: [`item.${x}.demand`, `item.${x}.volume`],
      integer: true,
      compute: (g) => g(`item.${x}.demand`) - g(`item.${x}.volume`),
    });
  }
}

function buildDerived(ctx: BuildCtx): void {
  for (const d of ctx.company.derived) {
    ctx.add({
      id: d.id,
      label: d.label,
      unit: d.unit,
      tier: -1,
      deps: d.args,
      compute: (g) => {
        const a = d.args.map((id) => g(id));
        switch (d.op) {
          case 'ratio':
            return a[1] === 0 ? 0 : a[0] / a[1];
          case 'sum':
            return a.reduce((s, v) => s + v, 0);
          case 'sub':
            return a[0] - (a[1] ?? 0);
          case 'mul':
            return a.reduce((s, v) => s * v, 1);
          case 'min':
            return Math.min(...a);
          case 'max':
            return Math.max(...a);
          default:
            return (d.offset ?? 0) + (d.scale ?? 1) * a[0];
        }
      },
    });
  }
}

function buildThresholds(ctx: BuildCtx): void {
  for (const t of ctx.company.thresholds) {
    ctx.add({
      id: `thr.${t.id}.value`,
      label: t.label,
      unit: t.unit,
      tier: 7,
      deps: [t.nodeId],
      compute: (g) => g(t.nodeId),
    });
    ctx.add({
      id: `thr.${t.id}.ok`,
      label: `${t.label} đạt ngưỡng`,
      unit: 'flag',
      tier: 7,
      deps: [`thr.${t.id}.value`],
      compute: (g) => {
        if (t.unmeasured) {
          return 1;
        }
        const v = g(`thr.${t.id}.value`);
        return (t.op === '>=' ? v >= t.limit - 1e-9 : v <= t.limit + 1e-9) ? 1 : 0;
      },
    });
  }
  const unmeasured = ctx.company.thresholds.filter((t) => t.unmeasured).length;
  if (unmeasured > 0) {
    ctx.add({
      id: 'thr.unmeasured',
      label: 'Số ngưỡng chưa đo được',
      unit: 'count',
      tier: 7,
      deps: [],
      compute: () => unmeasured,
    });
  }
  const oks = ctx.company.thresholds.map((t) => `thr.${t.id}.ok`);
  ctx.add({
    id: 'thr.violations',
    label: 'Số ngưỡng bị vi phạm',
    unit: 'count',
    tier: 7,
    deps: oks,
    compute: (g) => oks.reduce((s, id) => s + (g(id) ? 0 : 1), 0),
  });
}

/** Dựng toàn bộ nút của một doanh nghiệp. Thứ tự gọi không quan trọng vì đồ thị tự xếp theo topo. */
export function buildCompanySpecs(company: CompanyT, scenarioValues: Record<string, number>, selfNet: (() => number) | null): NodeSpec[] {
  const adapter = getAdapter(company.archetype);
  const specs: NodeSpec[] = [];
  const ids = new Set<string>();
  const assumptionIds = new Set(company.assumptions.map((a) => a.id));
  const ctx: BuildCtx = {
    company,
    adapter,
    specs,
    ids,
    assumptionIds,
    add: (spec) => {
      ids.add(spec.id);
      specs.push(spec);
    },
    has: (id) => ids.has(id),
    dep: (...list) => list.filter((id) => assumptionIds.has(id)),
    val: (g, id, def) => (assumptionIds.has(id) ? g(id) : def),
  };
  for (const a of company.assumptions) {
    ctx.add({
      id: a.id,
      label: a.label,
      unit: a.unit,
      tier: 0,
      deps: [],
      compute: () => (scenarioValues[a.id] === undefined ? a.value : scenarioValues[a.id]),
    });
  }
  buildItemNodes(ctx);
  buildCapacity(ctx);
  buildItemSales(ctx);
  buildCash(ctx);
  buildBridge(ctx);
  buildDerived(ctx);
  buildThresholds(ctx);
  ctx.add({
    id: 'risk.net',
    label: 'Rủi ro và cơ hội ròng lên lãi ròng',
    unit: 'dong',
    tier: 7,
    deps: ['pl.net'],
    integer: true,
    compute: (g) => (selfNet ? g('pl.net') - selfNet() : 0),
  });
  return specs;
}

/**
 * Chỉ các nút đầu vào gốc (giả định T0 và đơn giá, giá vốn, nhu cầu cả năm T1 của mặt hàng)
 * được khóa ghi đè trực tiếp để luôn bảo toàn khép kín cầu nối, trần năng lực và tổng 12 tháng = năm.
 * Với các nút kết quả phía sau (T2 đến T7), CEO dùng tìm ngược mục tiêu (Goal Seek).
 */
export function isEditableNodeId(company: CompanyT, nodeId: string): boolean {
  if (company.assumptions.some((a) => a.id === nodeId)) {
    return true;
  }
  for (const it of company.items) {
    const x = itemKey(it.id);
    if (
      nodeId === `item.${x}.price` ||
      nodeId === `item.${x}.unitCost` ||
      nodeId === `item.${x}.demand`
    ) {
      return true;
    }
  }
  return false;
}

/** Tính lại toàn đồ thị cho một doanh nghiệp, một kịch bản, một bộ ghi đè. */
export function evaluateCompany(company: CompanyT, opts: EvalOpts = {}): CompanyResult {
  const scenarioId: ScenarioId = opts.scenarioId ?? 'base';
  const scenario = company.scenarios.find((s) => s.id === scenarioId);
  const scenarioValues: Record<string, number> = {};
  const assumptionIds = new Set(company.assumptions.map((a) => a.id));
  if (scenario) {
    for (const key of Object.keys(scenario.overrides)) {
      if (!assumptionIds.has(key)) {
        throw new AopGraphError('unknown_node', `Kịch bản ghi đè giả định không có: ${key}`);
      }
      scenarioValues[key] = scenario.overrides[key];
    }
  }
  if (scenarioId === 'conservative' || scenarioId === 'stretch') {
    // Giả định anh/chị nêu là khoảng: thận trọng lấy đầu xấu, bứt phá lấy đầu tốt. Kịch bản đã ghi đè thì giữ nguyên.
    for (const a of company.assumptions) {
      if (!a.range || scenarioValues[a.id] !== undefined) {
        continue;
      }
      const takeLow = (scenarioId === 'conservative') === (a.worse !== 'high');
      scenarioValues[a.id] = Math.min(a.max, Math.max(a.min, takeLow ? a.range.low : a.range.high));
    }
  }
  let selfNetCache: number | undefined;
  const selfNet = (): number => {
    if (selfNetCache === undefined) {
      selfNetCache = evaluateCompany(company, { ...opts, ignoreRisks: true }).get('pl.net');
    }
    return selfNetCache;
  };
  const specs = buildCompanySpecs(company, scenarioValues, opts.ignoreRisks ? null : selfNet);
  const { order, tiers } = assertAcyclic(specs);
  const byId: Record<string, NodeSpec> = {};
  for (const s of specs) {
    byId[s.id] = s;
  }

  const mods: Record<string, Modifier[]> = {};
  for (const r of company.riskOpps) {
    if (!riskIsOn(r, opts)) {
      continue;
    }
    if (!byId[r.effect.nodeId]) {
      throw new AopGraphError('unknown_node', `Rủi ro cơ hội ${r.id} trỏ tới nút không có: ${r.effect.nodeId}`);
    }
    (mods[r.effect.nodeId] = mods[r.effect.nodeId] ?? []).push({ delta: r.effect.delta, mode: r.effect.mode, by: r.id });
  }
  const overrideByMap = new Map<string, string>();
  const lockedValues: Record<string, number> = {};
  if (!opts.ignoreMemory) {
    for (const o of company.memory.overrides) {
      lockedValues[o.nodeId] = o.value;
      overrideByMap.set(o.nodeId, o.by);
    }
  }
  for (const key of Object.keys(opts.overrides ?? {})) {
    lockedValues[key] = (opts.overrides as Record<string, number>)[key];
    if (!overrideByMap.has(key)) {
      overrideByMap.set(key, 'CEO');
    }
  }
  for (const key of Object.keys(lockedValues)) {
    if (!byId[key]) {
      throw new AopGraphError('unknown_node', `Ghi đè nút không có: ${key}`);
    }
    if (!isEditableNodeId(company, key)) {
      throw new AopGraphError(
        'not_editable',
        `Chỉ ghi đè trực tiếp trên giả định hoặc đầu vào mặt hàng (dùng Goal Seek cho nút kết quả): ${key}`,
      );
    }
  }

  const assumptionBounds = new Map(company.assumptions.map((a) => [a.id, a]));
  const clampNode = (id: string, raw: number, spec: NodeSpec): number => {
    let v = raw;
    const bound = assumptionBounds.get(id);
    if (bound) {
      v = Math.min(bound.max, Math.max(bound.min, v));
    } else if (id === 'capacity.ceiling' || /^item\.[a-z0-9_]+\.(price|unitCost|demand)$/.test(id)) {
      v = Math.max(0, v);
    }
    if (spec.integer) {
      v = Math.round(v);
    }
    return v;
  };

  const itemProvenanceMap = new Map<string, NodeProvenance>();
  for (const it of company.items) {
    const k = itemKey(it.id);
    const src: ProvenanceSource = it.source ?? (company.isDemo ? 'preset' : 'import');
    itemProvenanceMap.set(k, {
      source: src,
      ...(it.batchId ? { batchId: it.batchId } : {}),
    });
  }

  const mergeDepProvenance = (deps: string[], baseProv?: NodeProvenance): NodeProvenance => {
    const list: NodeProvenance[] = [];
    if (baseProv) {
      list.push(baseProv);
    }
    for (const d of deps) {
      const p = provenance[d];
      if (p) {
        list.push(p);
      }
    }
    const ceoHit = list.find((p) => p.source === 'ceo');
    if (ceoHit) {
      return { source: 'ceo', ...(ceoHit.lockedBy ? { lockedBy: ceoHit.lockedBy } : {}) };
    }
    const impHit = list.find((p) => p.source === 'import');
    if (impHit) {
      return { source: 'import', ...(impHit.batchId ? { batchId: impHit.batchId } : {}) };
    }
    if (list.some((p) => p.source === 'preset')) {
      return { source: 'preset' };
    }
    return { source: company.isDemo ? 'preset' : 'derived' };
  };

  const values: Record<string, number> = {};
  const provenance: Record<string, NodeProvenance> = {};
  const modified: string[] = [];
  for (const id of order) {
    const spec = byId[id];
    if (Object.prototype.hasOwnProperty.call(lockedValues, id)) {
      values[id] = clampNode(id, lockedValues[id], spec);
      provenance[id] = {
        source: 'ceo',
        lockedBy: overrideByMap.get(id) ?? 'CEO',
      };
      continue;
    }
    const allowed = new Set(spec.deps);
    const getter = (dep: string): number => {
      if (!allowed.has(dep)) {
        throw new AopGraphError('missing_dep', `Nút ${id} đọc ${dep} nhưng chưa khai báo phụ thuộc`);
      }
      return values[dep];
    };
    let v = spec.compute(getter);
    const m = mods[id];
    if (m) {
      v = applyModifiers(v, m);
      modified.push(id);
    }
    values[id] = clampNode(id, v, spec);

    const aBound = assumptionBounds.get(id);
    if (aBound) {
      const scenarioOverrode = scenarioValues[id] !== undefined && scenarioValues[id] !== aBound.value;
      provenance[id] = {
        source: scenarioOverrode ? aBound.source : aBound.source,
        ...(aBound.batchId ? { batchId: aBound.batchId } : {}),
        ...(aBound.prov ? { prov: aBound.prov } : {}),
      };
    } else {
      const itemMatch = /^item\.([a-z0-9_]+)\./.exec(id);
      const itemBaseProv = itemMatch ? itemProvenanceMap.get(itemMatch[1]) : undefined;
      provenance[id] = mergeDepProvenance(spec.deps, itemBaseProv);
    }
  }

  return {
    company,
    scenarioId,
    order,
    tiers,
    values,
    specs: byId,
    provenance,
    locked: Object.keys(lockedValues),
    modified,
    has: (id) => Object.prototype.hasOwnProperty.call(values, id),
    get: (id) => {
      const v = values[id];
      if (v === undefined) {
        throw new AopGraphError('unknown_node', `Không có nút: ${id}`);
      }
      return v;
    },
  };
}
