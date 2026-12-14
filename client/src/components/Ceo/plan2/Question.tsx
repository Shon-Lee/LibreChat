import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { aop } from 'librechat-data-provider';
import { isComposing } from '../intake/parts';
import { cx } from './labels';

export type AnswerHow = 'tap' | 'type' | 'skip';

/**
 * One question the owner alone can answer: what it asks, why, chips, a typed answer and the counter.
 * `onAnswer` returns a plain hint when it cannot read the answer, and nothing when it took it.
 */
export function QuestionView({
  q,
  index,
  total,
  prefill,
  typed,
  left,
  onAnswer,
}: {
  q: aop.plan2.Plan2Question;
  index: number;
  total: number;
  prefill: string;
  typed: number;
  left: string;
  onAnswer: (value: string | null, how: AnswerHow) => string | void;
}) {
  const [value, setValue] = useState(prefill);
  const [hint, setHint] = useState('');
  useEffect(() => {
    setValue(prefill);
    setHint('');
    // Only a new question resets the field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);
  const send = (v: string | null, how: AnswerHow) => setHint(onAnswer(v, how) || '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!v) {
      setHint('Gõ câu trả lời, bấm một ô ở trên, hoặc bấm Để sau.');
      return;
    }
    send(v, 'type');
  };
  const example = q.example.replace(/[“”"]/g, '');
  return (
    <div className="p2-msg">
      <div className="p2-eyebrow">
        Câu {index + 1} trên {total} · chỉ anh/chị biết
      </div>
      <div className="p2-q-t" id={`p2-q-${q.id}`}>
        {q.question}
      </div>
      <div className="p2-q-why">{q.why}</div>
      <div className="p2-chips">
        {q.chips.map((ch) => (
          <button
            key={ch}
            type="button"
            className={cx('p2-cpill', q.tapOnly && ch === q.answer && 'on')}
            onClick={() => send(ch, 'tap')}
          >
            {ch}
          </button>
        ))}
      </div>
      <form className="p2-q-form" onSubmit={submit}>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isComposing(e)) {
              e.preventDefault();
            }
          }}
          placeholder={`Gõ câu trả lời, ví dụ ${example}`}
          aria-labelledby={`p2-q-${q.id}`}
          autoComplete="off"
        />
        <button type="submit" className="p2-btn pri">
          Lưu
        </button>
      </form>
      <div className="p2-q-note" role={hint ? 'alert' : undefined}>
        {hint ||
          (q.tapOnly || !prefill
            ? 'Bấm một ô ở trên, hoặc gõ số rồi bấm Lưu.'
            : 'Em đã điền sẵn câu trả lời theo số em tìm được. Bấm Lưu, hoặc bấm một khoảng ở trên.')}
      </div>
      <div className="p2-q-why p2-mt8">Em dùng để: {q.computes}</div>
      <div className="p2-chips p2-mt10">
        <button type="button" className="p2-btn pill sm" onClick={() => send(null, 'skip')}>
          Để sau, tạm dùng số ước
        </button>
      </div>
      <div className="p2-q-count">
        <span>Anh/chị đã gõ {typed} câu · tối đa 6</span>
        <span>{left}</span>
      </div>
    </div>
  );
}
