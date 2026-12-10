import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { reducedMotion } from './motion';

/** Within this many pixels of the end the reader counts as following the conversation. */
export const NEAR_BOTTOM = 48;

export const isNearBottom = (el: Pick<Element, 'scrollHeight' | 'scrollTop' | 'clientHeight'>) =>
  el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM;

/**
 * Keeps a message list pinned to its end while the reader is there: a new message, an answer that
 * replaces another, a thinking turn that grows. Once the reader scrolls up nothing moves under them,
 * and `unseen` turns true when a message (`count` goes up) arrives below, for a "new messages"
 * button. A change of `resetKey` (another document) starts again from the top, unpinned. `follow()`
 * pins the list again after the reader's own action, such as sending a message or picking a chip.
 *
 * An answer replaced by a shorter one (the model's answer in place of the rule answer) would let the
 * browser pull a list scrolled to its end down under the reader. The list keeps the height it had as
 * a minimum instead, so what the reader is looking at stays put, until the next message arrives.
 */
export function useStickToBottom(
  scrollRef: RefObject<HTMLElement>,
  listRef: RefObject<HTMLElement>,
  resetKey: unknown,
  count: number,
) {
  const pinned = useRef(false);
  const lastCount = useRef(count);
  /** The list height last seen; 0 means measure again without holding anything. */
  const lastHeight = useRef(0);
  const [unseen, setUnseen] = useState(false);

  const toEnd = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current;
      if (!el) {
        return;
      }
      const top = el.scrollHeight;
      if (smooth && !reducedMotion() && typeof el.scrollTo === 'function') {
        el.scrollTo({ top, behavior: 'smooth' });
      } else {
        el.scrollTop = top;
      }
    },
    [scrollRef],
  );

  const release = useCallback(() => {
    const list = listRef.current;
    if (list) {
      list.style.minHeight = '';
    }
    lastHeight.current = 0;
  }, [listRef]);

  const follow = useCallback(() => {
    pinned.current = true;
    setUnseen(false);
    // The reader's action renders its turn first; the list scrolls to it on the next frame.
    requestAnimationFrame(() => toEnd(true));
  }, [toEnd]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = 0;
    }
    pinned.current = false;
    lastCount.current = count;
    release();
    setUnseen(false);
    // A switch of document changes the count too; only the count within one document is news.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRef, resetKey, release]);

  useLayoutEffect(() => {
    const before = lastCount.current;
    lastCount.current = count;
    if (count <= before) {
      return;
    }
    release();
    if (pinned.current) {
      toEnd(true);
      return;
    }
    const el = scrollRef.current;
    if (el && !isNearBottom(el)) {
      setUnseen(true);
    }
  }, [count, scrollRef, toEnd, release]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    let lastTop = el.scrollTop;
    // Only the reader scrolling up lets go; a smooth scroll on its way down keeps the pin.
    const onScroll = () => {
      const top = el.scrollTop;
      const list = listRef.current;
      // The held height goes once the real messages reach the bottom of the view again.
      const last = list?.style.minHeight ? list.lastElementChild : null;
      if (last && last.getBoundingClientRect().bottom >= el.getBoundingClientRect().bottom) {
        release();
      }
      if (isNearBottom(el)) {
        pinned.current = true;
        setUnseen(false);
      } else if (top < lastTop - 2) {
        pinned.current = false;
      }
      lastTop = top;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [scrollRef, listRef, release]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') {
      return;
    }
    // A pinned list follows anything that grows it; a shorter one keeps its height (see above).
    let lastWidth = list.offsetWidth;
    const observer = new ResizeObserver(() => {
      const height = list.offsetHeight;
      const width = list.offsetWidth;
      // A wider column (the split dragged, the window resized) reflows shorter: measure again.
      if (width !== lastWidth) {
        lastWidth = width;
        list.style.minHeight = '';
        lastHeight.current = list.offsetHeight;
      } else if (lastHeight.current > 0 && height < lastHeight.current) {
        list.style.minHeight = `${lastHeight.current}px`;
        return;
      } else {
        lastHeight.current = height;
      }
      if (pinned.current) {
        toEnd(false);
      }
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [listRef, toEnd]);

  return { follow, unseen, toEnd };
}
