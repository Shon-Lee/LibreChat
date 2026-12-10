import { aop } from 'librechat-data-provider';
import { render, screen } from '@testing-library/react';
import { ProvTag, StatusTag, SuggestTag, figureText } from '../Status';
import { parseAnswer } from '../state';
import ElementLine from '../Line';

const source = { title: 'Báo cáo thường niên 2024', url: 'https://example.com/bctn.pdf', page: 12 };

describe('status labels', () => {
  it('links "có nguồn" to the page it came from, with the page number', () => {
    render(<StatusTag status="sourced" source={source} />);
    const link = screen.getByRole('link', { name: /có nguồn: Báo cáo thường niên 2024, trang 12/ });
    expect(link).toHaveAttribute('href', 'https://example.com/bctn.pdf');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('writes the basis beside "suy ra" and names the elements it came from', () => {
    render(<StatusTag status="inferred" basis="A3 Lãi suất" />);
    expect(screen.getByText('suy ra: A3 Lãi suất')).toBeInTheDocument();
  });

  it('reads "chủ nói", "chưa có" and "gợi ý" in plain words', () => {
    render(
      <>
        <StatusTag status="owner" />
        <StatusTag status="missing" />
        <SuggestTag />
        <ProvTag prov={{ status: 'owner' }} />
      </>,
    );
    expect(screen.getAllByText('chủ nói')).toHaveLength(2);
    expect(screen.getByText('chưa có')).toBeInTheDocument();
    expect(screen.getByText('gợi ý')).toHaveAttribute('data-status', 'suggested');
  });

  it('shows a line with no data as "chưa có" and a failed read with its retry, never both', () => {
    const onRetry = jest.fn();
    const { rerender } = render(<ElementLine id="C6" status="missing" open />);
    expect(screen.getByText('chưa có')).toBeInTheDocument();
    rerender(
      <ElementLine
        id="C6"
        status="unread"
        unreadText="Chưa đọc được báo cáo tài chính lần này, thử lại."
        onRetry={onRetry}
        open
      />,
    );
    expect(screen.queryByText('chưa có')).not.toBeInTheDocument();
    expect(screen.getByText('chưa đọc được')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Chạy lại phần này' }).click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('range display', () => {
  it('keeps a figure range as a range, never one number', () => {
    expect(
      figureText({ label: 'Doanh thu', low: 8, high: 12, unit: 'tỷ đồng', period: '2025' }),
    ).toBe('8 đến 12 tỷ đồng');
    expect(figureText({ label: 'Doanh thu', value: 1.5, unit: 'tỷ đồng', period: '2025' })).toBe(
      '1,5 tỷ đồng',
    );
  });

  it('keeps an engine range as a range', () => {
    const text = aop.describeInput({
      unit: 'dong',
      value: 10e9,
      range: { low: 8e9, high: 12e9 },
      prov: { status: 'owner' },
    });
    expect(text).toMatch(/8.*12/);
    expect(text).not.toBe(
      aop.describeInput({ unit: 'dong', value: 10e9, prov: { status: 'owner' } }),
    );
  });

  it('reads Vietnamese ranges and single numbers from an answer', () => {
    expect(parseAnswer('8 đến 12')).toEqual({ low: 8, high: 12 });
    expect(parseAnswer('1,5 - 2,5 tỷ')).toEqual({ low: 1.5, high: 2.5 });
    expect(parseAnswer('1.200 người')).toEqual({ low: 1200, high: 1200 });
    expect(parseAnswer('không biết')).toBeNull();
  });

  it('shows each figure of a line with its label and period', () => {
    const item: aop.DossierItem = {
      elementId: 'C5',
      status: 'sourced',
      summary: 'Doanh thu thuần hợp nhất.',
      figures: [
        {
          label: 'Doanh thu',
          low: 8,
          high: 12,
          unit: 'tỷ đồng',
          period: '2024',
          consolidated: true,
        },
      ],
      sources: [source],
    };
    render(<ElementLine id="C5" item={item} status="sourced" open />);
    expect(screen.getAllByText('8 đến 12 tỷ đồng').length).toBeGreaterThan(0);
    expect(screen.getByText('Doanh thu (2024, hợp nhất)')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Báo cáo thường niên 2024, trang 12' }),
    ).toBeInTheDocument();
  });
});
