import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EModelEndpoint, PermissionBits } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks';
import { useGetStartupConfig, useListAgentsQuery } from '~/data-provider';
import { ADVISOR_SPEC, ADVISOR_AGENT } from './constants';
import { useAgentsMapContext } from '~/Providers';
import { STRATEGY_BASE } from './shared';
import { useLocalize } from '~/hooks';
import { AiIcon, Btn } from './ui';
import { Ico } from './icons';

type PanelState = { open: boolean; src: string; nonce: number };

/** Advisor readiness: the enforced `quan-su` spec must point at the managed agent. */
function useAdvisorReadiness() {
  const startup = useGetStartupConfig();
  const startupConfig = startup.data;
  const catalog = useListAgentsQuery({ requiredPermission: PermissionBits.VIEW });
  const agents = useAgentsMapContext();
  const spec = startupConfig?.modelSpecs?.list?.find((item) => item.name === ADVISOR_SPEC);
  const validSpec =
    spec?.preset.endpoint === EModelEndpoint.agents && spec.preset.agent_id === ADVISOR_AGENT;
  let reason: TranslationKeys | undefined;
  if ((!startupConfig || agents == null) && (startup.isError || catalog.isError)) {
    reason = 'com_strategy_advisor_load_error';
  } else if (!startupConfig || agents == null) {
    reason = 'com_strategy_advisor_loading';
  } else if (!validSpec) {
    reason = 'com_strategy_advisor_missing_spec';
  } else if (!agents[ADVISOR_AGENT]) {
    reason = 'com_strategy_advisor_missing_agent';
  }
  return { ready: reason == null, reason };
}

/** Chat URL for the panel: a new Quân sư chat (optionally prefilled / auto-sent) or a saved one. */
export function advisorUrl({
  text,
  submit,
  conversationId,
}: {
  text?: string;
  submit?: boolean;
  conversationId?: string;
}): string {
  if (conversationId && !text) return `/c/${encodeURIComponent(conversationId)}`;
  const params = new URLSearchParams({ spec: ADVISOR_SPEC });
  if (text) {
    params.set('prompt', text);
    if (submit) params.set('submit', 'true');
  }
  return `/c/new?${params.toString()}`;
}

/** The saved conversation a framed chat shows (`/c/:id`), or nothing while it is still new. */
export function conversationIdFromPath(pathname?: string | null): string | undefined {
  const match = /^\/c\/([^/?#]+)/.exec(pathname ?? '');
  const id = match ? decodeURIComponent(match[1]) : undefined;
  return id && id !== 'new' ? id : undefined;
}

/** Where a same-origin chat frame is right now; empty while it navigates. */
export function framePath(frame: HTMLIFrameElement | null): string | undefined {
  try {
    return frame?.contentWindow?.location.pathname;
  } catch {
    return undefined;
  }
}

function useAdvisorPanel() {
  const readiness = useAdvisorReadiness();
  const [panel, setPanel] = useState<PanelState>({ open: false, src: '', nonce: 0 });
  /** Opens the panel on a new chat with this text in the composer (sent only when asked). */
  const open = useCallback(
    (text: string, submit = false) => {
      if (!readiness.ready) return;
      setPanel((prev) => ({
        open: true,
        src: advisorUrl({ text, submit }),
        nonce: prev.nonce + 1,
      }));
    },
    [readiness.ready],
  );
  /** Opens the panel on the bound conversation, or a fresh chat. */
  const show = useCallback((conversationId?: string) => {
    setPanel((prev) => ({
      open: true,
      src: prev.src && prev.open ? prev.src : advisorUrl({ conversationId }),
      nonce: prev.src && prev.open ? prev.nonce : prev.nonce + 1,
    }));
  }, []);
  const toggle = useCallback((conversationId?: string) => {
    setPanel((prev) =>
      prev.open
        ? { ...prev, open: false }
        : {
            open: true,
            src: prev.src || advisorUrl({ conversationId }),
            nonce: prev.src ? prev.nonce : prev.nonce + 1,
          },
    );
  }, []);
  /** Opens the panel on this saved conversation, replacing whatever it showed. */
  const openConversation = useCallback((conversationId: string) => {
    setPanel((prev) => ({
      open: true,
      src: advisorUrl({ conversationId }),
      nonce: prev.nonce + 1,
    }));
  }, []);
  const close = useCallback(() => setPanel((prev) => ({ ...prev, open: false })), []);
  return useMemo(
    () => ({ ...readiness, panel, open, show, toggle, openConversation, close }),
    [readiness, panel, open, show, toggle, openConversation, close],
  );
}

const AdvisorContext = createContext<ReturnType<typeof useAdvisorPanel> | null>(null);

export function AdvisorProvider({ children }: { children: ReactNode }) {
  const advisor = useAdvisorPanel();
  return <AdvisorContext.Provider value={advisor}>{children}</AdvisorContext.Provider>;
}

export function useAdvisor() {
  const advisor = useContext(AdvisorContext);
  if (!advisor) throw new Error('Strategy advisor requires AdvisorProvider');
  return advisor;
}

/** Right-side "Trợ lý" panel: the real Quân sư chat, framed in compact mode. */
export function AdvisorPanel({ context }: { context: string }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const advisor = useAdvisor();
  const frameRef = useRef<HTMLIFrameElement>(null);
  if (!advisor.panel.open) return null;
  /** The full chat page takes over the conversation; the panel closes behind it. */
  const goFull = (keepConversation: boolean) => {
    const id = keepConversation ? conversationIdFromPath(framePath(frameRef.current)) : undefined;
    advisor.close();
    navigate(`${STRATEGY_BASE}/assistant${id ? `/${encodeURIComponent(id)}` : ''}`);
  };
  return (
    <aside className="pn aside" aria-label={localize('com_ceo_assistant')}>
      <div className="ptab">
        <span className="aib on" aria-hidden="true">
          <span className="sq">
            <AiIcon className="xs" />
          </span>
        </span>
        <b className="sm2">{localize('com_ceo_assistant')}</b>
        <span className="ctx" title={context}>
          {localize('com_ceo_viewing', { 0: context })}
        </span>
        <span className="grow" />
        <Btn
          ghost
          small
          className="ic"
          title={localize('com_ceo_chat_history')}
          aria-label={localize('com_ceo_chat_history')}
          onClick={() => goFull(false)}
        >
          <Ico n="history" size="xs" />
        </Btn>
        <Btn
          ghost
          small
          className="ic"
          title={localize('com_ceo_chat_expand')}
          aria-label={localize('com_ceo_chat_expand')}
          onClick={() => goFull(true)}
        >
          <Ico n="expand" size="xs" />
        </Btn>
        <Btn
          ghost
          small
          className="ic"
          title={localize('com_ceo_close_assistant')}
          aria-label={localize('com_ceo_close_assistant')}
          onClick={advisor.close}
        >
          <Ico n="x" size="xs" />
        </Btn>
      </div>
      {advisor.ready ? (
        <iframe
          ref={frameRef}
          key={advisor.panel.nonce}
          src={advisor.panel.src}
          title={localize('com_ceo_assistant_frame')}
        />
      ) : (
        <div className="pg">
          <p className="muted" role="status">
            {localize(advisor.reason ?? 'com_strategy_advisor_loading')}
          </p>
        </div>
      )}
    </aside>
  );
}
