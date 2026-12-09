import { withThresholdLimit } from '../adapters';
import { cashEvents } from '../cash';
import { evaluateCompany } from '../graph';
import {
  applyTabularItemsToCompany,
  isOwnStoreChannelGroup,
  parseDelimitedAopText,
} from '../tabular';
import { PRESETS, SCENARIOS, clone, evalWith, run } from '../__fixtures__/helpers';

jest.setTimeout(120000);

describe('capacity ceiling', () => {
  it('lets the Phú An stretch scenario breach the ceiling and caps sold volume', () => {
    const base = run('phu-an', 'base');
    const stretch = run('phu-an', 'stretch');
    expect(base.get('capacity.breach')).toBe(0);
    expect(base.get('capacity.peakUtil')).toBeLessThanOrEqual(0.97);
    expect(stretch.get('capacity.breach')).toBe(1);
    expect(stretch.get('capacity.peakUtil')).toBeGreaterThan(1);
    expect(stretch.get('capacity.blockedUnits')).toBeGreaterThan(0);
    const c = PRESETS['phu-an'];
    for (let k = 1; k <= 12; k++) {
      let sold = 0;
      for (const it of c.items) {
        sold += stretch.get(`item.${it.id.toLowerCase()}.volume.month.${k}`) * (c.capacity.usagePerUnit[it.id] ?? 0);
      }
      expect(sold).toBeLessThanOrEqual(stretch.get(`capacity.ceiling.month.${k}`) + 1e-6);
    }
    expect(stretch.get('capacity.firstBreachMonth')).toBeGreaterThan(0);
  });

  it('reports the expansion capex needed and unblocks volume once the expansion is bought', () => {
    const stretch = run('phu-an', 'stretch');
    expect(stretch.get('capacity.capexNeeded')).toBeGreaterThan(0);
    const expanded = evalWith('phu-an', { scenarioId: 'stretch', overrides: { 'expand.line2': 1 } });
    expect(expanded.get('capacity.blockedUnits')).toBeLessThan(stretch.get('capacity.blockedUnits'));
    expect(expanded.get('cash.capex.oneOff')).toBeLessThan(stretch.get('cash.capex.oneOff'));
  });

  it('breaches for the education and retail stretch scenarios as well', () => {
    expect(run('english-center', 'stretch').get('capacity.breach')).toBe(1);
    expect(run('retail-chain', 'stretch').get('capacity.breach')).toBe(1);
    expect(run('english-center', 'base').get('capacity.breach')).toBe(0);
  });
});

describe('working capital traps', () => {
  it('books prepaid tuition as deferred revenue in cash and measures its share of cash', () => {
    const r = run('english-center');
    const events = cashEvents(r).filter((e) => e.category === 'deferred_revenue_in');
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => e.kind === 'recurring')).toBe(true);
    expect(r.get('wc.deferredShareOfCash')).toBeGreaterThan(0.5);
    const poorer = evalWith('english-center', { overrides: { opening_cash: 14_000_000_000 } });
    expect(poorer.get('wc.deferredShareOfCash')).toBeGreaterThan(r.get('wc.deferredShareOfCash'));
    expect(poorer.get('thr.violations')).toBeGreaterThan(r.get('thr.violations'));
  });

  it('recognises prepaid revenue later than it is booked while cogs follows revenue', () => {
    const r = run('english-center');
    expect(r.get('item.e01.booked')).not.toBe(r.get('item.e01.revenue'));
    const booked = Array.from({ length: 12 }, (_, i) => r.get(`item.e03.booked.month.${i + 1}`));
    const rec = Array.from({ length: 12 }, (_, i) => r.get(`item.e03.revenue.month.${i + 1}`));
    expect(Math.max(...booked)).toBeGreaterThan(Math.max(...rec));
  });

  it('keeps the retail inventory trap and the Phú An receivable release as one off cash', () => {
    expect(run('retail-chain').get('cash.workingCapital.oneOff')).toBeGreaterThan(0);
    expect(run('phu-an').get('cash.workingCapital.oneOff')).toBeGreaterThan(0);
    expect(run('retail-chain').get('thr.t2.ok')).toBe(0);
  });
});

