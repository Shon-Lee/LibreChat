import { BRIDGE_COMPONENTS, computeMilestoneBridge, computeMrrBridge, computePvmBridge } from '../bridge';
import { evaluateCompany } from '../graph';
import { PRESET_LIST, PRESETS, SCENARIOS, asArchetype, run } from '../__fixtures__/helpers';
import type { BridgeItem } from '../bridge';

const lines: BridgeItem[] = [
  { id: 'a', isNew: false, v0: 1000, p0: 100, v1: 1180, p1: 104 },
  { id: 'b', isNew: false, v0: 400, p0: 250, v1: 330, p1: 241 },
  { id: 'c', isNew: false, v0: 90, p0: 900, v1: 140, p1: 931 },
  { id: 'n', isNew: true, v0: 0, p0: 0, v1: 77, p1: 333 },
];
const closing = lines.reduce((s, l) => s + l.v1 * l.p1, 0);

jest.setTimeout(120000);

describe('bridge maths', () => {
  it('closes the price volume mix bridge to 0 dong', () => {
    const b = computePvmBridge(lines);
    expect(b.base + b.volume + b.price + b.mix + b.newItem).toBe(closing);
    expect(b.rounding).toBeLessThanOrEqual(1);
    expect(b.newItem).toBe(77 * 333);
  });

  it('closes the recurring revenue bridge to 0 dong and signs churn and contraction negative', () => {
    const b = computeMrrBridge(lines);
    expect(b.closing).toBe(closing);
    expect(b.churn).toBeLessThanOrEqual(0);
    expect(b.contraction).toBeLessThanOrEqual(0);
    expect(b.expansion).toBeGreaterThan(0);
  });

  it('closes the milestone bridge to 0 dong including scope, shift and billable hours', () => {
    const b = computeMilestoneBridge(lines, { scopeChange: 1_234_567, milestoneShift: -400_000, billableExtra: 90_001 });
    expect(b.closing).toBe(closing + 1_234_567 - 400_000 + 90_001);
    expect(b.shift).toBe(-400_000);
  });
});

describe('bridge closes in the graph', () => {
  it.each(PRESET_LIST.flatMap((id) => SCENARIOS.map((s) => [id, s] as const)))('%s / %s bridge.gap is within 1 dong', (id, s) => {
    const r = run(id, s);
    expect(Math.abs(r.get('bridge.gap'))).toBeLessThanOrEqual(1);
    expect(r.get('bridge.base') + r.get('bridge.total')).toBe(r.get('bridge.closing'));
    expect(r.get('bridge.closing')).toBe(r.get('pl.revenue'));
  });

  it('uses pvm for the three presets and exposes the deferral component for prepaid tuition', () => {
    for (const id of PRESET_LIST) {
      const r = run(id);
      expect(BRIDGE_COMPONENTS.pvm.filter((c) => c !== 'newItem').every((c) => r.has(`bridge.${c}`))).toBe(true);
      // Phần "do mặt hàng mới" chỉ có khi công ty có mặt hàng mới, không hiện dòng 0.
      expect(r.has('bridge.newItem')).toBe(PRESETS[id].items.some((it) => it.isNew));
    }
    expect(run('english-center').get('bridge.deferral')).not.toBe(0);
    expect(run('phu-an').get('bridge.deferral')).toBe(0);
  });

  it.each(SCENARIOS.map((s) => [s]))('mrr kind closes in the graph for %s', (s) => {
    const r = evaluateCompany(asArchetype(PRESETS['retail-chain'], 'saas'), { scenarioId: s });
    expect(r.get('bridge.gap')).toBe(0);
    expect(BRIDGE_COMPONENTS.mrr.every((c) => r.has(`bridge.${c}`))).toBe(true);
  });

  it.each(SCENARIOS.map((s) => [s]))('milestone kind closes in the graph for %s with scope, shift and billable inputs', (s) => {
    const extra = [
      { id: 'ms.scopeChange', label: 'Phạm vi', unit: 'dong', value: 3_000_000_000, min: -9e9, max: 9e9, source: 'preset' as const },
      { id: 'ms.milestoneShift', label: 'Dời mốc', unit: 'dong', value: -1_000_000_000, min: -9e9, max: 9e9, source: 'preset' as const },
      { id: 'ms.billableExtra', label: 'Giờ thêm', unit: 'dong', value: 500_000_000, min: -9e9, max: 9e9, source: 'preset' as const },
    ];
    const company = asArchetype(PRESETS['phu-an'], 'project_agency', extra);
    const r = evaluateCompany(company, { scenarioId: s });
    expect(r.get('bridge.gap')).toBe(0);
    expect(r.get('bridge.scope')).not.toBe(0);
    const plain = evaluateCompany(asArchetype(PRESETS['phu-an'], 'project_agency'), { scenarioId: s });
    expect(r.get('pl.revenue') - plain.get('pl.revenue')).toBe(2_500_000_000);
  });
});
