import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { foldVietnamese } from 'librechat-data-provider';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, Paperclip, Search, Users, X } from 'lucide-react';
import type { CeoOverview, CeoMessage } from 'librechat-data-provider';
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
};
const MIN_PANEL = 520;
const MIN_CHAT = 380;
const RAIL = 72;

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
  const data = (error as { response?: { data?: { code?: unknown } } } | null)?.response?.data;
  return typeof data?.code === 'string' ? data.code : undefined;
}

export interface PendingAsk {
  text?: string;
  attach?: boolean;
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
  const [width, setWidth] = useState(readWidth);
  const [dragging, setDragging] = useState(false);
  const [lastSent, setLastSent] = useState<{ text: string; fileIds: string[] } | null>(null);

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
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages.length, send.isLoading]);

  const submit = useCallback(
    (text: string, fileIds: string[]) => {
      if (send.isLoading) {
        return false;
      }
      setLastSent({ text, fileIds });
      send.mutate(
        { threadId, text, fileIds },
        {
          onSuccess: (result) => {
            setLastSent(null);
            const docId = result.doc && !phone ? result.doc.id : undefined;
            if (!threadId) {
              navigate(chatPath(result.thread.id, docId), { replace: true });
            } else if (docId) {
              setOpenDoc(docId);
            }
          },
        },
      );
      return true;
    },
    [send, threadId, phone, navigate, setOpenDoc],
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

  /** The history column takes space only while it sits in the flow (wide screens). */
  const inlineHistoryWidth = () => {
    const history = bodyRef.current?.querySelector<HTMLElement>('.cos-history');
    if (!history || getComputedStyle(history).position === 'absolute') {
      return 0;
    }
    return history.offsetWidth;
  };
  const clampWidth = (value: number) => {
    const total = (bodyRef.current?.clientWidth ?? window.innerWidth) - inlineHistoryWidth();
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
        <nav
          className="cos-history"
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
                      onClick={() => submit(localize('com_cos_starter_org_text'), [])}
                    >
                      <Users size={20} aria-hidden="true" />
                      <span>
                        {localize('com_cos_starter_org')}
                        <small>{localize('com_cos_starter_org_sub')}</small>
                      </span>
                    </button>
                  </div>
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
                  <div className="cos-typing" role="status">
                    <span className="cos-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    {send.variables?.fileIds?.length
                      ? localize('com_cos_typing_files', { n: send.variables.fileIds.length })
                      : localize('com_cos_typing')}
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
                    onClick={() => submit(lastSent.text, lastSent.fileIds)}
                  >
                    {localize('com_cos_retry')}
                  </button>
                </div>
              )}
            </div>
          </div>
          <Composer ref={composer} busy={send.isLoading} onSend={submit} />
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
              className="cos-panel"
              style={{ width: panelWidth }}
              aria-label={localize('com_cos_panel_label')}
            >
              <span className="cos-sheet-grab" aria-hidden="true" />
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
