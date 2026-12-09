import { useState, useEffect, useRef } from 'react';
import { aop } from 'librechat-data-provider';
import { Check, ArrowRight } from 'lucide-react';
import type { AopSheetIndex } from '../aop';
import {
  ChallengeBox,
  DecisionView,
  NodeInspectorDrawer,
  SheetView,
  WhatChangedBar,
  useAopGraph,
} from '../aop';
import DataChatArtifactView from './DataChatArtifactView';
import { AdvisorLabel } from './parts';

const SCENARIOS: Array<{ id: aop.ScenarioId; label: string }> = [
  { id: 'conservative', label: 'Thận trọng' },
  { id: 'base', label: 'Chuẩn' },
  { id: 'stretch', label: 'Bứt phá' },
];

type DecisionSpace = 'today' | 'growth' | 'leaks';

const isDecisionSpace = (id: aop.ArtifactId): id is DecisionSpace =>
  id === 'today' || id === 'growth' || id === 'leaks';

/** Screens 05..07: chat builds one document at a time on the left, the document opens on the right. */
export default function Studio() {
  const {
    company,
    result,
    scenarioId,
    setScenarioId,
    intakeV2,
    selectStudioArtifact,
    answerArtifactBuildChip,
    sendStudioChatMessage,
    confirmActiveStudioArtifact,
  } = useAopGraph();
  const [draft, setDraft] = useState('');

  const activeId = intakeV2.activeArtifactId;
  const meta = aop.getArtifactMeta(activeId);
  const state = intakeV2.artifacts[activeId];
  const prompt = state.status === 'questioning' ? aop.getArtifactBuildPrompt(activeId, company) : null;
  const defaultChip = prompt ? (prompt.chips.find((c) => c.isEstimate) ?? prompt.chips[0]) : null;
  const nextId = aop.getNextPendingArtifactId(intakeV2.artifacts, activeId);
  const nextMeta = nextId ? aop.getArtifactMeta(nextId) : null;

  const thresholdTotal = company.thresholds.length;
  const violations = result.get('thr.violations');
  const thresholdText =
    violations === 0
      ? `${thresholdTotal - violations}/${thresholdTotal} ngưỡng an toàn`
      : `${violations} ngưỡng vi phạm`;

  const openSheet = (idx: AopSheetIndex) => selectStudioArtifact(`sheet-${idx}` as aop.ArtifactId);

  const confirmedOn = state.confirmedAt ?? intakeV2.savedAt;

  const scrollRef = useRef<HTMLDivElement>(null);
  const turnCount = intakeV2.studioTurns.length;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turnCount, activeId, state.status]);

  return (
    <div className="ci-root" data-intake-stage="studio" data-active-artifact={activeId}>
      <div className="ci-studio-workspace">
        <section className="ci-studio-chat" aria-label="Trò chuyện dựng từng tài liệu cùng quân sư">
          <div className="ci-studio-chat-hd">
            <span className="ci-studio-chat-title">
              <span className="ci-advisor-dot" aria-hidden="true" />
              <span>Quân sư</span>
            </span>
            <span className="ci-pill">Đang mở: {meta.shortTitle}</span>
          </div>

          <div className="ci-studio-chat-scroll" ref={scrollRef}>
            {intakeV2.studioTurns.map((turn, idx) =>
              turn.role === 'user' ? (
                <div key={idx} className="ci-msg-user">
                  <span>{turn.text}</span>
                </div>
              ) : (
                <div key={idx} className="ci-msg-advisor">
                  <AdvisorLabel text="Quân sư kế hoạch" />
                  <div className="ci-turn-card">{turn.text}</div>
                </div>
              ),
            )}

            {prompt && (
              <div className="ci-question-box">
                <span className="ci-question-step">Câu hỏi cho: {meta.shortTitle}</span>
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
                      onClick={() => answerArtifactBuildChip(activeId, chip.code, chip.label)}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {state.status === 'reviewing' && (
              <div className="ci-review-card">
                <p>
                  Đang rà soát &ldquo;{meta.shortTitle}&rdquo;. Anh/chị xem chi tiết bên phải, nhắn
                  nếu cần chỉnh số, hoặc xác nhận lưu vào danh sách:
                </p>
                <button
                  type="button"
                  className="ci-btn ci-btn-primary ci-btn-sm ci-btn-block"
                  onClick={confirmActiveStudioArtifact}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>Xác nhận và lưu vào danh sách</span>
                </button>
              </div>
            )}

            {state.status === 'confirmed' && nextId && nextMeta && (
              <button
                type="button"
                className="ci-btn ci-btn-primary ci-btn-sm ci-btn-split"
                onClick={() => selectStudioArtifact(nextId)}
              >
                <span>Làm tiếp: {nextMeta.shortTitle}</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <form
            className="ci-chat-dock"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) {
                return;
              }
              sendStudioChatMessage(draft);
              setDraft('');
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
                placeholder="Nhắn đổi giả định (vd: thu tiền 45 ngày) hoặc hỏi..."
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="submit" className="ci-btn ci-btn-primary ci-btn-sm">
                Gửi
              </button>
            </div>
          </form>
        </section>

        <section className="ci-artifact-stage" aria-label="Khung chi tiết tài liệu">
          <div className="ci-stage-head">
            <div className="ci-stage-title-row">
              <h1 className="ci-stage-title">{meta.fullTitle}</h1>
              {state.status === 'confirmed' ? (
                <span className="ci-pill" data-tone="good">
                  <Check size={12} aria-hidden="true" />
                  <span>Đã lưu vào thanh bên · {confirmedOn}</span>
                </span>
              ) : state.status === 'reviewing' ? (
                <span className="ci-pill" data-tone="warn">
                  Đang rà soát · Chưa chốt lưu
                </span>
              ) : (
                <span className="ci-pill">Đang hỏi thông tin</span>
              )}
            </div>
            <p className="ci-stage-sub">
              Số liệu đến {aop.fmtDateVN(company.asOf)} · {thresholdText} · Mọi thay đổi tự động đồng
              bộ qua cả {aop.TOTAL_ARTIFACTS} tài liệu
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
              {state.status === 'reviewing' && (
                <button
                  type="button"
                  className="ci-btn ci-btn-primary ci-btn-sm"
                  onClick={confirmActiveStudioArtifact}
                >
                  <Check size={13} aria-hidden="true" />
                  <span>Xác nhận và lưu vào danh sách</span>
                </button>
              )}
              {state.status === 'confirmed' && nextId && nextMeta && (
                <button
                  type="button"
                  className="ci-btn ci-btn-sm"
                  onClick={() => selectStudioArtifact(nextId)}
                >
                  <span>Làm tiếp: {nextMeta.shortTitle}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="ci-stage-body">
            {prompt ? (
              <div className="ci-stage-notice">
                <span className="ci-pill" data-tone="warn">
                  Đang hỏi 1 câu trước khi dựng
                </span>
                <h2>Đang chuẩn bị mở: {meta.fullTitle}</h2>
                <p>
                  Anh/chị bấm chọn một câu trả lời ở khung trò chuyện bên trái (hoặc bấm nút bên dưới
                  để mở ngay với thông số mặc định ngành).
                </p>
                {defaultChip && (
                  <button
                    type="button"
                    className="ci-btn ci-btn-primary"
                    onClick={() =>
                      answerArtifactBuildChip(activeId, defaultChip.code, 'Mở theo mặc định ngành')
                    }
                  >
                    <span>Mở xem ngay với mặc định ngành</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <div
                className="cos-aop-shell"
                style={{ padding: 0, overflow: 'visible', height: 'auto' }}
              >
                <WhatChangedBar />
                {isDecisionSpace(activeId) && (
                  <>
                    <DecisionView space={activeId} onSelectSheetArtifact={openSheet} />
                    <ChallengeBox />
                  </>
                )}
                {activeId === 'data-chat' && <DataChatArtifactView />}
                {meta.sheetIndex && <SheetView standaloneSheet={meta.sheetIndex} />}
                <NodeInspectorDrawer />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
