import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type {
  VizOperationalFlow,
  VizIncentiveHazard,
  VizDutyConflict,
  VizEarlyWarning,
  VizRoleCapacity,
  VizVisualBlock,
  VizPairedMove,
  VizPaceMonth,
  VizStageBet,
  VizSwotItem,
  VizRedLine,
} from '../types';
import {
  BulletToleranceGauge,
  RoleCapacityBullet,
  StageGateTimeline,
  VisualBlockRenderer,
  VisualBlockList,
  PaceSparkbars12M,
  RoleSwimlaneFlow,
  PairedMatrix2x2,
  redLineZone,
  bridgeBars,
  runwayTone,
  paceTone,
  loadTone,
  formatVnd,
} from '../index';

const JARGON =
  /\b(SBSC|APQC|COSO|SOX|ERM|KRI|KCI|RAROC|RCSA|TOWS|SWOT|TAM|SAM|SOM|OKR|KPI)\b/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const flow: VizOperationalFlow = {
  slug: 'bao-gia-den-thu-tien',
  title: 'Báo giá → Thu tiền',
  summary: 'Từ lúc khách hỏi giá đến lúc tiền về tài khoản.',
  linkedTargetIds: [],
  healthMetric: { label: 'Số ngày thu tiền', current: '52 ngày', target: '35 ngày', source: 'Sổ công nợ T11' },
  steps: [
    { order: 1, action: 'Lên báo giá', actorRole: 'Kinh doanh', proofUsed: 'File Excel báo giá', status: 'ok', handoffTo: 'Kế toán' },
    {
      order: 2,
      action: 'Duyệt chiết khấu',
      actorRole: 'Kế toán',
      proofUsed: 'Tin nhắn Zalo',
      status: 'bad',
      delayNote: 'Chờ 2 ngày',
      handoffTo: 'Kho',
    },
    { order: 3, action: 'Xuất kho giao hàng', actorRole: 'Kho', proofUsed: 'Phiếu xuất', status: 'warn', hasGate: true, gateLabel: 'Đủ cọc 30%' },
  ],
  gaps: [
    {
      id: 'g1',
      stepOrder: 2,
      type: 'missing_gate',
      title: 'Chiết khấu không có hạn mức',
      moneyOrHoursLeak: '38 tr/quý',
      severity: 'high',
    },
  ],
  patches: [
    {
      id: 'p1',
      gapId: 'g1',
      stepOrder: 2,
      speed: 'this_week',
      before: 'Ai xin cũng duyệt qua Zalo',
      after: 'Trên 5% phải giám đốc ký',
      ownerRole: 'Kế toán trưởng',
      habitWeeksCompleted: 1,
      habitWeeksRequired: 4,
      hoursSavedPerWeek: 3,
      status: 'proposed',
    },
  ],
  incidents: [],
};

const conflicts: VizDutyConflict[] = [
  {
    id: 'c1',
    roleKey: 'Kế toán',
    flowSlug: 'bao-gia-den-thu-tien',
    stepA: 'Duyệt chiết khấu',
    stepB: 'Ghi nhận thu tiền',
    riskNote: 'Một người vừa cho giảm giá vừa ghi sổ',
    compensatingRule: 'Giám đốc đối chiếu sao kê mỗi thứ Sáu',
    resolved: false,
  },
];

const hazards: VizIncentiveHazard[] = [
  {
    id: 'h1',
    roleKey: 'kinh-doanh',
    currentRule: 'Thưởng 2% doanh số ký',
    hazardNote: 'Ký bằng mọi giá, kể cả khách nợ xấu',
    safeFormula: 'Thưởng 2% trên tiền đã thu về',
    applied: false,
  },
];

const redLine: VizRedLine = {
  id: 'r1',
  label: 'Tiền mặt tối thiểu',
  metric: 'Số tháng chi phí cố định trong tài khoản',
  unit: 'tháng',
  current: 2.4,
  yellowThreshold: 3,
  redLimit: 2,
  direction: 'min',
  autoRule: 'Dưới 2 tháng: dừng mọi khoản chi mới trên 20 triệu.',
  status: 'watch',
  source: 'Sao kê ngân hàng 30/11',
};

const warning: VizEarlyWarning = {
  indicator: 'Khách lớn trả chậm',
  currentReading: '18 ngày',
  yellowThreshold: '15 ngày',
  redThreshold: '30 ngày',
  precommittedAction: 'Gọi trực tiếp chủ doanh nghiệp, tạm dừng giao lô kế tiếp',
  status: 'watch',
};

