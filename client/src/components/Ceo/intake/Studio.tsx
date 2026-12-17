import { useMemo, useState, useEffect, useRef } from 'react';
import { useAtom } from 'jotai';
import { aop } from 'librechat-data-provider';
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  PanelRightClose,
  PanelRightOpen,
  Undo2,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import type { DocAction } from './docGuide';
import type { AopSheetIndex } from '../aop';
import type { NumberFact } from './FactAsk';
import {
  ESTIMATE_CHIP_LABEL,
  adviseDoc,
  cleanAdvisorText,
  docPurpose,
  isFlowTurn,
  plainTitle,
} from './docGuide';
import {
  ChallengeBox,
  DecisionView,
  NodeInspectorDrawer,
  SheetView,
  WhatChangedBar,
  useAopGraph,
} from '../aop';
import { useEnterOnChange, useNumberFlash, useReplayOnChange, useRevealKey } from './motion';
import {
  isPhoneWidth,
  studioArtifactOpenAtom,
  studioDocSheetAtom,
  studioNavCollapsedAtom,
  studioPaneAtom,
} from './layout';
import { isStaleTurn, planBasis, thresholdSummary } from '../aop/evidence';
import { nextMonthCashQuestion, readMonthCash } from './monthCash';
import { EstimateNote, NeedFact, guessedFacts } from './FactAsk';
import ResearchPlace, { CapFlags } from '../research/Place';
import DataChatArtifactView from './DataChatArtifactView';
import { useChatLive, useChatMemory } from '../aop/chat';
import SplitHandle, { useSplitWidth } from './Split';
import ResearchProgress from '../research/Progress';
import OpenQuestions from '../research/Questions';
import { ChatExtras, ChatLiveCard } from './Chat';
import { useResearch } from '../research/hooks';
import MonthCashCard from './MonthCashCard';
import ResearchSync from '../research/Sync';
import { useStickToBottom } from './scroll';
import { useKeyboardInset } from './Phone';
import { THINKING_TEXT } from '../aop/ai';
import { WebsiteNote } from './Website';
import { AdvisorLabel, isComposing } from './parts';
import AdvisorVisual from './AdvisorVisual';
import { AnswerText } from './Answer';
import Understood from './Understood';
import { useLocalize } from '~/hooks';
import RealPlan2Doc, { RealPlan2Ask, useRealPlan2 } from '../plan2/Real';
import { hasCash } from '../plan2/model';
import { fmt } from '../plan2/labels';

const SCENARIOS: Array<{ id: aop.ScenarioId; label: string }> = [
  { id: 'conservative', label: 'Thận trọng' },
  { id: 'base', label: 'Chuẩn' },
  { id: 'stretch', label: 'Bứt phá' },
];

const TONE_LABEL = { good: 'Ổn', watch: 'Cần chú ý', neutral: 'Để tham khảo' } as const;

type DecisionSpace = 'today' | 'growth' | 'leaks';

const isDecisionSpace = (id: aop.ArtifactId): id is DecisionSpace =>
  id === 'today' || id === 'growth' || id === 'leaks';

interface AppliedAction {
  docId: aop.ArtifactId;
  label: string;
  undo: (() => void) | null;
}

/**
 * Screens 05..07: each document opens with its purpose, asks one question, then advises from the
 * company's own numbers. Any document opens in any order; "Chốt bản này" only records a date.
 */
