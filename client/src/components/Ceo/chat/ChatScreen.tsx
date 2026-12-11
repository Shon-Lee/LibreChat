import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { foldVietnamese } from 'librechat-data-provider';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Compass, FileText, Lock, MousePointer2, Search, X } from 'lucide-react';
import type {
  CeoMessage,
  CeoOverview,
  CeoSkillMode,
  CeoStreamEvent,
  CeoCursorTarget,
} from 'librechat-data-provider';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { TranslationKeys } from '~/hooks/useLocalize';
import type { CanvasBlockKey } from '../plan/strategy';
import type { ComposerHandle } from './Composer';
import {
  useCeoDocQuery,
  useCeoThreadQuery,
  useCeoThreadsQuery,
  useCeoFastOnboardMutation,
  useCeoSendMessageMutation,
} from '~/data-provider';
import { ARTIFACT_PARAM, STAGE_PARAM, chatPath, stagePath } from '../paths';
import FastOnboardHero, { BlueprintLoader } from './FastOnboardHero';
import { usePhone, useViewportWidth } from '../hooks';
import StrategyBlocks from '../plan/StrategyBlocks';
import { isCanvasBlock } from '../plan/strategy';
import { CeoScope, useCeo } from '../context';
import { formatDate } from '../format';
import DocView from '../plan/DocView';
import { useLocalize } from '~/hooks';
import FilePill from './FilePill';
import Composer from './Composer';
import Message from './Message';

const WIDTH_KEY = 'cos-panel-width';
const SEND_ERROR_KEY: Partial<Record<string, TranslationKeys>> = {
  CEO_ADVISOR_UNAVAILABLE: 'com_cos_send_error_unavailable',
  CEO_ADVISOR_INVALID: 'com_cos_send_error_invalid',
  CEO_CHAT_TIMEOUT: 'com_cos_send_error_timeout',
  ECONNABORTED: 'com_cos_send_error_timeout',
  ceo_seed_unavailable: 'com_cos_send_error_seed_unavailable',
};
const MIN_PANEL = 520;
const MIN_CHAT = 380;
const RAIL = 68;

interface StreamStepItem {
  index: number;
  label: string;
  state: 'running' | 'done';
}

interface CursorState {
  target: CeoCursorTarget;
  label: string;
}

function readWidth(): number {
  try {
    const stored = Number(localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(stored) && stored >= MIN_PANEL) {
      return stored;
    }
  } catch {
    /* storage unavailable: use the default */
  }
  return Math.round(Math.max(MIN_PANEL, (window.innerWidth - RAIL) * 0.58));
}

function errorCode(error: unknown): string | undefined {
  const obj = error as {
    code?: unknown;
    name?: unknown;
    response?: { data?: { code?: unknown } };
  } | null;
  if (typeof obj?.response?.data?.code === 'string') {
    return obj.response.data.code;
  }
  if (obj?.code === 'ECONNABORTED' || obj?.name === 'AbortError') {
    return 'CEO_CHAT_TIMEOUT';
  }
  return undefined;
}

export interface PendingAsk {
  text?: string;
  attach?: boolean;
  skill?: CeoSkillMode;
}

/** The canvas block the advisor's latest reply worked on, if it is one the stage can show. */
function replyBlock(messages: CeoMessage[]): CanvasBlockKey | undefined {
  const last = messages[messages.length - 1];
  const key = last?.role === 'advisor' ? last.insight?.blockKey : undefined;
  return isCanvasBlock(key) ? key : undefined;
}

function resolveTargetSelector(target: CeoCursorTarget): string {
  return `[data-ai-target="${target}"]`;
}

