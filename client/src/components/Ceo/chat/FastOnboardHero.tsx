import { useState } from 'react';
import { ArrowUp, Paperclip } from 'lucide-react';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { useLocalize } from '~/hooks';

const CHIP_ROWS: { label: TranslationKeys; text: TranslationKeys }[][] = [
  [
    { label: 'com_cos_hero_chip_mfg', text: 'com_cos_hero_chip_mfg_text' },
    { label: 'com_cos_hero_chip_fnb', text: 'com_cos_hero_chip_fnb_text' },
    { label: 'com_cos_hero_chip_svc', text: 'com_cos_hero_chip_svc_text' },
  ],
  [
    { label: 'com_cos_hero_chip_cash', text: 'com_cos_hero_chip_cash_text' },
    { label: 'com_cos_hero_chip_plan', text: 'com_cos_hero_chip_plan_text' },
    { label: 'com_cos_hero_chip_org', text: 'com_cos_hero_chip_org_text' },
  ],
];

const LOADER_STEPS: TranslationKeys[] = [
  'com_cos_loader_step_market',
  'com_cos_loader_step_swot',
  'com_cos_loader_step_map',
];

/** Blueprint-style loader: three strokes draw in sequence while the advisor builds the canvas. */
export function BlueprintLoader({ activeStep = 0 }: { activeStep?: number }) {
  const localize = useLocalize();
  return (
    <div className="cos-blueprint" role="status" aria-live="polite">
      <svg className="cos-blueprint-svg" viewBox="0 0 120 64" aria-hidden="true">
        <rect className="cos-bp-line cos-bp-1" x="4" y="6" width="112" height="14" rx="3" />
        <rect className="cos-bp-line cos-bp-2" x="4" y="26" width="54" height="32" rx="3" />
        <rect className="cos-bp-line cos-bp-2" x="62" y="26" width="54" height="32" rx="3" />
        <path className="cos-bp-line cos-bp-3" d="M14 50 L34 38 L48 44 L106 30" />
      </svg>
      <ol className="cos-blueprint-steps">
        {LOADER_STEPS.map((key, idx) => (
          <li key={key} data-state={stepState(idx, activeStep)}>
            <span className="cos-bp-dot" aria-hidden="true" />
            {localize(key)}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Headline block shared by the empty chat hero and the first-run onboarding. */
export function OnboardIntro({ company }: { company?: string }) {
  const localize = useLocalize();
  return (
    <div className="cos-hero-copy">
      <span className="cos-hero-kicker">{localize('com_cos_hero_kicker')}</span>
      <h2 className="cos-hero-title">
        {company
          ? localize('com_cos_hero_title_company', { company })
          : localize('com_cos_hero_title')}
      </h2>
      <p className="cos-hero-sub">{localize('com_cos_hero_sub')}</p>
    </div>
  );
}

/**
 * Empty-chat hero: one halo input that turns a free-form description (or a file) into the first
 * 3-block strategy draft. Busy state swaps to the blueprint loader.
 */
function stepState(idx: number, active: number): 'done' | 'running' | 'todo' {
  if (idx < active) {
    return 'done';
  }
  return idx === active ? 'running' : 'todo';
}

export default function FastOnboardHero({
  company,
  busy,
  error,
  onSubmit,
  onAttach,
}: {
  company?: string;
  busy: boolean;
  error?: boolean;
  onSubmit: (input: string) => void;
  onAttach?: () => void;
}) {
  const localize = useLocalize();
  const [value, setValue] = useState('');
  const text = value.trim();

  if (busy) {
    return (
      <div className="cos-hero" data-busy="true">
        <BlueprintLoader activeStep={1} />
      </div>
    );
  }

  const send = () => {
    if (text.length >= 2) {
      onSubmit(text);
    }
  };

  return (
    <div className="cos-hero">
      <OnboardIntro company={company} />
      <form
        className="cos-halo"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <span className="cos-halo-ring" aria-hidden="true" />
        <textarea
          className="cos-halo-input"
          rows={2}
          value={value}
          maxLength={2000}
          placeholder={localize('com_cos_hero_placeholder')}
          aria-label={localize('com_cos_hero_placeholder')}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div className="cos-halo-acts">
          {onAttach && (
            <button
              type="button"
              className="cos-icon-btn"
              onClick={onAttach}
              aria-label={localize('com_cos_hero_attach')}
            >
              <Paperclip size={17} aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            className="cos-halo-send"
            disabled={text.length < 2}
            aria-label={localize('com_cos_hero_send')}
          >
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        </div>
      </form>
      {error && (
        <p className="cos-hero-error" role="alert">
          {localize('com_cos_hero_error')}
        </p>
      )}
      <div className="cos-hero-chips">
        {CHIP_ROWS.map((row, idx) => (
          <div key={idx} className="cos-hero-chip-row">
            {row.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="cos-hero-chip"
                onClick={() => setValue(localize(chip.text))}
              >
                {localize(chip.label)}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
