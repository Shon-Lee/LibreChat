import { useRef } from 'react';
import { Provider } from 'jotai';
import { fireEvent, render, screen } from '@testing-library/react';
import { PhoneTabs, useSheet } from '../intake/Phone';

let mockStage = 'studio';
jest.mock('../aop', () => ({ useOptionalAopGraph: () => ({ intakeV2: { stage: mockStage } }) }));

function Sheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useSheet(ref, closeRef, open, onClose);
  return (
    <aside ref={ref} data-testid="sheet">
      <button ref={closeRef} type="button">
        Đóng
      </button>
    </aside>
  );
}

afterEach(() => {
  mockStage = 'studio';
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('phone tabs', () => {
  it('switch between the chat and the document while the studio is open', () => {
    render(
      <Provider>
        <PhoneTabs
          studio
          chatLabel="Trò chuyện"
          planLabel="Kế hoạch"
          fallback={<a href="/x">x</a>}
        />
      </Provider>,
    );
    const chat = screen.getByRole('button', { name: 'Trò chuyện' });
    const doc = screen.getByRole('button', { name: 'Kế hoạch' });
    expect(chat).toHaveAttribute('aria-pressed', 'true');
    expect(chat).toHaveAttribute('aria-controls', 'ci-studio-chat');
    expect(doc).toHaveAttribute('aria-controls', 'ci-artifact-stage');
    fireEvent.click(doc);
    expect(doc).toHaveAttribute('aria-pressed', 'true');
    expect(chat).toHaveAttribute('aria-pressed', 'false');
  });

  it('are the shell links anywhere else', () => {
    mockStage = 'intake';
    render(
      <Provider>
        <PhoneTabs
          studio
          chatLabel="Trò chuyện"
          planLabel="Kế hoạch"
          fallback={<a href="/x">x</a>}
        />
      </Provider>,
    );
    expect(screen.getByRole('link', { name: 'x' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trò chuyện' })).toBeNull();
  });
});

describe('document sheet', () => {
  it('takes focus, closes on Esc and on a swipe towards the edge, and gives focus back', () => {
    const onClose = jest.fn();
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { rerender } = render(<Sheet open onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'Đóng' })).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const sheet = screen.getByTestId('sheet');
    fireEvent.touchStart(sheet, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(sheet, { changedTouches: [{ clientX: 120, clientY: 110 }] });
    expect(onClose).toHaveBeenCalledTimes(2);
    // Mostly downwards is a scroll, not a close.
    fireEvent.touchStart(sheet, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(sheet, { changedTouches: [{ clientX: 130, clientY: 300 }] });
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(<Sheet open={false} onClose={onClose} />);
    expect(opener).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    opener.remove();
  });
});
