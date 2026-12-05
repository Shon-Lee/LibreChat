import { useState } from 'react';
import { CEO_INDUSTRIES, foldVietnamese } from 'librechat-data-provider';
import type { CeoCompany, CeoIndustry, CeoCompanyInput } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { formatMoney } from '../format';
import { useLocalize } from '~/hooks';

export const INDUSTRY_LABEL: Record<CeoIndustry, TranslationKeys> = {
  retail_fnb: 'com_cos_ind_retail_fnb',
  manufacturing: 'com_cos_ind_manufacturing',
  services: 'com_cos_ind_services',
};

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

function inferIndustryFromName(rawName: string): CeoIndustry | null {
  const folded = foldVietnamese(rawName);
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
  const [industry, setIndustry] = useState<CeoIndustry>(initial?.industry ?? 'retail_fnb');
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
        onSubmit({
          name: name.trim(),
          industry,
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
                setIndustry(guessed);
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
        {localize('com_cos_co_industry')}
        <select
          className="cos-select"
          value={industry}
          onChange={(e) => {
            setIndustryTouched(true);
            setIndustry(e.target.value as CeoIndustry);
          }}
        >
          {CEO_INDUSTRIES.map((key) => (
            <option key={key} value={key}>
              {localize(INDUSTRY_LABEL[key])}
            </option>
          ))}
        </select>
      </label>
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