describe('Phú An stress', () => {
  it('drops runway to the 1.893-month stress reference with dso 46, paper +15%, 3 cold customers and capex in month 1', () => {
    const stress = evalWith('phu-an', {
      overrides: { dso_days: 46, input_cost_delta: 0.15, cold_customers: 3, 'capex.coating_cluster.month': 1 },
    });
    expect(run('phu-an').get('cash.minRunwayMonths')).toBeGreaterThanOrEqual(2.2);
    expect(stress.get('cash.minRunwayMonths')).toBeCloseTo(1.893, 2);
    expect(['t1', 't2', 't3', 't4', 't5'].map((id) => stress.get(`thr.${id}.ok`))).toEqual([0, 0, 1, 1, 1]);
  });
});

describe('scenarios are real assumption overrides', () => {
  it('orders net profit conservative < base < stretch for every preset and never multiplies revenue', () => {
    for (const id of ['phu-an', 'english-center', 'retail-chain'] as const) {
      const nets = SCENARIOS.map((s) => run(id, s).get('pl.net'));
      expect(nets[0]).toBeLessThan(nets[1]);
      expect(nets[1]).toBeLessThan(nets[2]);
      const keys = PRESETS[id].scenarios.flatMap((s) => Object.keys(s.overrides));
      expect(keys.every((k) => PRESETS[id].assumptions.some((a) => a.id === k))).toBe(true);
    }
    expect(run('phu-an').get('pl.net')).toBeGreaterThan(16_000_000_000);
    expect(run('phu-an').get('pl.net')).toBeLessThan(17_200_000_000);
  });

  it('matches the Phú An golden revenue references (212.05 / 242.00 / 268.04 billion VND within 0.1B)', () => {
    const cons = run('phu-an', 'conservative');
    const base = run('phu-an', 'base');
    const stretch = run('phu-an', 'stretch');
    expect(Math.abs(cons.get('pl.revenue') - 212_050_000_000)).toBeLessThanOrEqual(100_000_000);
    expect(Math.abs(base.get('pl.revenue') - 242_000_000_000)).toBeLessThanOrEqual(100_000_000);
    expect(Math.abs(stretch.get('pl.revenue') - 268_040_000_000)).toBeLessThanOrEqual(100_000_000);
    expect(stretch.get('capacity.breach')).toBe(1);
    expect(stretch.get('capacity.blockedUnits')).toBeGreaterThan(0);
  });
});

