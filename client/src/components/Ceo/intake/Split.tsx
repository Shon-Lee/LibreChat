import { useCallback, useEffect, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { clampSplit, keyedSplit, splitBounds, storedSplit, studioSplitAtom } from './layout';

/** The CSS variable on the workspace that sets the chat column width (intake.css clamps it again). */
export const SPLIT_VAR = '--ci-chat-w';

/** The chat width the viewer stored, as a CSS length, or undefined for the CSS default. */
export function useSplitWidth(): string | undefined {
  const [stored] = useAtom(studioSplitAtom);
  const width = storedSplit(stored);
  return width == null ? undefined : `${width}px`;
}

/**
 * The line between the Quân sư chat and the document: drag it, or focus it and use the arrows (Shift
 * for bigger steps, Home and End for the bounds); a double click goes back to the default width.
 * While dragging the width goes straight to the CSS variable, one write per frame, and is stored
 * once on release, so React does not render the studio on every pointer move.
 */
export default function SplitHandle({
  workspaceRef,
  chatRef,
  chatId,
}: {
  workspaceRef: RefObject<HTMLElement>;
  chatRef: RefObject<HTMLElement>;
  chatId: string;
}) {
  const [stored, setStored] = useAtom(studioSplitAtom);
  const [size, setSize] = useState({ width: 0, total: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; width: number; total: number; next: number } | null>(null);
  const frame = useRef(0);

  const measure = useCallback(() => {
    const total = workspaceRef.current?.getBoundingClientRect().width ?? 0;
    const width = chatRef.current?.getBoundingClientRect().width ?? 0;
    setSize((s) =>
      s.width === Math.round(width) && s.total === Math.round(total)
        ? s
        : { width: Math.round(width), total: Math.round(total) },
    );
  }, [workspaceRef, chatRef]);

  useEffect(() => {
    measure();
    const ws = workspaceRef.current;
    if (!ws || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(ws);
    if (chatRef.current) {
      observer.observe(chatRef.current);
    }
    return () => observer.disconnect();
  }, [measure, workspaceRef, chatRef, stored]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const write = (width: number) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() =>
      workspaceRef.current?.style.setProperty(SPLIT_VAR, `${width}px`),
    );
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const total = workspaceRef.current?.getBoundingClientRect().width ?? 0;
    const width = chatRef.current?.getBoundingClientRect().width ?? 0;
    drag.current = { x: event.clientX, width, total, next: width };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    d.next = clampSplit(d.width + event.clientX - d.x, d.total);
    write(d.next);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    drag.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setDragging(false);
    if (Math.abs(d.next - d.width) >= 1) {
      setStored(d.next);
      setSize({ width: d.next, total: Math.round(d.total) });
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = keyedSplit(event.key, event.shiftKey, size.width, size.total);
    if (next == null) {
      return;
    }
    event.preventDefault();
    setStored(next);
    setSize((s) => ({ ...s, width: next }));
  };

  const reset = () => {
    cancelAnimationFrame(frame.current);
    workspaceRef.current?.style.removeProperty(SPLIT_VAR);
    setStored(null);
    requestAnimationFrame(measure);
  };

  const { min, max } = splitBounds(size.total);
  return (
    <div
      role="separator"
      tabIndex={0}
      className="ci-split-handle"
      data-split-handle=""
      data-dragging={dragging ? 'true' : undefined}
      aria-orientation="vertical"
      aria-controls={chatId}
      aria-label="Độ rộng khung Quân sư"
      aria-valuenow={size.width}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={`Khung Quân sư rộng ${size.width} điểm ảnh`}
      title="Kéo để đổi độ rộng. Bấm đúp để về như cũ."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={reset}
    />
  );
}
