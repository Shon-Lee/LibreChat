import { useEffect, useRef } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { FolderOpen, MessageSquare } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import type { StudioPane } from './layout';
import { PHONE_QUERY, studioDocSheetAtom, studioPaneAtom } from './layout';
import { useOptionalAopGraph } from '../aop';

/** Below this the visual viewport is only the browser's own bars, not an on-screen keyboard. */
const KEYBOARD_MIN = 120;
/** A sideways swipe this long, mostly sideways, closes the document sheet. */
const SWIPE_CLOSE = 60;

const PANE_IDS: Record<StudioPane, string> = {
  chat: 'ci-studio-chat',
  doc: 'ci-artifact-stage',
};

/**
 * The phone's bottom bar. While the studio is on screen its two tabs switch between the chat and the
 * document in place; anywhere else they are the shell's own links (`fallback`).
 */
export function PhoneTabs({
  studio,
  chatLabel,
  planLabel,
  fallback,
}: {
  studio: boolean;
  chatLabel: string;
  planLabel: string;
  fallback: ReactNode;
}) {
  const ctx = useOptionalAopGraph();
  const [pane, setPane] = useAtom(studioPaneAtom);
  const setSheet = useSetAtom(studioDocSheetAtom);
  if (!studio || ctx?.intakeV2.stage !== 'studio') {
    return <>{fallback}</>;
  }
  const tab = (id: StudioPane, label: string, icon: ReactNode) => (
    <button
      type="button"
      className="cos-nav"
      data-phone-pane-tab={id}
      aria-pressed={pane === id}
      aria-controls={PANE_IDS[id]}
      onClick={() => {
        setSheet(false);
        setPane(id);
      }}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <>
      {tab('chat', chatLabel, <MessageSquare size={20} aria-hidden="true" />)}
      {tab('doc', planLabel, <FolderOpen size={20} aria-hidden="true" />)}
    </>
  );
}

/**
 * Keeps the chat input above an on-screen keyboard that covers the page instead of resizing it (iOS):
 * the shell gets `--cos-kb`, the covered height, and `data-kb="open"`, which hides the bottom bar.
 */
export function useKeyboardInset(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const shell = ref.current?.closest<HTMLElement>('.cos');
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!shell || !viewport) {
      return;
    }
    const apply = () => {
      const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      const open = covered > KEYBOARD_MIN;
      shell.style.setProperty('--cos-kb', `${open ? covered : 0}px`);
      if (open) {
        shell.dataset.kb = 'open';
      } else {
        delete shell.dataset.kb;
      }
    };
    apply();
    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    return () => {
      viewport.removeEventListener('resize', apply);
      viewport.removeEventListener('scroll', apply);
      shell.style.removeProperty('--cos-kb');
      delete shell.dataset.kb;
    };
  }, [ref]);
}

/**
 * The document list as a sheet: Esc and a swipe towards the edge close it, focus moves to `focusRef`
 * when it opens and back to whatever opened it when it closes, and it closes by itself when the window
 * grows past phone width.
 */
export function useSheet(
  ref: RefObject<HTMLElement>,
  focusRef: RefObject<HTMLElement>,
  open: boolean,
  close: () => void,
) {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) {
      return;
    }
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    focusRef.current?.focus();
    let start: { x: number; y: number } | null = null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
      }
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = t ? { x: t.clientX, y: t.clientY } : null;
    };
    const onEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!start || !t) {
        return;
      }
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      start = null;
      if (dx < -SWIPE_CLOSE && Math.abs(dx) > Math.abs(dy) * 1.5) {
        closeRef.current();
      }
    };
    const media = typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_QUERY) : null;
    const onMedia = (e: MediaQueryListEvent) => {
      if (!e.matches) {
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd);
    media?.addEventListener?.('change', onMedia);
    return () => {
      document.removeEventListener('keydown', onKey);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
      media?.removeEventListener?.('change', onMedia);
      if (opener?.isConnected) {
        opener.focus();
      }
    };
  }, [ref, focusRef, open]);
}
