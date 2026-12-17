import { useRef } from 'react';
import { Provider } from 'jotai';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import {
  SPLIT_KEY,
  SPLIT_MAX,
  SPLIT_MIN,
  clampSplit,
  keyedSplit,
  splitBounds,
  storedSplit,
} from '../intake/layout';
import SplitHandle, { SPLIT_VAR, useSplitWidth } from '../intake/Split';
import { isNearBottom, useStickToBottom } from '../intake/scroll';
import { useRevealKey } from '../intake/motion';

describe('split bounds', () => {
  it('keeps the chat between its minimum and the room the document leaves', () => {
    expect(splitBounds(1400)).toEqual({ min: SPLIT_MIN, max: SPLIT_MAX });
    expect(splitBounds(900)).toEqual({ min: SPLIT_MIN, max: 460 });
    expect(splitBounds(600)).toEqual({ min: SPLIT_MIN, max: SPLIT_MIN });
    expect(clampSplit(100, 1400)).toBe(SPLIT_MIN);
    expect(clampSplit(900, 1400)).toBe(SPLIT_MAX);
    expect(clampSplit(400.4, 1400)).toBe(400);
  });

  it('moves by 16 with the arrows, 64 with Shift, and to the bounds with Home and End', () => {
    expect(keyedSplit('ArrowRight', false, 320, 1400)).toBe(336);
    expect(keyedSplit('ArrowLeft', true, 320, 1400)).toBe(SPLIT_MIN);
    expect(keyedSplit('ArrowRight', true, 320, 1400)).toBe(384);
    expect(keyedSplit('Home', false, 500, 1400)).toBe(SPLIT_MIN);
    expect(keyedSplit('End', false, 300, 1000)).toBe(560);
    expect(keyedSplit('Enter', false, 300, 1000)).toBeNull();
  });

  it('ignores a stored width that is not a finite number', () => {
    expect(storedSplit(420)).toBe(420);
    expect(storedSplit('420')).toBeNull();
    expect(storedSplit(Number.NaN)).toBeNull();
    expect(storedSplit(null)).toBeNull();
  });
});

function rect(width: number) {
  return () => ({ width, height: 800, top: 0, left: 0, right: width, bottom: 800, x: 0, y: 0 });
}

function SplitHarness({ total, chat }: { total: number; chat: number }) {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLElement>(null);
  const width = useSplitWidth();
  return (
    <div
      ref={(el) => {
        (workspaceRef as { current: HTMLDivElement | null }).current = el;
        if (el) {
          el.getBoundingClientRect = rect(total) as unknown as () => DOMRect;
        }
      }}
      data-testid="workspace"
      data-width={width ?? 'default'}
    >
      <section
        id="chat"
        ref={(el) => {
          (chatRef as { current: HTMLElement | null }).current = el;
          if (el) {
            // The column takes the stored width once the style applies, as the grid does.
            el.getBoundingClientRect = () =>
              rect(parseInt(el.parentElement?.dataset.width ?? '', 10) || chat)() as DOMRect;
          }
        }}
      />
      <SplitHandle workspaceRef={workspaceRef} chatRef={chatRef} chatId="chat" />
    </div>
  );
}

describe('split handle', () => {
  beforeEach(() => window.localStorage.clear());

  it('is a focusable separator that reports and changes the chat width from the keyboard', () => {
    render(
      <Provider>
        <SplitHarness total={1200} chat={312} />
      </Provider>,
    );
    const handle = screen.getByRole('separator', { name: 'Độ rộng khung Quân sư' });
    expect(handle).toHaveAttribute('tabindex', '0');
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-controls', 'chat');
    expect(handle).toHaveAttribute('aria-valuenow', '312');
    expect(handle).toHaveAttribute('aria-valuemin', String(SPLIT_MIN));
    expect(handle).toHaveAttribute('aria-valuemax', String(SPLIT_MAX));

    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(handle).toHaveAttribute('aria-valuenow', '328');
    expect(screen.getByTestId('workspace')).toHaveAttribute('data-width', '328px');
    expect(JSON.parse(window.localStorage.getItem(SPLIT_KEY) ?? 'null')).toBe(328);

    fireEvent.keyDown(handle, { key: 'End' });
    expect(handle).toHaveAttribute('aria-valuenow', String(SPLIT_MAX));
  });

  it('goes back to the default width on a double click', () => {
    render(
      <Provider>
        <SplitHarness total={1200} chat={312} />
      </Provider>,
    );
    const handle = screen.getByRole('separator');
    const workspace = screen.getByTestId('workspace');
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    expect(workspace).toHaveAttribute('data-width', `${SPLIT_MIN}px`);
    workspace.style.setProperty(SPLIT_VAR, `${SPLIT_MIN}px`);

    fireEvent.doubleClick(handle);
    expect(workspace).toHaveAttribute('data-width', 'default');
    expect(workspace.style.getPropertyValue(SPLIT_VAR)).toBe('');
    expect(JSON.parse(window.localStorage.getItem(SPLIT_KEY) ?? 'null')).toBeNull();
  });

  it('lets other keys through', () => {
    render(
      <Provider>
        <SplitHarness total={1200} chat={312} />
      </Provider>,
    );
    const handle = screen.getByRole('separator');
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    handle.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(handle).toHaveAttribute('aria-valuenow', '312');
  });
});

