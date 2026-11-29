import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QueryKeys } from 'librechat-data-provider';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { MinimalConversation, StrategyOverview } from 'librechat-data-provider';
import type { Localize } from '../format';
import { advisorUrl, conversationIdFromPath, framePath, useAdvisor } from '../Advisor';
import { useStrategyOverviewQuery } from '~/data-provider/Strategy';
import { useConversationsInfiniteQuery } from '~/data-provider';
import { ADVISOR_AGENT, ADVISOR_SPEC } from '../constants';
import { useAuthContext, useLocalize } from '~/hooks';
import { Btn, strategyYear } from '../ui';
import { STRATEGY_BASE } from '../shared';
import { plainText } from '../format';
import { Ico } from '../icons';
import { cn } from '~/utils';
import '../screens.css';

type Chat = MinimalConversation & { spec?: string | null; agent_id?: string | null };
type Frame = { src: string; nonce: number; pending?: string };
type Mode = 'ask' | 'draft';

/** Longest chat link a frame may load: the request line has to fit a proxy's 8 KB buffer. */
const MAX_URL = 6000;
const SUGGESTIONS = 5;
const UNTITLED = 'New Chat';

/** How the app addresses the owner: the name before any "— company" suffix, capitalised. */
export function callName(name?: string | null): string {
  const first = (name ?? '').split(/\s+[—–-]\s+/)[0].trim();
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
}

/** Only the Quân sư conversations, newest first as the server sends them. */
export function advisorChats(list: Chat[]): Chat[] {
  return list.filter((chat) => chat.spec === ADVISOR_SPEC || chat.agent_id === ADVISOR_AGENT);
}

export function chatTitle(title: string | null | undefined, localize: Localize): string {
  const text = title?.trim();
  return text && text !== UNTITLED ? text : localize('com_ui_new_chat');
}

/** "Soạn đề xuất" asks for a change to approve, never an edit to the plan. */
export function draftPrompt(text: string, mode: Mode, localize: Localize): string {
  return mode === 'draft' ? localize('com_ceo_chat_draft_prefix', { 0: text }) : text;
}

/** Up to five things worth asking, taken in turn from today's open items, unchecked claims and
 *  open choices; generic questions only when the plan has none. */
export function buildSuggestions(
  overview: StrategyOverview | undefined,
  localize: Localize,
  max = SUGGESTIONS,
): string[] {
  const today = (overview?.today?.items ?? [])
    .filter((item) => item.status === 'open')
    .map((item) => localize('com_ceo_sug_today', { 0: plainText(item.title) }));
  const claims = (overview?.claims.items ?? [])
    .filter((claim) => claim.verdict === 'unchecked' || claim.verdict === 'insufficient')
    .map((claim) => localize('com_ceo_sug_claim', { 0: claim.text.text.trim() }));
  const choices = (overview?.options.items ?? [])
    .filter((set) => set.status === 'proposed')
    .map((set) => localize('com_ceo_sug_options', { 0: plainText(set.question) }));
  const groups = [today, claims, choices];
  const out: string[] = [];
  for (let index = 0; out.length < max && groups.some((group) => index < group.length); index++) {
    groups.forEach((group) => {
      if (index < group.length && out.length < max) out.push(group[index]);
    });
  }
  if (out.length) return out;
  return (['com_ceo_sug_generic_1', 'com_ceo_sug_generic_2', 'com_ceo_sug_generic_3'] as const).map(
    (key) => localize(key),
  );
}

/** The signed-in owner's Quân sư conversations, for the sidebar and the page title. */
export function useAdvisorChats(refetchInterval: number | false = false) {
  const query = useConversationsInfiniteQuery(
    { sortBy: 'updatedAt', sortDirection: 'desc' },
    { refetchInterval },
  );
  const chats = useMemo(
    () => advisorChats(query.data?.pages.flatMap((page) => page.conversations) ?? []),
    [query.data],
  );
  return { chats, query };
}

