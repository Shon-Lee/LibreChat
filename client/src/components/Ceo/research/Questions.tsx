import { useMemo } from 'react';
import { aop } from 'librechat-data-provider';
import type { ResearchView } from './hooks';
import type { OwnerAnswer } from './state';
import { answerLabel, factOfQuestion, isListed, questionKey, questionQueue } from './state';
import { OWNER_SOURCE, RANGE_SOURCE_PREFIX, isGuessedFact } from '../aop/evidence';
import { ELEMENT_NAMES, ELEMENT_PLACES } from './elements';
import { DOC_FACTS } from '../intake/FactAsk';
import { updateResearch } from './store';
import { POSTURE_UNIT } from './Engine';
import { SuggestTag } from './Status';
import { useAopGraph } from '../aop';
import AnswerBox from './AnswerBox';

const OWNER_TOLD = /^Anh\/chị/;

const ownerTold = (entry: aop.FactEntry | undefined): boolean =>
  entry != null && entry.value !== null && entry.value !== '' && OWNER_TOLD.test(entry.source);

/**
 * Whether a question is already covered elsewhere this turn: a fact the owner has told, or a fact the
 * document's own "Tài liệu này cần…" prompt is asking right now. Either way it is not asked again here.
 */
export function coveredElsewhere(
  q: aop.OpenQuestion,
  docId: aop.ArtifactId,
  facts: Record<aop.FactKey, aop.FactEntry>,
): boolean {
  const fact = factOfQuestion(q);
  if (!fact) {
    return false;
  }
  if (ownerTold(facts[fact])) {
    return true;
  }
  const docFacts: readonly aop.FactKey[] = DOC_FACTS[docId] ?? [];
  return docFacts.includes(fact) && isGuessedFact(facts[fact]);
}

/** Reads a fact answer in the fact's own unit: a range first, then a single number. */
export function readFactAnswer(
  fact: aop.FactKey,
  text: string,
  profile: Pick<aop.IntakeCompanyProfile, 'unitName'>,
): { value: number; range?: { low: number; high: number } } | null {
  const range = aop.parseFactRange(fact, text, profile);
  if (range) {
    return range.low === range.high
      ? { value: range.low }
      : { value: (range.low + range.high) / 2, range };
  }
  const single = aop.parseFactAnswer(fact, text, profile);
  return single === null ? null : { value: single };
}

export interface PostureSuggestion {
  /** The suggested level in the question's unit, ready to keep or edit, e.g. "6" or "2.500". */
  draft: string;
  unit: string;
  /** "6 tháng, theo …", after the "gợi ý" tag: the level and the reason the engine gives for it. */
  line: string;
}

const POSTURE_DIGITS: Record<string, number> = { D2: 1, D3: 0, D4: 1, D5: 0 };

/** The engine's suggested limit for a D2 to D5 question, in the unit the owner answers in; null when it has none. */
export function postureSuggestion(
  company: Pick<aop.CompanyT, 'posture'>,
  elementId: aop.ElementId,
): PostureSuggestion | null {
  const unit = POSTURE_UNIT[elementId];
  const item = company.posture?.items.find((i) => i.id === elementId);
  if (!unit || !item || !item.suggested) {
    return null;
  }
  let shown = item.value;
  if (elementId === 'D2') {
    shown = item.value / 1e9;
  } else if (elementId === 'D5') {
    shown = item.value * 100;
  }
  const digits = elementId === 'D2' && Math.abs(shown) < 1 ? 2 : POSTURE_DIGITS[elementId];
  const draft = shown.toLocaleString('vi-VN', { maximumFractionDigits: digits });
  const basis = (item.prov.basis ?? '').replace(/^gợi ý:\s*/i, '').trim();
  const level = unit === '%' ? `${draft}%` : `${draft} ${unit}`;
  return { draft, unit, line: basis ? `${level}, ${basis}` : level };
}

/**
 * The dossier's open questions, one at a time and most important first. A range is a full answer.
 * "Để sau" puts the question aside and shows the next one; nothing typed or found is lost, and the
 * questions put aside can be asked again from here.
 */
