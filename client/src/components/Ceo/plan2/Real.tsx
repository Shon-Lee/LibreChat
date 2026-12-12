import { useMemo, useState } from 'react';
import { useAtom } from 'jotai';
import { aop } from 'librechat-data-provider';
import type { AnswerHow } from './Question';
import type { Plan2Host } from './context';
import type { Plan2Ui } from './state';
import { parseMonthCashAmount } from '../intake/monthCash';
import { createStorageAtom } from '~/store/jotai-utils';
import { useResearchRecord } from '../research/store';
import { isGuessedFact } from '../aop/evidence';
import { DOC_FACTS } from '../intake/FactAsk';
import { QuestionView } from './Question';
import { Plan2Provider } from './context';
import { useAopGraph } from '../aop';
import { finishedUi } from './state';
import { hasCash } from './model';
import { DocBody } from './docs';
import './plan2.css';

type Plan2 = aop.plan2.Plan2;
type Owner = aop.plan2.Plan2Owner;
type Question = aop.plan2.Plan2Question;

/**
 * Next year's target and the answers on change cards, until the intake has a slot for them:
 * browser storage only, by company. Cash is not kept here; it goes to the intake through
 * answerMonthCash.
 */
const ownerAtom = createStorageAtom<Record<string, Owner>>('cos-plan2-owner', {});

/** The check build() fails while the owner has not set next year's revenue target. */
const NO_TARGET = 2;

export interface RealPlan2 {
  plan: Plan2 | null;
  /** The questions that keep this plan a draft and the owner has not put off yet. */
  asks: Question[];
  typed: number;
  answer: (q: Question, value: string | null, how: AnswerHow) => string | void;
  /** The change card open in the document, whose own question the plan then asks. */
  openCard: (card: number) => void;
  /** An answer on a card's question, kept exactly as the owner gave it, by question id. */
  answerCard: (id: string, value: string) => void;
}

const percentOf = (text: string): number | null => {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*%/);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
};

/** aop.plan2.build() over the intake profile, the eight facts, the research dossier and the owner's answers. */
export function useRealPlan2(): RealPlan2 {
  const { intakeV2, hostCompanyId, answerMonthCash } = useAopGraph();
  const record = useResearchRecord(hostCompanyId);
  const [owners, setOwners] = useAtom(ownerAtom);
  const [later, setLater] = useState<string[]>([]);
  const [typed, setTyped] = useState(0);
  const [card, setCard] = useState(0);
  const key = hostCompanyId || 'draft';
  const said = owners[key];
  const { profile, facts } = intakeV2;

  const plan = useMemo(() => {
    try {
      return aop.plan2.build({
        profile,
        facts,
        dossier: record?.dossier ?? undefined,
        owner: { ...said, ...(card > 0 ? { openCard: card } : {}) },
      });
    } catch {
      return null;
    }
  }, [profile, facts, record?.dossier, said, card]);

  const asks = useMemo(() => {
    if (!plan) {
      return [];
    }
    const needTarget = plan.checks.failures.some((f) => f.id === NO_TARGET);
    const needCash = !hasCash(plan);
    return plan.company.questions.filter(
      (q) =>
        !later.includes(q.id) &&
        ((q.id === 'target' && needTarget) || (q.id === 'cash' && needCash)),
    );
  }, [plan, later]);

  const readTarget = (value: string): number | null => {
    const revenue = facts.revenue.value;
    const pct = percentOf(value);
    if (pct != null && typeof revenue === 'number' && revenue > 0) {
      return Math.round(revenue * (1 + pct / 100) * 10) / 10;
    }
    if (pct != null) {
      return null;
    }
    return aop.parseFactAnswer('revenue', value, profile);
  };

  const readCash = (value: string, how: AnswerHow): number | null => {
    if (how === 'tap') {
      const chip = aop
        .getIntakeQuestionSpec('cash', profile, facts)
        .chips.find((c) => c.label === value);
      if (chip && !chip.isEstimate && typeof chip.value === 'number') {
        return Math.round(chip.value * 1e9);
      }
    }
    return parseMonthCashAmount(value);
  };

  const answer = (q: Question, value: string | null, how: AnswerHow): string | void => {
    if (value === null) {
      setLater((ids) => [...ids, q.id]);
      return;
    }
    if (q.id === 'cash') {
      const dong = readCash(value, how);
      if (dong == null) {
        return 'Em chưa đọc được số tiền. Gõ ví dụ “800 triệu” hoặc “1,2 tỷ”.';
      }
      answerMonthCash('cash', dong);
    } else {
      const target = readTarget(value);
      if (target == null || target <= 0) {
        return 'Em chưa tính được đích từ câu này. Gõ số doanh thu, ví dụ “35 tỷ”.';
      }
      setOwners((all) => ({ ...all, [key]: { ...all[key], target } }));
    }
    if (how === 'type') {
      setTyped((n) => n + 1);
    }
  };

  const answerCard = (id: string, value: string) =>
    setOwners((all) => ({
      ...all,
      [key]: { ...all[key], cardAnswers: { ...all[key]?.cardAnswers, [id]: value } },
    }));

  return { plan, asks, typed, answer, openCard: setCard, answerCard };
}

