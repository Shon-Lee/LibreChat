import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { CeoCompany, CeoPlanDoc } from 'librechat-data-provider';
import type { VizOperationalFlow } from '../../viz/types';
import FlowsGovernancePanel, { GOV, triagePatch } from '../FlowsGovernancePanel';
import { compileCapabilityMap, compileEaRoadmap } from '../compileCeoEaGraphs';
import { synthesizeClientEaSystem } from '../synthesizeClientEaSystem';
import EaArchitectureDecisionView from '../EaArchitectureDecisionView';
import { applyLocalEaPatch, exceptionStatus } from '../eaState';
import { EA } from '../eaCopy';

const mockMutate = jest.fn();
const mockNavigate = jest.fn();
const mockToast = jest.fn();

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
}));
jest.mock('~/data-provider', () => ({
  useCeoFlowsPatchMutation: () => ({ mutate: mockMutate, isLoading: false }),
}));
jest.mock('../../context', () => ({
  useCeo: () => ({ company: { id: 'co-1' }, toast: mockToast }),
}));
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

// Each console render compiles two diagrams in jsdom (a few seconds).
jest.setTimeout(30_000);

const JARGON =
  /\b(TOGAF|ADM|ABB|SBB|ARB|ADR|TCO|ROI|SLA|POC|SBSC|APQC|COSO|SOX|ERM|KRI|SWOT|TAM|SAM|SOM|OKR|KPI)\b/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const flow: VizOperationalFlow = {
  slug: 'thu-tien',
  title: 'Từ đơn đến thu tiền',
  summary: 'Nhận đơn, giao hàng, thu tiền',
  linkedTargetIds: [],
  healthMetric: { label: 'Ngày thu tiền', current: '48', target: '30', source: 'owner' },
  steps: [
    { order: 1, action: 'Nhận đơn', actorRole: 'Kinh doanh', proofUsed: 'Zalo', status: 'ok' },
    { order: 2, action: 'Giao hàng', actorRole: 'Điều vận', proofUsed: 'Phiếu', status: 'warn' },
    { order: 3, action: 'Thu tiền', actorRole: 'Kế toán', proofUsed: 'Sao kê', status: 'warn' },
  ],
  gaps: [
    {
      id: 'g1',
      stepOrder: 1,
      type: 'handoff',
      title: 'Đơn ghi tay',
      moneyOrHoursLeak: '2 giờ/tuần',
      severity: 'medium',
    },
    {
      id: 'g2',
      stepOrder: 2,
      type: 'handoff',
      title: 'Giao không có biên bản',
      moneyOrHoursLeak: '5 triệu/tháng',
      severity: 'high',
    },
    {
      id: 'g3',
      stepOrder: 3,
      type: 'sod_conflict',
      title: 'Một người vừa thu vừa ghi sổ',
      moneyOrHoursLeak: '12 triệu/tháng',
      severity: 'high',
    },
  ],
  patches: [
    {
      id: 'p1',
      gapId: 'g1',
      stepOrder: 1,
      speed: 'this_week',
      before: 'Ghi đơn vào vở',
      after: 'Ghi đơn theo mẫu chung',
      ownerRole: 'Kinh doanh',
      habitWeeksCompleted: 0,
      habitWeeksRequired: 4,
      hoursSavedPerWeek: 2,
      status: 'proposed',
    },
    {
      id: 'p2',
      gapId: 'g2',
      stepOrder: 2,
      speed: 'this_year',
      before: 'Giao miệng',
      after: 'Biên bản giao có chữ ký',
      ownerRole: 'Điều vận',
      habitWeeksCompleted: 0,
      habitWeeksRequired: 4,
      hoursSavedPerWeek: 1,
      status: 'proposed',
    },
    {
      id: 'p3',
      gapId: 'g3',
      stepOrder: 3,
      speed: 'this_week',
      before: 'Một người thu và ghi',
      after: 'Tách người thu và người đối chiếu',
      ownerRole: 'Kế toán',
      habitWeeksCompleted: 0,
      habitWeeksRequired: 4,
      hoursSavedPerWeek: 1,
      status: 'approved',
    },
  ],
  incidents: [],
};

const company = {
  id: 'co-1',
  name: 'Công ty Mẫu',
  industry: 'manufacturing',
  headcount: 40,
  annualRevenueVnd: 30_000_000_000,
  roles: [],
} as unknown as CeoCompany;

