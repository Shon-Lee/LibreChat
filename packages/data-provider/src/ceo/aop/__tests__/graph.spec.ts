import { assertAcyclic, AopGraphError, evaluateCompany } from '../graph';
import { Assumption, CashEvent, ItemSnapshot } from '../schema';
import { PRESET_LIST, PRESETS, clone, run } from '../__fixtures__/helpers';
import type { NodeSpec } from '../core';

const node = (id: string, deps: string[], tier = -1): NodeSpec => ({ id, label: id, unit: 'dong', tier, deps, compute: () => 0 });

jest.setTimeout(120000);

describe('acyclic graph', () => {
  it('orders nodes topologically and keeps tiers monotone', () => {
    const { order, tiers } = assertAcyclic([node('c', ['b']), node('a', [], 0), node('b', ['a'])]);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(tiers.c).toBeGreaterThanOrEqual(tiers.b);
  });

  it('rejects cycles, missing deps, duplicates and downward tier reads', () => {
    expect(() => assertAcyclic([node('a', ['b']), node('b', ['a'])])).toThrow(AopGraphError);
    expect(() => assertAcyclic([node('a', ['zz'])])).toThrow(/chưa có/);
    expect(() => assertAcyclic([node('a', []), node('a', [])])).toThrow(/trùng/);
    expect(() => assertAcyclic([node('a', [], 5), node('b', ['a'], 2)])).toThrow(/tầng/);
  });

  it.each(PRESET_LIST.map((id) => [id]))('builds %s without a cycle and spans T0 to T7', (id) => {
    const r = run(id);
    const tiers = new Set(Object.values(r.tiers));
    for (const t of [0, 1, 3, 4, 5, 6, 7]) {
      expect(tiers.has(t)).toBe(true);
    }
    expect(r.order.length).toBe(Object.keys(r.values).length);
  });

  it('evaluates derived formula nodes declared as data', () => {
    const company = clone(PRESETS['phu-an']);
    company.derived.push({ id: 'bad.node', label: 'x', unit: 'ratio', op: 'sum', args: ['pl.net'] });
    company.thresholds[0].nodeId = 'bad.node';
    expect(evaluateCompany(company).get('bad.node')).toBe(evaluateCompany(company).get('pl.net'));
  });

  it('refuses scenario or lock targets that are not nodes', () => {
    const company = clone(PRESETS['phu-an']);
    expect(() => evaluateCompany(company, { overrides: { 'no.such.node': 1 } })).toThrow(AopGraphError);
    company.scenarios[1].overrides = { 'no.such.assumption': 1 };
    expect(() => evaluateCompany(company)).toThrow(/không có/);
  });
});

describe('schema', () => {
  it('requires every cash event to be one_off or recurring', () => {
    const ok = { id: 'a', month: 3, amount: 5, kind: 'one_off', category: 'capex', label: 'x', sourceNode: 'cash.capex.oneOff.month.3' };
    expect(CashEvent.safeParse(ok).success).toBe(true);
    expect(CashEvent.safeParse({ ...ok, kind: 'yearly' }).success).toBe(false);
    expect(CashEvent.safeParse({ ...ok, amount: 1.5 }).success).toBe(false);
  });

  it('keeps assumptions inside their bounds and net price near list after discounts', () => {
    expect(Assumption.safeParse({ id: 'x', label: 'x', unit: 'u', value: 5, min: 0, max: 1, source: 'ceo' }).success).toBe(false);
    const snap = { volume: 1, listPrice: 1000, discountRate: 0.1, channelFeeRate: 0.1, netPrice: 810, unitCost: 1 };
    expect(ItemSnapshot.safeParse(snap).success).toBe(true);
    expect(ItemSnapshot.safeParse({ ...snap, netPrice: 1000 }).success).toBe(false);
  });
});