describe('Codex P3-P5 audit fixes (retail channel CSV, dynamic threshold wording, MISA import, per-node provenance)', () => {
  it('scores own-store-only retail CSV at 0% external channel concentration and computes exact single-platform share for mixed channels', () => {
    const storeCsv = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm',
      'Coat,12000,15000,650000,390000,Cửa hàng',
      'Pants,9000,11500,520000,310000,Cửa hàng',
    ].join('\n');
    const parsedStore = parseDelimitedAopText(storeCsv);
    expect(parsedStore.ok).toBe(true);
    if (parsedStore.ok) {
      const storeCompany = applyTabularItemsToCompany(PRESETS['retail-chain'], parsedStore.rows, 'bat_store');
      const storeEval = evaluateCompany(storeCompany);
      expect(storeEval.get('conc.topChannel')).toBe(0);
      expect(storeEval.get('thr.t4.ok')).toBe(1);
      expect(storeEval.provenance['pl.revenue']).toEqual({ source: 'import', batchId: 'bat_store' });
      // Independent preset assumption keeps preset provenance, not falsely attributed to bat_store
      expect(storeEval.provenance['ops.returnRate']).toEqual({ source: 'preset' });
    }

    const mixedCsv = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm',
      'Coat,10000,10000,1000000,600000,Cửa hàng',
      'Bag,5000,5000,1000000,600000,Sàn Shopee',
      'Shoes,5000,5000,1000000,600000,Sàn Lazada',
    ].join('\n');
    const parsedMixed = parseDelimitedAopText(mixedCsv);
    expect(parsedMixed.ok).toBe(true);
    if (parsedMixed.ok) {
      const mixedCompany = applyTabularItemsToCompany(PRESETS['retail-chain'], parsedMixed.rows, 'bat_mix');
      const mixedEval = evaluateCompany(mixedCompany);
      // Total ~19.55B (after 4.5% returnRate on external items); each external platform is ~24.4% <= 40%
      expect(mixedEval.get('conc.topChannel')).toBeGreaterThan(0.2);
      expect(mixedEval.get('conc.topChannel')).toBeLessThan(0.3);
      expect(mixedEval.get('thr.t4.ok')).toBe(1);
    }
  });

  it('parses semicolon MISA VTHH export with plain title lines (no trailing separators), thousand separators, and footer rows', () => {
    const misaPlainTitle = [
      'BÁO CÁO TỔNG HỢP BÁN HÀNG MISA',
      'Mã hàng;Tên VTHH;Số lượng;Đơn giá bán;Đơn giá vốn;Nhóm VTHH',
      'SP01;Coat;1.000;65.000;39.000;Cửa hàng',
    ].join('\n');
    const parsedPlain = parseDelimitedAopText(misaPlainTitle);
    expect(parsedPlain.ok).toBe(true);
    if (parsedPlain.ok) {
      expect(parsedPlain.format).toBe('misa');
      expect(parsedPlain.rows).toHaveLength(1);
      expect(parsedPlain.rows[0].baseVolume).toBe(1000);
      expect(parsedPlain.rows[0].netPrice).toBe(65000);
      expect(parsedPlain.rows[0].group).toBe('Cửa hàng');
    }

    const misaWithCommaInTitle = [
      'CÔNG TY TNHH HOA MAI, CHI NHÁNH TP.HCM',
      'BÁO CÁO TỔNG HỢP BÁN HÀNG MISA',
      'Mã hàng;Tên VTHH;ĐVT;Số lượng;SL kế hoạch;Đơn giá bán;Đơn giá vốn;Nhóm VTHH',
      'SP01;Thùng carton 5 lớp;Thùng;120.000;150.000;12.500,00;9.200,00;Khách xưởng',
      'SP02;Hộp giấy in offset;Hộp;80.000;95.000;18.000,00;13.100,00;Khách xưởng',
      'Tổng cộng;;;200.000;245.000;;;',
    ].join('\n');
    const parsed = parseDelimitedAopText(misaWithCommaInTitle);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.format).toBe('misa');
      expect(parsed.rows).toHaveLength(2);
      expect(parsed.rows[0].planVolume).toBe(150000);
      expect(parsed.rows[0].netPrice).toBe(12500);
    }
  });

  it('preserves product group and explicit sales channel in either column order, classifies Cửa hàng Shopee as external, and rejects unrelated headers', () => {
    const groupThenChannel = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
      'coat,1000,1000,450,1,Clothing,Cửa hàng',
      'pants,1000,1000,400,1,Clothing,Shopee',
      'dress,1000,1000,150,1,Clothing,Lazada',
    ].join('\n');
    const channelThenGroup = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Kênh,Nhóm',
      'coat,1000,1000,450,1,Cửa hàng,Clothing',
      'pants,1000,1000,400,1,Shopee,Clothing',
      'dress,1000,1000,150,1,Lazada,Clothing',
    ].join('\n');

    const p1 = parseDelimitedAopText(groupThenChannel);
    const p2 = parseDelimitedAopText(channelThenGroup);
    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    if (p1.ok && p2.ok) {
      const c1 = applyTabularItemsToCompany(PRESETS['retail-chain'], p1.rows, 'b1');
      const c2 = applyTabularItemsToCompany(PRESETS['retail-chain'], p2.rows, 'b2');
      expect(c1.items.map((it) => it.group)).toEqual(['Clothing', 'Clothing', 'Clothing']);
      expect(c2.items.map((it) => it.group)).toEqual(['Clothing', 'Clothing', 'Clothing']);
      expect(c1.items.map((it) => it.channel)).toEqual(['Cửa hàng', 'Shopee', 'Lazada']);
      expect(c2.items.map((it) => it.channel)).toEqual(['Cửa hàng', 'Shopee', 'Lazada']);

      const e1 = evaluateCompany(c1);
      const e2 = evaluateCompany(c2);
      expect(e1.get('pl.revenue')).toBe(975_250);
      expect(e1.get('conc.topChannel')).toBeCloseTo(382_000 / 975_250, 6);
      expect(e1.get('thr.t4.ok')).toBe(1);
      expect(e2.get('conc.topChannel')).toBeCloseTo(e1.get('conc.topChannel'), 9);
      expect(e2.get('thr.t4.ok')).toBe(1);
    }

    expect(isOwnStoreChannelGroup('Cửa hàng Shopee')).toBe(false);
    expect(isOwnStoreChannelGroup('Cửa hàng')).toBe(true);

    // Grouping marketplace aliases (Shopee + Cửa hàng Shopee) crosses the 40% threshold (48.9618%, fail)
    const aliasBreachCsv = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
      'coat,1000,1000,450,1,Clothing,Cửa hàng',
      'pants,1000,1000,200,1,Clothing,Shopee',
      'dress,1000,1000,300,1,Clothing,Cửa hàng Shopee',
      'shorts,1000,1000,50,1,Clothing,Lazada',
    ].join('\n');
    const parsedAlias = parseDelimitedAopText(aliasBreachCsv);
    expect(parsedAlias.ok).toBe(true);
    if (parsedAlias.ok) {
      const aliasCompany = applyTabularItemsToCompany(PRESETS['retail-chain'], parsedAlias.rows, 'b_alias');
      expect(aliasCompany.items.map((it) => it.channel)).toEqual([
        'Cửa hàng',
        'Shopee',
        'Cửa hàng Shopee',
        'Lazada',
      ]);
      const aliasEval = evaluateCompany(aliasCompany);
      expect(aliasEval.get('pl.revenue')).toBe(975_250);
      expect(aliasEval.get('conc.topChannel')).toBeCloseTo(477_500 / 975_250, 6);
      expect(aliasEval.get('thr.t4.ok')).toBe(0);
    }

    // Distinct distributor names containing words like "Hàng" (Đại lý Hàng Việt vs Đại lý Việt) must NOT merge (29.3771%, pass)
    const distinctDistributorsCsv = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
      'coat,1000,1000,450,1,Clothing,Cửa hàng',
      'pants,1000,1000,200,1,Clothing,Đại lý Hàng Việt',
      'dress,1000,1000,300,1,Clothing,Đại lý Việt',
      'shorts,1000,1000,50,1,Clothing,Lazada',
    ].join('\n');
    const parsedDist = parseDelimitedAopText(distinctDistributorsCsv);
    expect(parsedDist.ok).toBe(true);
    if (parsedDist.ok) {
      const distCompany = applyTabularItemsToCompany(PRESETS['retail-chain'], parsedDist.rows, 'b_dist');
      const distEval = evaluateCompany(distCompany);
      expect(distEval.get('pl.revenue')).toBe(975_250);
      expect(distEval.get('conc.topChannel')).toBeCloseTo(286_500 / 975_250, 6);
      expect(distEval.get('thr.t4.ok')).toBe(1);
    }

    const unrelated = parseDelimitedAopText('Vendor,Phone,Number,Input,Output\nWidgets,1,2,10000,5000');
    expect(unrelated.ok).toBe(false);
  });

  it('synchronizes threshold label and reason whenever a company customizes a threshold limit', () => {
    const eduT4 = PRESETS['english-center'].thresholds.find((t) => t.id === 't4')!;
    const updated45 = withThresholdLimit(eduT4, 0.45);
    expect(updated45.limit).toBe(0.45);
    expect(updated45.label).toContain('45%');
    expect(updated45.label).not.toContain('75%');
    expect(updated45.reason).toContain('55%');
    expect(updated45.reason).not.toContain('25%');

    const t5 = PRESETS['phu-an'].thresholds.find((t) => t.id === 't5')!;
    const updatedT5 = withThresholdLimit(t5, 5_000_000_000);
    expect(updatedT5.label).toContain('5,0 tỷ');
    expect(updatedT5.reason).toContain('5,0 tỷ');
    expect(withThresholdLimit(updatedT5, 0).label).toBe('Dòng tiền cả năm không âm');
  });

  it('populates provenance on every evaluated node in the DAG', () => {
    const r = run('phu-an');
    expect(Object.keys(r.provenance).length).toBe(r.order.length);
    for (const id of r.order) {
      expect(['preset', 'import', 'ceo', 'derived']).toContain(r.provenance[id].source);
    }
  });
});

