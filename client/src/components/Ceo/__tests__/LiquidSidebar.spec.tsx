import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import LiquidSidebar from '../LiquidSidebar';
import { CEO_PRODUCT_NAME } from '../paths';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, opts?: Record<string, string>) =>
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

describe('LiquidSidebar proximity auto-collapse & pin', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts collapsed, expands on left-edge proximity hover, and auto-collapses after 280ms leave grace', () => {
    const onOpenSettings = jest.fn();
    const { container } = render(
      <MemoryRouter initialEntries={['/chat']}>
        <LiquidSidebar
          company={company}
          route={{ screen: 'chat' }}
          largeFont={false}
          onToggleLargeFont={jest.fn()}
          onOpenSettings={onOpenSettings}
        />
      </MemoryRouter>,
    );

    const nav = container.querySelector('.cos-rail.cos-lg-sidebar') as HTMLElement;
    const edge = container.querySelector('.cos-lg-edge') as HTMLElement;
    expect(nav).toHaveAttribute('data-expanded', 'false');

    // Settings remains accessible in collapsed state
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    // Pointer approaches left edge -> expands smoothly
    fireEvent.pointerEnter(edge);
    expect(nav).toHaveAttribute('data-expanded', 'true');
    expect(screen.getByText(`com_cos_brand:${CEO_PRODUCT_NAME}`)).toBeInTheDocument();
    expect(CEO_PRODUCT_NAME).toBe('Sổ Điều Hành');
    expect(screen.getByText('Rà kế hoạch 2027')).toBeInTheDocument();

    // Pointer leaves -> stays open during grace window, then collapses at 280ms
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

  it('locks open when pinned even after pointer leaves', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/plan']}>
        <LiquidSidebar
          company={company}
          route={{ screen: 'plan', view: 'plan' }}
          largeFont={false}
          onToggleLargeFont={jest.fn()}
          onOpenSettings={jest.fn()}
        />
      </MemoryRouter>,
    );

    const nav = container.querySelector('.cos-rail.cos-lg-sidebar') as HTMLElement;
    fireEvent.pointerEnter(nav);
    expect(nav).toHaveAttribute('data-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'com_cos_lg_pin' }));
    expect(nav).toHaveAttribute('data-pinned', 'true');

    fireEvent.pointerLeave(nav);
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(nav).toHaveAttribute('data-expanded', 'true');
  });
});
