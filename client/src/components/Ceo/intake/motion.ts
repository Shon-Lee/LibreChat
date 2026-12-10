import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** The studio's one easing curve; intake.css names the same curve `--ci-ease`. */
export const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

export function reducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Fades `el` in from `from` opacity with a short rise. Transform and opacity only, so nothing
 * around it moves; a no-op where the Web Animations API is missing or motion is reduced.
 */
export function enter(el: Element | null, { y = 4, from = 0, duration = 200 } = {}): void {
  if (!el || typeof el.animate !== 'function' || reducedMotion()) {
    return;
  }
  el.animate(
    [
      { opacity: from, transform: `translateY(${y}px)` },
      { opacity: 1, transform: 'none' },
    ],
    { duration, easing: EASE },
  );
}

/** Plays `enter` on the element whenever `key` changes after the first render. */
export function useEnterOnChange(
  ref: RefObject<Element>,
  key: unknown,
  options?: Parameters<typeof enter>[1],
): void {
  const last = useRef(key);
  useLayoutEffect(() => {
    if (Object.is(last.current, key)) {
      return;
    }
    last.current = key;
    enter(ref.current, options);
    // options is a literal at each call site; the key alone decides when to play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** Figures in the document panel that a change of the number set can move. */
export const FLASH_SELECTOR = '.aop-kpi-val, .aop-num-link';

/**
 * Sets `attr` on `el` so the CSS animations keyed on it play again from the start, on the same
 * node: a remount would lose focus, selection and the identity tests and screen readers rely on.
 */
export function replay(el: Element | null, attr: string): void {
  if (!el) {
    return;
  }
  el.removeAttribute(attr);
  // Reading layout between removing and setting restarts an animation already running.
  void (el as HTMLElement).offsetWidth;
  el.setAttribute(attr, 'true');
}

const flash = (el: Element) => {
  replay(el, 'data-flash');
  el.addEventListener('animationend', () => el.removeAttribute('data-flash'), { once: true });
};

/**
 * Highlights each figure under `ref` whose text changed when `basis` (the fingerprint of the
 * number set) changed, the same moment the chat dims answers given on the old numbers. A switch
 * of document (`docId`) re-reads the figures without highlighting anything.
 */
export function useNumberFlash(ref: RefObject<Element>, basis: string, docId: string): void {
  const seen = useRef<{ basis: string; docId: string; texts: Map<Element, string> } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) {
      return;
    }
    const texts = new Map<Element, string>();
    root.querySelectorAll(FLASH_SELECTOR).forEach((el) => texts.set(el, el.textContent ?? ''));
    const prev = seen.current;
    seen.current = { basis, docId, texts };
    if (!prev || prev.docId !== docId || prev.basis === basis || reducedMotion()) {
      return;
    }
    texts.forEach((text, el) => {
      const before = prev.texts.get(el);
      if (before != null && before !== text) {
        flash(el);
      }
    });
  }, [ref, basis, docId]);
}

/** Replays the `data-reveal` entrance on `ref` each time `key` changes after the first render. */
export function useReplayOnChange(ref: RefObject<Element>, key: unknown): void {
  const last = useRef(key);
  useLayoutEffect(() => {
    if (Object.is(last.current, key)) {
      return;
    }
    last.current = key;
    replay(ref.current, 'data-reveal');
  }, [ref, key]);
}

/**
 * A number that changes only when `text` is replaced by something that does not continue it, such as
 * the model's answer taking the place of the rule answer. Text that grows from its own start (a
 * streamed answer) keeps the number, so each chunk does not replay the entrance.
 */
export function useRevealKey(text: string): number {
  const state = useRef({ text, key: 0 });
  if (state.current.text !== text) {
    if (!text.startsWith(state.current.text)) {
      state.current.key += 1;
    }
    state.current.text = text;
  }
  return state.current.key;
}
