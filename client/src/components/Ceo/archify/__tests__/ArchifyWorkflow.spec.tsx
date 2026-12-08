import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { VizDutyConflict, VizOperationalFlow } from '../../viz/types';
import { buildCeoWorkflow, compileCeoFlow, EXCEPTION_LANE_ID } from '../compileCeoFlow';
import { reachMatch, routeMatch } from '../graph';
import { THEME_STORAGE_KEY } from '../theme';
import RoleSwimlaneFlow from '../../viz/RoleSwimlaneFlow';

const JARGON = /\b(SBSC|APQC|COSO|SOX|ERM|KRI|KCI|RAROC|RCSA|TOWS|SWOT|TAM|SAM|SOM|OKR|KPI)\b/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const flow: VizOperationalFlow = {
  slug: 'don-hang-thu-tien',
  title: 'Đơn hàng tới thu tiền',
  summary: 'Từ lúc nhận đơn đến lúc tiền về tài khoản.',
  linkedTargetIds: [],
  healthMetric: {
    label: 'Số ngày thu tiền',
    current: '52 ngày',
    target: '35 ngày',
    source: 'Sổ công nợ T11',
  },
  steps: [
    {
      order: 1,
      action: 'Nhận đơn hàng',
      actorRole: 'Kinh doanh',
      proofUsed: 'Đơn đặt hàng',
      status: 'ok',
      handoffTo: 'Kế toán',
    },
    {
      order: 2,
      action: 'Kiểm tra công nợ khách',
      actorRole: 'Kế toán',
      proofUsed: 'Sổ công nợ',
      status: 'ok',
      handoffTo: 'Kho',
    },
    {
      order: 3,
      action: 'Xuất kho giao hàng',
      actorRole: 'Kho',
      proofUsed: 'Phiếu xuất kho',
      status: 'warn',
      hasGate: true,
      gateLabel: 'Đủ cọc 30%',
    },
    {
      order: 4,
      action: 'Giao hàng và lấy biên nhận',
      actorRole: 'Giao vận',
      proofUsed: '',
      status: 'ok',
      delayNote: 'Biên nhận về trễ 3 ngày',
    },
    {
      order: 5,
      action: 'Xuất hóa đơn và thu tiền',
      actorRole: 'Kế toán',
      proofUsed: 'Hóa đơn và sao kê',
      status: 'bad',
    },
  ],
  gaps: [
    {
      id: 'g5',
      stepOrder: 5,
      type: 'missing_gate',
      title: 'Thu tiền không đối chiếu sao kê',
      moneyOrHoursLeak: '60 tr/quý',
      severity: 'high',
    },
  ],
  patches: [
    {
      id: 'p5',
      gapId: 'g5',
      stepOrder: 5,
      speed: 'this_week',
      before: 'Kế toán tự ghi đã thu',
      after: 'Thứ Sáu giám đốc đối chiếu sao kê',
      ownerRole: 'Giám đốc',
      habitWeeksCompleted: 0,
      habitWeeksRequired: 4,
      hoursSavedPerWeek: 0,
      status: 'proposed',
    },
  ],
  incidents: [
    {
      id: 'i1',
      date: '2026-11-02',
      stepOrder: 4,
      note: 'Mất biên nhận 2 đơn',
      amountVnd: 4_000_000,
      unexpected: true,
      resolved: false,
    },
  ],
};

const conflicts: VizDutyConflict[] = [
  {
    id: 'c1',
    roleKey: 'Kế toán',
    flowSlug: 'don-hang-thu-tien',
    stepA: 'Kiểm tra công nợ khách',
    stepB: 'Xuất hóa đơn và thu tiền',
    riskNote: 'Một người vừa cho nợ vừa ghi thu',
    compensatingRule: 'Giám đốc đối chiếu sao kê mỗi thứ Sáu',
    resolved: false,
  },
];

function numberAttr(el: Element, name: string) {
  return Number(el.getAttribute(name) ?? 0);
}