/** The draft's missing answers, asked in the Quân sư column with the samples' question card. */
export function RealPlan2Ask({ real, docId }: { real: RealPlan2; docId: aop.ArtifactId }) {
  const { intakeV2 } = useAopGraph();
  const { plan, typed, answer } = real;
  /** One question card at a time: while the document asks for a figure it needs, the plan waits. */
  const docAsks = (DOC_FACTS[docId] ?? []).some((k) => isGuessedFact(intakeV2.facts[k]));
  const { asks } = real;
  if (!plan || asks.length === 0 || docAsks) {
    return null;
  }
  const q = asks[0];
  const total = plan.company.questions.length;
  const index = Math.max(0, plan.company.questions.indexOf(q));
  return (
    <div className="p2-root p2-embed-ask">
      <QuestionView
        q={q}
        index={index}
        total={total}
        prefill={q.tapOnly ? '' : (q.answer ?? '')}
        typed={typed}
        left={`Còn ${asks.length} câu để bản này hết là bản nháp`}
        onAnswer={(value, how) => answer(q, value, how)}
      />
    </div>
  );
}

/**
 * The version 2 body of one document for a real company. The Studio keeps its own tools below it.
 */
export default function RealPlan2Doc({ real, docId }: { real: RealPlan2; docId: aop.ArtifactId }) {
  const { selectStudioArtifact, openIntakeEditorFromStudio } = useAopGraph();
  const [ui, setUi] = useState<Plan2Ui | null>(null);
  const { plan } = real;
  const doc = aop.ARTIFACT_IDS.indexOf(docId);
  if (!plan || doc < 0) {
    return null;
  }
  const shown: Plan2Ui = { ...(ui ?? finishedUi(plan)), doc, step: 5, pane: 'doc' };
  const onUi = (update: (prev: Plan2Ui) => Plan2Ui) => {
    const next = update(shown);
    setUi(next);
    if (next.card !== shown.card) {
      real.openCard(next.card);
    }
    const id = aop.ARTIFACT_IDS[next.doc];
    if (next.doc !== doc && id) {
      selectStudioArtifact(id);
    }
  };
  const host: Plan2Host = {
    onLoadData: openIntakeEditorFromStudio,
    onBooks: openIntakeEditorFromStudio,
    onCardAnswer: real.answerCard,
  };
  return (
    <div className="p2-root p2-embed" data-plan2-doc={docId}>
      <Plan2Provider plan={plan} ui={shown} onUi={onUi} host={host}>
        <DocBody doc={doc} />
      </Plan2Provider>
    </div>
  );
}