describe('reveal key', () => {
  it('stays while the text grows from its start and changes when another answer replaces it', () => {
    const { result, rerender } = renderHook(({ text }) => useRevealKey(text), {
      initialProps: { text: 'Khấu hao' },
    });
    expect(result.current).toBe(0);
    rerender({ text: 'Khấu hao lấy từ sổ tài sản cố định' });
    expect(result.current).toBe(0);
    rerender({ text: 'Theo báo cáo năm, khấu hao là chi phí không bằng tiền' });
    expect(result.current).toBe(1);
  });
});

function scrollBox(scrollHeight: number, clientHeight: number, scrollTop = 0) {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight });
  el.scrollTop = scrollTop;
  return el;
}

describe('stick to bottom', () => {
  it('counts a reader within 48 px of the end as at the end', () => {
    expect(isNearBottom({ scrollHeight: 1000, clientHeight: 400, scrollTop: 560 })).toBe(true);
    expect(isNearBottom({ scrollHeight: 1000, clientHeight: 400, scrollTop: 500 })).toBe(false);
  });

  it('flags a new message below a reader who scrolled up, and follows after their own action', () => {
    const scroller = scrollBox(1000, 400, 0);
    const list = document.createElement('div');
    const scrollRef = { current: scroller };
    const listRef = { current: list };
    const { result, rerender } = renderHook(
      ({ count }) => useStickToBottom(scrollRef, listRef, 'doc-a', count),
      { initialProps: { count: 2 } },
    );
    expect(result.current.unseen).toBe(false);

    rerender({ count: 3 });
    expect(result.current.unseen).toBe(true);
    expect(scroller.scrollTop).toBe(0);

    const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 0;
    });
    act(() => result.current.follow());
    raf.mockRestore();
    expect(result.current.unseen).toBe(false);
    expect(scroller.scrollTop).toBe(1000);
  });

  it('keeps the height of a list whose answer got shorter, until the next message', () => {
    const original = window.ResizeObserver;
    let notify = () => undefined as void;
    window.ResizeObserver = class {
      constructor(cb: () => void) {
        notify = cb;
      }

      observe() {}

      disconnect() {}

      unobserve() {}
    } as unknown as typeof ResizeObserver;
    const list = document.createElement('div');
    let height = 900;
    let width = 320;
    Object.defineProperty(list, 'offsetHeight', { get: () => height });
    Object.defineProperty(list, 'offsetWidth', { get: () => width });
    const scrollRef = { current: scrollBox(1000, 400, 600) };
    const listRef = { current: list };
    const { rerender } = renderHook(
      ({ count }) => useStickToBottom(scrollRef, listRef, 'doc-a', count),
      { initialProps: { count: 3 } },
    );

    notify();
    height = 816;
    notify();
    expect(list.style.minHeight).toBe('900px');

    // Scrolling where the messages still fill the view lets the held height go.
    const lastMessage = document.createElement('p');
    list.appendChild(lastMessage);
    scrollRef.current.getBoundingClientRect = rect(320) as unknown as () => DOMRect;
    lastMessage.getBoundingClientRect = () => ({ ...rect(320)(), bottom: 700 }) as DOMRect;
    fireEvent.scroll(scrollRef.current);
    expect(list.style.minHeight).toBe('900px');
    lastMessage.getBoundingClientRect = () => ({ ...rect(320)(), bottom: 820 }) as DOMRect;
    fireEvent.scroll(scrollRef.current);
    expect(list.style.minHeight).toBe('');

    notify();
    height = 760;
    notify();
    expect(list.style.minHeight).toBe('816px');
    rerender({ count: 4 });
    expect(list.style.minHeight).toBe('');

    // A wider column reflows the list shorter; that is measured again, not held.
    notify();
    width = 420;
    height = 700;
    notify();
    expect(list.style.minHeight).toBe('');
    window.ResizeObserver = original;
  });

  it('starts a new document from the top without calling its messages new', () => {
    const scroller = scrollBox(1000, 400, 600);
    const scrollRef = { current: scroller };
    const listRef = { current: document.createElement('div') };
    const { result, rerender } = renderHook(
      ({ id, count }) => useStickToBottom(scrollRef, listRef, id, count),
      { initialProps: { id: 'doc-a', count: 2 } },
    );
    rerender({ id: 'doc-b', count: 6 });
    expect(scroller.scrollTop).toBe(0);
    expect(result.current.unseen).toBe(false);
  });
});
