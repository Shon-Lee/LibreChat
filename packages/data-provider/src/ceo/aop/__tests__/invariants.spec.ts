import { cashEvents } from '../cash';
import { PRESET_LIST, SCENARIOS, run } from '../__fixtures__/helpers';

const q = (r: ReturnType<typeof run>, id: string): number => [1, 2, 3, 4].reduce((s, i) => s + r.get(`${id}.q${i}`), 0);
const m = (r: ReturnType<typeof run>, id: string): number => Array.from({ length: 12 }, (_, i) => r.get(`${id}.month.${i + 1}`)).reduce((s, v) => s + v, 0);

jest.setTimeout(120000);

describe('one number', () => {
  it.each(PRESET_LIST.flatMap((id) => SCENARIOS.map((s) => [id, s] as const)))('%s / %s: quarters, months and annual agree', (id, s) => {
    const r = run(id, s);
    for (const key of ['pl.revenue', 'pl.gross', 'pl.net', 'pl.opex', 'pl.ebit']) {
      expect(q(r, key)).toBe(r.get(key));
      expect(m(r, key)).toBe(r.get(key));
    }
    expect(q(r, 'cash.netAnnual')).toBe(r.get('cash.netAnnual'));
    expect(m(r, 'cash.net')).toBe(r.get('cash.netAnnual'));
    expect(r.get('pl.gross')).toBe(r.get('pl.revenue') - r.get('pl.cogs'));
  });

  it.each(PRESET_LIST.map((id) => [id]))('%s: one_off plus recurring is the net cash, event by event', (id) => {
    const r = run(id);
    expect(r.get('cash.oneOff') + r.get('cash.recurring')).toBe(r.get('cash.netAnnual'));
    const events = cashEvents(r);
    expect(events.reduce((s, e) => s + e.amount, 0)).toBe(r.get('cash.netAnnual'));
    expect(events.filter((e) => e.kind === 'one_off').reduce((s, e) => s + e.amount, 0)).toBe(r.get('cash.oneOff'));
    expect(events.every((e) => e.kind === 'one_off' || e.kind === 'recurring')).toBe(true);
    expect(events.filter((e) => e.category === 'capex').every((e) => e.kind === 'one_off')).toBe(true);
    expect(events.filter((e) => e.category === 'tax' || e.category === 'financing').every((e) => e.kind === 'recurring')).toBe(true);
  });

  it('separates the one off working capital release from recurring growth in the Phú An plan', () => {
    const r = run('phu-an');
    expect(r.get('cash.workingCapital.oneOff')).toBeGreaterThan(0);
    expect(r.get('cash.capex.oneOff')).toBeLessThan(0);
    expect(r.get('cash.end')).toBe(r.get('cash.opening') + r.get('cash.netAnnual'));
  });
});