describe('Codex P1/P2 audit invariants (override safety, 180-day WC, upfront COGS invariance, canonical aliases)', () => {
  it('rejects direct overrides on downstream rollup nodes while preserving reconciliation on driver overrides', () => {
    const company = clone(PRESETS['phu-an']);
    expect(() => evaluateCompany(company, { overrides: { 'pl.net': 20_000_000_000 } })).toThrow(/not_editable|Chỉ ghi đè/);
    expect(() => evaluateCompany(company, { overrides: { 'item.m01.volume': 99_999_999 } })).toThrow(/not_editable|Chỉ ghi đè/);
    expect(() => evaluateCompany(company, { overrides: { 'item.m01.volume.month.1': 9_999_999 } })).toThrow(/not_editable|Chỉ ghi đè/);

    const demandOverride = evaluateCompany(company, {
      overrides: { 'item.m01.demand': 8_000_000, 'item.m01.price': 8600.4 },
    });
    expect(Number.isInteger(demandOverride.get('item.m01.price'))).toBe(true);
    expect(demandOverride.get('bridge.gap')).toBe(0);
    const monthlySum = Array.from({ length: 12 }, (_, i) => demandOverride.get(`pl.revenue.month.${i + 1}`)).reduce(
      (s, v) => s + v,
      0,
    );
    expect(monthlySum).toBe(demandOverride.get('pl.revenue'));
  });

  it('scales receivables beyond 90 days up to 180 days without silent capping', () => {
    const dso91 = evalWith('phu-an', { overrides: { dso_days: 91 } });
    const dso120 = evalWith('phu-an', { overrides: { dso_days: 120 } });
    expect(dso120.get('wc.ar.month.12')).toBeGreaterThan(dso91.get('wc.ar.month.12'));
  });

  it('keeps upfront-tuition COGS invariant when repricing a course and exposes gross upfrontReceipts', () => {
    const base = run('english-center');
    const repriced = evalWith('english-center', { overrides: { 'item.e01.price': 22_000_000 } });
    expect(repriced.get('pl.revenue')).toBeGreaterThan(base.get('pl.revenue'));
    expect(repriced.get('pl.cogs')).toBe(base.get('pl.cogs'));
    expect(base.get('cash.upfrontReceipts')).toBeGreaterThan(0);
  });

  it('exposes canonical Spec 4.4 and annual budget nodes', () => {
    const r = run('phu-an');
    expect(r.get('cash.runwayMonths')).toBe(r.get('cash.minRunwayMonths'));
    expect(r.get('cash.netAnnualDelta')).toBe(r.get('cash.netAnnual'));
    expect(r.get('bridge.revenue.q1') + r.get('bridge.revenue.q2') + r.get('bridge.revenue.q3') + r.get('bridge.revenue.q4')).toBe(
      r.get('pl.revenue'),
    );
    expect(r.get('budget.opex')).toBeGreaterThan(0);
    expect(r.get('capex.total')).toBeGreaterThan(0);
  });
});

