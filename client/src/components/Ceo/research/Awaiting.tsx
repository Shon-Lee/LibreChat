import { useState } from 'react';
import { aop } from 'librechat-data-provider';
import type { ResearchView } from './hooks';
import { questionKey } from './state';
import { updateResearch } from './store';
import AnswerBox from './AnswerBox';

type WaitingKind = aop.KindReview & { awaiting: NonNullable<aop.KindReview['awaiting']> };

export const isWaiting = (k: aop.KindReview): k is WaitingKind => !k.kept && k.awaiting != null;

/** The answer key of a kind's question: the same key as the F4 open question, so it is asked once. */
const keyOf = (k: WaitingKind): string =>
  questionKey({ elementId: 'F4', question: k.awaiting.question });

/**
 * The question a waiting kind asks and the owner's number for it: a field in the question's unit, or the
 * saved answer with "Sửa". Without a research view (a line drawn on its own) only the question shows.
 */
export function KindAnswer({ kind, view }: { kind: WaitingKind; view?: ResearchView }) {
  const [editing, setEditing] = useState(false);
  const { question, unit } = kind.awaiting;
  const key = keyOf(kind);
  const saved = view?.rec.answers[key];
  return (
    <div className="rs-await">
      <p className="rs-await-question">
        {question}
        {unit && !question.includes(unit) ? <span className="rs-muted"> ({unit})</span> : null}
      </p>
      {view && saved && !editing && (
        <p className="rs-await-saved">
          <span>Anh/chị nói: {saved.text}</span>{' '}
          <button type="button" className="ci-link-btn" onClick={() => setEditing(true)}>
            Sửa
          </button>
        </p>
      )}
      {view && (!saved || editing) && (
        <AnswerBox
          key={saved?.text ?? ''}
          label={question}
          unit={unit}
          numeric={Boolean(unit)}
          // The unit is on the question line already; a phone keeps the hint whole.
          placeholder="Một số hoặc một khoảng"
          initial={saved?.text}
          onCancel={saved ? () => setEditing(false) : undefined}
          onSave={({ low, high, text }) => {
            updateResearch(view.companyId, (r) => ({
              ...r,
              answers: {
                ...r.answers,
                [key]: {
                  elementId: 'F4',
                  label: aop.DIRECTION_KIND_LABELS[kind.directionKind],
                  unit: unit ?? '',
                  low,
                  high,
                  text,
                  directionKind: kind.directionKind,
                },
              },
              deferred: r.deferred.filter((k) => k !== key),
            }));
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}

/** "Tính lại hướng đi": reruns synthesis once at least one waiting kind has the owner's number. */
export function Recompute({ kinds, view }: { kinds: WaitingKind[]; view: ResearchView }) {
  const { rec } = view;
  const answered = kinds.filter((k) => rec.answers[keyOf(k)] != null).length;
  const busy = rec.status === 'running' && rec.retrying.includes('synthesis');
  let hint = 'Lưu ít nhất một số rồi bấm để xếp lại các hướng đi.';
  if (busy) {
    hint = 'Đang xếp lại các hướng đi với số anh/chị đưa; phần khác của hồ sơ giữ nguyên.';
  } else if (answered > 0) {
    hint = `Đã có ${answered}/${kinds.length} số. Phần khác của hồ sơ giữ nguyên.`;
  }
  return (
    <div className="rs-await-actions">
      <button
        type="button"
        className="ci-btn ci-btn-primary ci-btn-sm"
        disabled={answered === 0 || rec.status === 'running'}
        onClick={view.recompute}
      >
        {busy ? 'Đang tính lại hướng đi' : 'Tính lại hướng đi'}
      </button>
      <span className="rs-muted" aria-live="polite">
        {hint}
      </span>
    </div>
  );
}
