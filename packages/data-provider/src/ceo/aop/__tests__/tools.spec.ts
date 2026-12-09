import fs from 'fs';
import path from 'path';
import { computeGraphDelta } from '../delta';
import { explain, summarize } from '../explain';
import { fmtMoney, fmtMonths, fmtNumber, fmtPct, fmtByUnit, fmtDateVN, parseValidDateVN } from '../format';
import { goalForward, goalSeek } from '../goalseek';
import { riskImpacts } from '../risk';
import { PRESETS, run } from '../__fixtures__/helpers';

jest.setTimeout(120000);

describe('explain', () => {
  it('writes Vietnamese from computed numbers and flips wording with the sign of the change', () => {
    const base = run('phu-an', 'base');
    const stretch = run('phu-an', 'stretch');
    const up = explain(stretch, base).join('\n');
    const down = explain(base, stretch).join('\n');
    expect(up).toContain('lãi ròng tăng');
    expect(up).toContain('ngắn đi');
    expect(down).toContain('lãi ròng giảm');
    expect(down).toContain('dài thêm');
    expect(up).toContain(fmtMoney(stretch.get('pl.net')));
    expect(up).toMatch(/vượt mức tối đa/);
    expect(explain(base).join('\n')).toMatch(/Lúc bận nhất, xưởng dùng/);
    expect(explain(base, base).join('\n')).toContain('không đổi');
  });

  it('summarises the headline numbers', () => {
    const s = summarize(run('retail-chain'));
    expect(s['pl.revenue']).toBeGreaterThan(0);
    expect(Object.keys(s)).toContain('cash.minRunwayMonths');
  });
});

describe('format', () => {
  it('uses one money formatter in Vietnamese style', () => {
    expect(fmtMoney(16_600_000_000)).toBe('16,6 tỷ');
    expect(fmtMoney(2_500_000)).toBe('2,5 triệu');
    expect(fmtMoney(950)).toBe('950 đồng');
    expect(fmtMoney(-1_250_000_000, { signed: true })).toBe('-1,3 tỷ');
    expect(fmtMoney(1_250_000_000, { unit: 'trieu', digits: 0 })).toBe('1.250 triệu');
    expect(fmtNumber(1234567.891, 2)).toBe('1.234.567,89');
    expect(fmtMonths(2.25)).toBe('2,3 tháng');
    expect(fmtPct(0.075)).toBe('7,5%');
    expect(fmtByUnit(0.4, 'ratio')).toBe('40,0%');
    expect(fmtByUnit(1, 'flag')).toBe('có');
    expect(fmtDateVN('2026-11-30')).toBe('30/11/2026');
    expect(fmtDateVN('2026-12-09T03:00:00.000Z')).toBe('09/12/2026');
    expect(fmtDateVN('09/12')).toBe('Chưa có hạn hợp lệ');
    expect(parseValidDateVN('9/12/2026')).toBe('09/12/2026');
    expect(parseValidDateVN('09/12')).toBeNull();
  });
});

describe('goal seek', () => {
  it('finds the growth that lands net profit on a target and agrees with the forward call', () => {
    const company = PRESETS['phu-an'];
    const res = goalSeek(company, { nodeId: 'pl.net', target: 16_900_000_000, variable: 'existing_growth_delta', lo: -0.1, hi: 0.045, tolerance: 1_000_000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Math.abs(res.value.achieved - 16_900_000_000)).toBeLessThanOrEqual(1_000_000);
      expect(goalForward(company, 'existing_growth_delta', res.value.value, 'pl.net')).toBe(res.value.achieved);
    }
  });

  it('goes the other way too: price needed for a runway target, and reports failures by code', () => {
    const ok = goalSeek(PRESETS['phu-an'], { nodeId: 'cash.minRunwayMonths', target: 2.6, variable: 'opening_cash', tolerance: 0.001 });
    expect(ok.ok).toBe(true);
    const far = goalSeek(PRESETS['phu-an'], { nodeId: 'pl.net', target: 9e15, variable: 'price_delta' });
    expect(far).toEqual({ ok: false, error: { code: 'not_bracketed', message: expect.any(String) } });
    expect(goalSeek(PRESETS['phu-an'], { nodeId: 'pl.net', target: 1, variable: 'nope' })).toMatchObject({ ok: false, error: { code: 'unknown_variable' } });
    expect(goalSeek(PRESETS['phu-an'], { nodeId: 'nope.node', target: 1, variable: 'price_delta' })).toMatchObject({ ok: false, error: { code: 'unknown_node' } });
  });
});

describe('graph delta and risk table', () => {
  it('reports what a scenario change moves, from the headline to the threshold flips', () => {
    const d = computeGraphDelta(PRESETS['phu-an'], { scenarioId: 'base' }, { scenarioId: 'stretch' });
    const net = d.headline.find((h) => h.id === 'pl.net');
    expect(net && net.delta).toBeGreaterThan(0);
    expect(d.changed.length).toBeGreaterThan(50);
    expect(d.flips.some((f) => f.id === 't1' && f.before && !f.after)).toBe(true);
    const none = computeGraphDelta(PRESETS['phu-an'], {}, {});
    expect(none.changed).toHaveLength(0);
  });

  it('ranks each risk and opportunity by its effect on net profit', () => {
    const rows = riskImpacts(PRESETS['english-center']);
    expect(rows).toHaveLength(PRESETS['english-center'].riskOpps.length);
    expect(rows.filter((r) => r.kind === 'risk').every((r) => r.netImpact < 0)).toBe(true);
    expect(rows.filter((r) => r.kind === 'opportunity').every((r) => r.netImpact > 0)).toBe(true);
  });
});

describe('text hygiene', () => {
  const root = path.resolve(__dirname, '../../../../../..');
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        walk(full);
      } else if (/\.(ts|json)$/.test(name)) {
        files.push(full);
      }
    }
  };
  walk(path.resolve(__dirname, '..'));
  walk(path.join(root, 'config/ceo-os/presets'));
  const apiAop = path.join(root, 'packages/api/src/ceo/aop');
  if (fs.existsSync(apiAop)) {
    walk(apiAop);
  }
  const banned = new RegExp(['A' + 'DR', 'R' + 'TO', 'SHA-' + '256', 'AB' + 'B', 'SB' + 'B', 'K' + 'RI', 'Va' + 'R'].map((t) => `\\b${t}\\b`).join('|'));
  const dash = String.fromCharCode(0x2014);

  it('has no em dash and no banned term in the new code and presets', () => {
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      expect({ f, dash: text.includes(dash) }).toEqual({ f, dash: false });
      expect({ f, banned: banned.exec(text)?.[0] }).toEqual({ f, banned: undefined });
    }
  });

  it('has no scattered toFixed outside the single formatter', () => {
    for (const f of files.filter((x) => x.endsWith('.ts') && !x.includes('__tests__') && !x.endsWith('format.ts'))) {
      expect({ f, hit: fs.readFileSync(f, 'utf8').includes('toFixed') }).toEqual({ f, hit: false });
    }
  });
});
