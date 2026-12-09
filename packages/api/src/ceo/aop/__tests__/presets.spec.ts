import path from 'path';
import { promises as fs } from 'fs';
import { aop } from 'librechat-data-provider';
import type { PresetReader } from '../presets';
import { domainToArchetype, industryToArchetype } from '../../advisor/domain';
import { inferOnboardArchetype } from '../../onboard';
import { loadPreset, loadPresets, PRESET_IDS } from '../presets';

const dir = path.resolve(__dirname, '../../../../../../config/ceo-os/presets');

const diskReader: PresetReader = async (id) => {
  try {
    return await fs.readFile(path.join(dir, `${id}.json`), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
};

describe('preset loader', () => {
  it('loads the three shipped presets and they match the engine builders', async () => {
    const all = await loadPresets(diskReader);
    for (const id of PRESET_IDS) {
      const res = all[id];
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toEqual(aop.buildPreset(id));
      }
    }
  });

  it('reports absence, bad JSON and a bad schema by code', async () => {
    expect(await loadPreset(async () => null, 'phu-an')).toEqual({ ok: false, error: { code: 'not_found', message: 'phu-an' } });
    const bad = await loadPreset(async () => '{nope', 'phu-an');
    expect(bad.ok === false && bad.error.code).toBe('invalid_json');
    const schema = await loadPreset(async () => '{"id":1}', 'phu-an');
    expect(schema.ok === false && schema.error.code).toBe('invalid_schema');
  });

  it('lets unexpected I/O failures throw instead of hiding them', async () => {
    await expect(
      loadPreset(async () => {
        throw new Error('disk offline');
      }, 'phu-an'),
    ).rejects.toThrow('disk offline');
  });
});

describe('archetype compatibility mapping', () => {
  it('maps every advisor domain and stored industry to an archetype', () => {
    expect(domainToArchetype('manufacturing')).toBe('manufacturing_b2b');
    expect(domainToArchetype('education')).toBe('service_education');
    expect(domainToArchetype('wholesale')).toBe('trade_retail');
    expect(domainToArchetype('logistics')).toBe('trade_retail');
    expect(domainToArchetype('b2b_services')).toBe('project_agency');
    expect(domainToArchetype('construction')).toBe('project_agency');
    expect(industryToArchetype('manufacturing')).toBe('manufacturing_b2b');
    expect(industryToArchetype('retail_fnb')).toBe('trade_retail');
    expect(industryToArchetype('services')).toBe('project_agency');
  });

  it('infers an archetype from onboarding text', () => {
    expect(inferOnboardArchetype('xưởng sản xuất bao bì')).toBe('manufacturing_b2b');
    expect(inferOnboardArchetype('trung tâm tiếng Anh')).toBe('service_education');
    expect(inferOnboardArchetype('chuỗi cửa hàng bán lẻ')).toBe('trade_retail');
  });
});
