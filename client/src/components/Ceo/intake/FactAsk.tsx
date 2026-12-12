import { useMemo, useState } from 'react';
import { aop } from 'librechat-data-provider';
import {
  FACT_PLAIN_NAME,
  OWNER_SOURCE,
  RANGE_SOURCE_PREFIX,
  isGuessedFact,
  joinFactNames,
} from '../aop/evidence';
import { scaleHintsOf } from '../research/apply';
import { useAopGraph } from '../aop';
import AskNumber from './Ask';

export type NumberFact = Exclude<aop.FactKey, 'name'>;

/** The facts each document reads; it asks for the first one still estimated. */
export const DOC_FACTS: Partial<Record<aop.ArtifactId, readonly NumberFact[]>> = {
  growth: ['revenue', 'volume'],
  leaks: ['grossMargin', 'wc'],
  'sheet-1': ['revenue', 'grossMargin', 'volume'],
  'sheet-2': ['revenue'],
  'sheet-3': ['volume', 'staff'],
  'sheet-4': ['revenue'],
  'sheet-5': ['fixedCost', 'staff'],
  'sheet-6': ['revenue', 'grossMargin', 'fixedCost', 'cash', 'wc'],
  'sheet-7': ['cash', 'fixedCost'],
};

const INVALID_FACT = 'Chưa đọc được số này. Gõ con số hoặc chọn một khoảng ở trên.';

/** Every number fact still estimated, in question order. */
export function guessedFacts(facts: Record<aop.FactKey, aop.FactEntry>): NumberFact[] {
  return aop.QUESTION_ORDER.filter((k): k is NumberFact => k !== 'name' && isGuessedFact(facts[k]));
}

interface FactAskProps {
  factKey: NumberFact;
  /** Replaces the standard question, e.g. one framed by what the website said. */
  question?: string;
  /** Keeps the input id unique when the same fact is asked in two places at once. */
  askId?: string;
  step?: string;
  onDone?: () => void;
  unknownLabel?: string;
  onUnknown?: () => void;
  cancelLabel?: string;
  onCancel?: () => void;
  focusOnMount?: boolean;
}

/** Asks one base fact inline: pick a range (kept as a range) or type the exact figure. */
export function FactAsk({
  factKey,
  question,
  askId,
  step,
  onDone,
  unknownLabel,
  onUnknown,
  cancelLabel,
  onCancel,
  focusOnMount,
}: FactAskProps) {
  const { company, intakeV2, editIntakeFactInline, websiteRead } = useAopGraph();
  const { profile, facts } = intakeV2;
  const hints = useMemo(
    () => scaleHintsOf(company, facts, websiteRead?.meta),
    [company, facts, websiteRead],
  );
  const spec = useMemo(
    () => aop.getIntakeQuestionSpec(factKey, profile, facts, hints),
    [factKey, profile, facts, hints],
  );
  const chips = useMemo(
    () =>
      spec.chips.flatMap((c) =>
        !c.isEstimate && typeof c.value === 'number' ? [{ label: c.label, value: c.value }] : [],
      ),
    [spec],
  );
  return (
    <AskNumber
      id={askId ?? factKey}
      step={step}
      question={question ?? spec.title}
      why={spec.hint}
      explain={spec.explain}
      computes={spec.computes}
      placeholder={spec.placeholder}
      chips={chips}
      parse={(raw) => aop.parseFactAnswer(factKey, raw, profile)}
      parseRange={(raw) => aop.parseFactRange(factKey, raw, profile)}
      onRange={(range, raw) => {
        const mid = (range.low + range.high) / 2;
        editIntakeFactInline(factKey, mid, `${RANGE_SOURCE_PREFIX}${raw}`, range);
        onDone?.();
      }}
      invalidText={INVALID_FACT}
      onSave={(value) => {
        editIntakeFactInline(factKey, value, OWNER_SOURCE);
        onDone?.();
      }}
      onChip={(chip) => {
        editIntakeFactInline(factKey, chip.value, `${RANGE_SOURCE_PREFIX}${chip.label}`);
        onDone?.();
      }}
      unknownLabel={unknownLabel}
      onUnknown={onUnknown}
      cancelLabel={cancelLabel}
      onCancel={onCancel}
      focusOnMount={focusOnMount}
    />
  );
}

/**
 * The document asks for the base fact it needs, when it is opened, instead of the whole list up
 * front. "Để sau" keeps the estimate for this visit.
 */
export function NeedFact({ docId }: { docId: aop.ArtifactId }) {
  const { intakeV2 } = useAopGraph();
  const [later, setLater] = useState<readonly string[]>([]);
  const need = (DOC_FACTS[docId] ?? []).find(
    (k) => isGuessedFact(intakeV2.facts[k]) && !later.includes(`${docId}:${k}`),
  );
  if (!need) {
    return null;
  }
  return (
    <div className="ci-msg-advisor">
      <div className="ci-need-fact">
        <FactAsk
          factKey={need}
          step={`Tài liệu này cần ${FACT_PLAIN_NAME[need]}`}
          unknownLabel="Để sau, tạm dùng số ước"
          onUnknown={() => setLater((prev) => [...prev, `${docId}:${need}`])}
        />
      </div>
    </div>
  );
}

/**
 * Names every estimated figure and lets the owner fix each one where they are reading, instead of
 * a bare count and a trip back to the question list.
 */
export function EstimateNote({
  editing,
  setEditing,
  onOpenAll,
  reasons = [],
}: {
  editing: NumberFact | null;
  setEditing: (key: NumberFact | null) => void;
  onOpenAll: () => void;
  /** Why the plan is still a draft; shown in the same banner, as the samples do. */
  reasons?: string[];
}) {
  const { intakeV2 } = useAopGraph();
  const guessed = guessedFacts(intakeV2.facts);
  if (guessed.length === 0 && reasons.length === 0) {
    return null;
  }
  return (
    <div className="ci-est-banner ci-est-note" role="note" aria-label="Số đang ước">
      {guessed.length > 0 && (
        <p className="ci-est-text">
          Đang ước: {joinFactNames(guessed)}. Số tính từ đó đã làm tròn, chỉ để tham khảo, chưa dùng
          để kết luận an toàn hay không.
        </p>
      )}
      {reasons.length > 0 && (
        <p className="ci-est-text">
          <b>Bản này còn là bản nháp vì:</b> {reasons.join(' ')}
        </p>
      )}
      <div className="ci-est-actions" role="group" aria-label="Sửa số đang ước">
        {guessed.map((k) => (
          <button
            key={k}
            type="button"
            className="ci-chip-btn"
            aria-pressed={editing === k}
            onClick={() => setEditing(editing === k ? null : k)}
          >
            Sửa {FACT_PLAIN_NAME[k]}
          </button>
        ))}
        <button type="button" className="ci-link-btn" onClick={onOpenAll}>
          Xem cả {aop.QUESTION_ORDER.length} thông tin gốc
        </button>
      </div>
      {editing && (
        <FactAsk
          focusOnMount
          factKey={editing}
          onDone={() => setEditing(null)}
          cancelLabel="Giữ số ước"
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}
