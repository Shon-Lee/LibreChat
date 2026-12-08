import type {
  CeoIndustry,
  CeoFunctionKey,
  CeoDocStatus,
  CeoSourceKind,
  CeoTarget,
} from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';

const decimal = (value: number, digits: number) =>
  value.toLocaleString('vi-VN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** VND in the units owners speak: 18,2 tỷ · 620 triệu · 45 nghìn. */
export function formatMoney(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) {
    return `${decimal(value / 1e9, abs >= 1e11 ? 0 : 1)} tỷ`;
  }
  if (abs >= 1e6) {
    return `${decimal(value / 1e6, abs >= 1e8 ? 0 : 1)} triệu`;
  }
  if (abs >= 1e3) {
    return `${decimal(value / 1e3, 0)} nghìn`;
  }
  return `${decimal(value, 0)} đ`;
}

export function formatNumber(value: number, digits = 1): string {
  return decimal(value, digits);
}

const MONEY_UNITS = new Set(['đ', 'vnd', 'VND', 'đồng']);

export function isMoneyUnit(unit: string): boolean {
  return MONEY_UNITS.has(unit.trim());
}

/** A target or milestone value in its unit: money as tỷ/triệu, percent glued, others spaced. */
export function formatValue(value: number | null | undefined, unit: string): string {
  if (value == null) {
    return '—';
  }
  if (isMoneyUnit(unit)) {
    return formatMoney(value);
  }
  if (unit.trim() === '%') {
    return `${decimal(value, 1)}%`;
  }
  return `${decimal(value, 1)} ${unit}`.trim();
}

export function formatDate(iso?: string): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${date.getFullYear()}`;
}

export function formatShortDate(iso?: string): string {
  return formatDate(iso).slice(0, 5);
}

export function formatBytes(size: number): string {
  if (size >= 1024 * 1024) {
    return `${decimal(size / (1024 * 1024), 1)} MB`;
  }
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

export function formatHours(value: number): string {
  return `${decimal(value, 1)} giờ`;
}

export const FUNCTION_LABEL: Record<CeoFunctionKey, TranslationKeys> = {
  sales: 'com_cos_fn_sales',
  marketing: 'com_cos_fn_marketing',
  ops: 'com_cos_fn_ops',
  finance: 'com_cos_fn_finance',
  people: 'com_cos_fn_people',
};

export const INDUSTRY_SHORT: Record<CeoIndustry, TranslationKeys> = {
  manufacturing: 'com_cos_ind_short_manufacturing',
  retail_fnb: 'com_cos_ind_short_retail_fnb',
  services: 'com_cos_ind_short_services',
};

export const STATUS_LABEL: Record<CeoDocStatus, TranslationKeys> = {
  draft: 'com_cos_status_draft',
  locked: 'com_cos_status_locked',
  old: 'com_cos_status_old',
};

export const SOURCE_LABEL: Record<CeoSourceKind, TranslationKeys> = {
  file: 'com_cos_source_file',
  owner: 'com_cos_source_owner',
  estimate: 'com_cos_source_estimate',
};

export function roleName(roles: { key: string; name: string }[], key: string): string {
  return roles.find((role) => role.key === key)?.name ?? key;
}

export function targetRange(target: CeoTarget): string {
  const to = formatValue(target.to, target.unit);
  return target.from == null ? to : `${formatValue(target.from, target.unit)} → ${to}`;
}
