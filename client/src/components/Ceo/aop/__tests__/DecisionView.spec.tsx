import { aop } from 'librechat-data-provider';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import type { UnifiedPlanSpace } from '../GraphProvider';
import { AopGraphProvider } from '../GraphProvider';
import { CeoProvider } from '../../context';
import DecisionView from '../DecisionView';

const hostCompany: CeoCompany = {
  id: 'co-test-decision',
  name: 'Công ty thử',
  industry: 'manufacturing',
  region: 'Hà Nội',
  headcount: 50,
  revenueLastYear: 50_000_000_000,
  cashOnHand: 5_000_000_000,
  monthlyFixedCost: 500_000_000,
  description: '',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

function renderView(company: aop.CompanyT, space: UnifiedPlanSpace) {
  localStorage.setItem(
    `cos-aop-v1:${hostCompany.id}`,
    JSON.stringify({ company: { ...company, id: hostCompany.id }, batches: [] }),
  );
  return render(
    <MemoryRouter initialEntries={[`/plan/${space}`]}>
      <CeoProvider
        company={hostCompany}
        mode="demo"
        askAdvisor={jest.fn()}
        attachFile={jest.fn()}
        theme="light"
        setTheme={jest.fn()}
        toggleTheme={jest.fn()}
      >
        <AopGraphProvider hostCompany={hostCompany}>
          <DecisionView space={space} onSelectSheetArtifact={jest.fn()} />
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

describe('DecisionView wording follows the open company', () => {
  jest.setTimeout(60000);

  beforeEach(() => {
    localStorage.clear();
  });

  it.each(aop.PRESET_IDS)('names the real threshold count on the today screen for %s', (pid) => {
    const preset = aop.buildPreset(pid);
    renderView(preset, 'today');
    const words = `${preset.thresholds.length} ngưỡng an toàn`;
    expect(screen.getByRole('button', { name: `Xem bảng 7: Rủi ro và ${words}` })).toBeVisible();
    expect(screen.getByRole('table', { name: `${words} hôm nay` })).toBeInTheDocument();
  });

  it("labels the revenue drivers in a school's words on the growth screen", () => {
    renderView(aop.buildPreset('english-center'), 'growth');
    expect(screen.getByText(/Do số học viên:/)).toBeInTheDocument();
    expect(screen.getByText(/Do học phí thu trước chỉ ghi nhận dần/)).toBeInTheDocument();
    expect(screen.queryByText(/Do sản lượng:/)).not.toBeInTheDocument();
  });
});
