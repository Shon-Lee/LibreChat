import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { CeoCompany, CeoPlanDoc, CeoPublicDossierResponse } from 'librechat-data-provider';
import mockViTranslations from '~/locales/vi/translation.json';
import { ensureClientDossier } from '../synthesizeClientDossier';
import StrategyDossierView from '../StrategyDossierView';
import PublicDossierPage from '../PublicDossierPage';

const mockCompany: CeoCompany = {
  id: 'c'.repeat(24),
  name: 'Xưởng mộc Minh Anh',
  industry: 'manufacturing',
  region: 'TP.HCM',
  headcount: 20,
  revenueLastYear: 9_000_000_000,
  cashOnHand: 1_200_000_000,
  monthlyFixedCost: 380_000_000,
  description: '',
  roles: [],
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
};

const mockPlan: CeoPlanDoc = {
  id: 'd'.repeat(24),
  companyId: mockCompany.id,
  kind: 'annual_plan',
  title: 'Kế hoạch năm 2027',
  version: 2,
  seriesId: 's'.repeat(24),
  mode: 'ai',
  status: 'draft',
  sourceFileIds: [],
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
  content: {
    year: 2027,
    headline: 'Năm 2027: doanh thu 10,4 tỷ, giữ 20 người, giao đúng hẹn',
    bottleneck: 'Khoảng 15% đơn giao trễ vì chốt giờ giao bị làm trùng.',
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
            from: 9,
            to: 10.4,
            ownerRole: 'kinh_doanh',
            budget: 60_000_000,
            milestones: [{ month: 12, value: 10.4, text: 'Cả năm 10,4 tỷ' }],
            source: 'owner',
          },
        ],
      },
    ],
    roles: [
      { key: 'giam_doc', name: 'Giám đốc', headcount: 1, monthlyCost: 40_000_000 },
      { key: 'kinh_doanh', name: 'Nhân viên kinh doanh', headcount: 3, monthlyCost: 14_000_000 },
    ],
    routines: [
      { roleKey: 'kinh_doanh', function: 'sales', title: 'Gọi khách cũ', hoursPerWeek: 30 },
    ],
    leanIdeas: [],
    assumptions: [],
  },
} as CeoPlanDoc;

const mockShare = jest.fn();
const mockPublicQuery = jest.fn();
const mockAskAdvisor = jest.fn();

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

jest.mock('~/data-provider', () => ({
  useCeoFilesQuery: () => ({ data: { items: [] }, isLoading: false }),
  useCeoDossierShareMutation: () => ({ mutate: mockShare, isLoading: false }),
  useCeoPublicDossierQuery: (token?: string) => mockPublicQuery(token),
}));

jest.mock('../../context', () => ({
  useCeo: () => ({
    company: mockCompany,
    mode: 'ai',
    askAdvisor: mockAskAdvisor,
    toast: jest.fn(),
  }),
}));

const FORBIDDEN = /\b(SBSC|APQC|COSO|SOX|ERM|KRI|TOWS|TAM|SAM|SOM)\b/;

function assertClean(text: string) {
  expect(text).not.toContain('Tạm ước');
  expect(text).not.toContain('tạm ước');
  expect(text).not.toContain('Chưa tính');
  expect(text).not.toMatch(FORBIDDEN);
  expect(text).not.toMatch(/violet|purple/i);
  expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
}

describe('ensureClientDossier', () => {
  it('synthesizes all six chapters and three appendices when the backend sent none', () => {
    const dossier = ensureClientDossier(mockCompany, mockPlan, []);
    expect(dossier.ch1Exec.actionTitle).toBeTruthy();
    expect(dossier.ch3Funnel.options.length).toBeGreaterThanOrEqual(6);
    expect(dossier.ch3Funnel.options.filter((o) => o.decision === 'selected').length).toBe(3);
    expect(dossier.ch4Pillars.items.length).toBeGreaterThanOrEqual(2);
    expect(dossier.ch6Financials.waterfall.length).toBeGreaterThan(0);
    expect(dossier.appendices.appendixASensitivity.length).toBeGreaterThan(0);
    expect(dossier.appendices.appendixBUnitEconomics.length).toBeGreaterThan(0);
    expect(dossier.appendices.appendixCSourceLineage.length).toBeGreaterThan(0);
    assertClean(JSON.stringify(dossier));
  });

  it('returns the stored dossier untouched when present', () => {
    const stored = ensureClientDossier(mockCompany, mockPlan, []);
    const doc = { ...mockPlan, content: { ...mockPlan.content, dossier: stored } } as CeoPlanDoc;
    expect(ensureClientDossier(mockCompany, doc, [])).toBe(stored);
  });
});