describe('compileCeoFlow', () => {
  it('compiles the 5-step flow with every label inside the viewBox', () => {
    const result = compileCeoFlow(flow, conflicts, { mode: 'before' });
    expect(result.ok).toBe(true);
    const doc = new DOMParser().parseFromString(result.svg, 'image/svg+xml');
    const svg = doc.documentElement;
    const [, , width, height] = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
    for (const step of flow.steps) {
      const node = svg.querySelector(`[data-node-id="step_${step.order}"]`);
      expect(node).not.toBeNull();
      expect(node?.getAttribute('aria-label')).toContain(`Bước ${step.order}: ${step.action}`);
      expect(node?.getAttribute('aria-label')).toContain(step.actorRole);
      const rect = node?.querySelector('rect:not(.c-mask)') as Element;
      expect(numberAttr(rect, 'x')).toBeGreaterThanOrEqual(0);
      expect(numberAttr(rect, 'y')).toBeGreaterThanOrEqual(0);
      expect(numberAttr(rect, 'x') + numberAttr(rect, 'width')).toBeLessThanOrEqual(width);
      expect(numberAttr(rect, 'y') + numberAttr(rect, 'height')).toBeLessThanOrEqual(height);
    }
    const text = svg.textContent ?? '';
    expect(text).toContain('Bước 5: Xuất hóa đơn và thu tiền');
    expect(text).toContain('Chỗ rò & Chốt kiểm soát');
    expect(text).toContain('1 người ôm 2 khâu nhạy cảm');
    expect(text).toContain('Nhánh rò tiền khi thiếu chốt');
    expect(text).toContain('chưa khóa chốt');
    expect(text).toContain('Đứt bàn giao · Biên nhận về trễ 3 ngày');
    expect(text).toContain('Không có giấy tờ làm bằng');
    expect(svg.querySelectorAll('[role="row"]')).toHaveLength(4);
  });

  it('places the exception lane right below the leaking role and flips the leak on patch', () => {
    const before = buildCeoWorkflow(flow, conflicts, { mode: 'before' });
    const laneIds = before.workflow.lanes.map((l) => l.id);
    expect(laneIds.indexOf(EXCEPTION_LANE_ID)).toBe(laneIds.indexOf('role_1') + 1);
    expect(before.workflow.nodes.find((n) => n.id === 'step_5')?.type).toBe('security');
    expect(before.workflow.nodes.find((n) => n.id === 'step_1')?.type).toBe('frontend');
    expect(before.workflow.nodes.find((n) => n.id === 'step_2')?.type).toBe('database');
    expect(before.workflow.nodes.find((n) => n.id === 'step_3')?.type).toBe('cloud');
    expect(before.workflow.phases?.map((p) => p.label)).toEqual([
      'Tiếp nhận & Báo giá',
      'Chốt điều kiện & Thực thi',
      'Đối chiếu & Thu tiền',
    ]);

    const after = compileCeoFlow(flow, conflicts, { mode: 'after' });
    expect(after.ok).toBe(true);
    const step5 = after.workflow.nodes.find((n) => n.id === 'step_5');
    expect(step5?.type).toBe('backend');
    expect(step5?.tag).toBe('Đã khóa chốt');
    expect(after.svg).toContain('Chốt kiểm soát tuần');
    expect(after.svg).toContain('Chốt kiểm soát đã khóa');
    expect(after.svg).not.toContain('chưa khóa chốt');
  });

  it('treats an approved patch as locked even in before mode', () => {
    const approved = { ...flow, patches: [{ ...flow.patches[0], status: 'approved' as const }] };
    expect(buildCeoWorkflow(approved, [], { mode: 'before' }).locked).toBe(true);
  });

  it('still compiles long flows by bucketing more than six steps into columns', () => {
    const long: VizOperationalFlow = {
      ...flow,
      steps: Array.from({ length: 9 }, (_, i) => ({
        order: i + 1,
        action: `Việc số ${i + 1}`,
        actorRole: ['Kinh doanh', 'Kế toán', 'Kho'][i % 3],
        proofUsed: '',
        status: 'ok' as const,
      })),
      gaps: [],
      patches: [],
    };
    const result = compileCeoFlow(long, []);
    expect(result.ok).toBe(true);
    expect(result.steps).toHaveLength(9);
  });

  it('walks reach and route over the authored edges', () => {
    const { workflow } = buildCeoWorkflow(flow, conflicts);
    expect(reachMatch(workflow.edges, 'step_3', 'upstream').nodes).toEqual(
      new Set(['step_3', 'step_2', 'step_1']),
    );
    expect(Array.from(reachMatch(workflow.edges, 'step_3', 'downstream').nodes)).toEqual(
      expect.arrayContaining(['step_4', 'step_5', 'leak']),
    );
    expect(routeMatch(workflow.edges, 'step_1', 'step_4')?.nodes.size).toBe(4);
  });
});