/** Plane's "↳" before each suggestion. */
function Hook() {
  return (
    <svg className="ico sm" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 4v7a4 4 0 0 0 4 4h11M15 10l5 5-5 5" />
    </svg>
  );
}

function Composer({
  context,
  initial,
  disabled,
  onSend,
}: {
  context: string;
  initial: string;
  disabled: boolean;
  onSend: (text: string) => void;
}) {
  const localize = useLocalize();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<Mode>('ask');
  const ref = useRef<HTMLTextAreaElement>(null);
  const value = text.trim();
  const ready = Boolean(value) && !disabled;
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 240)}px`;
  }, [text]);
  const submit = () => {
    if (ready) onSend(draftPrompt(value, mode, localize));
  };
  return (
    <form
      className="cp cpl"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="row">
        <span className="ctx">
          <span className="wsav wsm" aria-hidden="true">
            {initial}
          </span>
          {context}
        </span>
      </div>
      <textarea
        ref={ref}
        className="cpi"
        rows={2}
        value={text}
        maxLength={20000}
        placeholder={localize('com_ceo_chat_placeholder')}
        aria-label={localize('com_ceo_chat_placeholder')}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
      />
      <div className="cr">
        <div className="seg" role="group" aria-label={localize('com_ceo_chat_mode')}>
          {(['ask', 'draft'] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={cn(mode === item && 'on')}
              aria-pressed={mode === item}
              onClick={() => setMode(item)}
            >
              {localize(item === 'ask' ? 'com_ceo_chat_mode_ask' : 'com_ceo_chat_mode_draft')}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button
          type="submit"
          className={cn('send', !ready && 'off')}
          disabled={!ready}
          aria-label={localize('com_ceo_chat_send')}
          title={localize('com_ceo_chat_send')}
        >
          <Ico n="up" size="sm" />
        </button>
      </div>
      {mode === 'draft' && <p className="muted sm2">{localize('com_ceo_chat_mode_draft_note')}</p>}
    </form>
  );
}

export default function AssistantPage({
  companyId,
  planPath,
}: {
  companyId?: string | null;
  planPath: string;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const advisor = useAdvisor();
  const { user } = useAuthContext();
  const { conversationId } = useParams();
  const overview = useStrategyOverviewQuery(companyId);
  const { chats } = useAdvisorChats(conversationId ? 15_000 : false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  /** The conversation the frame shows, so the URL can follow it without reloading the frame. */
  const shown = useRef<string | undefined>(undefined);
  const [frame, setFrame] = useState<Frame | null>(null);
  const blank = Boolean((location.state as { blank?: boolean } | null)?.blank);

  useEffect(() => {
    if (conversationId) {
      if (shown.current === conversationId) return;
      shown.current = conversationId;
      setFrame((prev) => ({ src: advisorUrl({ conversationId }), nonce: (prev?.nonce ?? 0) + 1 }));
      return;
    }
    /** Arriving on the bare page is a fresh start; "blank" opens an empty chat to attach files. */
    shown.current = undefined;
    setFrame((prev) => (blank ? { src: advisorUrl({}), nonce: (prev?.nonce ?? 0) + 1 } : null));
  }, [conversationId, location.key, blank]);

  /** A new chat gets its id once the first answer starts; follow it in the URL and the list. */
  const follow = useCallback(() => {
    const id = conversationIdFromPath(framePath(frameRef.current));
    if (!id || id === shown.current) return;
    shown.current = id;
    queryClient.invalidateQueries([QueryKeys.allConversations]);
    navigate(`${STRATEGY_BASE}/assistant/${encodeURIComponent(id)}`, { replace: true });
  }, [navigate, queryClient]);

  useEffect(() => {
    if (!frame) return;
    const timer = window.setInterval(follow, 1000);
    return () => window.clearInterval(timer);
  }, [frame, follow]);

  const onLoad = () => {
    const win = frameRef.current?.contentWindow;
    if (frame?.pending && win) {
      /** A long prompt goes in by client-side navigation, so it never reaches a server URL. */
      try {
        win.history.pushState(null, '', frame.pending);
        win.dispatchEvent(new PopStateEvent('popstate'));
      } catch {
        /* the frame is same-origin; nothing to recover */
      }
      setFrame((prev) => prev && { ...prev, pending: undefined });
    }
    follow();
  };

  const send = (text: string) => {
    if (!advisor.ready) return;
    const url = advisorUrl({ text, submit: true });
    shown.current = undefined;
    setFrame((prev) => {
      const nonce = (prev?.nonce ?? 0) + 1;
      return url.length > MAX_URL
        ? { src: advisorUrl({}), nonce, pending: url }
        : { src: url, nonce };
    });
  };

  const crumb = (
    <>
      <Ico n="ai" size="sm" />
      {frame ? (
        <Link to={`${STRATEGY_BASE}/assistant`}>{localize('com_ceo_assistant')}</Link>
      ) : (
        <b>{localize('com_ceo_assistant')}</b>
      )}
    </>
  );

  if (frame) {
    const id = conversationId ?? shown.current;
    const title = chatTitle(chats.find((chat) => chat.conversationId === id)?.title, localize);
    return (
      <>
        <header className="mh">
          <nav className="crumb" aria-label={localize('com_ceo_breadcrumb')}>
            {crumb}
            <Ico n="cr" size="xs" className="sep" />
            <b className="cvt">{title}</b>
          </nav>
          <span className="grow" />
          <Btn small onClick={() => navigate(`${STRATEGY_BASE}/assistant`)}>
            <Ico n="edit" size="xs" />
            {localize('com_ceo_chat_new')}
          </Btn>
          <Btn
            small
            disabled={!id || !advisor.ready}
            onClick={() => {
              if (!id) return;
              advisor.openConversation(id);
              navigate(planPath);
            }}
          >
            <Ico n="panel" size="xs" />
            {localize('com_ceo_chat_in_panel')}
          </Btn>
        </header>
        <div className="chatf">
          <iframe
            ref={frameRef}
            key={frame.nonce}
            src={frame.src}
            title={localize('com_ceo_assistant_frame')}
            onLoad={onLoad}
          />
        </div>
      </>
    );
  }

  const data = overview.data;
  const name = callName(user?.name || user?.username);
  const company = data?.company.name || localize('com_ceo_company_unnamed');
  const suggestions = buildSuggestions(data, localize);
  return (
    <>
      <header className="mh">
        <nav className="crumb" aria-label={localize('com_ceo_breadcrumb')}>
          {crumb}
        </nav>
      </header>
      <div className="scr">
        <div className="asst">
          <h1 className="ask">
            {name
              ? localize('com_ceo_chat_hello_named', { 0: name })
              : localize('com_ceo_chat_hello')}
          </h1>
          <p className="lead">{localize('com_ceo_chat_lead')}</p>
          <Composer
            context={localize('com_ceo_chat_context', { 0: company, 1: strategyYear(data) })}
            initial={company.trim().charAt(0).toUpperCase()}
            disabled={!advisor.ready}
            onSend={send}
          />
          {!advisor.ready && (
            <p className="muted sm2" role="status">
              {localize(advisor.reason ?? 'com_strategy_advisor_loading')}
            </p>
          )}
          <section className="sug" aria-labelledby="ceo-sug-title">
            <h2 id="ceo-sug-title" className="sugh">
              {localize('com_ceo_chat_suggestions')}
            </h2>
            <ul>
              {suggestions.map((text) => (
                <li key={text}>
                  <button type="button" disabled={!advisor.ready} onClick={() => send(text)}>
                    <Hook />
                    <span>{text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <p className="disc">{localize('com_ceo_chat_disclaimer')}</p>
        </div>
      </div>
    </>
  );
}
