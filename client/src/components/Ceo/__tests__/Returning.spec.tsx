import { getDefaultStore } from 'jotai';
import { aop } from 'librechat-data-provider';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import { AopGraphProvider, useAopGraph } from '../aop';
import { savedSetText } from '../intake/Returning';
import { CeoChatIntakeStudio } from '../intake';
import { sampleFlowAtom } from '../plan2';
import { CeoProvider } from '../context';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ logout: jest.fn() }),
}));

jest.mock('~/data-provider', () => ({
  useCeoThreadsQuery: () => ({ data: { items: [] } }),
  useCeoDocsQuery: () => ({ data: { items: [] } }),
}));

/** The sample company lives in Jotai's default store, which outlives one render. */
afterEach(() => {
  getDefaultStore().set(sampleFlowAtom, null);
});

const host: CeoCompany = {
  id: '65f000000000000000000098',
  name: aop.buildPreset('phu-an').name,
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 218,
  revenueLastYear: 186_400_000_000,
  cashOnHand: 29_000_000_000,
  monthlyFixedCost: 1_650_000_000,
  description: 'Sản xuất bao bì carton',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

function HomeProbe() {
  const { openReturningHome } = useAopGraph();
  return (
    <button type="button" onClick={() => openReturningHome(false)}>
      probe-home
    </button>
  );
}

/** The full-set preview the finished-sample button used to open; saved companies still reach it. */
function SampleHomeProbe() {
  const { openReturningHome } = useAopGraph();
  return (
    <button type="button" onClick={() => openReturningHome(true)}>
      probe-sample-home
    </button>
  );
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <CeoProvider
        company={host}
        mode="demo"
        askAdvisor={jest.fn()}
        attachFile={jest.fn()}
        theme="light"
        setTheme={jest.fn()}
        toggleTheme={jest.fn()}
      >
        <AopGraphProvider hostCompany={host}>
          <CeoChatIntakeStudio />
          <HomeProbe />
          <SampleHomeProbe />
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

const openButtons = () => screen.getAllByRole('button', { name: /^Mở cạnh chat: / });

describe('returning home', () => {
  jest.setTimeout(120000);

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('says the full set is kept only when all 11 are confirmed and lists every document', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'probe-sample-home' }));

    expect(
      screen.getByText(/Thanh bên trái giữ trọn bộ 11\/11 tài liệu đã chốt/),
    ).toBeInTheDocument();
    expect(openButtons()).toHaveLength(aop.TOTAL_ARTIFACTS);
    expect(screen.queryByRole('button', { name: /Xem tất cả/ })).not.toBeInTheDocument();
    const count = aop.buildPreset('phu-an').thresholds.length;
    expect(
      screen.getByRole('button', { name: `Mở lại: Hôm nay & ${count} ngưỡng an toàn` }),
    ).toBeInTheDocument();
  });

  it('opens the finished sample company on its plan from the front door', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: /^Xem mẫu đã hoàn tất/ }));

    expect(screen.getAllByText(aop.plan2.SAMPLE_A.company.name).length).toBeGreaterThan(0);
    const docs = document.querySelectorAll('.p2-side [data-artifact-id]:not([disabled])');
    expect(docs).toHaveLength(aop.TOTAL_ARTIFACTS);
  });

  it('does not claim a full set before anything is confirmed', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'probe-home' }));

    expect(screen.queryByText(/giữ trọn bộ/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Thanh bên trái có đủ 11 tài liệu .*đã chốt 0\/11\./),
    ).toBeInTheDocument();
    expect(screen.queryByText('chưa làm')).not.toBeInTheDocument();
    expect(screen.getAllByText('Chưa chốt')).toHaveLength(aop.TOTAL_ARTIFACTS);
    expect(openButtons()).toHaveLength(aop.TOTAL_ARTIFACTS);
  });

  it('counts confirmed documents out of the full set when only some are done', () => {
    expect(savedSetText(4, 11)).toBe(
      'Thanh bên trái có đủ 11 tài liệu (4 góc nhìn điều hành và 7 bảng kế hoạch năm), đã chốt 4/11.',
    );
    expect(savedSetText(11, 11)).toContain('giữ trọn bộ 11/11');
  });
});
