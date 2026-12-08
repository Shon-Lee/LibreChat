import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { CeoCompany, CeoPlanDoc } from 'librechat-data-provider';
import StrategyBlocks from '../plan/StrategyBlocks';

const mockMutate = jest.fn();

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, opts?: Record<string, string | number>) =>
    opts?.n != null ? `${key}:${opts.n}/${opts.total ?? ''}` : key,
}));
jest.mock('~/data-provider', () => ({
  useCeoPatchBlocksMutation: () => ({ mutate: mockMutate, isLoading: false }),
}));

const company: CeoCompany = {
  id: 'co-1',
  name: 'Bao Bì Phú An',
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 46,
  revenueLastYear: 18_200_000_000,
  cashOnHand: 3_100_000_000,
  monthlyFixedCost: 620_000_000,
  description: '',
  roles: [{ key: 'owner', name: 'Chủ xưởng', headcount: 1, monthlyCost: 35_000_000 }],
  createdAt: '2026-12-06T00:00:00.000Z',
  updatedAt: '2026-12-06T00:00:00.000Z',
};

jest.mock('../context', () => ({
  useCeo: () => ({
    company,
    mode: 'demo',
    askAdvisor: jest.fn(),
    attachFile: jest.fn(),
    toast: jest.fn(),
  }),
}));

const basePlan: CeoPlanDoc = {
  id: 'doc-1',
  companyId: 'co-1',
  kind: 'annual_plan',
  title: 'Kế hoạch năm 2027',
  status: 'draft',
  version: 1,
  seriesId: 's-1',
  sourceFileIds: [],
  mode: 'demo',
  createdAt: '2026-12-06T00:00:00.000Z',
  updatedAt: '2026-12-06T00:00:00.000Z',
  content: {
    year: 2027,
    headline: 'Giữ đơn đặt đều, giảm giấy phế phẩm dưới 3.2%',
    bottleneck: 'Đổi khuôn đơn lẻ ngốn 14 giờ máy mỗi tuần',
    notDo: ['Không nhận đơn lẻ nợ quá 30 ngày'],
    roles: [{ key: 'owner', name: 'Chủ xưởng', headcount: 1, monthlyCost: 35_000_000 }],
    routines: [],
    leanIdeas: [],
    assumptions: [],
    functions: (['sales', 'marketing', 'ops', 'finance', 'people'] as const).map((key) => ({
      key,
      focus: `Trọng tâm ${key}`,
      targets: [
        {
          id: `t-${key}`,
          title: `Mục tiêu ${key}`,
          metric: 'Doanh thu năm',
          unit: 'tỷ',
          from: 18.2,
          to: 21.5,
          ownerRole: 'owner',
          budget: 50_000_000,
          milestones: [{ month: 12, text: 'Đạt 21.5 tỷ', value: 21.5 }],
          source: 'owner',
        },
      ],
    })),
    strategyBlocks: {
      market: {
        locked: false,
        tiers: [
          {
            key: 'tam',
            label: 'Tổng thị trường',
            valueVnd: 900_000_000_000,
            note: 'Vùng Đông Nam Bộ',
            source: 'estimate',
          },
          {
            key: 'sam',
            label: 'Tầm với thực tế',
            valueVnd: 120_000_000_000,
            note: 'Nhà máy thực phẩm',
            source: 'estimate',
          },
          {
            key: 'som',
            label: 'Mục tiêu giành chắc',
            valueVnd: 21_500_000_000,
            note: 'Theo kế hoạch năm',
            source: 'owner',
          },
        ],
        goodSegments: [
          {
            name: 'Nhà máy thực phẩm đặt đều',
            sharePct: 65,
            marginPct: 26,
            payDays: 25,
            note: 'Đơn chuẩn',
            source: 'owner',
          },
        ],
        badSegments: [
          {
            name: 'Đơn lẻ gấp dưới 500 thùng',
            issue: 'Tốn 3 giờ đổi khuôn',
            estLossVnd: 220_000_000,
            source: 'estimate',
          },
        ],
        competitors: [
          {
            name: 'Xưởng lớn KCN',
            edge: 'Máy 7 lớp',
            weakness: 'MOQ rất cao',
            pressureNote: 'Ép giá đơn lớn',
            source: 'estimate',
          },
        ],
        lossLog: [
          {
            customer: 'Thực phẩm Á Châu',
            reason: 'Trễ 2 ngày',
            amountVnd: 180_000_000,
            source: 'owner',
          },
        ],
        takeawayRule: 'Đơn lẻ làm riêng bắt buộc cộng 30% phí khuôn và cọc 50%.',
      },
      swot: {
        locked: false,
        strengths: [
          {
            id: 's1',
            code: 'S1',
            text: '12 nhà máy đặt lặp lại',
            evidenceNote: 'Chiếm 65% doanh thu',
            source: 'owner',
          },
        ],
        weaknesses: [
          {
            id: 'w1',
            code: 'W1',
            text: 'Phế phẩm giấy còn cao',
            evidenceNote: '6.8% cuộn giấy',
            source: 'estimate',
          },
        ],
        opportunities: [
          {
            id: 'o1',
            code: 'O1',
            text: 'Chuỗi FDI chuyển bao bì nội địa',
            evidenceNote: '+18%/năm',
            source: 'estimate',
          },
        ],
        threats: [
          {
            id: 't1',
            code: 'T1',
            text: 'Giá giấy kraft biến động',
            evidenceNote: '+9% quý cuối năm',
            source: 'estimate',
          },
        ],
        towsMoves: [
          {
            id: 'm1',
            kind: 'WO',
            pairCodes: ['W1', 'O1'],
            action: 'Chuẩn hóa cữ máy trước khi nhận đơn FDI',
            impactNote: 'Giữ 180 triệu/năm',
          },
        ],
      },
      options: {
        locked: false,
        question: 'Nên mở rộng doanh thu năm 2027 theo hướng nào?',
        selectedKey: 'B',
        choices: [
          {
            key: 'A',
            title: 'Giữ nguyên sản lượng',
            summary: 'Không đầu tư thêm',
            upfrontVnd: 40_000_000,
            upsideVnd: 900_000_000,
            paybackMonths: 3,
            riskNote: 'Mất khách lớn',
            source: 'estimate',
          },
          {
            key: 'B',
            title: 'Chuẩn hóa khuôn & chốt 4 nhà máy mới',
            summary: 'Tăng ca chuẩn, giảm phế phẩm',
            upfrontVnd: 180_000_000,
            upsideVnd: 3_300_000_000,
            paybackMonths: 5,
            riskNote: 'Cần kỷ luật lịch máy',
            recommended: true,
            source: 'owner',
          },
        ],
        ifThenRules: [
          {
            id: 'r1',
            trigger: 'Nếu nợ quá hạn 30 ngày vượt 900 triệu',
            action: 'Tạm dừng giao hàng nợ mới',
            ownerRole: 'owner',
            status: 'watching',
          },
        ],
      },
    },
  },
};

