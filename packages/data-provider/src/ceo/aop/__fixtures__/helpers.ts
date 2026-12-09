import { buildAllPresets } from '../preset';
import { evaluateCompany } from '../graph';
import type { CompanyT, ScenarioId } from '../schema';
import type { PresetId } from '../preset';
import type { CompanyResult, EvalOpts } from '../graph';

export const SCENARIOS: ScenarioId[] = ['conservative', 'base', 'stretch'];
export const PRESETS = buildAllPresets();
export const PRESET_LIST = Object.keys(PRESETS) as PresetId[];

const cache = new Map<string, CompanyResult>();

/** Kết quả đã tính cho bộ mẫu và kịch bản, dùng chung để các test không tính lại. */
export function run(id: PresetId, scenarioId: ScenarioId = 'base'): CompanyResult {
  const key = `${id}/${scenarioId}`;
  const hit = cache.get(key);
  if (hit) {
    return hit;
  }
  const r = evaluateCompany(PRESETS[id], { scenarioId });
  cache.set(key, r);
  return r;
}

export const evalWith = (id: PresetId, opts: EvalOpts): CompanyResult => evaluateCompany(PRESETS[id], opts);

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Đổi ngành của một bộ mẫu để chạy loại cầu nối khác, giữ nguyên số liệu. */
export function asArchetype(company: CompanyT, archetype: CompanyT['archetype'], extra: CompanyT['assumptions'] = []): CompanyT {
  const copy = clone(company);
  copy.archetype = archetype;
  copy.assumptions = [...copy.assumptions, ...extra];
  return copy;
}