describe('risks, opportunities and CEO overrides are graph inputs', () => {
  const cases = (['phu-an', 'english-center', 'retail-chain'] as const).flatMap((id) =>
    PRESETS[id].riskOpps.map((r) => [id, r.id] as const),
  );

  it.each(cases)('%s toggling %s moves P&L, cash and a threshold value', (id, rid) => {
    const off = evalWith(id, { scenarioId: 'stretch', riskOn: { [rid]: false } });
    const on = evalWith(id, { scenarioId: 'stretch', riskOn: { [rid]: true } });
    const lever = PRESETS[id].riskOpps.find((r) => r.id === rid)?.effect.nodeId ?? '';
    const workingCapitalOnly = /^(dso_days|dio_days|dpo_days|wc\.deadStockRate)$/.test(lever);
    expect(on.get('pl.net') !== off.get('pl.net')).toBe(!workingCapitalOnly);
    expect(on.get('cash.netAnnual')).not.toBe(off.get('cash.netAnnual'));
    const moved = PRESETS[id].thresholds.some((t) => on.get(`thr.${t.id}.value`) !== off.get(`thr.${t.id}.value`));
    expect(moved).toBe(true);
    expect(on.get('risk.net') !== 0).toBe(!workingCapitalOnly);
    expect(off.get('risk.net')).toBe(0);
  });

  it('applies a CeoOverride to the node, beating the scenario and any risk', () => {
    const company = clone(PRESETS['phu-an']);
    const plain = evaluateCompany(company);
    company.memory.overrides.push({ nodeId: 'dso_days', value: 60, by: 'ceo', at: '2026-12-09T08:00:00.000Z' });
    const locked = evaluateCompany(company);
    expect(locked.get('dso_days')).toBe(60);
    expect(locked.locked).toContain('dso_days');
    expect(locked.get('pl.net')).toBe(plain.get('pl.net'));
    expect(locked.get('cash.netAnnual')).not.toBe(plain.get('cash.netAnnual'));
    expect(locked.get('thr.t2.value')).not.toBe(plain.get('thr.t2.value'));
    const withRisk = evaluateCompany(company, { riskOn: { r4: true } });
    expect(withRisk.get('dso_days')).toBe(60);
    const price = clone(PRESETS['phu-an']);
    price.memory.overrides.push({ nodeId: 'item.m01.price', value: 17000, by: 'ceo', at: '2026-12-09T08:00:00.000Z' });
    const repriced = evaluateCompany(price);
    expect(repriced.get('pl.net')).not.toBe(plain.get('pl.net'));
    expect(repriced.get('pl.revenue')).not.toBe(plain.get('pl.revenue'));
    expect(evaluateCompany(price, { ignoreMemory: true }).get('pl.net')).toBe(plain.get('pl.net'));
  });
});
