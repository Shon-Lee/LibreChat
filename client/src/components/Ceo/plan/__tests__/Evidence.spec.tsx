import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render } from '@testing-library/react';
import { computePlanMetrics } from 'librechat-data-provider';
import type { CeoCompany, CeoPlanDoc, CeoWeeklyDoc } from 'librechat-data-provider';
import mockViTranslations from '~/locales/vi/translation.json';
import Evidence from '../Evidence';
import Board from '../Board';
import OrgView from '../Org';

const mockCompany: CeoCompany = {
  id: 'c'.repeat(24),
  name: 'Xưởng mộc Minh Anh',
  industry: 'manufacturing',
  region: 'TP.HCM',
  headcount: 0,
  revenueLastYear: 0,
  cashOnHand: 0,
  monthlyFixedCost: 0,
  description: '',
  roles: [],
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
};

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, values?: Record<string, string | number>) => {
    const dict = mockViTranslations as Record<string, string>;
    let out = dict[key] ?? key;
    if (values) {
      for (const [k, v] of Object.entries(values)) {
        out = out.split(`{{${k}}}`).join(String(v));
      }
    }
    return out;
  },
}));

jest.mock('~/data-provider', () => {
  const mutation = () => ({ mutate: jest.fn(), isLoading: false });
  return {
    useCeoFileQuery: () => ({ data: undefined, isLoading: false, isError: false }),
    useCeoDocsQuery: () => ({ data: { docs: [] }, isLoading: false, isError: false }),
    useCeoLockDocMutation: mutation,
    useCeoPatchLeanMutation: mutation,
    useCeoPatchBlocksMutation: mutation,
    useCeoFlowsPatchMutation: mutation,
    useCeoPatchActualsMutation: mutation,
    useCeoPatchTargetMutation: mutation,
    useCeoPatchItemMutation: mutation,
    useCeoCreateItemMutation: mutation,
    useCeoCreateWeeklyMutation: mutation,
    useCeoAcceptAllItemsMutation: mutation,
  };
});

jest.mock('../../hooks', () => ({
  usePhone: () => false,
}));

jest.mock('../../context', () => ({
  useCeo: () => ({
    company: mockCompany,
    mode: 'ai',
    askAdvisor: jest.fn(),
    toast: jest.fn(),
  }),
}));

const sampleNameOnlyDoc: CeoPlanDoc = {
  id: 'd'.repeat(24),
  companyId: mockCompany.id,
  kind: 'annual_plan',
  title: 'Kế hoạch năm 2027',
  version: 1,
  seriesId: 's'.repeat(24),
  mode: 'ai',
  status: 'draft',
  sourceFileIds: [],
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
  content: {
    year: 2027,
    headline:
      'Năm 2027: doanh thu 9,2 tỷ (+15%), giữ 20 người (tạm ước), không tuyển thêm văn phòng',
    bottleneck:
      'Khoảng 15% đơn giao trễ, dễ mất ~300 triệu/năm đơn lặp lại (tạm ước theo ngành); bước gọi khách chốt giờ giao thường bị làm trùng giữa kinh doanh và lái xe.',
    notDo: ['Không mua máy mới khi xưởng chưa chạy quá 85% công suất'],
    functions: [
      {
        key: 'sales',
        focus: 'Giữ khách cũ',
        targets: [
          {
            id: 'sales-1',
            title: 'Doanh thu năm 2027',
            metric: 'Doanh thu',
            unit: 'tỷ đồng',
            from: 8,
            to: 9.2,
            ownerRole: 'kinh_doanh',
            budget: 37_000_000,
            milestones: [{ month: 12, value: 9.2, text: 'Cả năm 9,2 tỷ' }],
            source: 'estimate',
            sourceNote:
              'Em ước: 20 người (tạm ước) × 400 triệu/người/năm, mức thường gặp của ngành sản xuất.',
          },
        ],
      },
      { key: 'marketing', focus: 'Khách mới', targets: [] },
      { key: 'ops', focus: 'Đúng hẹn', targets: [] },
      { key: 'finance', focus: 'Dòng tiền', targets: [] },
      {
        key: 'people',
        focus: 'Giữ người',
        targets: [
          {
            id: 'people-1',
            title: 'Giữ nguyên số người',
            metric: 'Số người',
            unit: 'người',
            from: 20,
            to: 20,
            ownerRole: 'hanh_chinh',
            budget: 30_000_000,
            milestones: [{ month: 12, value: 20, text: 'Cuối năm: 20 người' }],
            source: 'estimate',
            sourceNote: 'Lấy từ số nhân sự tạm ước 20 người.',
          },
        ],
      },
    ],
    roles: [
      { key: 'giam_doc', name: 'Giám đốc', headcount: 1, monthlyCost: 40_000_000 },
      { key: 'kinh_doanh', name: 'Nhân viên kinh doanh', headcount: 3, monthlyCost: 14_000_000 },
      { key: 'ke_toan', name: 'Kế toán', headcount: 1, monthlyCost: 13_000_000 },
      { key: 'thu_kho', name: 'Thủ kho', headcount: 1, monthlyCost: 9_500_000 },
      { key: 'mua_hang', name: 'Nhân viên mua hàng', headcount: 1, monthlyCost: 11_000_000 },
      { key: 'quan_doc', name: 'Quản đốc xưởng', headcount: 1, monthlyCost: 22_000_000 },
      { key: 'kiem_hang', name: 'Nhân viên kiểm hàng', headcount: 2, monthlyCost: 9_000_000 },
      { key: 'hanh_chinh', name: 'Hành chính nhân sự', headcount: 1, monthlyCost: 11_000_000 },
      { key: 'lai_xe', name: 'Lái xe giao hàng', headcount: 2, monthlyCost: 10_000_000 },
      { key: 'cong_nhan', name: 'Công nhân sản xuất', headcount: 7, monthlyCost: 8_500_000 },
    ],
    routines: [
      { roleKey: 'ke_toan', function: 'finance', title: 'Theo dõi công nợ', hoursPerWeek: 50 },
    ],
    leanIdeas: [],
    assumptions: [{ text: 'Doanh thu năm 2026: tạm ước 8 tỷ theo cỡ ngành.', source: 'estimate' }],
  },
};