export default function Studio() {
  const localize = useLocalize();
  const {
    company,
    result,
    adapter,
    impacts,
    scenarioId,
    setScenarioId,
    intakeV2,
    updateAssumption,
    setExpandMonth,
    toggleRiskOpp,
    selectStudioArtifact,
    answerArtifactBuildChip,
    sendStudioChatMessage,
    confirmActiveStudioArtifact,
    openIntakeEditorFromStudio,
    aiThinking,
    aiUndoTurn,
    undoAiUnderstanding,
    hostCompanyId,
    aiSeedNotice,
    syncFailed,
  } = useAopGraph();
  const research = useResearch();
  const real = useRealPlan2();
  const [draft, setDraft] = useState('');
  const [changingAnswer, setChangingAnswer] = useState(false);
  const [applied, setApplied] = useState<AppliedAction | null>(null);
  const [fixingFact, setFixingFact] = useState<NumberFact | null>(null);

  const activeId = intakeV2.activeArtifactId;
  const meta = aop.getArtifactMeta(activeId);
  const state = intakeV2.artifacts[activeId];
  const confirmed = state.status === 'confirmed';
  const answer = state.answeredQuestion;
  const answered = answer != null || confirmed;
  const prompt = useMemo(() => aop.getArtifactBuildPrompt(activeId, company), [activeId, company]);
  // Hôm nay asks the month's cash numbers first; its own question waits until they are in.
  const monthPending =
    activeId === 'today' && nextMonthCashQuestion(readMonthCash(intakeV2)) !== null;
  const showQuestion = (!answered || changingAnswer) && !monthPending;
  const showAdvice = answered || activeId === 'today';

  const advice = useMemo(
    () =>
      adviseDoc(activeId, {
        company,
        result,
        adapter,
        scenarioId,
        impacts,
        facts: intakeV2.facts,
        ownerThresholdIds: intakeV2.ownerThresholdIds,
      }),
    [
      activeId,
      company,
      result,
      adapter,
      scenarioId,
      impacts,
      intakeV2.facts,
      intakeV2.ownerThresholdIds,
    ],
  );
  const estimatedFacts = guessedFacts(intakeV2.facts).length;
  const usesEstimate =
    estimatedFacts > 0 || (!answered && !monthPending) || answer === ESTIMATE_CHIP_LABEL;

  const draftReasons = real.plan?.checks.draft
    ? real.plan.checks.failures.map((f) => f.message)
    : [];
  // One banner for what is estimated and why the plan is a draft; the plan shows it in its place.
  const estimateBanner =
    estimatedFacts > 0 || draftReasons.length > 0 ? (
      <EstimateNote
        editing={fixingFact}
        setEditing={setFixingFact}
        onOpenAll={openIntakeEditorFromStudio}
        reasons={draftReasons}
      />
    ) : usesEstimate ? (
      <div className="ci-est-banner" role="note">
        <span>Tài liệu đang dùng mức ước theo ngành cho câu hỏi bên trái, số đã làm tròn.</span>
      </div>
    ) : null;

  const basis = useMemo(() => planBasis(company, scenarioId), [company, scenarioId]);
  const chatTurns = useMemo(
    () =>
      intakeV2.studioTurns.flatMap((turn, idx) =>
        turn.artifactId === activeId && !isFlowTurn(intakeV2.studioTurns, idx)
          ? [{ ...turn, idx, text: cleanAdvisorText(turn.text), stale: isStaleTurn(turn, basis) }]
          : [],
      ),
    [intakeV2.studioTurns, activeId, basis],
  );

  const thresholdText = thresholdSummary(
    company.thresholds,
    result.get('thr.violations'),
    intakeV2.facts,
  );

  const openSheet = (idx: AopSheetIndex) => selectStudioArtifact(`sheet-${idx}` as aop.ArtifactId);
  const confirmedOn = state.confirmedAt ?? intakeV2.savedAt;

  useEffect(() => {
    setChangingAnswer(false);
  }, [activeId, answer]);

  const [pane, setPane] = useAtom(studioPaneAtom);
  const [artifactOpen, setArtifactOpen] = useAtom(studioArtifactOpenAtom);
  const [navCollapsed] = useAtom(studioNavCollapsedAtom);
  const [sheetOpen, setSheet] = useAtom(studioDocSheetAtom);
  const rootRef = useRef<HTMLDivElement>(null);
  useKeyboardInset(rootRef);

  // Selecting any document in the sidebar ensures the artifact pane opens cleanly.
  const shownDoc = useRef(activeId);
  useEffect(() => {
    if (shownDoc.current !== activeId) {
      shownDoc.current = activeId;
      setArtifactOpen(true);
      if (isPhoneWidth()) {
        setPane('doc');
      }
    }
  }, [activeId, setPane, setArtifactOpen]);
  const ownerLines = intakeV2.studioTurns.filter((t) => t.role === 'user').length;
  const seenLines = useRef(ownerLines);
  useEffect(() => {
    if (ownerLines > seenLines.current && isPhoneWidth()) {
      setPane('chat');
    }
    seenLines.current = ownerLines;
  }, [ownerLines, setPane]);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const splitWidth = useSplitWidth();
  const chatMemory = useChatMemory(hostCompanyId);
  const chatLive = useChatLive(hostCompanyId);
  // Sources and asks stay with the answer they came with; a turn rewritten since shows none.
  const extras = useMemo(
    () =>
      new Map(
        chatMemory.turns
          .filter((t) => intakeV2.studioTurns[t.idx]?.text === t.answer)
          .map((t) => [t.idx, t]),
      ),
    [chatMemory.turns, intakeV2.studioTurns],
  );
  const liveSteps = chatLive?.artifactId === activeId ? chatLive.steps : null;
  const thinkingHere = aiThinking?.artifactId === activeId;
  /** The live card and each step it shows; else the one thinking card. */
  let waitRows = thinkingHere ? 1 : 0;
  if (liveSteps) {
    waitRows = 1 + liveSteps.length;
  }
  const stick = useStickToBottom(
    scrollRef,
    listRef,
    activeId,
    chatTurns.length + waitRows + (answered ? 1 : 0),
  );
  useEnterOnChange(listRef, activeId, { y: 6 });
  useEnterOnChange(stageRef, activeId, { y: 0, from: 0.25, duration: 220 });
  useNumberFlash(stageRef, basis, activeId);

  const assumptionValue = (nodeId: string): number | null =>
    company.assumptions.find((a) => a.id === nodeId)?.value ?? null;

  const runAction = (action: DocAction) => {
    switch (action.kind) {
      case 'open':
        selectStudioArtifact(action.artifactId);
        return;
      case 'ask':
        sendStudioChatMessage(action.text);
        stick.follow();
        return;
      case 'assume': {
        const prev = assumptionValue(action.nodeId);
        updateAssumption(action.nodeId, action.value);
        setApplied({
          docId: activeId,
          label: action.label,
          undo: prev == null ? null : () => updateAssumption(action.nodeId, prev),
        });
        return;
      }
      case 'expand': {
        const prev = assumptionValue(aop.expandId(action.optionId)) ?? 0;
        setExpandMonth(action.optionId, action.month);
        setApplied({
          docId: activeId,
          label: action.label,
          undo: () => setExpandMonth(action.optionId, prev),
        });
        return;
      }
      case 'scenario': {
        const prev = scenarioId;
        setScenarioId(action.scenarioId);
        setApplied({ docId: activeId, label: action.label, undo: () => setScenarioId(prev) });
        return;
      }
      case 'risk':
        toggleRiskOpp(action.riskId);
        setApplied({
          docId: activeId,
          label: action.label,
          undo: () => toggleRiskOpp(action.riskId),
        });
        return;
    }
  };

  const appliedHere = applied && applied.docId === activeId ? applied : null;
  const showProgress =
    research != null &&
    (research.rec.status !== 'done' || research.rec.failures.length > 0 || activeId === 'today');

  return (
    <div
      ref={rootRef}
      className="ci-root"
      data-intake-stage="studio"
      data-active-artifact={activeId}
      data-phone-pane={pane}
    >
      <ResearchSync />
      <div
        ref={workspaceRef}
        className="ci-studio-workspace"
        data-artifact-open={artifactOpen ? 'true' : 'false'}
        data-nav-collapsed={navCollapsed ? 'true' : undefined}
        style={{ '--ci-chat-w': artifactOpen ? splitWidth : undefined } as CSSProperties}
      >
        <section
          id="ci-studio-chat"
          ref={chatRef}
          className="ci-studio-chat"
          aria-label="Quân sư cho tài liệu đang mở"
        >
          <div className="ci-studio-chat-hd">
            <span className="ci-studio-chat-title">
              <span className="ci-advisor-dot" aria-hidden="true" />
              <span>Quân sư</span>
            </span>
            <div className="ci-studio-chat-hd-right">
              <span className="ci-pill">Đang xem: {meta.shortTitle}</span>
              <button
                type="button"
                className="ci-focus-toggle"
                data-focus-chat={!artifactOpen ? 'true' : undefined}
                aria-pressed={!artifactOpen}
                title={
                  artifactOpen
                    ? 'Ẩn khung tài liệu để trò chuyện rộng như Claude/ChatGPT'
                    : 'Mở lại khung tài liệu bên phải'
                }
                onClick={() => setArtifactOpen((v) => !v)}
              >
                {artifactOpen ? (
                  <>
                    <PanelRightClose size={14} aria-hidden="true" />
                    <span>Rộng chat</span>
                  </>
                ) : (
                  <>
                    <PanelRightOpen size={14} aria-hidden="true" />
                    <span>Mở tài liệu</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="ci-studio-chat-scroll" ref={scrollRef}>
            <div className="ci-studio-chat-list" ref={listRef}>
              <div className="ci-msg-advisor">
                <AdvisorLabel text="Tài liệu này để làm gì" />
                <p className="ci-turn-card ci-purpose">{docPurpose(activeId, adapter)}</p>
              </div>

              {activeId === 'today' && <WebsiteNote />}

              <NeedFact key={activeId} docId={activeId} />
              <RealPlan2Ask real={real} docId={activeId} />

              {showProgress && research && <ResearchProgress view={research} />}
              {research && <OpenQuestions view={research} docId={activeId} />}

              {answered && answer != null && !changingAnswer && (
                <div className="ci-msg-user">
                  <span>{answer}</span>
                </div>
              )}

              {showQuestion ? (
                <div className="ci-question-box">
                  <span className="ci-question-step">
                    {answered ? 'Đổi câu trả lời' : 'Một câu hỏi'}
                  </span>
                  <div className="ci-question-title">{prompt.question}</div>
                  <div
                    className="ci-chip-group"
                    role="group"
                    aria-label={`Lựa chọn cho ${meta.shortTitle}`}
                  >
                    {prompt.chips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        className="ci-chip-btn"
                        data-kind={chip.isEstimate ? 'estimate' : undefined}
                        onClick={() => {
                          answerArtifactBuildChip(activeId, chip.code, chip.label);
                          stick.follow();
                        }}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                  {changingAnswer && (
                    <button
                      type="button"
                      className="ci-link-btn"
                      onClick={() => setChangingAnswer(false)}
                    >
                      Giữ câu trả lời cũ
                    </button>
                  )}
                </div>
              ) : monthPending ? null : (
                <button
                  type="button"
                  className="ci-link-btn ci-change-answer"
                  onClick={() => setChangingAnswer(true)}
                >
                  Đổi câu trả lời
                </button>
              )}

              {showAdvice && (
                <div className="ci-msg-advisor">
                  <AdvisorLabel text="Nhận xét từ số của công ty" />
                  <div className="ci-turn-card ci-advice" data-tone={advice.tone}>
                    <span
                      className="ci-pill"
                      data-tone={
                        advice.tone === 'watch'
                          ? 'warn'
                          : advice.tone === 'good'
                            ? 'good'
                            : undefined
                      }
                    >
                      {TONE_LABEL[advice.tone]}
                    </span>
                    <AdvisorVisual
                      artifactId={activeId}
                      company={company}
                      result={result}
                      scenarioId={scenarioId}
                      facts={intakeV2.facts}
                      onSelectScenario={setScenarioId}
                    />
                    <ul className="ci-advice-notes">
                      {advice.notes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                    <div className="ci-advice-actions" role="group" aria-label="Lựa chọn tiếp theo">
                      {advice.actions.map((action) => (
                        <button
                          key={`${action.kind}:${action.label}`}
                          type="button"
                          className="ci-chip-btn"
                          data-kind={action.kind === 'open' ? 'open' : undefined}
                          onClick={() => runAction(action)}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                    <div role="status" className="ci-advice-applied">
                      {appliedHere && (
                        <>
                          <Check size={13} aria-hidden="true" />
                          <span>Đã áp: {appliedHere.label}. Số bên phải đã tính lại.</span>
                          {appliedHere.undo && (
                            <button
                              type="button"
                              className="ci-link-btn"
                              onClick={() => {
                                appliedHere.undo?.();
                                setApplied(null);
                              }}
                            >
                              <Undo2 size={12} aria-hidden="true" />
                              <span>Hoàn tác</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {chatTurns.map((turn) =>
                turn.role === 'user' ? (
                  <div key={turn.idx} className="ci-msg-user">
                    <span>{turn.text}</span>
                  </div>
                ) : (
                  <div
                    key={turn.idx}
                    className="ci-msg-advisor"
                    data-stale={turn.stale ? 'true' : undefined}
                  >
                    <AdvisorLabel text="Quân sư kế hoạch" />
                    {turn.stale && (
                      <p className="ci-turn-stale">
                        Số lúc hỏi. Bộ số đã đổi sau đó, số mới ở khung bên phải.
                      </p>
                    )}
                    <AdvisorCard text={turn.text} />
                    <ChatExtras extra={extras.get(turn.idx)} />
                    {turn.idx === aiUndoTurn && (
                      <button type="button" className="ci-link-btn" onClick={undoAiUnderstanding}>
                        <Undo2 size={12} aria-hidden="true" />
                        <span>Hoàn tác phần hiểu thêm này</span>
                      </button>
                    )}
                  </div>
                ),
              )}

              {liveSteps ? (
                <ChatLiveCard steps={liveSteps} />
              ) : (
                thinkingHere && (
                  <div className="ci-msg-advisor" data-thinking="true">
                    <AdvisorLabel text="Quân sư kế hoạch" />
                    <div className="ci-turn-card ci-turn-thinking" role="status" aria-live="polite">
                      {THINKING_TEXT}
                      <span className="ci-skeleton" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                    </div>
                  </div>
                )
              )}

              {aiSeedNotice && (
                <p className="ci-seed-notice" role="status" aria-live="polite">
                  {localize(aiSeedNotice)}
                </p>
              )}

              {syncFailed && (
                <p className="ci-seed-notice" role="status" aria-live="polite">
                  Chưa đồng bộ được lên máy chủ. Bản sửa vẫn đang giữ trên máy này và sẽ tự lưu lại
                  khi có mạng.
                </p>
              )}

              {showAdvice && advice.next && (
                <div className="ci-next">
                  <p className="ci-next-reason">{advice.next.reason}</p>
                  <button
                    type="button"
                    className="ci-btn ci-btn-sm ci-btn-split"
                    onClick={() => advice.next && selectStudioArtifact(advice.next.id)}
                  >
                    <span>Nên xem tiếp: {plainTitle(advice.next.id)}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              )}

              {answered &&
                (confirmed ? (
                  <p className="ci-chot-note">
                    <Check size={13} aria-hidden="true" />
                    <span>
                      Đã chốt ngày {confirmedOn}. Vẫn sửa được; sửa xong chốt lại nếu muốn.
                    </span>
                  </p>
                ) : (
                  <div className="ci-chot">
                    <button
                      type="button"
                      className="ci-btn ci-btn-sm"
                      onClick={confirmActiveStudioArtifact}
                    >
                      <Check size={13} aria-hidden="true" />
                      <span>Chốt bản này</span>
                    </button>
                    <span className="ci-chot-hint">
                      Không bắt buộc. Chốt để ghi ngày vào danh sách bên trái.
                    </span>
                  </div>
                ))}
            </div>
          </div>
          {stick.unseen && (
            <button type="button" className="ci-chat-unseen" onClick={stick.follow}>
              <ArrowDown size={13} aria-hidden="true" />
              <span>Có tin mới bên dưới</span>
            </button>
          )}

          <form
            className="ci-chat-dock"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) {
                return;
              }
              sendStudioChatMessage(draft);
              setDraft('');
              stick.follow();
            }}
          >
            <div className="ci-chat-dock-inner">
              <label htmlFor="ci-studio-chat-input" className="sr-only">
                Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu
              </label>
              <input
                id="ci-studio-chat-input"
                type="text"
                className="ci-input"
                placeholder="Nhắn đổi giả định (vd: thu tiền 45 ngày) hoặc hỏi…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isComposing(e)) {
                    e.preventDefault();
                  }
                }}
              />
              <button type="submit" className="ci-btn ci-btn-primary ci-btn-sm">
                Gửi
              </button>
            </div>
          </form>
        </section>

        <SplitHandle workspaceRef={workspaceRef} chatRef={chatRef} chatId="ci-studio-chat" />

        <section
          id="ci-artifact-stage"
          className="ci-artifact-stage"
          aria-label="Khung chi tiết tài liệu"
        >
          <div className="ci-stage-head">
            <div className="ci-stage-title-row">
              <h1 className="ci-stage-title">{meta.fullTitle}</h1>
              <button
                type="button"
                className="ci-doc-switch"
                data-doc-sheet-open=""
                aria-haspopup="dialog"
                aria-expanded={sheetOpen}
                aria-controls="ci-art-sidebar"
                aria-label={`Đổi tài liệu, đang xem ${meta.shortTitle}`}
                onClick={() => setSheet(true)}
              >
                <span>{meta.shortTitle}</span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              {confirmed ? (
                <span className="ci-pill" data-tone="good">
                  <Check size={12} aria-hidden="true" />
                  <span>Đã chốt · {confirmedOn}</span>
                </span>
              ) : usesEstimate ? (
                <span className="ci-pill" data-tone="warn">
                  Đang dùng số ước
                </span>
              ) : (
                <span className="ci-pill">Chưa chốt</span>
              )}
            </div>
            <p className="ci-stage-sub">
              Số liệu đến {aop.fmtDateVN(company.asOf)} · {thresholdText} · Mọi thay đổi tự động
              đồng bộ qua cả {aop.TOTAL_ARTIFACTS} tài liệu
            </p>

            <div className="ci-stage-actions">
              <div className="ci-seg" role="group" aria-label="Chọn kịch bản giả định">
                {SCENARIOS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="ci-seg-btn"
                    aria-pressed={scenarioId === s.id}
                    onClick={() => setScenarioId(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="ci-stage-body" ref={stageRef}>
            <CapFlags docId={activeId} />
            {activeId === 'today' && (
              <>
                <Understood />
                <MonthCashCard cashInChat={real.asks.some((q) => q.id === 'cash')} />
              </>
            )}
            {!real.plan && estimateBanner}
            <RealPlan2Doc
              real={real}
              docId={activeId}
              banner={real.plan ? estimateBanner : undefined}
            />
            <h2 className="p2-legacy-head">Tính chi tiết, thử kịch bản và hỏi vặn</h2>
            {activeId === 'sheet-6' &&
              real.plan &&
              real.plan.company.plan.cards.length > 0 &&
              (() => {
                const p = real.plan.company.plan;
                const baseRev = aop.fmtMoney(result.get('pl.revenue'));
                const planRev = p.pl[0]?.next;
                const cashReady = hasCash(real.plan);
                const baseCash = aop.fmtMoney(result.get('cash.end'));
                const endFree = p.cash.free[p.cash.free.length - 1];
                const planCash = endFree != null ? `${fmt(endFree)} tỷ` : null;
                const cashPart =
                  cashReady && planCash
                    ? `; tiền cuối năm ở mức nền là ${baseCash}, sau ${p.cards.length} thẻ việc đổi là ${planCash}`
                    : '; tiền mặt ở bảng dưới tạm tính theo mức khởi tạo cho đến khi anh/chị điền Tiền đang có';
                return (
                  <p className="p2-legacy-note">
                    Bảng chi tiết bên dưới là mức nền trước khi cộng {p.cards.length} thẻ việc đổi
                    {planRev
                      ? ` (doanh thu nền ${baseRev}, phần kế hoạch phía trên đã cộng ${p.cards.length} thẻ việc thành ${planRev}${cashPart})`
                      : ''}
                    .
                  </p>
                );
              })()}
            <div
              className="cos-aop-shell"
              style={{ padding: 0, overflow: 'visible', height: 'auto' }}
            >
              <WhatChangedBar />
              {isDecisionSpace(activeId) && (
                <>
                  <DecisionView
                    space={activeId}
                    onSelectSheetArtifact={openSheet}
                    onEditFact={(key) => {
                      if (key !== 'name') {
                        setFixingFact(key);
                      }
                    }}
                  />
                  <ChallengeBox />
                </>
              )}
              {activeId === 'data-chat' && <DataChatArtifactView />}
              {meta.sheetIndex && <SheetView standaloneSheet={meta.sheetIndex} />}
              <NodeInspectorDrawer />
            </div>
            <ResearchPlace docId={activeId} view={research} />
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * An advisor answer. When the text is replaced by one that does not continue it (the model's answer
 * taking the place of the rule answer) the same card replays its entrance, its blocks one after another;
 * text that only grows keeps the card, so a streamed answer does not replay the entrance.
 */
function AdvisorCard({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useReplayOnChange(ref, useRevealKey(text));
  return (
    <div ref={ref} className="ci-turn-card">
      <AnswerText text={text} />
    </div>
  );
}
