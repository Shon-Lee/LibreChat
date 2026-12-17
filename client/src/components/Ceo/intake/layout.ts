import { atom } from 'jotai';
import { createTabIsolatedAtom } from '~/store/jotai-utils';

/** localStorage key of the chat column width the viewer dragged to; absent means the CSS default. */
export const SPLIT_KEY = 'cos-studio-split';
/** localStorage key of the collapsed document list on the left of the studio. */
export const NAV_KEY = 'cos-studio-nav';

/** The chat column never gets narrower than its chips and composer need. */
export const SPLIT_MIN = 320;
/** Past this the chat lines get too long to read and the document loses its tables. */
export const SPLIT_MAX = 720;
/** The document panel keeps at least this much, whatever the chat asks for. */
export const STAGE_MIN = 440;
export const SPLIT_STEP = 16;
export const SPLIT_STEP_BIG = 64;

/** localStorage key of the pane a phone shows: the chat or the document. */
export const PANE_KEY = 'cos-studio-pane';
/** Up to this width the shell has the bottom bar, and the studio shows one pane at a time. */
export const PHONE_QUERY = '(max-width: 768px)';

export type StudioPane = 'chat' | 'doc';

/** Per viewer and per tab: two windows side by side may want different splits. */
export const studioSplitAtom = createTabIsolatedAtom<number | null>(SPLIT_KEY, null);
export const studioNavCollapsedAtom = createTabIsolatedAtom<boolean>(NAV_KEY, false);
export const studioPaneAtom = createTabIsolatedAtom<StudioPane>(PANE_KEY, 'chat');
/** Desktop Claude/ChatGPT focus mode: collapses the right artifact pane for wide centered chat. */
export const studioArtifactOpenAtom = atom(true);
/** The document list opened as a full-height sheet over the phone's document pane. */
export const studioDocSheetAtom = atom(false);

/** True on a phone-width window; false where there is no window to ask. */
export const isPhoneWidth = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(PHONE_QUERY).matches;

/** A stored width from an older build or a hand edit can be anything; only a finite number counts. */
export const storedSplit = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The widths the chat column may take inside a workspace `total` pixels wide. */
export function splitBounds(total: number): { min: number; max: number } {
  const max = Math.min(SPLIT_MAX, Math.round(total) - STAGE_MIN);
  return { min: SPLIT_MIN, max: Math.max(SPLIT_MIN, max) };
}

export function clampSplit(width: number, total: number): number {
  const { min, max } = splitBounds(total);
  return Math.round(Math.min(max, Math.max(min, width)));
}

/**
 * The width a key on the handle moves to: arrows by 16 px (64 with Shift), Home and End to the
 * bounds. Null for any other key, so the handle lets it through.
 */
export function keyedSplit(
  key: string,
  shift: boolean,
  width: number,
  total: number,
): number | null {
  const { min, max } = splitBounds(total);
  const step = shift ? SPLIT_STEP_BIG : SPLIT_STEP;
  switch (key) {
    case 'ArrowLeft':
      return clampSplit(width - step, total);
    case 'ArrowRight':
      return clampSplit(width + step, total);
    case 'Home':
      return min;
    case 'End':
      return max;
    default:
      return null;
  }
}