describe('Evidence drawer honesty and parenthesis cleanliness', () => {
  it('never says "anh/chị đã nhập" for estimated values on a name-only company and never renders "))"', () => {
    const metrics = computePlanMetrics(sampleNameOnlyDoc.content, mockCompany);
    const { container } = render(
      <Evidence doc={sampleNameOnlyDoc} metrics={metrics} onClose={jest.fn()} />,
    );
    const renderedText = container.textContent ?? '';

    expect(renderedText).toContain('Lấy từ số nhân sự tạm ước 20 người.');
    expect(renderedText).toContain('Số tháng đủ chi: chưa tính được vì chưa nhập tiền mặt.');
    expect(renderedText).toContain(
      'Số anh/chị nhập được dùng nguyên; số còn thiếu đang tạm ước theo mẫu ngành, sửa ở Cài đặt.',
    );
    expect(renderedText).not.toContain('anh/chị đã nhập');
    expect(renderedText).not.toContain('không tự đoán');
    expect(renderedText).not.toContain('chi phí mỗi tháng đang bằng 0');
    expect(renderedText).not.toContain('))');
  });

  it('labels "Tiền lương 246 triệu/tháng (tạm ước, sửa ở Cài đặt)" on both Plan and Org pages for a name-only company', () => {
    const boardRender = render(
      <MemoryRouter>
        <Board doc={sampleNameOnlyDoc} />
      </MemoryRouter>,
    );
    const boardText = boardRender.container.textContent ?? '';
    expect(boardText).toContain('Tiền lương 246 triệu/tháng (tạm ước, sửa ở Cài đặt)');
    expect(boardText).not.toContain('))');

    const orgRender = render(<OrgView doc={sampleNameOnlyDoc} />);
    const orgText = orgRender.container.textContent ?? '';
    expect(orgText).toContain('Tiền lương 246 triệu/tháng (tạm ước, sửa ở Cài đặt)');
    expect(orgText).not.toContain('))');
  });

  it('connects weekly tasks into the Cascade planner tree roll-up and opens the contextual Goal Hub drawer', () => {
    const lockedDoc: CeoPlanDoc = { ...sampleNameOnlyDoc, status: 'locked' };
    const weeklyDoc: CeoWeeklyDoc = {
      id: 'w'.repeat(24),
      companyId: mockCompany.id,
      kind: 'weekly_tasks',
      title: 'Việc tuần 07/12',
      version: 1,
      seriesId: 'x'.repeat(24),
      mode: 'ai',
      status: 'draft',
      sourceFileIds: [],
      createdAt: '2026-12-05T00:00:00.000Z',
      updatedAt: '2026-12-05T00:00:00.000Z',
      content: {
        weekOf: '2026-12-07',
        planId: lockedDoc.id,
        items: [
          {
            id: 'w1',
            function: 'sales',
            targetId: 'sales-1',
            title: 'Gọi chăm sóc 15 khách đặt lặp lại',
            ownerRole: 'kinh_doanh',
            expectedResult: 'Chốt 4 đơn hàng tháng 12',
            hoursLimit: 4,
            moneyLimit: 0,
            status: 'done',
            editedByOwner: false,
          },
        ],
      },
    };

    const { container, getByText } = render(
      <MemoryRouter>
        <Board doc={lockedDoc} weeklyOverride={weeklyDoc} />
      </MemoryRouter>,
    );

    const text = container.textContent ?? '';
    expect(text).toContain('Mảng 1 · Tài chính & Dòng tiền');
    expect(text).toContain('Mảng 4 · An toàn & Tiết kiệm hao hụt');
    expect(text).toContain('Gọi chăm sóc 15 khách đặt lặp lại');
    expect(text).toContain('100%');
    expect(text).toContain('Đúng hướng');
    expect(text).not.toContain('))');

    fireEvent.click(getByText('Doanh thu năm 2027'));
    const withHubText = container.textContent ?? '';
    expect(withHubText).toContain('Cập nhật tiến độ thực tế');
    expect(withHubText).toContain('Hỏi Cố vấn AI ngay trên mục này');
    expect(withHubText).not.toContain('))');
  });
});
