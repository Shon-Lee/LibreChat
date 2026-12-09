import { aop } from 'librechat-data-provider';
import type { aop as AopTypes } from 'librechat-data-provider';

export type PresetFailureCode = 'not_found' | 'invalid_json' | 'invalid_schema';

export type PresetResult =
  | { ok: true; value: AopTypes.CompanyT }
  | { ok: false; error: { code: PresetFailureCode; message: string } };

/** Reads one preset file. Returns null when the file does not exist; throws on any other I/O failure. */
export type PresetReader = (id: AopTypes.PresetId) => Promise<string | null>;

export const PRESET_IDS: readonly AopTypes.PresetId[] = aop.PRESET_IDS;

const fail = (code: PresetFailureCode, message: string): PresetResult => ({ ok: false, error: { code, message } });

/** Loads and validates one preset through the supplied reader. */
export async function loadPreset(read: PresetReader, id: AopTypes.PresetId): Promise<PresetResult> {
  const raw = await read(id);
  if (raw === null) {
    return fail('not_found', id);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail('invalid_json', id);
  }
  const parsed = aop.Company.safeParse(json);
  if (!parsed.success) {
    return fail('invalid_schema', id);
  }
  return { ok: true, value: parsed.data };
}

/** Loads every preset, keeping the per-preset outcome. */
export async function loadPresets(read: PresetReader): Promise<Record<AopTypes.PresetId, PresetResult>> {
  const results = await Promise.all(PRESET_IDS.map((id) => loadPreset(read, id)));
  return Object.fromEntries(PRESET_IDS.map((id, i) => [id, results[i]])) as Record<AopTypes.PresetId, PresetResult>;
}
