import { useEffect, useMemo, useState } from 'react';
import { useAtom } from 'jotai';
import { aop } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { AnswerHow } from './Question';
import type { Plan2Host } from './context';
import type { Plan2Ui } from './state';
import { RANGE_SOURCE_PREFIX, isGuessedFact } from '../aop/evidence';
import { createStorageAtom } from '~/store/jotai-utils';
import { useResearchRecord } from '../research/store';
import { DOC_FACTS } from '../intake/FactAsk';
import { QuestionView } from './Question';
import { Plan2Provider } from './context';
import { useAopGraph } from '../aop';
import { realUi } from './state';
import { hasCash } from './model';
import { DocBody } from './docs';
import './plan2.css';

type Plan2 = aop.plan2.Plan2;
type Question = aop.plan2.Plan2Question;
type Saved = aop.plan2.Plan2Saved;

/**
 * Where the target and card answers lived before the intake had a slot for them. Read once per
 * company, moved into intakeV2.plan2Owner, then deleted.
 */
const legacyAtom = createStorageAtom<Record<string, Saved>>('cos-plan2-owner', {});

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
  /** An answer on a card's question, by question id; returns why it could not be read. */
  answerCard: (id: string, value: string) => string | void;
}

/**
 * aop.plan2.build() over the intake profile, the eight facts, the research dossier and the owner's
 * saved answers; null when the intake cannot make a plan yet. `card` is the change card open.
 */
export function usePlan2Of(
  intakeV2: aop.IntakeV2SessionState,
  hostCompanyId: string,
  card = 0,
  company?: aop.CompanyT,
): Plan2 | null {
  const record = useResearchRecord(hostCompanyId);
  const { profile, facts, plan2Owner: said } = intakeV2;
  return useMemo(() => {
    try {
      return aop.plan2.build({
        profile,
        facts,
        company,
        dossier: record?.dossier ?? undefined,
        owner: { ...said, ...(card > 0 ? { openCard: card } : {}) },
      });
    } catch {
      return null;
    }
  }, [profile, facts, company, record?.dossier, said, card]);
}

/** The real company's plan, the questions that keep it a draft, and how its answers are saved. */
export function useRealPlan2(): RealPlan2 {
  const {
    company,
    intakeV2,
    hostCompanyId,
    answerMonthCash,
    editIntakeFactInline,
    savePlan2Owner,
  } = useAopGraph();
  const [legacy, setLegacy] = useAtom(legacyAtom);
  const [later, setLater] = useState<string[]>([]);
  const [typed, setTyped] = useState(0);
  const [card, setCard] = useState(0);
  const said = intakeV2.plan2Owner;

  const moving = hostCompanyId ? legacy[hostCompanyId] : undefined;
  useEffect(() => {
    if (!hostCompanyId || !moving) {
      return;
    }
    const kept = said ?? {};
    savePlan2Owner({
      ...(kept.target == null && moving.target != null ? { target: moving.target } : {}),
      cardAnswers: { ...moving.cardAnswers, ...kept.cardAnswers },
    });
    setLegacy((all) => {
      const next = { ...all };
      delete next[hostCompanyId];
      return next;
    });
    // Runs once per company that still has a browser copy; the copy is gone after this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostCompanyId, moving]);

  const plan = usePlan2Of(intakeV2, hostCompanyId, card, company);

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

  /**
   * Applies a readAnswer patch: cash and revenue go to the intake facts, the rest to plan2Owner.
   * `said` is the chip or text the owner gave; a tapped range keeps it as the figure's label.
   */
  const apply = (patch: aop.plan2.Plan2Owner, said?: string) => {
    const { cash, revenue, openCard: _open, ...rest } = patch;
    // One write each: the figure and the range chip it came from are saved together.
    const picked = patch.fromRange ? { fromRange: patch.fromRange } : undefined;
    if (cash !== undefined) {
      answerMonthCash('cash', cash == null ? null : Math.round(cash * 1e9), picked, said);
      return;
    }
    if (revenue != null) {
      const range = patch.fromRange?.revenue && said ? `${RANGE_SOURCE_PREFIX}${said}` : undefined;
      editIntakeFactInline('revenue', revenue, range, undefined, picked);
      return;
    }
    if (Object.keys(rest).length > 0) {
      savePlan2Owner(rest);
    }
  };

  const answer = (q: Question, value: string | null, how: AnswerHow): string | void => {
    if (value === null || !plan) {
      setLater((ids) => [...ids, q.id]);
      return;
    }
    const read = aop.plan2.readAnswer(q.id, value, plan);
    if (read.patch === null) {
      return read.reason;
    }
    if (read.patch.cash === null || read.patch.revenue === null) {
      setLater((ids) => [...ids, q.id]);
    }
    apply(read.patch, value);
    if (how === 'type') {
      setTyped((n) => n + 1);
    }
  };

  const answerCard = (id: string, value: string): string | void => {
    if (!plan) {
      return;
    }
    const read = aop.plan2.readAnswer(id, value, plan);
    if (read.patch === null) {
      return read.reason;
    }
    apply(read.patch);
  };

  return { plan, asks, typed, answer, openCard: setCard, answerCard };
}

/** The draft's missing answers, asked in the Quân sư column with the samples' question card. */
export function RealPlan2Ask({ real, docId }: { real: RealPlan2; docId: aop.ArtifactId }) {
  const { intakeV2 } = useAopGraph();
  const { plan, typed, answer, asks } = real;
  /** One question card at a time: while the document asks for a figure it needs, the plan waits. */
  const docAsks = (DOC_FACTS[docId] ?? []).some((k) => isGuessedFact(intakeV2.facts[k]));
  const q = plan && !docAsks ? asks[0] : undefined;
  if (!plan || !q) {
    return null;
  }
  return (
    <div className="p2-root p2-embed-ask">
      <QuestionView
        q={q}
        index={Math.max(0, plan.company.questions.indexOf(q))}
        total={plan.company.questions.length}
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
export default function RealPlan2Doc({
  real,
  docId,
  banner,
}: {
  real: RealPlan2;
  docId: aop.ArtifactId;
  /** The Studio's one banner for estimates and the draft, shown where the plan puts its own. */
  banner?: ReactNode;
}) {
  const { selectStudioArtifact, openIntakeEditorFromStudio } = useAopGraph();
  const [ui, setUi] = useState<Plan2Ui | null>(null);
  const { plan } = real;
  const doc = aop.ARTIFACT_IDS.indexOf(docId);
  if (!plan || doc < 0) {
    return null;
  }
  const base = realUi(plan);
  const shown: Plan2Ui = {
    ...(ui ?? base),
    ans: base.ans,
    how: base.how,
    thHow: base.thHow,
    doc,
    step: 5,
    pane: 'doc',
  };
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
    banner: banner ?? null,
  };
  return (
    <div className="p2-root p2-embed" data-plan2-doc={docId}>
      <Plan2Provider plan={plan} ui={shown} onUi={onUi} host={host}>
        <DocBody doc={doc} />
      </Plan2Provider>
    </div>
  );
}