describe('StrategyBlocks 3-block interactive canvas', () => {
  beforeEach(() => {
    mockMutate.mockClear();
  });

  it('renders Market, strengths matrix, and Options/If-Then with zero nested "))" and triggers block lock + option/trigger patches', () => {
    const { container } = render(
      <MemoryRouter>
        <StrategyBlocks doc={basePlan} tab="overview" />
      </MemoryRouter>,
    );

    expect(container.textContent).not.toContain('))');
    expect(screen.getByText('Nhà máy thực phẩm đặt đều')).toBeInTheDocument();
    expect(screen.getByText('Chuẩn hóa cữ máy trước khi nhận đơn FDI')).toBeInTheDocument();
    expect(screen.getAllByText('Chuẩn hóa khuôn & chốt 4 nhà máy mới').length).toBeGreaterThan(0);

    // Lock Block 1 (market)
    const lockButtons = screen.getAllByRole('button', { name: /com_cos_blk_lock/i });
    fireEvent.click(lockButtons[0]);
    expect(mockMutate).toHaveBeenCalledWith(
      { docId: 'doc-1', patch: { blockKey: 'market', locked: true } },
      expect.any(Object),
    );

    // Toggle If-Then trigger r1
    fireEvent.click(screen.getByText(/com_cos_ifthen_watch/i));
    expect(mockMutate).toHaveBeenCalledWith(
      { docId: 'doc-1', patch: { blockKey: 'options', toggleTriggerId: 'r1' } },
      expect.any(Object),
    );
  });
});
