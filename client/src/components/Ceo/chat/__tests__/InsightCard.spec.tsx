import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { CeoAdvisorInsight } from 'librechat-data-provider';
import InsightCard from '../InsightCard';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
}));

describe('InsightCard consulting & /grill-me visualizations', () => {
  it('renders a compact progress strip during steps 1..4 without metric bloat', () => {
    const insight: CeoAdvisorInsight = {
      kind: 'grill',
      skill: 'grill-me',
      badge: 'Câu hỏi 1/4',
      headline: 'Kiểm tra mức lỗ tối đa công ty chịu được',
      grill: {
        branch: 1,
        topic: 'Vay 3 tỷ mua máy',
        branchLabels: [
          '1. Mức lỗ chịu được',
          '2. Chỗ đang kẹt thật',
          '3. Ai đứng ra làm',
          '4. Làm thử 2 tuần',
        ],
        answers: [],
      },
      metrics: [{ label: 'Số ngày đủ trả chi phí', value: '62 ngày', tone: 'good' }],
    };

    const { container } = render(<InsightCard insight={insight} />);
    expect(container.querySelector('.cos-insight-compact')).toBeTruthy();
    expect(screen.queryByText('62 ngày')).toBeNull();
  });

  it('renders 4-question stepper and fires applyPrompt on recommendation step', () => {
    const onApply = jest.fn();
    const insight: CeoAdvisorInsight = {
      kind: 'grill',
      skill: 'grill-me',
      badge: 'Đề xuất sau 4 câu hỏi',
      headline: 'Nên làm thử 2 tuần quy mô nhỏ trước, chưa chi một cục tiền lớn',
      grill: {
        branch: 5,
        topic: 'Mua thêm máy in 4 tỷ',
        branchLabels: [
          '1. Mức lỗ chịu được',
          '2. Chỗ đang kẹt thật',
          '3. Ai đứng ra làm',
          '4. Làm thử 2 tuần',
        ],
        answers: ['Chịu lỗ tối đa 400 triệu', 'Máy chạy dưới 60% thời gian'],
        ifThenRules: ['Sau 2 tuần chưa có 3 khách đặt cọc thì dừng lại ngay'],
        applyPrompt: 'Đưa đề xuất vừa chốt vào Kế hoạch năm',
      },
      metrics: [{ label: 'Số ngày đủ trả chi phí', value: '62 ngày', tone: 'good' }],
    };

    render(<InsightCard insight={insight} onApplyPrompt={onApply} />);
    expect(
      screen.getByText('Nên làm thử 2 tuần quy mô nhỏ trước, chưa chi một cục tiền lớn'),
    ).toBeTruthy();
    expect(screen.getByText('Sau 2 tuần chưa có 3 khách đặt cọc thì dừng lại ngay')).toBeTruthy();
    expect(screen.getByText('62 ngày')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /com_cos_insight_apply_plan/i }));
    expect(onApply).toHaveBeenCalledWith('Đưa đề xuất vừa chốt vào Kế hoạch năm');
  });

  it('renders 3-aspect diagnosis lenses and Zalo copy script', () => {
    const insight: CeoAdvisorInsight = {
      kind: 'debate',
      skill: 'diagnose',
      badge: 'Soi từ 3 mặt: Tiền mặt · Khách hàng · Vận hành',
      headline: 'Chỗ đang kẹt lớn nhất: Tiền bị kẹt ở nợ khách hàng',
      lenses: [
        { role: 'finance', title: 'Về tiền mặt', verdict: 'Thu nợ sớm hơn 14 ngày' },
        { role: 'strategy', title: 'Về khách hàng', verdict: 'Ưu tiên khách đặt đều' },
        { role: 'ops', title: 'Về vận hành', verdict: 'Tối đa 2 việc lớn' },
      ],
      bottleneckVerdict: 'Tiền bị kẹt ở nợ quá hạn',
      copyScript: {
        title: 'Tin nhắn Zalo mẫu gửi khách',
        body: 'Anh/chị ơi mình thanh toán khoản cũ trước Thứ Sáu nhé',
      },
    };

    Object.assign(navigator, {
      clipboard: { writeText: jest.fn().mockRejectedValueOnce(new Error('Clipboard blocked')) },
    });

    render(<InsightCard insight={insight} />);
    expect(screen.getByText('Về tiền mặt')).toBeTruthy();
    expect(screen.getByText('Về khách hàng')).toBeTruthy();
    expect(screen.getByText('Về vận hành')).toBeTruthy();
    expect(screen.getByText('Tin nhắn Zalo mẫu gửi khách')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /com_cos_insight_copy_script/i }));
    return waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('com_cos_zalo_script_copy_failed');
      expect(screen.queryByText('com_cos_mcp_copied')).toBeNull();
    });
  });
});
