import { useState } from 'react';
import { CEO_INDUSTRIES } from 'librechat-data-provider';
import type { CeoCompany, CeoIndustry, CeoCompanyInput } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { useLocalize } from '~/hooks';

export const INDUSTRY_LABEL: Record<CeoIndustry, TranslationKeys> = {
  retail_fnb: 'com_cos_ind_retail_fnb',
  manufacturing: 'com_cos_ind_manufacturing',
  services: 'com_cos_ind_services',
};

const MILLION = 1e6;

function toMillion(value?: number): string {
  return value ? String(Math.round(value / MILLION)) : '';
}

function fromMillion(raw: string): number {
  const value = Number(raw.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? Math.round(value * MILLION) : 0;
}

/** Company basics in the units an owner uses (money in triệu đồng). */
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
  const [region, setRegion] = useState(initial?.region ?? '');
  const [headcount, setHeadcount] = useState(initial?.headcount ? String(initial.headcount) : '');
  const [revenue, setRevenue] = useState(toMillion(initial?.revenueLastYear));
  const [cash, setCash] = useState(toMillion(initial?.cashOnHand));
  const [fixed, setFixed] = useState(toMillion(initial?.monthlyFixedCost));
  const [description, setDescription] = useState(initial?.description ?? '');
  const [touched, setTouched] = useState(false);
  const nameMissing = name.trim().length === 0;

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
          onChange={(e) => setName(e.target.value)}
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
          onChange={(e) => setIndustry(e.target.value as CeoIndustry)}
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
            inputMode="decimal"
            value={revenue}
            onChange={(e) => setRevenue(e.target.value)}
          />
        </label>
        <label className="cos-field">
          {localize('com_cos_co_cash_m')}
          <input
            className="cos-input"
            inputMode="decimal"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
          />
        </label>
        <label className="cos-field">
          {localize('com_cos_co_fixed_m')}
          <input
            className="cos-input"
            inputMode="decimal"
            value={fixed}
            onChange={(e) => setFixed(e.target.value)}
          />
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
          {localize('com_cos_error_generic')}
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