const swot = (code: string, text: string): VizSwotItem => ({ id: code, code, text, evidenceNote: 'số 2026' });
const moves: VizPairedMove[] = [
  { id: 'm1', kind: 'SO', pairCodes: ['S1', 'O1'], action: 'Đẩy dòng tủ bếp vào chuỗi khách sạn', impactNote: '+1,2 tỷ/năm' },
];

const months: VizPaceMonth[] = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1,
  planned: 1000,
  actual: i < 3 ? [1000, 850, 700][i] : null,
}));

const bet: VizStageBet = {
  id: 'b1',
  title: 'Mở kênh bán sỉ miền Trung',
  assumption: 'Đại lý Đà Nẵng nhập đều 2 container/tháng',
  stage1Title: 'Thử với 3 đại lý',
  stage1CapVnd: 150_000_000,
  gateQuestion: 'Sau 90 ngày có 2/3 đại lý đặt lại?',
  scaleTrigger: '2/3 đại lý đặt lần hai',
  stage2Title: 'Thuê kho Đà Nẵng',
  killTrigger: 'Dưới 1 đại lý đặt lại',
  status: 'testing',
};

const role: VizRoleCapacity = {
  roleKey: 'Kế toán',
  label: 'Kế toán trưởng',
  person: 'Chị Hạnh',
  coreHours: 26,
  routineHours: 28,
  capacityHours: 48,
};

const blocks: VizVisualBlock[] = [
  {
    type: 'waterfall_bridge',
    title: 'Vì sao lãi gộp hụt so với kế hoạch',
    steps: [
      { label: 'Lãi kế hoạch', valueVnd: 1_200_000_000, kind: 'start' },
      { label: 'Chiết khấu vượt', valueVnd: 180_000_000, kind: 'minus' },
      { label: 'Giá gỗ tăng', valueVnd: 120_000_000, kind: 'minus' },
      { label: 'Đơn khách sạn', valueVnd: 60_000_000, kind: 'plus' },
      { label: 'Lãi thực', valueVnd: 0, kind: 'total' },
    ],
    takeaway: 'Chiết khấu vượt là khoản rò lớn nhất.',
  },
  {
    type: 'diverging_ranking',
    title: 'Khách nào đẻ lãi, khách nào ăn mòn',
    rows: [
      { label: 'Chuỗi khách sạn Biển Xanh', valueVnd: 420_000_000 },
      { label: 'Đại lý Hưng Phát', valueVnd: -95_000_000, note: 'Nợ quá 60 ngày' },
    ],
  },
  {
    type: 'option_stress_table',
    title: 'Ba cách mở xưởng mới',
    stressNote: 'Doanh thu giảm 30% và lãi vay tăng 3 điểm',
    options: [
      { key: 'A', label: 'Mua máy CNC', upfrontCashVnd: 2_400_000_000, paybackMonths: 30, stressRunwayMonths: 2, verdict: 'Rủi ro cạn tiền' },
      { key: 'B', label: 'Thuê máy', upfrontCashVnd: 300_000_000, paybackMonths: 14, stressRunwayMonths: 7, verdict: 'Trụ được', recommended: true },
      { key: 'C', label: 'Gia công ngoài', upfrontCashVnd: 0, paybackMonths: null, stressRunwayMonths: 5, verdict: 'Mất kiểm soát chất lượng' },
    ],
  },
  {
    type: 'causal_tree',
    title: 'Vì sao tiền về chậm',
    root: { label: 'Số ngày thu tiền 52 ngày', value: '+17 ngày' },
    branches: [
      {
        label: 'Duyệt chiết khấu chậm',
        value: '2 ngày',
        children: [{ label: 'Không có hạn mức duyệt', flowSlug: 'bao-gia-den-thu-tien', stepOrder: 2 }],
      },
    ],
  },
  {
    type: 'before_after_patch',
    title: 'Chặn chiết khấu không hạn mức',
    flowSlug: 'bao-gia-den-thu-tien',
    patchId: 'p1',
    before: { title: 'Ai xin cũng duyệt', detail: 'Duyệt qua Zalo, không lưu vết', leak: '38 tr/quý' },
    after: { title: 'Trên 5% giám đốc ký', detail: 'Mẫu duyệt 1 trang, lưu theo đơn' },
    habitWeeksRequired: 4,
  },
  {
    type: 'action_script_card',
    title: 'Nhắn đại lý Hưng Phát trả nợ',
    channel: 'zalo',
    body: 'Chào anh Phát, em gửi lại bảng đối chiếu công nợ tháng 11...',
    ladder: [
      { step: 'Nhắc nhẹ', text: 'Gửi bảng đối chiếu' },
      { step: 'Hẹn lịch', text: 'Chốt ngày trả cụ thể' },
    ],
  },
];