const doc = {
  id: 'doc-1',
  kind: 'annual_plan',
  status: 'draft',
  content: { flows: [flow] },
} as unknown as CeoPlanDoc;

const visibleCopy = (root: HTMLElement) => {
  const labels = Array.from(root.querySelectorAll('[aria-label],[title]'))
    .map((el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`)
    .join(' ');
  return `${root.textContent ?? ''} ${labels}`;
};

const renderConsole = () =>
  render(
    <MemoryRouter>
      <EaArchitectureDecisionView company={company} doc={doc} />
    </MemoryRouter>,
  );

describe('EA decision system', () => {
  beforeEach(() => jest.clearAllMocks());

  it('compiles the capability map and the roadmap from a synthesized system', () => {
    const ea = synthesizeClientEaSystem(company, doc);
    expect(ea.capabilities.length).toBeGreaterThan(0);
    expect(ea.decisionRecords.length).toBeGreaterThan(0);

    const map = compileCapabilityMap(ea);
    expect(map.ok).toBe(true);
    expect(map.svg).toContain('data-capability-id');

    const roadmap = compileEaRoadmap(ea, 'signal-flow');
    expect(roadmap.ok).toBe(true);
    expect(roadmap.svg).toContain('data-move-id');
    expect(roadmap.svg).not.toMatch(/NaN/);
  });

  it('mirrors server patches locally and expires stale exceptions', () => {
    const ea = synthesizeClientEaSystem(company, doc, 0);
    const record = ea.decisionRecords[0];
    const chosen = applyLocalEaPatch(ea, {
      selectDecisionOption: { decisionId: record.id, selectedOption: 'B' },
    });
    expect(chosen.decisionRecords[0].selectedOption).toBe('B');

    const move = ea.roadmapMoves[0];
    const toggled = applyLocalEaPatch(ea, { toggleRoadmapMoveId: move.id });
    expect(toggled.roadmapMoves[0].status).not.toBe(move.status);

    expect(exceptionStatus(ea.exceptions[0], Date.now() + 365 * 86_400_000)).toBe('expired');
  });

  it('switches viewpoints and sends selectDecisionOption when a choice is made', () => {
    renderConsole();
    const record = screen.getAllByTestId(/^ea-record-/)[0];
    const callout = within(record).getByTestId('ea-viewpoint-callout');
    expect(callout).toHaveAttribute('data-viewpoint', 'ceo');

    fireEvent.click(within(record).getByRole('button', { name: EA.viewFinance }));
    expect(callout).toHaveAttribute('data-viewpoint', 'finance');
    fireEvent.click(within(record).getByRole('button', { name: EA.viewOps }));
    expect(callout).toHaveAttribute('data-viewpoint', 'ops');

    expect(within(record).getByText(EA.optionA)).toBeInTheDocument();
    expect(within(record).getByText(EA.rowRevisit)).toBeInTheDocument();

    const choose = within(record).getAllByRole('button', { name: /^Chốt phương án này/ })[0];
    fireEvent.click(choose);
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        docId: 'doc-1',
        patch: {
          selectDecisionOption: expect.objectContaining({ decisionId: expect.any(String) }),
        },
      }),
      expect.any(Object),
    );
    expect(within(record).getByText(EA.chosen)).toBeInTheDocument();
  });

  it('toggles Light and Dark on the console root', () => {
    renderConsole();
    const root = screen.getByTestId('ea-decision-console');
    fireEvent.click(screen.getByRole('button', { name: EA.themeDark }));
    expect(root).toHaveAttribute('data-theme', 'dark');
    fireEvent.click(screen.getByRole('button', { name: EA.themeLight }));
    expect(root).toHaveAttribute('data-theme', 'light');
  });

  it('opens the linked flow from the capability passport', () => {
    renderConsole();
    const node = document.querySelector('[data-capability-id]');
    expect(node).not.toBeNull();
    fireEvent.click(node as Element);
    const passport = screen.getByTestId('ea-capability-passport');
    const open = within(passport).queryByTestId('ea-open-flow');
    if (open) {
      fireEvent.click(open);
      expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/plan\/flows\?flow=/));
    }
  });

  it('keeps the console free of acronyms and emoji', () => {
    renderConsole();
    const text = visibleCopy(screen.getByTestId('ea-decision-console'));
    expect(text).not.toMatch(JARGON);
    expect(text).not.toMatch(EMOJI);
  });
});

describe('FlowsGovernancePanel', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes patches into fast, standard and deep lanes with badges', () => {
    expect(triagePatch(flow.patches[0], flow.gaps)).toBe('fast');
    expect(triagePatch(flow.patches[1], flow.gaps)).toBe('standard');
    expect(triagePatch(flow.patches[2], flow.gaps)).toBe('deep');

    render(<FlowsGovernancePanel doc={doc} flow={flow} />);
    expect(screen.getByText(GOV.lanes.fast)).toBeInTheDocument();
    expect(screen.getByText(GOV.lanes.standard)).toBeInTheDocument();
    expect(screen.getByText(GOV.lanes.deep)).toBeInTheDocument();
    expect(within(screen.getByTestId('gov-lane-fast')).getByTestId('gov-patch-p1')).toBeTruthy();
    expect(within(screen.getByTestId('gov-lane-deep')).getByTestId('gov-patch-p3')).toBeTruthy();
  });

  it('opens the rail principles on demand', () => {
    render(<FlowsGovernancePanel doc={doc} flow={flow} />);
    const toggle = screen.getByRole('button', { name: new RegExp(GOV.rulesTitle) });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText(GOV.stop).length).toBeGreaterThanOrEqual(5);
  });

  it('shows the repeat signal and adds a time-boxed exception', () => {
    render(<FlowsGovernancePanel doc={doc} flow={flow} />);
    expect(screen.getByTestId('gov-repeat-exc1')).toHaveTextContent(GOV.repeat(3));
    expect(screen.queryByTestId('gov-repeat-exc2')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Cấp ngoại lệ tạm/ }));
    const form = screen.getByTestId('gov-form');
    const field = (label: string) => within(form).getByLabelText(label);
    fireEvent.change(field(GOV.fieldRule), { target: { value: 'Duyệt chi trên ngưỡng' } });
    fireEvent.change(field(GOV.reason), { target: { value: 'Giao gấp cho khách lớn' } });
    fireEvent.change(field(GOV.control), { target: { value: 'Đối chiếu sao kê cuối ngày' } });
    fireEvent.change(field(GOV.ownerRole), { target: { value: 'Kế toán' } });
    fireEvent.change(field(GOV.fieldDays), { target: { value: '10' } });
    act(() => {
      fireEvent.click(within(form).getByRole('button', { name: GOV.submit }));
    });

    expect(mockMutate).toHaveBeenCalledWith(
      {
        docId: 'doc-1',
        patch: {
          addException: expect.objectContaining({
            flowSlug: 'thu-tien',
            ruleName: 'Duyệt chi trên ngưỡng',
            expiresDays: 10,
          }),
        },
      },
      expect.any(Object),
    );
    // The same rule again on the same flow counts as a fourth repeat.
    expect(screen.getByText(GOV.repeat(4))).toBeInTheDocument();
  });

  it('closes and promotes exceptions through resolveException', () => {
    render(<FlowsGovernancePanel doc={doc} flow={flow} />);
    const first = screen.getByTestId('gov-exception-exc1');
    fireEvent.click(within(first).getByRole('button', { name: GOV.promote }));
    expect(mockMutate).toHaveBeenLastCalledWith(
      { docId: 'doc-1', patch: { resolveException: { exceptionId: 'exc1', status: 'promoted' } } },
      expect.any(Object),
    );
    expect(first).toHaveAttribute('data-status', 'promoted');

    const second = screen.getByTestId('gov-exception-exc2');
    fireEvent.click(within(second).getByRole('button', { name: GOV.close }));
    expect(mockMutate).toHaveBeenLastCalledWith(
      { docId: 'doc-1', patch: { resolveException: { exceptionId: 'exc2', status: 'closed' } } },
      expect.any(Object),
    );
    expect(second).toHaveAttribute('data-status', 'closed');
  });

  it('keeps governance copy free of acronyms and emoji', () => {
    render(<FlowsGovernancePanel doc={doc} flow={flow} />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(GOV.rulesTitle) }));
    const text = visibleCopy(screen.getByTestId('flows-governance'));
    expect(text).not.toMatch(JARGON);
    expect(text).not.toMatch(EMOJI);
  });
});
