import { useState } from 'react';
import { foldVietnamese } from 'librechat-data-provider';
import type { CeoCompany, CeoIndustry, CeoCompanyInput } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { formatMoney } from '../format';
import { useLocalize } from '~/hooks';

export const INDUSTRY_LABEL: Record<CeoIndustry, TranslationKeys> = {
  retail_fnb: 'com_cos_ind_retail_fnb',
  manufacturing: 'com_cos_ind_manufacturing',
  services: 'com_cos_ind_services',
};

type IndustryOption = {
  id: string;
  industry: CeoIndustry;
  /** Stable Vietnamese phrase stored as customIndustry so the domain engine can pick the right playbook. */
  custom?: string;
  label: TranslationKeys;
};

const INDUSTRY_OPTIONS: IndustryOption[] = [
  { id: 'retail_fnb', industry: 'retail_fnb', label: 'com_cos_ind_retail_fnb' },
  { id: 'manufacturing', industry: 'manufacturing', label: 'com_cos_ind_manufacturing' },
  { id: 'services', industry: 'services', label: 'com_cos_ind_services' },
  {
    id: 'education',
    industry: 'services',
    custom: 'Giáo dục, đào tạo',
    label: 'com_cos_ind_opt_education',
  },
  {
    id: 'logistics',
    industry: 'services',
    custom: 'Vận tải, kho vận, logistics',
    label: 'com_cos_ind_opt_logistics',
  },
  {
    id: 'healthcare',
    industry: 'services',
    custom: 'Y tế, phòng khám',
    label: 'com_cos_ind_opt_healthcare',
  },
  {
    id: 'construction',
    industry: 'services',
    custom: 'Xây dựng, thi công',
    label: 'com_cos_ind_opt_construction',
  },
  {
    id: 'wholesale',
    industry: 'retail_fnb',
    custom: 'Bán buôn, phân phối',
    label: 'com_cos_ind_opt_wholesale',
  },
  { id: 'other', industry: 'services', label: 'com_cos_ind_opt_other' },
];

function initialOptionId(initial?: CeoCompany): string {
  if (!initial) {
    return 'retail_fnb';
  }
  const custom = initial.customIndustry?.trim();
  if (!custom) {
    return initial.industry;
  }
  return INDUSTRY_OPTIONS.find((o) => o.custom === custom)?.id ?? 'other';
}

const MILLION = 1e6;

function toMillion(value?: number): string {
  if (!value) {
    return '';
  }
  return formatMoney(value);
}

function fromMillion(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  const folded = foldVietnamese(trimmed);
  const match = trimmed
    .replace(/\./g, '')
    .replace(',', '.')
    .match(/\d+(\.\d+)?/);
  if (!match) {
    return 0;
  }
  const num = Number(match[0]);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  if (/\bty\b|\d+ty/.test(folded)) {
    return Math.round(num * 1e9);
  }
  if (/\b(nghin|ngan)\b/.test(folded)) {
    return Math.round(num * 1e3);
  }
  return Math.round(num * MILLION);
}

function inferIndustryFromName(rawName: string): string | null {
  const folded = foldVietnamese(rawName);
  if (/\b(van tai|logistics|kho van|giao nhan|container)\b/.test(folded)) {
    return 'logistics';
  }
  if (/\b(phong kham|benh vien|nha khoa|y te)\b/.test(folded)) {
    return 'healthcare';
  }
  if (/\b(xay dung|thi cong|noi that)\b/.test(folded) && !/\b(xuong|san xuat)\b/.test(folded)) {
    return 'construction';
  }
  if (/\b(ban buon|phan phoi|dai ly)\b/.test(folded)) {
    return 'wholesale';
  }
  if (/\b(truong|trung tam|dao tao|hoc vien)\b/.test(folded)) {
    return 'education';
  }
  if (
    /\b(xuong|nha may|bao bi|co khi|moc|noi that|go|det|may|nhua|in an|san xuat|gia cong)\b/.test(
      folded,
    )
  ) {
    return 'manufacturing';
  }
  if (
    /\b(trung tam|dao tao|hoc vien|phong kham|tu van|dich vu|ke toan|luat|thiet ke)\b/.test(folded)
  ) {
    return 'services';
  }
  if (/\b(quan|ca phe|nha hang|tiem|cua hang|sieu thi|tra sua|banh|shop)\b/.test(folded)) {
    return 'retail_fnb';
  }
  return null;
}

