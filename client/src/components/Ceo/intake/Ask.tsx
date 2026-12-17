import { useEffect, useRef, useState } from 'react';
import { isComposing } from './parts';

export interface AskChip {
  label: string;
  value: number;
}

interface AskNumberProps {
  /** Changes when the question changes; the typed text and any error reset then. */
  id: string;
  question: string;
  why?: string;
  /** One plain sentence shown before the question: what this number is in everyday terms. */
  explain?: string;
  /** One quiet line under the box: what the app computes from the answer. */
  computes?: string;
  placeholder: string;
  /** Shown above the question, e.g. "Số 2/4". */
  step?: string;
  chips?: readonly AskChip[];
  parse: (raw: string) => number | null;
  /** Read before `parse`: a typed range ("8 đến 12") is saved as a range through `onRange`. */
  parseRange?: (raw: string) => { low: number; high: number } | null;
  onRange?: (range: { low: number; high: number }, raw: string) => void;
  invalidText: string;
  onSave: (value: number) => void;
  onChip?: (chip: AskChip) => void;
  unknownLabel?: string;
  onUnknown?: () => void;
  cancelLabel?: string;
  onCancel?: () => void;
  /** Moves focus into the box when it appears and whenever the question changes. */
  focusOnMount?: boolean;
}

/**
 * One number asked the way an advisor asks it: the question, why it matters, a box to type in and
 * a way out ("Chưa biết"). The form is not keyed by question, so focus stays in the box between
 * questions.
 */
export default function AskNumber({
  id,
  question,
  why,
  explain,
  computes,
  placeholder,
  step,
  chips,
  parse,
  parseRange,
  onRange,
  invalidText,
  onSave,
  onChip,
  unknownLabel = 'Chưa biết',
  onUnknown,
  cancelLabel,
  onCancel,
  focusOnMount = false,
}: AskNumberProps) {
  const [raw, setRaw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = `ci-ask-${id}`;
  const whyId = `${inputId}-why`;
  const explainId = `${inputId}-explain`;
  const computesId = `${inputId}-computes`;
  const errorId = `${inputId}-error`;

  useEffect(() => {
    setRaw('');
    setError(null);
  }, [id]);

  useEffect(() => {
    if (focusOnMount) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [focusOnMount, id]);

  const submit = () => {
    const range = parseRange && onRange ? parseRange(raw) : null;
    if (range && onRange) {
      setError(null);
      onRange(range, raw.trim());
      return;
    }
    const value = parse(raw);
    if (value === null) {
      setError(invalidText);
      return;
    }
    setError(null);
    onSave(value);
  };

  const describedBy = [
    explain ? explainId : '',
    why ? whyId : '',
    computes ? computesId : '',
    error ? errorId : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <form
      className="ci-ask"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {step && <span className="ci-question-step">{step}</span>}
      {explain && (
        <p id={explainId} className="ci-ask-explain">
          {explain}
        </p>
      )}
      <label htmlFor={inputId} className="ci-ask-q">
        {question}
      </label>
      {why && (
        <p id={whyId} className="ci-ask-why">
          {why}
        </p>
      )}
      {chips && chips.length > 0 && onChip && (
        <div className="ci-chip-group" role="group" aria-label={`Chọn nhanh: ${question}`}>
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="ci-chip-btn"
              onClick={() => onChip(chip)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}
      <div className="ci-ask-row">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="ci-input"
          placeholder={placeholder}
          value={raw}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(e) => {
            setRaw(e.target.value);
            if (error) {
              setError(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isComposing(e)) {
              e.preventDefault();
            }
          }}
        />
        <button type="submit" className="ci-btn ci-btn-primary ci-btn-sm">
          Lưu
        </button>
        {onUnknown && (
          <button type="button" className="ci-btn ci-btn-sm" onClick={onUnknown}>
            {unknownLabel}
          </button>
        )}
      </div>
      {computes && (
        <p id={computesId} className="ci-ask-computes">
          {computes}
        </p>
      )}
      {error && (
        <p id={errorId} className="ci-ask-error" role="alert">
          {error}
        </p>
      )}
      {onCancel && cancelLabel && (
        <button type="button" className="ci-link-btn" onClick={onCancel}>
          {cancelLabel}
        </button>
      )}
    </form>
  );
}
