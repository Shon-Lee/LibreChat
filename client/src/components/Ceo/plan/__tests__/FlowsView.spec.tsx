import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { CeoPlanDoc } from 'librechat-data-provider';
import FlowsView, { countOpenGaps } from '../FlowsView';

const mockMutate = jest.fn();
const mockAsk = jest.fn();

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
}));
jest.mock('~/data-provider', () => ({
  useCeoFlowsPatchMutation: () => ({ mutate: mockMutate, isLoading: false }),
}));
jest.mock('../../context', () => ({
  useCeo: () => ({ company: { id: 'co-1' }, toast: jest.fn(), askAdvisor: mockAsk }),
}));

const flow = {
  slug: 'order-to-cash',
  title: 'Từ đơn đến thu tiền',
  summary: 'Nhận đơn, giao hàng, thu tiền',
  linkedTargetIds: [],
  healthMetric: { label: 'Ngày thu tiền', current: '48', target: '30', source: 'owner' },
  steps: [
    {
      order: 1,
      action: 'Nhận đơn',
      actorRole: 'Kinh doanh',
      proofUsed: 'Zalo',
      status: 'ok' as const,
    },
    {
      order: 2,
      action: 'Giao hàng',
      actorRole: 'Điều vận',
      proofUsed: 'Phiếu giao',
      status: 'warn' as const,
    },
  ],
  gaps: [
    {
      id: 'g1',
      stepOrder: 2,
      type: 'handoff' as const,
      title: 'Giao không có biên bản',
      moneyOrHoursLeak: '5 triệu/tháng',
      severity: 'high' as const,
    },
  ],
  patches: [
    {
      id: 'p1',
      gapId: 'g1',
      stepOrder: 2,
      speed: 'this_week' as const,
      before: 'Giao miệng',
      after: 'Biên bản giao có chữ ký',
      ownerRole: 'Điều vận',
      habitWeeksCompleted: 0,
      habitWeeksRequired: 4,
      hoursSavedPerWeek: 2,
      status: 'proposed' as const,
    },
  ],
  incidents: [],
};

const makeDoc = (flows?: unknown[]) =>
  ({ id: 'doc-1', kind: 'annual_plan', content: { flows } }) as unknown as CeoPlanDoc;

describe('FlowsView', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows an actionable card when an older plan has no flows', () => {
    render(
      <MemoryRouter>
        <FlowsView doc={makeDoc()} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('com_cos_flows_ask'));
    expect(mockAsk).toHaveBeenCalledWith('com_cos_flows_ask_text');
  });

  it('renders the swimlane flow and honours ?flow=<slug>', () => {
    render(
      <MemoryRouter initialEntries={['/plan/flows?flow=order-to-cash']}>
        <FlowsView doc={makeDoc([flow])} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('cos-flows')).toBeInTheDocument();
    expect(screen.getAllByText(/Từ đơn đến thu tiền/).length).toBeGreaterThan(0);
  });

  it('counts only gaps without an approved patch', () => {
    expect(countOpenGaps(makeDoc([flow]))).toBe(1);
    const approved = { ...flow, patches: [{ ...flow.patches[0], status: 'approved' as const }] };
    expect(countOpenGaps(makeDoc([approved]))).toBe(0);
    expect(countOpenGaps(null)).toBe(0);
  });
});
