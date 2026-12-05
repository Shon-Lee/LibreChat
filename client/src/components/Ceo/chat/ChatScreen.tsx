import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { foldVietnamese } from 'librechat-data-provider';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  FileText,
  Flame,
  Lock,
  MousePointer2,
  Paperclip,
  Search,
  Users,
  X,
} from 'lucide-react';
import type {
  CeoMessage,
  CeoOverview,
  CeoSkillMode,
  CeoStreamEvent,
  CeoCursorTarget,
} from 'librechat-data-provider';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { TranslationKeys } from '~/hooks/useLocalize';
import type { ComposerHandle } from './Composer';
import { useCeoThreadQuery, useCeoThreadsQuery, useCeoSendMessageMutation } from '~/data-provider';
import { usePhone, useViewportWidth } from '../hooks';
import { ARTIFACT_PARAM, chatPath } from '../paths';
import { CeoScope, useCeo } from '../context';
import { formatShortDate } from '../format';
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
  const threads = useCeoThreadsQuery(company.id);
  const thread = useCeoThreadQuery(company.id, threadId);
  const send = useCeoSendMessageMutation(company.id);
  const composer = useRef<ComposerHandle>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(readWidth);
  const [dragging, setDragging] = useState(false);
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

  const setOpenDoc = useCallback(
    (docId: string | null) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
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

  useEffect(() => {
    const pending = takePending();
    if (pending?.text) {
      composer.current?.setText(pending.text);
    }
    if (pending?.attach) {
      composer.current?.pickFile();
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
            setSkillMode('auto');
            setStreamSteps([]);
            setStreamDelta('');
            setTimeout(() => setCursorState(null), 900);
            const docId = result.doc && !phone ? result.doc.id : undefined;
            if (!threadId) {
              navigate(chatPath(result.thread.id, docId), { replace: true });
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
    [send, threadId, phone, navigate, setOpenDoc, handleStreamEvent, skillMode],
  );

  const askAdvisor = useCallback(
    (text: string) => {
      if (phone) {
        setOpenDoc(null);
      }
      composer.current?.setText(text);
    },
    [phone, setOpenDoc],
  );
  const attachFile = useCallback(() => composer.current?.pickFile(), []);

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
  const year = new Date().getMonth() >= 8 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  const plan = overview?.plan ?? overview?.pendingPlan ?? null;
  const panelWidth = clampWidth(width);
  const showWelcome = !threadId && !pendingText;

  return (
    <CeoScope askAdvisor={askAdvisor} attachFile={attachFile}>
      <div className="cos-body" ref={bodyRef} data-canvas={openDocId ? 'open' : undefined}>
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
                    {formatShortDate(item.updatedAt)}: {item.lastText}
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
                <div className="cos-welcome">
                  <h2>{localize('com_cos_welcome_title', { company: company.name })}</h2>
                  <p>{localize('com_cos_welcome_body')}</p>
                  <div className="cos-starters">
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
                    {!plan && (
                      <button
                        type="button"
                        className="cos-starter"
                        onClick={() => submit(localize('com_cos_starter_plan_text', { year }), [])}
                      >
                        <FileText size={20} aria-hidden="true" />
                        <span>
                          {localize('com_cos_starter_plan', { year })}
                          <small>{localize('com_cos_starter_plan_sub')}</small>
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="cos-starter"
                      onClick={() => composer.current?.pickFile()}
                    >
                      <Paperclip size={20} aria-hidden="true" />
                      <span>
                        {localize('com_cos_starter_file')}
                        <small>{localize('com_cos_starter_file_sub')}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cos-starter"
                      onClick={() => {
                        setSkillMode('grill-me');
                        composer.current?.focus();
                      }}
                    >
                      <Flame size={20} aria-hidden="true" />
                      <span>
                        {localize('com_cos_starter_grill')}
                        <small>{localize('com_cos_starter_grill_sub')}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cos-starter"
                      onClick={() => submit(localize('com_cos_starter_org_text'), [])}
                    >
                      <Users size={20} aria-hidden="true" />
                      <span>
                        {localize('com_cos_starter_org')}
                        <small>{localize('com_cos_starter_org_sub')}</small>
                      </span>
                    </button>
                  </div>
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
                    message === lastAdvisor && !send.isLoading ? message.quickReplies : undefined
                  }
                  onQuickReply={(text) => submit(text, [])}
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
                        <span className="cos-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span>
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
          <Composer
            ref={composer}
            busy={send.isLoading}
            skillMode={skillMode}
            onSkillModeChange={setSkillMode}
            onSend={submit}
          />
          {dragging && <div className="cos-drop">{localize('com_cos_drop')}</div>}
        </section>

        {openDocId && (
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
              onClick={() => setOpenDoc(null)}
            />
            <aside
              ref={panelRef}
              className="cos-panel"
              style={{ width: panelWidth }}
              aria-label={localize('com_cos_panel_label')}
            >
              <span className="cos-sheet-grab" aria-hidden="true" />
              <AiCoCursor panelRef={panelRef} cursor={cursorState} />
              <DocView
                docId={openDocId}
                overview={overview}
                onOpenDoc={(docId) => setOpenDoc(docId)}
                onClose={() => setOpenDoc(null)}
              />
            </aside>
          </>
        )}
      </div>
    </CeoScope>
  );
}
