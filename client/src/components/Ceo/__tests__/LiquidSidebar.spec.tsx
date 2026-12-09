import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import LiquidSidebar, { dedupeThreadsByTitle, PEEK_INTENT_MS } from '../LiquidSidebar';
import { CEO_PRODUCT_NAME } from '../paths';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, opts?: Record<string, string | number>) =>
    opts?.brand ? `${key}:${opts.brand}` : key,
}));
jest.mock('~/data-provider', () => ({
  useCeoThreadsQuery: () => ({
    data: {
      items: [
        {
          id: 't-1',
          title: 'Rà kế hoạch 2027',
          lastText: 'Đã cập nhật 5 mảng',
          updatedAt: '2026-12-03T10:00:00.000Z',
        },
        {
          id: 't-2',
          title: '  rà kế hoạch   2027 ',
          lastText: 'Bản trùng tên',
          updatedAt: '2026-12-02T10:00:00.000Z',
        },
        {
          id: 't-3',
          title: 'Định giá đơn hàng lớn',
          lastText: 'Giá sàn',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    },
  }),
  useCeoDocsQuery: () => ({ data: { items: [{ id: 'd-1' }, { id: 'd-2' }] } }),
}));

const company: CeoCompany = {
  id: 'co-1',
  name: 'Gỗ Minh Phát',
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 46,
  revenueLastYear: 18_500_000_000,
  cashOnHand: 2_300_000_000,
  monthlyFixedCost: 420_000_000,
  description: '',
  roles: [],
  createdAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T10:00:00.000Z',
};

type SidebarProps = Partial<Parameters<typeof LiquidSidebar>[0]>;

function renderSidebar(props: SidebarProps = {}, path = '/plan/today') {
  const onOpenSettings = jest.fn();
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <LiquidSidebar
        company={company}
        route={{ screen: 'plan', view: 'today' }}
        largeFont={false}
        onToggleLargeFont={jest.fn()}
        onOpenSettings={onOpenSettings}
        {...props}
      />
    </MemoryRouter>,
  );
  const nav = utils.container.querySelector('.cos-rail.cos-lg-sidebar') as HTMLElement;
  const slot = utils.container.querySelector('.cos-lg-slot') as HTMLElement;
  return { ...utils, nav, slot, onOpenSettings };
}

function peek(nav: HTMLElement) {
  fireEvent.pointerEnter(nav);
  act(() => {
    jest.advanceTimersByTime(PEEK_INTENT_MS + 10);
  });
}

describe('LiquidSidebar light ceramic docked/push sidebar', () => {
  beforeEach(() => {
    localStorage.clear();
    mockNavigate.mockClear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts pinned open, reserves the 260px push slot, and shows the lean ChatGPT-style shell', () => {
    const { nav, slot, container, onOpenSettings } = renderSidebar(
      { route: { screen: 'chat' } },
      '/chat',
    );

    expect(nav).toHaveAttribute('data-expanded', 'true');
    expect(nav).toHaveAttribute('data-pinned', 'true');
    expect(nav).toHaveAttribute('data-peek', 'false');
    expect(slot).toHaveAttribute('data-pinned', 'true');
    expect(container.querySelector('.cos-lg-edge')).toBeNull();
    expect(container.querySelector('.cos-lg-scrim')).toBeNull();
    expect(screen.getByText(`com_cos_brand:${CEO_PRODUCT_NAME}`)).toBeInTheDocument();
    expect(CEO_PRODUCT_NAME).toBe('Sổ Điều Hành');
    expect(screen.getByText('Gỗ Minh Phát')).toHaveClass('cos-lg-company-name');
    expect(screen.getByRole('button', { name: 'Trò chuyện mới' })).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Không gian làm việc' });
    const links = Array.from(group.querySelectorAll('a')).map((a) => a.textContent);
    expect(links).toEqual([
      'Hôm nay',
      'Thị trường và tăng trưởng',
      'Rò rỉ lợi nhuận',
      'Kế hoạch năm',
      'Trò chuyện và dữ liệu',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'com_cos_settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('deduplicates recent chat threads with the same folded title', () => {
    renderSidebar({ route: { screen: 'chat' } }, '/chat');
    const list = screen.getByRole('list', { name: 'Các chủ đề đã lưu' });
    const titles = Array.from(list.querySelectorAll('.cos-lg-thread-title')).map(
      (el) => el.textContent,
    );
    expect(titles).toEqual(['Rà kế hoạch 2027', 'Định giá đơn hàng lớn']);

    expect(
      dedupeThreadsByTitle([{ title: 'A  b' }, { title: 'a b' }, { title: 'C' }]).map(
        (t) => t.title,
      ),
    ).toEqual(['A  b', 'C']);
  });

  it('|< collapses to the 64px rail at once and hover cannot re-open it until the pointer leaves', () => {
    const { nav, slot } = renderSidebar();

    fireEvent.pointerEnter(nav);
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_lg_unpin' }));
    expect(nav).toHaveAttribute('data-pinned', 'false');
    expect(nav).toHaveAttribute('data-expanded', 'false');
    expect(slot).not.toHaveAttribute('data-pinned');
    expect(localStorage.getItem('cos-lg-pinned')).toBe('0');

    // Pointer is still on the rail: a re-enter must not trap it open.
    fireEvent.pointerEnter(nav);
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(nav).toHaveAttribute('data-expanded', 'false');

    // After leaving, a fresh enter peeks again.
    fireEvent.pointerLeave(nav);
    act(() => {
      jest.advanceTimersByTime(400);
    });
    peek(nav);
    expect(nav).toHaveAttribute('data-expanded', 'true');
    expect(nav).toHaveAttribute('data-peek', 'true');
  });

  it('peeks only after a 140ms hover intent on the rail, shows a dismissable scrim, and retracts after the leave grace', () => {
    localStorage.setItem('cos-lg-pinned', '0');
    const { nav, container, onOpenSettings } = renderSidebar();
    expect(nav).toHaveAttribute('data-expanded', 'false');

    // Settings stays reachable on the collapsed rail.
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    // A fly-through shorter than the intent delay never opens it.
    fireEvent.pointerEnter(nav);
    act(() => {
      jest.advanceTimersByTime(PEEK_INTENT_MS - 40);
    });
    fireEvent.pointerLeave(nav);
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(nav).toHaveAttribute('data-expanded', 'false');

    peek(nav);
    expect(nav).toHaveAttribute('data-expanded', 'true');
    const scrim = container.querySelector('.cos-lg-scrim') as HTMLElement;
    expect(scrim).not.toBeNull();

    fireEvent.click(scrim);
    expect(nav).toHaveAttribute('data-expanded', 'false');
    expect(container.querySelector('.cos-lg-scrim')).toBeNull();

    // Leave grace: stays open briefly, then retracts at 280ms.
    fireEvent.pointerLeave(nav);
    peek(nav);
    fireEvent.pointerLeave(nav);
    act(() => {
      jest.advanceTimersByTime(150);
    });
    expect(nav).toHaveAttribute('data-expanded', 'true');
    act(() => {
      jest.advanceTimersByTime(200);
    });
    expect(nav).toHaveAttribute('data-expanded', 'false');
  });

  it('auto-retracts a peek when a navigation item is clicked, and re-pinning keeps it open', () => {
    localStorage.setItem('cos-lg-pinned', '0');
    const { nav, slot } = renderSidebar();

    peek(nav);
    fireEvent.click(screen.getByRole('link', { name: /Kế hoạch năm/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/plan/aop');
    expect(mockNavigate).toHaveBeenCalled();
    expect(nav).toHaveAttribute('data-expanded', 'false');

    fireEvent.pointerLeave(nav);
    peek(nav);
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_lg_pin' }));
    expect(nav).toHaveAttribute('data-pinned', 'true');
    expect(slot).toHaveAttribute('data-pinned', 'true');
    fireEvent.pointerLeave(nav);
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(nav).toHaveAttribute('data-expanded', 'true');
  });

  it('points the legacy detail link at flowsHref when provided, else the library view', () => {
    const { unmount } = renderSidebar();
    expect(screen.getByRole('link', { name: /Kho tài liệu và lịch sử/ })).toHaveAttribute(
      'href',
      '/plan/library',
    );
    unmount();

    renderSidebar({ flowsHref: '/plan/flows', flowsCount: 4, flowsActive: true });
    const link = screen.getByRole('link', { name: /Kho tài liệu và lịch sử/ });
    expect(link).toHaveAttribute('href', '/plan/flows');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveTextContent('4');
  });

  it('starts a new chat, and search filters saved topics with an empty state', () => {
    const onNewChat = jest.fn();
    renderSidebar({ route: { screen: 'chat' }, onNewChat }, '/chat');
    fireEvent.click(screen.getByRole('button', { name: 'Trò chuyện mới' }));
    expect(onNewChat).toHaveBeenCalledTimes(1);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'dinh gia' } });
    const list = screen.getByRole('list', { name: 'Các chủ đề đã lưu' });
    expect(list.querySelectorAll('li')).toHaveLength(1);
    expect(list).toHaveTextContent('Định giá đơn hàng lớn');

    fireEvent.change(input, { target: { value: 'khong co gi' } });
    expect(screen.getByText('Không tìm thấy chủ đề phù hợp.')).toBeInTheDocument();
  });
});