function normalizeOptionalWebsite(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/** Company basics in the units an owner uses (money in triệu đồng or "16 tỷ"). */
export default function CompanyForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: CeoCompany;
  submitLabel: string;
  busy: boolean;
  error: boolean;
  onSubmit: (input: CeoCompanyInput) => void;
  onCancel?: () => void;
}) {
  const localize = useLocalize();
  const [name, setName] = useState(initial?.name ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const [optionId, setOptionId] = useState<string>(initialOptionId(initial));
  const [customText, setCustomText] = useState(
    initialOptionId(initial) === 'other' ? (initial?.customIndustry ?? '') : '',
  );
  const [industryTouched, setIndustryTouched] = useState(Boolean(initial));
  const [region, setRegion] = useState(initial?.region ?? '');
  const [headcount, setHeadcount] = useState(initial?.headcount ? String(initial.headcount) : '');
  const [revenue, setRevenue] = useState(toMillion(initial?.revenueLastYear));
  const [cash, setCash] = useState(toMillion(initial?.cashOnHand));
  const [fixed, setFixed] = useState(toMillion(initial?.monthlyFixedCost));
  const [description, setDescription] = useState(initial?.description ?? '');
  const [touched, setTouched] = useState(false);
  const nameMissing = name.trim().length === 0;

  const revVnd = fromMillion(revenue);
  const cashVnd = fromMillion(cash);
  const fixedVnd = fromMillion(fixed);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (nameMissing) {
          return;
        }
        const opt = INDUSTRY_OPTIONS.find((o) => o.id === optionId) ?? INDUSTRY_OPTIONS[0];
        const customIndustry = opt.id === 'other' ? customText.trim() : (opt.custom ?? '');
        const cleanWebsite = normalizeOptionalWebsite(website);
        onSubmit({
          name: name.trim(),
          website: cleanWebsite,
          industry: opt.industry,
          ...(customIndustry ? { customIndustry } : {}),
          region: region.trim(),
          headcount: Math.max(0, Math.round(Number(headcount) || 0)),
          revenueLastYear: fromMillion(revenue),
          cashOnHand: fromMillion(cash),
          monthlyFixedCost: fromMillion(fixed),
          description: description.trim(),
        });
      }}
    >
      <label className="cos-field">
        {localize('com_cos_co_name')}
        <input
          className="cos-input"
          value={name}
          onChange={(e) => {
            const val = e.target.value;
            setName(val);
            if (!industryTouched) {
              const guessed = inferIndustryFromName(val);
              if (guessed) {
                setOptionId(guessed);
              }
            }
          }}
          aria-invalid={touched && nameMissing}
          aria-describedby={touched && nameMissing ? 'cos-co-name-err' : undefined}
          autoComplete="organization"
        />
        {touched && nameMissing && (
          <small id="cos-co-name-err" className="cos-err-text">
            {localize('com_cos_co_name_required')}
          </small>
        )}
      </label>
      <label className="cos-field">
        {localize('com_cos_co_website')}
        <input
          className="cos-input"
          type="url"
          inputMode="url"
          maxLength={300}
          placeholder={localize('com_cos_co_website_ph')}
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          autoComplete="url"
        />
      </label>
      <label className="cos-field">
        {localize('com_cos_co_industry')}
        <select
          className="cos-select"
          value={optionId}
          onChange={(e) => {
            setIndustryTouched(true);
            setOptionId(e.target.value);
          }}
        >
          {INDUSTRY_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {localize(o.label)}
            </option>
          ))}
        </select>
      </label>
      {optionId === 'other' && (
        <label className="cos-field">
          {localize('com_cos_ind_other_label')}
          <input
            className="cos-input"
            value={customText}
            maxLength={120}
            placeholder={localize('com_cos_ind_other_ph')}
            onChange={(e) => setCustomText(e.target.value)}
          />
        </label>
      )}
      <div className="cos-edit">
        <label className="cos-field">
          {localize('com_cos_co_region')}
          <input className="cos-input" value={region} onChange={(e) => setRegion(e.target.value)} />
        </label>
        <label className="cos-field">
          {localize('com_cos_co_headcount')}
          <input
            className="cos-input"
            inputMode="numeric"
            value={headcount}
            onChange={(e) => setHeadcount(e.target.value)}
          />
        </label>
        <label className="cos-field">
          {localize('com_cos_co_revenue_m')}
          <input
            className="cos-input"
            placeholder={localize('com_cos_co_revenue_ph')}
            value={revenue}
            onChange={(e) => setRevenue(e.target.value)}
          />
          {revVnd > 0 && <small className="cos-muted num">{`= ${formatMoney(revVnd)}`}</small>}
        </label>
        <label className="cos-field">
          {localize('com_cos_co_cash_m')}
          <input
            className="cos-input"
            placeholder={localize('com_cos_co_cash_ph')}
            value={cash}
            onChange={(e) => setCash(e.target.value)}
          />
          {cashVnd > 0 && <small className="cos-muted num">{`= ${formatMoney(cashVnd)}`}</small>}
        </label>
        <label className="cos-field">
          {localize('com_cos_co_fixed_m')}
          <input
            className="cos-input"
            placeholder={localize('com_cos_co_fixed_ph')}
            value={fixed}
            onChange={(e) => setFixed(e.target.value)}
          />
          {fixedVnd > 0 && <small className="cos-muted num">{`= ${formatMoney(fixedVnd)}`}</small>}
        </label>
      </div>
      <label className="cos-field">
        {localize('com_cos_co_description')}
        <textarea
          className="cos-input"
          rows={3}
          value={description}
          placeholder={localize('com_cos_co_description_ph')}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      {error && (
        <div className="cos-banner cos-banner-error" role="alert">
          {localize('com_cos_co_save_error')}
        </div>
      )}
      <div className="cos-edit-actions">
        {onCancel && (
          <button type="button" className="cos-btn" onClick={onCancel}>
            {localize('com_cos_cancel')}
          </button>
        )}
        <button type="submit" className="cos-btn cos-btn-pri" disabled={busy}>
          {busy && <span className="cos-spinner" aria-hidden="true" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
