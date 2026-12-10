import { useId, useState } from 'react';
import { parseAnswer } from './state';

interface AnswerBoxProps {
  label: string;
  unit?: string;
  /** Text-only questions keep the words; numeric ones need a number or a range in the unit. */
  numeric: boolean;
  placeholder?: string;
  /** A value already filled in, such as the engine's suggestion; the owner keeps it or edits it. */
  initial?: string;
  /** Returns a plain line when the caller cannot use the answer; the field then keeps what was typed. */
  onSave: (answer: { low: number | null; high: number | null; text: string }) => string | void;
  onCancel?: () => void;
}

/** One answer field: a number, a range ("8 đến 12") or a sentence, saved as typed. */
export default function AnswerBox({
  label,
  unit,
  numeric,
  placeholder,
  initial,
  onSave,
  onCancel,
}: AnswerBoxProps) {
  const id = useId();
  const [draft, setDraft] = useState(initial ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const text = draft.trim();
    if (!text) {
      setError('Gõ câu trả lời trước khi lưu.');
      return;
    }
    const range = parseAnswer(text);
    if (numeric && !range) {
      setError(`Gõ một số hoặc một khoảng${unit ? ` theo ${unit}` : ''}, ví dụ 8 đến 12.`);
      return;
    }
    const shown = numeric && unit && !text.includes(unit) ? `${text} ${unit}` : text;
    const refused = onSave({ low: range?.low ?? null, high: range?.high ?? null, text: shown });
    if (refused) {
      setError(refused);
      return;
    }
    setDraft('');
    setError(null);
  };

  return (
    <form
      className="rs-answer"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="rs-answer-row">
        <input
          id={id}
          type="text"
          className="ci-input"
          inputMode={numeric ? 'decimal' : 'text'}
          placeholder={
            placeholder ?? (numeric ? `Một số hoặc một khoảng${unit ? `, ${unit}` : ''}` : '')
          }
          value={draft}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        <button type="submit" className="ci-btn ci-btn-primary ci-btn-sm">
          Lưu
        </button>
        {onCancel && (
          <button type="button" className="ci-btn ci-btn-sm" onClick={onCancel}>
            Thôi
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-err`} className="rs-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
