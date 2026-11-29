import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Compass, LoaderCircle } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useCreateStrategyCompanyMutation } from '~/data-provider/Strategy';
import { Btn, Callout, PageHead } from '../ui';
import { STRATEGY_BASE } from '../shared';
import { useAdvisor } from '../Advisor';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';
import './start.css';

export function normalizeWebsite(value: string): string {
  const trimmed = value.trim();
  return trimmed && !/^https?:\/\//i.test(trimmed) ? `https://${trimmed}` : trimmed;
}
export function isFacebookUrl(value: string): boolean {
  return /(?:facebook\.com|fb\.me|zalo\.me|shopee|tiktok\.com)/i.test(value);
}
export function isValidWebsite(value: string): boolean {
  return /^https?:\/\/[^\s]+\.[^\s]+$/i.test(normalizeWebsite(value));
}

const ERROR_ID = 'ceo-start-error';

export default function StartPage({ hasCompany = false }: { hasCompany?: boolean }) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const location = useLocation();
  const navigate = useNavigate();
  const create = useCreateStrategyCompanyMutation();
  const submitted = useRef(false);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const [companyName, setCompanyName] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  const [showDescription, setShowDescription] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (showDescription) descriptionRef.current?.focus();
  }, [showDescription]);
  const normalized = normalizeWebsite(website);
  const invalid = Boolean(website.trim() && !isValidWebsite(website));
  const social = isFacebookUrl(normalized);
  /** Social pages are hard to read, so the description opens with them (still optional). */
  const descriptionOpen = showDescription || social || Boolean(description);
  const empty = !normalized && !description.trim();
  const blocked = create.isLoading || invalid || empty;
  const showInvalid = invalid && touched;
  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    setTouched(true);
    if (submitted.current || blocked) return;
    submitted.current = true;
    const text = description.trim();
    const firstMessage = [
      normalized ? localize('com_strategy_handoff_website', { url: normalized }) : '',
      text,
      localize('com_strategy_handoff_start'),
    ]
      .filter(Boolean)
      .join('\n');
    create.mutate(
      {
        ...(companyName.trim() ? { name: companyName.trim() } : {}),
        ...(normalized ? { websiteUrl: normalized } : {}),
        ...(text ? { ownerDescription: text } : {}),
      },
      {
        onSuccess: () => {
          if (advisor.ready) advisor.open(firstMessage, true);
          navigate(`${STRATEGY_BASE}/${advisor.ready ? 'today' : 'options'}`, { replace: true });
        },
        onError: () => {
          submitted.current = false;
        },
      },
    );
  };
  /**
   * Opening this page directly with a company goes to Today. Arriving by an in-app link
   * ("Thêm công ty") keeps the form, so a second company can be added.
   */
  if (hasCompany && location.key === 'default' && !create.isLoading && !create.isSuccess)
    return <Navigate to={`${STRATEGY_BASE}/today`} replace />;
  const spinner = <LoaderCircle className="ceo-spin" aria-hidden="true" />;
  const submitButton = descriptionOpen ? (
    <Btn primary type="submit" className="go" disabled={blocked} aria-busy={create.isLoading}>
      {create.isLoading && spinner}
      {localize('com_strategy_start_submit')}
    </Btn>
  ) : (
    <button
      type="submit"
      className="ceo-start-go"
      aria-label={localize('com_strategy_start_submit')}
      aria-busy={create.isLoading}
      disabled={blocked}
    >
      {create.isLoading ? spinner : <ArrowUp aria-hidden="true" />}
    </button>
  );
  return (
    <>
      <PageHead
        title={localize('com_strategy_start_submit')}
        icon={Compass}
        actions={
          hasCompany && (
            <Btn ghost small onClick={() => navigate(`${STRATEGY_BASE}/today`)}>
              {localize('com_ceo_later')}
            </Btn>
          )
        }
      />
      <div className="ceo-scroll">
        <div className="ceo-start">
          <form className="ceo-start-card" onSubmit={submit} noValidate>
            <span className="ceo-start-mark" aria-hidden="true">
              <Compass />
            </span>
            <h1>{localize('com_strategy_start_title')}</h1>
            <p className="ceo-start-sub">
              {localize(advisor.ready ? 'com_strategy_start_subtitle' : 'com_ceo_start_manual')}
            </p>
            <div className="ceo-start-entry">
              <label htmlFor="ceo-start-company-name">
                {localize('com_ceo_set_company_name')} {localize('com_ceo_start_optional')}
              </label>
              <input
                className="ceo-in"
                id="ceo-start-company-name"
                autoComplete="organization"
                maxLength={160}
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
              />
              <div className="ceo-start-box">
                <div className={cn('ceo-start-field', showInvalid && 'bad')}>
                  <input
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                    onBlur={() => setTouched(true)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit(event);
                    }}
                    placeholder={localize('com_strategy_start_placeholder')}
                    aria-label={localize('com_ceo_start_website_label')}
                    aria-invalid={showInvalid || undefined}
                    aria-describedby={showInvalid ? ERROR_ID : undefined}
                  />
                  {!descriptionOpen && submitButton}
                </div>
              </div>
              <div className="ceo-start-live" aria-live="polite">
                {showInvalid && (
                  <p id={ERROR_ID} className="ceo-err">
                    {localize('com_strategy_start_invalid')}
                  </p>
                )}
                {social && <Callout>{localize('com_strategy_start_social_hint')}</Callout>}
                {create.isError && (
                  <p className="ceo-err">{localize('com_strategy_start_save_error')}</p>
                )}
                {create.isLoading && (
                  <p className="ceo-start-status">{localize('com_strategy_start_saving')}</p>
                )}
              </div>
            </div>
            {descriptionOpen ? (
              <div className="ceo-start-desc">
                <label htmlFor="ceo-start-description">
                  {localize('com_ceo_start_desc_label')}
                  {Boolean(normalized) && (
                    <span className="opt"> {localize('com_ceo_start_optional')}</span>
                  )}
                </label>
                <textarea
                  ref={descriptionRef}
                  id="ceo-start-description"
                  className="ceo-in"
                  rows={4}
                  maxLength={8000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={localize('com_strategy_start_description_placeholder')}
                  aria-describedby="ceo-start-hints"
                />
                <div id="ceo-start-hints">
                  <p className="mut sm2">{localize('com_ceo_start_hint_intro')}</p>
                  <ul className="ceo-start-hints">
                    <li>{localize('com_ceo_start_hint_what')}</li>
                    <li>{localize('com_ceo_start_hint_where')}</li>
                    <li>{localize('com_ceo_start_hint_worry')}</li>
                  </ul>
                </div>
                {submitButton}
              </div>
            ) : (
              <button
                type="button"
                className="ceo-start-link"
                onClick={() => setShowDescription(true)}
              >
                {localize('com_strategy_start_no_website')}
              </button>
            )}
            {!advisor.ready && (
              <p className="ceo-start-status" role="status">
                {localize(advisor.reason ?? 'com_strategy_advisor_loading')}
              </p>
            )}
          </form>
        </div>
      </div>
    </>
  );
}