describe('ArchifyWorkflowConsole via RoleSwimlaneFlow', () => {
  beforeEach(() => window.localStorage.clear());

  it('renders lanes, cards and passes the plain-language guard', () => {
    const { container } = render(<RoleSwimlaneFlow flow={flow} conflicts={conflicts} />);
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.getByText('1 người ôm 2 khâu nhạy cảm')).toBeInTheDocument();
    expect(screen.getByText('Đứt bàn giao · Biên nhận về trễ 3 ngày')).toBeInTheDocument();
    expect(screen.getByText('Chặn rò: 60 tr/quý')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Duyệt vá tuần này' })).toHaveLength(1);

    const text = container.textContent ?? '';
    const labels = Array.from(container.querySelectorAll('[aria-label],[title]'))
      .map((el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`)
      .join(' ');
    expect(text).not.toMatch(/0 giờ\/tuần/);
    expect(text).not.toMatch(JARGON);
    expect(labels).not.toMatch(JARGON);
    expect(text).not.toMatch(EMOJI);
    expect(labels).not.toMatch(EMOJI);
  });

  it('toggles and persists the theme, preset and motion', () => {
    const { container } = render(<RoleSwimlaneFlow flow={flow} conflicts={conflicts} />);
    const shell = container.querySelector('.cos-ax') as HTMLElement;
    expect(shell).toHaveAttribute('data-theme', 'light');
    fireEvent.click(screen.getByRole('button', { name: 'Tối' }));
    expect(shell).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Bản vẽ kỹ thuật' }));
    expect(shell).toHaveAttribute('data-preset', 'blueprint');
    expect(container.querySelector('.cos-ax-svg svg')).toHaveAttribute('data-preset', 'blueprint');

    fireEvent.click(screen.getByRole('button', { name: 'Tĩnh' }));
    expect(shell).toHaveAttribute('data-motion', 'still');
    expect(container.querySelector('.cos-ax-svg svg')).toHaveAttribute('data-motion', 'still');
  });

  it('follows a controlled workspace theme', () => {
    const onThemeChange = jest.fn();
    const { container } = render(
      <RoleSwimlaneFlow flow={flow} theme="dark" onThemeChange={onThemeChange} />,
    );
    expect(container.querySelector('.cos-ax')).toHaveAttribute('data-theme', 'dark');
    fireEvent.click(screen.getByRole('button', { name: 'Sáng' }));
    expect(onThemeChange).toHaveBeenCalledWith('light');
  });

  it('switches before and after the patch', () => {
    const { container } = render(<RoleSwimlaneFlow flow={flow} conflicts={conflicts} />);
    const kind = () =>
      container.querySelector('[data-node-id="step_5"]')?.getAttribute('data-node-kind');
    expect(kind()).toBe('security');
    fireEvent.click(screen.getByRole('button', { name: 'Sau khi vá' }));
    expect(kind()).toBe('backend');
    expect(screen.getByText('Chốt kiểm soát tuần')).toBeInTheDocument();
  });

  it('focuses a step, opens its passport and walks reach', () => {
    const onSelect = jest.fn();
    const onApprove = jest.fn();
    const { container } = render(
      <RoleSwimlaneFlow
        flow={flow}
        conflicts={conflicts}
        onSelectStep={onSelect}
        onApprovePatch={onApprove}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Xuất hóa đơn và thu tiền/ }));
    expect(onSelect).toHaveBeenCalledWith(5);
    const svg = container.querySelector('.cos-ax-svg svg') as SVGSVGElement;
    expect(svg).toHaveAttribute('data-focus-active');
    expect(container.querySelector('[data-node-id="step_5"]')).toHaveAttribute(
      'data-focus-selected',
    );
    expect(container.querySelector('[data-node-id="step_4"]')).toHaveAttribute('data-focus-match');
    expect(container.querySelector('[data-node-id="step_1"]')).not.toHaveAttribute(
      'data-focus-match',
    );

    const passport = screen.getByRole('complementary', { name: /Hồ sơ bước/ });
    expect(within(passport).getByText('HỒ SƠ BƯỚC')).toBeInTheDocument();
    expect(screen.getByText('Đang mở trong Hồ sơ bước trên sơ đồ')).toBeInTheDocument();
    const approve = screen.getAllByRole('button', { name: 'Duyệt vá tuần này' });
    expect(approve).toHaveLength(1);
    expect(passport).toContainElement(approve[0]);
    fireEvent.click(approve[0]);
    expect(onApprove).toHaveBeenCalledWith('p5');

    fireEvent.click(within(passport).getByRole('button', { name: 'Đầu vào' }));
    expect(svg).toHaveAttribute('data-reach-active', 'upstream');
    expect(container.querySelector('[data-node-id="step_1"]')).toHaveAttribute('data-reach-match');

    fireEvent.click(within(passport).getByRole('button', { name: 'Đóng hồ sơ bước' }));
    expect(svg).not.toHaveAttribute('data-focus-active');
    expect(svg).not.toHaveAttribute('data-reach-active');
  });

  it('probes a route, filters by kind and searches steps', () => {
    const { container } = render(<RoleSwimlaneFlow flow={flow} conflicts={conflicts} />);
    const svg = container.querySelector('.cos-ax-svg svg') as SVGSVGElement;
    fireEvent.change(screen.getByLabelText('Dò đường từ'), { target: { value: 'step_1' } });
    fireEvent.change(screen.getByLabelText('Dò đường đến'), { target: { value: 'step_3' } });
    expect(svg).toHaveAttribute('data-route-active');
    expect(container.querySelector('[data-node-id="step_2"]')).toHaveAttribute('data-route-match');
    expect(container.querySelector('[data-node-id="step_1"]')).toHaveAttribute('data-route-start');

    fireEvent.click(screen.getByRole('button', { name: 'Cần để ý' }));
    expect(svg).toHaveAttribute('data-lens-active', 'cloud');
    expect(container.querySelector('[data-node-id="step_3"]')).toHaveAttribute('data-lens-match');
    fireEvent.click(screen.getByRole('button', { name: 'Lọc loại: Điểm mở đầu' }));
    expect(svg).toHaveAttribute('data-lens-active', 'frontend');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm bước' }), {
      target: { value: 'giao hang' },
    });
    expect(svg).toHaveAttribute('data-search-active');
    expect(container.querySelector('[data-node-id="step_4"]')).toHaveAttribute('data-search-match');
    expect(container.querySelector('[data-node-id="step_1"]')).not.toHaveAttribute(
      'data-search-match',
    );
  });

  it('zooms and switches to the ledger', () => {
    render(<RoleSwimlaneFlow flow={flow} conflicts={conflicts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Phóng to' }));
    expect(screen.getByRole('button', { name: 'Về cỡ gốc' })).toHaveTextContent('125%');
    fireEvent.click(screen.getByRole('button', { name: 'Sổ dọc' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryAllByRole('row').length).toBe(flow.steps.length + 1);
  });
});