export default function OpenQuestions({
  view,
  docId,
}: {
  view: ResearchView;
  docId: aop.ArtifactId;
}) {
  const { company, result, intakeV2, editIntakeFactInline, selectStudioArtifact } = useAopGraph();
  const { rec } = view;
  const questions = rec.dossier?.openQuestions;
  const listed = isListed(rec.items, company.scale?.kind);
  const queue = useMemo(
    () =>
      questionQueue(
        (questions ?? []).filter((q) => !coveredElsewhere(q, docId, intakeV2.facts)),
        rec,
        listed,
      ),
    [questions, rec, listed, docId, intakeV2.facts],
  );

  if (rec.status !== 'done' || !questions || questions.length === 0) {
    return null;
  }
  const q = queue.current;
  if (!q) {
    if (queue.deferred.length === 0) {
      return null;
    }
    return (
      <div className="ci-msg-advisor">
        <div className="rs-question" data-research-questions="deferred">
          <p className="rs-muted">
            Còn {queue.deferred.length} câu anh/chị để sau. Kế hoạch vẫn chạy với phần đã có.
          </p>
          <button
            type="button"
            className="ci-btn ci-btn-sm"
            onClick={() => updateResearch(view.companyId, (r) => ({ ...r, deferred: [] }))}
          >
            Hỏi lại câu để sau ({queue.deferred.length})
          </button>
        </div>
      </div>
    );
  }

  const key = questionKey(q);
  const fact = factOfQuestion(q);
  const place = ELEMENT_PLACES[q.elementId][0];
  const unit = POSTURE_UNIT[q.elementId] ?? q.unit;
  const suggestion = fact ? null : postureSuggestion(result.company, q.elementId);
  const save = (answer: OwnerAnswer) =>
    updateResearch(view.companyId, (r) => ({
      ...r,
      answers: { ...r.answers, [key]: answer },
      deferred: r.deferred.filter((k) => k !== key),
    }));

  return (
    <div className="ci-msg-advisor">
      <div className="rs-question" data-research-questions="current" data-element={q.elementId}>
        <p className="rs-question-head">
          <span className="rs-line-id">{q.elementId}</span> {ELEMENT_NAMES[q.elementId]}
          {queue.waiting > 0 && (
            <span className="rs-muted"> · còn {queue.waiting} câu sau câu này</span>
          )}
        </p>
        {q.explain && (
          <p className="rs-question-explain" data-question-explain>
            {q.explain}
          </p>
        )}
        <p className="rs-question-text">{q.question}</p>
        <p className="rs-muted">{q.why}</p>
        {suggestion && (
          <div className="rs-suggestion" data-research-suggestion={q.elementId}>
            <p>
              <SuggestTag /> {suggestion.line}
            </p>
            <p className="rs-muted">Giữ nguyên thì bấm Lưu; muốn mức khác thì sửa số.</p>
          </div>
        )}
        {q.acceptsRange && (
          <p className="rs-muted">Không nhớ chính xác thì gõ một khoảng, ví dụ 8 đến 12.</p>
        )}
        <AnswerBox
          // The engine's suggestion can arrive after the card: a new draft starts the field again.
          key={`${key}:${suggestion?.draft ?? ''}`}
          label={q.question}
          unit={unit}
          numeric={fact == null && Boolean(unit)}
          placeholder={q.example ?? (fact ? 'Một số hoặc một khoảng' : undefined)}
          initial={suggestion?.draft}
          onSave={({ low, high, text }) => {
            if (fact) {
              const read = readFactAnswer(fact, text, intakeV2.profile);
              if (!read) {
                return 'Chưa đọc được số này. Gõ một số hoặc một khoảng, ví dụ 8 đến 12.';
              }
              editIntakeFactInline(
                fact,
                read.value,
                read.range ? `${RANGE_SOURCE_PREFIX}${text}` : OWNER_SOURCE,
                read.range,
              );
              save({
                elementId: q.elementId,
                label: answerLabel(q),
                unit: q.unit ?? '',
                low: read.range?.low ?? read.value,
                high: read.range?.high ?? read.value,
                text,
                fact,
              });
              return;
            }
            save({
              elementId: q.elementId,
              label: answerLabel(q),
              unit: unit ?? '',
              low,
              high,
              text,
              ...(q.directionKind ? { directionKind: q.directionKind } : {}),
            });
          }}
        />
        {q.computes && (
          <p className="rs-muted rs-question-computes" data-question-computes>
            {q.computes}
          </p>
        )}
        <div className="rs-question-actions">
          <button
            type="button"
            className="ci-link-btn"
            onClick={() =>
              updateResearch(view.companyId, (r) => ({
                ...r,
                deferred: r.deferred.includes(key) ? r.deferred : [...r.deferred, key],
              }))
            }
          >
            Để sau
          </button>
          {place && place !== docId && (
            <button
              type="button"
              className="ci-link-btn"
              onClick={() => selectStudioArtifact(place)}
            >
              Xem chỗ mục này hiện
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