describe('viz pure helpers', () => {
  it('computes zones, tones and bridge totals', () => {
    expect(redLineZone(redLine)).toBe('watch');
    expect(redLineZone({ ...redLine, current: 1.5 })).toBe('breached');
    expect(redLineZone({ ...redLine, current: 4 })).toBe('safe');
    expect(paceTone(1000, 950, 10)).toBe('ok');
    expect(paceTone(1000, 850, 10)).toBe('warn');
    expect(paceTone(1000, 700, 10)).toBe('bad');
    expect(loadTone(96, 80)).toBe('warn');
    expect(loadTone(113, 80)).toBe('bad');
    expect(runwayTone(2)).toBe('bad');
    expect(runwayTone(5)).toBe('warn');
    expect(runwayTone(7)).toBe('ok');
    const bars = bridgeBars((blocks[0] as Extract<VizVisualBlock, { type: 'waterfall_bridge' }>).steps);
    expect(bars[bars.length - 1].to).toBe(960_000_000);
    expect(formatVnd(1_200_000_000)).toMatch(/tỷ/);
  });
});

describe('Tier 1 visualizations', () => {
  it('RoleSwimlaneFlow draws lanes, broken handoff, and approves a patch', () => {
    const onApprove = jest.fn();
    const onSelect = jest.fn();
    const onIncident = jest.fn();
    render(
      <RoleSwimlaneFlow
        flow={flow}
        conflicts={conflicts}
        onApprovePatch={onApprove}
        onSelectStep={onSelect}
        onAddIncident={onIncident}
      />,
    );
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(/Đứt bàn giao/)).toBeInTheDocument();
    expect(screen.getByText('1 người ôm 2 khâu nhạy cảm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt vá tuần này' }));
    expect(onApprove).toHaveBeenCalledWith('p1');

    fireEvent.click(screen.getByRole('button', { name: /Xuất kho giao hàng/ }));
    expect(onSelect).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByRole('button', { name: 'Sổ dọc' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('BulletToleranceGauge shows the zone and fires the pre-committed action', () => {
    const onTrigger = jest.fn();
    render(<BulletToleranceGauge line={redLine} earlyWarning={warning} onTriggerAction={onTrigger} />);
    expect(screen.getByRole('meter')).toBeInTheDocument();
    expect(screen.getByText('Đèn báo sớm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Làm ngay việc đã hứa' }));
    expect(onTrigger).toHaveBeenCalledWith('r1');
  });

  it('PairedMatrix2x2 highlights paired items when a move is chosen', () => {
    const onMove = jest.fn();
    const { container } = render(
      <PairedMatrix2x2
        strengths={[swot('S1', 'Xưởng tự chủ gỗ sấy')]}
        weaknesses={[swot('W1', 'Công nợ dài')]}
        opportunities={[swot('O1', 'Khách sạn mới mở ven biển')]}
        threats={[]}
        moves={moves}
        onSelectMove={onMove}
      />,
    );
    const move = screen.getByRole('button', { name: /Đẩy dòng tủ bếp/ });
    fireEvent.click(move);
    expect(onMove).toHaveBeenCalledWith('m1');
    expect(move).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('li[data-paired="true"]')).toHaveLength(2);
    expect(screen.getByText('Chưa có dữ kiện.')).toBeInTheDocument();
  });

  it('PaceSparkbars12M renders 12 months and selects a month', () => {
    const onMonth = jest.fn();
    render(<PaceSparkbars12M title="Doanh thu theo tháng" months={months} onSelectMonth={onMonth} />);
    expect(screen.getAllByRole('button')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: /^T3:/ }));
    expect(onMonth).toHaveBeenCalledWith(3);
    expect(screen.getByText('Chậm nhịp')).toBeInTheDocument();
  });

  it('StageGateTimeline lets the owner scale or cut', () => {
    const onDecide = jest.fn();
    render(<StageGateTimeline bet={bet} onDecide={onDecide} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cắt lỗ' }));
    expect(onDecide).toHaveBeenCalledWith('b1', 'killed');
    fireEvent.click(screen.getByRole('button', { name: 'Đạp ga' }));
    expect(onDecide).toHaveBeenCalledWith('b1', 'scaled');
  });

  it('RoleCapacityBullet flags overload and opens drawers', () => {
    const onResolve = jest.fn();
    const onApply = jest.fn();
    render(
      <RoleCapacityBullet
        role={role}
        conflicts={conflicts}
        hazards={hazards}
        onResolveConflict={onResolve}
        onApplyHazard={onApply}
      />,
    );
    expect(screen.getByText('Quá tải')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Kiêm nhiệm nhạy cảm/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Đã áp dụng kiểm tra bù' }));
    expect(onResolve).toHaveBeenCalledWith('c1');
    fireEvent.click(screen.getByRole('button', { name: /Bẫy thưởng/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng công thức an toàn' }));
    expect(onApply).toHaveBeenCalledWith('h1');
  });
});

describe('Tier 2 blocks through VisualBlockRenderer', () => {
  it('renders all six block types and ignores unknown ones', () => {
    const { container } = render(<VisualBlockList blocks={blocks} />);
    expect(container.querySelectorAll('.cos-viz-card')).toHaveLength(6);
    expect(screen.getByText('Chiết khấu vượt là khoản rò lớn nhất.')).toBeInTheDocument();
    expect(screen.getByText('Nên chọn')).toBeInTheDocument();
    expect(screen.getByText('Đang chạy (rò tiền)')).toBeInTheDocument();
    const unknown = { type: 'future_block', title: 'x' } as unknown as VizVisualBlock;
    const { container: empty } = render(<VisualBlockRenderer block={unknown} />);
    expect(empty).toBeEmptyDOMElement();
  });

  it('raises open_flow, apply_patch and copy_script actions', async () => {
    const onAction = jest.fn();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<VisualBlockList blocks={blocks} onAction={onAction} />);

    fireEvent.click(screen.getByRole('button', { name: /Mở luồng · bước 2/ }));
    expect(onAction).toHaveBeenCalledWith({ type: 'open_flow', flowSlug: 'bao-gia-den-thu-tien', stepOrder: 2 });

    fireEvent.click(screen.getByRole('button', { name: 'Duyệt vá tuần này' }));
    expect(onAction).toHaveBeenCalledWith({ type: 'apply_patch', patchId: 'p1', flowSlug: 'bao-gia-den-thu-tien' });
    expect(screen.getByText('Đã đưa vào việc tuần này')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Chép gửi Zalo' }));
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Chào anh Phát'));
    expect(onAction).toHaveBeenCalledWith({ type: 'copy_script', text: expect.stringContaining('Chào anh Phát') });
    expect(screen.getByText('Đã chép, dán vào Zalo')).toBeInTheDocument();
  });
});

describe('plain-language guard', () => {
  it('renders no framework jargon or emoji across all 12 visualizations', () => {
    const { container } = render(
      <div>
        <RoleSwimlaneFlow flow={flow} conflicts={conflicts} onApprovePatch={jest.fn()} onAddIncident={jest.fn()} />
        <BulletToleranceGauge line={redLine} earlyWarning={warning} onTriggerAction={jest.fn()} />
        <PairedMatrix2x2
          strengths={[swot('S1', 'Xưởng tự chủ gỗ sấy')]}
          weaknesses={[]}
          opportunities={[swot('O1', 'Khách sạn mới')]}
          threats={[]}
          moves={moves}
        />
        <PaceSparkbars12M title="Doanh thu theo tháng" months={months} />
        <StageGateTimeline bet={bet} onDecide={jest.fn()} />
        <RoleCapacityBullet role={role} conflicts={conflicts} hazards={hazards} />
        <VisualBlockList blocks={blocks} onAction={jest.fn()} />
      </div>,
    );
    const text = container.textContent ?? '';
    const labels = Array.from(container.querySelectorAll('[aria-label],[title]'))
      .map((el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`)
      .join(' ');
    expect(text).not.toMatch(JARGON);
    expect(labels).not.toMatch(JARGON);
    expect(text).not.toMatch(EMOJI);
    expect(container.querySelectorAll('.cos-viz-card')).toHaveLength(12);
  });
});
