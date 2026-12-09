import { useMemo, useState } from 'react';
import type { MonthCashKey, MonthCashLine, MonthCashVerdictKind } from './monthCash';
import {
  MONTH_CASH_QUESTIONS,
  cashMoney,
  monthCashVerdict,
  nextMonthCashQuestion,
  parseMonthCashAmount,
  readMonthCash,
} from './monthCash';
import { useAopGraph } from '../aop';
import AskNumber from './Ask';

const KIND_PILL: Record<MonthCashVerdictKind, { text: string; tone?: 'good' | 'warn' }> = {
  pending: { text: 'Đang hỏi số' },
  short: { text: 'Thiếu tiền', tone: 'warn' },
  collect: { text: 'Cần thu nợ', tone: 'warn' },
  enough: { text: 'Đủ tiền', tone: 'good' },
};

const INVALID_AMOUNT = 'Chưa đọc được số này. Gõ ví dụ 800 triệu, 1,2 tỷ hoặc chỉ 800.';

function lineValue(line: MonthCashLine): string {
  if (line.status === 'known' && line.value !== null) {
    return cashMoney(line.value);
  }
  return line.status === 'unknown' ? 'Chưa biết' : 'Chưa hỏi';
}

/**
 * "Tiền tháng này": the first answer the Hôm nay document gives. It asks one number at a time,
 * says why each is needed, and recomputes the answer after every reply.
 */
export default function MonthCashCard() {
  const { intakeV2, answerMonthCash } = useAopGraph();
  const [editing, setEditing] = useState<MonthCashKey | null>(null);
  const { monthCash, facts } = intakeV2;
  const lines = useMemo(() => readMonthCash({ monthCash, facts }), [monthCash, facts]);
  const verdict = useMemo(() => monthCashVerdict(lines), [lines]);
  const next = nextMonthCashQuestion(lines);
  const asking = editing ? (lines.find((l) => l.key === editing) ?? null) : next;
  const pill = KIND_PILL[verdict.kind];
  const askIndex = asking ? MONTH_CASH_QUESTIONS.findIndex((q) => q.key === asking.key) : -1;

  const save = (key: MonthCashKey, dong: number | null) => {
    answerMonthCash(key, dong);
    setEditing(null);
  };

  return (
    <section className="ci-month" aria-labelledby="ci-month-title" data-verdict={verdict.kind}>
      <div className="ci-month-hd">
        <h2 id="ci-month-title" className="ci-month-title">
          Tiền tháng này
        </h2>
        <span className="ci-pill" data-tone={pill.tone}>
          {pill.text}
        </span>
      </div>

      <p className="ci-month-answer" role="status">
        {verdict.headline}
      </p>

      {verdict.steps.length > 0 && (
        <div className="ci-month-steps">
          <h3 className="ci-month-sub">Nên làm trước</h3>
          <ol>
            {verdict.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      )}

      <dl className="ci-month-lines">
        {lines.map((line) => (
          <div key={line.key} className="ci-month-line" data-status={line.status}>
            <dt>{line.label}</dt>
            <dd>
              <span>{lineValue(line)}</span>
              {line.status !== 'unasked' && editing !== line.key && (
                <button
                  type="button"
                  className="ci-link-btn"
                  aria-label={`Sửa ${line.label.toLowerCase()}`}
                  onClick={() => setEditing(line.key)}
                >
                  Sửa
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {verdict.caveats.length > 0 && (
        <ul className="ci-month-caveats">
          {verdict.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}

      {asking && (
        <AskNumber
          id={asking.key}
          step={editing ? 'Sửa số' : `Số ${askIndex + 1}/${MONTH_CASH_QUESTIONS.length}`}
          question={asking.ask}
          why={asking.why}
          placeholder={asking.placeholder}
          parse={parseMonthCashAmount}
          invalidText={INVALID_AMOUNT}
          onSave={(dong) => save(asking.key, dong)}
          onUnknown={() => save(asking.key, null)}
          cancelLabel={editing ? 'Giữ như cũ' : undefined}
          onCancel={editing ? () => setEditing(null) : undefined}
          focusOnMount
        />
      )}
    </section>
  );
}