describe('StrategyDossierView', () => {
  beforeEach(() => {
    mockShare.mockReset();
    mockAskAdvisor.mockReset();
  });

  it('switches between chapter tabs and the full report with every chapter and appendices', () => {
    const { container } = render(<StrategyDossierView doc={mockPlan} />);
    expect(screen.getAllByRole('tab')).toHaveLength(7);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);

    const chapterBtn = screen.getByRole('button', { name: 'Xem từng Chương' });
    const fullBtn = screen.getByRole('button', { name: 'Toàn văn Báo cáo dài' });
    expect(chapterBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(fullBtn);
    expect(fullBtn).toHaveAttribute('aria-pressed', 'true');
    const panes = container.querySelectorAll('section.dsr-pane[data-chapter]');
    expect(Array.from(panes).map((p) => p.getAttribute('data-chapter'))).toEqual([
      'c1',
      'c2',
      'c3',
      'c4',
      'c5',
      'c6',
      'app',
    ]);
    assertClean(container.textContent ?? '');

    fireEvent.click(chapterBtn);
    expect(screen.getAllByRole('tab')).toHaveLength(7);
    fireEvent.click(screen.getAllByRole('tab')[6]);
    expect(screen.getAllByRole('tab')[6]).toHaveAttribute('aria-selected', 'true');
  });

  it('enables the share link and copies /dossier/<token>', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    mockShare.mockImplementation((_vars, opts) =>
      opts.onSuccess({
        enabled: true,
        token: 'tok_abc123',
        sharePath: '/dossier/tok_abc123',
        updatedAt: '2026-12-08T00:00:00.000Z',
      }),
    );

    render(<StrategyDossierView doc={mockPlan} />);
    fireEvent.click(screen.getByRole('button', { name: /Lấy link/ }));
    expect(mockShare).toHaveBeenCalledWith(
      { docId: mockPlan.id, action: 'enable' },
      expect.any(Object),
    );
    const input = await screen.findByRole('textbox');
    expect((input as HTMLInputElement).value).toMatch(/\/dossier\/tok_abc123$/);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sao chép link' }));
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/dossier\/tok_abc123$/));
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('sends a challenge to the advisor in grill-me mode', () => {
    render(<StrategyDossierView doc={mockPlan} />);
    fireEvent.click(screen.getByRole('button', { name: /Phản biện/ }));
    expect(mockAskAdvisor).toHaveBeenCalledWith(expect.any(String), 'grill-me');
  });
});

describe('PublicDossierPage', () => {
  const renderAt = (token: string) =>
    render(
      <MemoryRouter initialEntries={[`/dossier/${token}`]}>
        <Routes>
          <Route path="/dossier/:token" element={<PublicDossierPage />} />
        </Routes>
      </MemoryRouter>,
    );

  it('renders the full report for a valid token', () => {
    const response: CeoPublicDossierResponse = {
      company: {
        name: mockCompany.name,
        industry: mockCompany.industry,
        region: mockCompany.region,
        headcount: 20,
      },
      doc: {
        id: mockPlan.id,
        title: mockPlan.title,
        year: 2027,
        version: 2,
        status: 'locked',
        updatedAt: '2026-12-05T00:00:00.000Z',
        lockedAt: '2026-12-06T00:00:00.000Z',
      },
      dossier: ensureClientDossier(mockCompany, mockPlan, []),
    };
    mockPublicQuery.mockReturnValue({ data: response, isLoading: false, isError: false });
    const { container } = renderAt('tok_abc123');
    expect(mockPublicQuery).toHaveBeenCalledWith('tok_abc123');
    expect(screen.getByTestId('public-dossier')).toBeInTheDocument();
    expect(container.querySelectorAll('section.dsr-pane[data-chapter]')).toHaveLength(7);
    expect(container.textContent).toContain(mockCompany.name);
    assertClean(container.textContent ?? '');
  });

  it('shows the revoked state when the link is unavailable', () => {
    mockPublicQuery.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderAt('revoked');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Liên kết báo cáo không tồn tại hoặc đã được chủ doanh nghiệp thu hồi',
    );
    expect(screen.queryByTestId('public-dossier')).toBeNull();
  });
});