/** Floating AI Co-Cursor that glides smoothly across [data-ai-target] elements on the open Canvas. */
function AiCoCursor({
  panelRef,
  cursor,
}: {
  panelRef: React.RefObject<HTMLElement>;
  cursor: CursorState | null;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!cursor || !panelRef.current) {
      setPos(null);
      return;
    }
    const container = panelRef.current;
    const selector = resolveTargetSelector(cursor.target);
    const el = container.querySelector<HTMLElement>(selector);
    if (!el) {
      setPos({ x: 140, y: 120 });
      return;
    }
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    setPos({
      x: Math.max(24, Math.min(cRect.width - 170, eRect.left - cRect.left + eRect.width * 0.45)),
      y: Math.max(24, Math.min(cRect.height - 64, eRect.top - cRect.top + 28)),
    });
  }, [cursor, panelRef]);

  return (
    <AnimatePresence>
      {cursor && pos && (
        <motion.div
          className="cos-ai-cursor"
          initial={{ opacity: 0, scale: 0.9, x: pos.x, y: pos.y }}
          animate={{ opacity: 1, scale: 1, x: pos.x, y: pos.y }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 240, damping: 26 }}
          aria-hidden="true"
        >
          <MousePointer2 size={16} className="cos-ai-cursor-ptr" />
          <span className="cos-ai-cursor-tag">{cursor.label}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function ChatScreen({
  threadId,
  overview,
  historyOpen,
  onHistoryOpen,
  takePending,
}: {
  threadId?: string;
  overview?: CeoOverview;
  historyOpen: boolean;
  onHistoryOpen: (open: boolean) => void;
  takePending: () => PendingAsk | null;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const phone = usePhone();
  useViewportWidth();
  const { company } = useCeo();
  const [params, setParams] = useSearchParams();
  const openDocId = params.get(ARTIFACT_PARAM);
  const stageParam = params.get(STAGE_PARAM);
  const stageKey = isCanvasBlock(stageParam) ? stageParam : null;
  const threads = useCeoThreadsQuery(company.id);
  const thread = useCeoThreadQuery(company.id, threadId);
  const send = useCeoSendMessageMutation(company.id);
  const fastOnboard = useCeoFastOnboardMutation(company.id);
  const composer = useRef<ComposerHandle>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(readWidth);
  const [dragging, setDragging] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [skillMode, setSkillMode] = useState<CeoSkillMode>('auto');
  const [lastSent, setLastSent] = useState<{
    text: string;
    fileIds: string[];
    skillMode?: CeoSkillMode;
  } | null>(null);

  const [streamSteps, setStreamSteps] = useState<StreamStepItem[]>([]);
  const [streamDelta, setStreamDelta] = useState('');
  const [cursorState, setCursorState] = useState<CursorState | null>(null);

  const messages: CeoMessage[] = useMemo(
    () => (threadId ? (thread.data?.messages ?? []) : []),
    [threadId, thread.data],
  );
  const latestPlanDocId = useMemo(
    () => [...messages].reverse().find((m) => m.docId && m.docAction !== 'weekly')?.docId,
    [messages],
  );
  const threadPlanQuery = useCeoDocQuery(company.id, latestPlanDocId);

  const setOpenDoc = useCallback(
    (docId: string | null) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(STAGE_PARAM);
          if (docId) {
            next.set(ARTIFACT_PARAM, docId);
          } else {
            next.delete(ARTIFACT_PARAM);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const setStage = useCallback(
    (block: CanvasBlockKey | null) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(ARTIFACT_PARAM);
          if (block) {
            next.set(STAGE_PARAM, block);
          } else {
            next.delete(STAGE_PARAM);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  useEffect(() => {
    const pending = takePending();
    if (pending?.text || pending?.attach || pending?.skill) {
      setComposerOpen(true);
    }
    if (pending?.text) {
      requestAnimationFrame(() => composer.current?.setText(pending.text ?? ''));
    }
    if (pending?.attach) {
      requestAnimationFrame(() => composer.current?.pickFile());
    }
    if (pending?.skill) {
      setSkillMode(pending.skill);
    }
  }, [takePending]);

  useEffect(() => {
    const node = streamRef.current;
    if (!node) {
      return;
    }
    if (messages.length === 0 && !send.isLoading) {
      node.scrollTop = 0;
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [messages.length, send.isLoading, streamDelta, streamSteps.length]);

  const handleStreamEvent = useCallback((event: CeoStreamEvent) => {
    if (event.type === 'step') {
      setStreamSteps((prev) => {
        const idx = prev.findIndex((s) => s.index === event.index);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { index: event.index, label: event.label, state: event.state };
          return copy;
        }
        return [...prev, { index: event.index, label: event.label, state: event.state }];
      });
    } else if (event.type === 'cursor') {
      setCursorState({ target: event.target, label: event.label });
    } else if (event.type === 'delta') {
      setStreamDelta((prev) => prev + event.text);
    }
  }, []);

  const submit = useCallback(
    (text: string, fileIds: string[], activeMode?: CeoSkillMode) => {
      if (send.isLoading) {
        return false;
      }
      const modeToUse = activeMode ?? skillMode;
      composer.current?.setText('');
      setLastSent({ text, fileIds, skillMode: modeToUse });
      setStreamSteps([]);
      setStreamDelta('');
      setCursorState(null);
      send.mutate(
        {
          threadId,
          text,
          fileIds,
          skillMode: modeToUse,
          onStreamEvent: handleStreamEvent,
        },
        {
          onSuccess: (result) => {
            setLastSent(null);
            setStreamSteps([]);
            setStreamDelta('');
            setTimeout(() => setCursorState(null), 900);
            const block = phone ? undefined : replyBlock(result.thread.messages);
            const docId = result.doc && !phone && !block ? result.doc.id : undefined;
            if (!threadId) {
              navigate(
                block ? stagePath(result.thread.id, block) : chatPath(result.thread.id, docId),
                { replace: true },
              );
            } else if (block) {
              setStage(block);
            } else if (docId) {
              setOpenDoc(docId);
            }
          },
          onError: () => {
            setStreamSteps([]);
            setStreamDelta('');
            setCursorState(null);
            composer.current?.setText(text);
          },
        },
      );
      return true;
    },
    [send, threadId, phone, navigate, setOpenDoc, setStage, handleStreamEvent, skillMode],
  );

  const askAdvisor = useCallback(
    (text: string, skill?: CeoSkillMode) => {
      if (phone) {
        setOpenDoc(null);
      }
      if (skill) {
        setSkillMode(skill);
      }
      setComposerOpen(true);
      requestAnimationFrame(() => {
        composer.current?.setText(text);
        composer.current?.focus();
      });
    },
    [phone, setOpenDoc],
  );
  const attachFile = useCallback(() => {
    setComposerOpen(true);
    requestAnimationFrame(() => composer.current?.pickFile());
  }, []);

  const clampWidth = (value: number) => {
    const total = bodyRef.current?.clientWidth ?? window.innerWidth;
    return Math.round(Math.min(Math.max(value, MIN_PANEL), Math.max(MIN_PANEL, total - MIN_CHAT)));
  };
  const saveWidth = (value: number) => {
    try {
      localStorage.setItem(WIDTH_KEY, String(value));
    } catch {
      /* not persisted: fine */
    }
  };
  const onSplitDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const right = bodyRef.current?.getBoundingClientRect().right ?? window.innerWidth;
    const move = (e: PointerEvent) => setWidth(clampWidth(right - e.clientX));
    const up = (e: PointerEvent) => {
      saveWidth(clampWidth(right - e.clientX));
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const [historyQuery, setHistoryQuery] = useState('');
  const historyItems = useMemo(() => {
    const items = threads.data?.items ?? [];
    const query = foldVietnamese(historyQuery.trim());
    if (!query) {
      return items;
    }
    return items.filter((item) => foldVietnamese(`${item.title} ${item.lastText}`).includes(query));
  }, [threads.data?.items, historyQuery]);

  const lastAdvisor = [...messages].reverse().find((message) => message.role === 'advisor');
  const pendingText = send.isLoading ? send.variables?.text : undefined;
  const sendError = send.isError ? errorCode(send.error) : undefined;
  const plan = overview?.plan ?? overview?.pendingPlan ?? null;
  const stagePlan =
    (threadPlanQuery.data?.kind === 'annual_plan' ? threadPlanQuery.data : null) ??
    overview?.pendingPlan ??
    overview?.plan ??
    null;
  const panelWidth = clampWidth(width);
  const showWelcome =
    !threadId && messages.length === 0 && !pendingText && !composerOpen && skillMode === 'auto';
  const stageOpen = Boolean(stageKey && stagePlan);
  const panelOpen = Boolean(openDocId) || stageOpen;

  const runFastOnboard = (input: string) =>
    fastOnboard.mutate(
      { input },
      {
        onSuccess: ({ thread: created }) =>
          navigate(phone ? chatPath(created.id) : stagePath(created.id, 'market')),
      },
    );

  return (
    <CeoScope askAdvisor={askAdvisor} attachFile={attachFile}>
      <div className="cos-body" ref={bodyRef} data-canvas={panelOpen ? 'open' : undefined}>
        {/* Slide-over history drawer for phone/compact toggle (desktop recent threads live inside LiquidSidebar) */}
        <nav
          className="cos-history cos-history-drawer"
          data-open={historyOpen}
          aria-label={localize('com_cos_history')}
        >
          <div className="cos-history-head">
            <h2>{localize('com_cos_history')}</h2>
            {historyOpen && (
              <button
                type="button"
                className="cos-icon-btn cos-history-close"
                onClick={() => onHistoryOpen(false)}
                aria-label={localize('com_cos_close')}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          {(threads.data?.items.length ?? 0) > 0 && (
            <label className="cos-history-search">
              <Search size={14} aria-hidden="true" />
              <span className="sr-only">{localize('com_cos_history_search')}</span>
              <input
                type="search"
                className="cos-input"
                value={historyQuery}
                placeholder={localize('com_cos_history_search')}
                onChange={(event) => setHistoryQuery(event.target.value)}
              />
            </label>
          )}
          <ul className="cos-history-list">
            {threads.data?.items.length === 0 && (
              <li className="cos-muted cos-history-empty">{localize('com_cos_history_empty')}</li>
            )}
            {threads.data?.items.length !== 0 && historyItems.length === 0 && (
              <li className="cos-muted cos-history-empty">
                {localize('com_cos_history_no_match')}
              </li>
            )}
            {historyItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="cos-history-item"
                  aria-current={item.id === threadId}
                  onClick={() => {
                    onHistoryOpen(false);
                    navigate(chatPath(item.id));
                  }}
                >
                  <strong>{item.title}</strong>
                  <span>
                    {formatDate(item.updatedAt)}: {item.lastText}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <section
          className="cos-chat"
          aria-label={localize('com_cos_nav_chat')}
          onDragEnter={(event) => {
            if (event.dataTransfer.types.includes('Files')) {
              setDragging(true);
            }
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
            }
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setDragging(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            composer.current?.addFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <div className="cos-stream" ref={streamRef}>
            <div className="cos-stream-inner" aria-live="polite" aria-busy={send.isLoading}>
              {showWelcome && (
                <div className="cos-welcome cos-welcome-hero">
                  <FastOnboardHero
                    company={company.name}
                    busy={fastOnboard.isLoading}
                    error={fastOnboard.isError}
                    onSubmit={runFastOnboard}
                    onAttach={() => {
                      setComposerOpen(true);
                      requestAnimationFrame(() => composer.current?.pickFile());
                    }}
                  />
                  {!fastOnboard.isLoading && (
                    <div className="cos-starters cos-starters-compact">
                      {plan && (
                        <button
                          type="button"
                          className="cos-starter"
                          onClick={() => setOpenDoc(plan.id)}
                        >
                          <FileText size={20} aria-hidden="true" />
                          <span>
                            {localize('com_cos_starter_open_plan', { year: plan.content.year })}
                            <small>{localize('com_cos_starter_open_plan_sub')}</small>
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="cos-starter"
                        onClick={() => {
                          setComposerOpen(true);
                          requestAnimationFrame(() => composer.current?.focus());
                        }}
                      >
                        <Compass size={20} aria-hidden="true" />
                        <span>
                          {localize('com_cos_welcome_open_composer')}
                          <small>{localize('com_cos_welcome_open_composer_sub')}</small>
                        </span>
                      </button>
                    </div>
                  )}
                  <p className="cos-privacy-note">
                    <Lock size={13} aria-hidden="true" />
                    <span>{localize('com_cos_privacy_trust')}</span>
                  </p>
                </div>
              )}
              {threadId && thread.isLoading && (
                <>
                  <div className="cos-skeleton cos-skel-user" />
                  <div className="cos-skeleton cos-skel-ai" />
                </>
              )}
              {threadId && thread.isError && (
                <div className="cos-banner cos-banner-error" role="alert">
                  <span className="cos-grow">{localize('com_cos_thread_error')}</span>
                  <button
                    type="button"
                    className="cos-btn cos-btn-sm"
                    onClick={() => navigate(chatPath())}
                  >
                    {localize('com_cos_new_chat')}
                  </button>
                </div>
              )}
              {messages.map((message) => (
                <Message
                  key={message.id}
                  message={message}
                  openDocId={openDocId}
                  onOpenDoc={(docId) => setOpenDoc(openDocId === docId && !phone ? null : docId)}
                  quickReplies={
                    message === lastAdvisor && !send.isLoading
                      ? (message.quickReplies ?? [])
                      : undefined
                  }
                  onQuickReply={(text) => submit(text, [])}
                  stageOpen={stageKey}
                  onOpenStage={
                    stagePlan && !phone
                      ? (block) => {
                          if (!isCanvasBlock(block)) {
                            setOpenDoc(openDocId === stagePlan.id ? null : stagePlan.id);
                            return;
                          }
                          setStage(stageKey === block ? null : block);
                        }
                      : undefined
                  }
                />
              ))}
              {pendingText && (
                <>
                  <div className="cos-msg cos-msg-owner">
                    {send.variables?.fileIds && send.variables.fileIds.length > 0 && (
                      <div className="cos-msg-files">
                        {send.variables.fileIds.map((id) => (
                          <FilePill key={id} fileId={id} />
                        ))}
                      </div>
                    )}
                    <div className="cos-bubble">{pendingText}</div>
                  </div>
                  <div className="cos-typing cos-typing-rich" role="status">
                    {streamSteps.length > 0 ? (
                      <ul className="cos-tool-steps">
                        {streamSteps.map((st) => (
                          <li key={st.index} data-state={st.state}>
                            {st.state === 'done' ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <span className="cos-spinner cos-spinner-xs" aria-hidden="true" />
                            )}
                            <span>{st.label}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="cos-typing-line">
                        <BlueprintLoader activeStep={streamDelta ? 2 : 0} />
                        <span className="sr-only">
                          {send.variables?.fileIds?.length
                            ? localize('com_cos_typing_files', { n: send.variables.fileIds.length })
                            : localize('com_cos_typing')}
                        </span>
                      </div>
                    )}
                    {streamDelta && <div className="cos-stream-preview">{streamDelta}</div>}
                  </div>
                </>
              )}
              {send.isError && lastSent && (
                <div className="cos-banner cos-banner-error" role="alert">
                  <span className="cos-grow">
                    {localize(SEND_ERROR_KEY[sendError ?? ''] ?? 'com_cos_send_error')}
                  </span>
                  <button
                    type="button"
                    className="cos-btn cos-btn-sm"
                    onClick={() => submit(lastSent.text, lastSent.fileIds, lastSent.skillMode)}
                  >
                    {localize('com_cos_retry')}
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="cos-composer-slot" hidden={showWelcome}>
            <Composer
              ref={composer}
              busy={send.isLoading}
              skillMode={skillMode}
              onSkillModeChange={setSkillMode}
              onSend={submit}
            />
          </div>
          {dragging && <div className="cos-drop">{localize('com_cos_drop')}</div>}
        </section>

        {panelOpen && (
          <>
            <div
              tabIndex={0}
              className="cos-split"
              role="separator"
              aria-orientation="vertical"
              aria-valuenow={panelWidth}
              aria-valuemin={MIN_PANEL}
              aria-label={localize('com_cos_resize')}
              onPointerDown={onSplitDown}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                  event.preventDefault();
                  const next = clampWidth(panelWidth + (event.key === 'ArrowLeft' ? 32 : -32));
                  setWidth(next);
                  saveWidth(next);
                }
              }}
            />
            <button
              type="button"
              className="cos-scrim"
              aria-label={localize('com_cos_close_panel')}
              onClick={() => (stageOpen ? setStage(null) : setOpenDoc(null))}
            />
            <aside
              ref={panelRef}
              className="cos-panel"
              style={{ width: panelWidth }}
              aria-label={localize('com_cos_panel_label')}
            >
              <span className="cos-sheet-grab" aria-hidden="true" />
              <AiCoCursor panelRef={panelRef} cursor={cursorState} />
              {stageOpen && stagePlan && stageKey ? (
                <div className="cos-stage" data-block={stageKey}>
                  <div className="cos-stage-hd">
                    <span className="cos-stage-k">{localize('com_cos_stage_live')}</span>
                    <button
                      type="button"
                      className="cos-icon-btn"
                      onClick={() => setStage(null)}
                      aria-label={localize('com_cos_close_panel')}
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                  <StrategyBlocks
                    key={stagePlan.id}
                    doc={stagePlan}
                    overview={overview}
                    variant="stage"
                    tab={stageKey}
                    onTabChange={(tab) => setStage(tab === 'overview' ? null : tab)}
                  />
                </div>
              ) : (
                openDocId && (
                  <DocView
                    docId={openDocId}
                    overview={overview}
                    onOpenDoc={(docId) => setOpenDoc(docId)}
                    onClose={() => setOpenDoc(null)}
                  />
                )
              )}
            </aside>
          </>
        )}
      </div>
    </CeoScope>
  );
}
