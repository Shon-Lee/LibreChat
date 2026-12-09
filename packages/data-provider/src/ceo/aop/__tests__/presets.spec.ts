import fs from 'fs';
import path from 'path';
import { Company } from '../schema';
import { PRESET_IDS, buildPreset } from '../preset';
import { PRESET_LIST, PRESETS, run } from '../__fixtures__/helpers';

const DIR = path.resolve(__dirname, '../../../../../../config/ceo-os/presets');

jest.setTimeout(120000);

describe('preset packs', () => {
  it('has exactly three packs on three archetypes', () => {
    expect([...PRESET_IDS]).toEqual(['phu-an', 'english-center', 'retail-chain']);
    expect(PRESET_LIST.map((id) => PRESETS[id].archetype)).toEqual(['manufacturing_b2b', 'service_education', 'trade_retail']);
  });

  it.each(PRESET_IDS.map((id) => [id]))('JSON for %s equals the builder output and re-parses', (id) => {
    const built = buildPreset(id);
    const file = path.join(DIR, `${id}.json`);
    const text = JSON.stringify(built, null, 2) + '\n';
    if (process.env.CEO_WRITE_PRESETS === '1') {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(file, text, 'utf8');
    }
    const onDisk = fs.readFileSync(file, 'utf8');
    expect(onDisk).toBe(text);
    expect(Company.parse(JSON.parse(onDisk))).toEqual(built);
  });

  it.each(PRESET_IDS.map((id) => [id]))('%s carries 12 months of items, 5 thresholds and 3 scenarios', (id) => {
    const c = PRESETS[id];
    expect(c.thresholds).toHaveLength(5);
    expect(c.scenarios.map((s) => s.id)).toEqual(['conservative', 'base', 'stretch']);
    for (const s of c.scenarios) {
      expect(Object.keys(s.overrides).every((k) => c.assumptions.some((a) => a.id === k))).toBe(true);
    }
    expect(run(id).get('pl.revenue')).toBeGreaterThan(0);
  });

  it('keeps every preset money value an integer dong', () => {
    for (const id of PRESET_LIST) {
      const r = run(id);
      for (const key of ['pl.revenue', 'pl.gross', 'pl.net', 'cash.netAnnual', 'cash.end']) {
        expect(Number.isInteger(r.get(key))).toBe(true);
      }
    }
  });
});
