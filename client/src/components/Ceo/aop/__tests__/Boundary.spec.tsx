import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { aop, request } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import PlanBoundary, { PlanCheckpoint } from '../Boundary';
import { AopGraphProvider } from '../GraphProvider';
import { CeoProvider } from '../../context';

const host: CeoCompany = {
  id: 'co-test-boundary',
  name: aop.buildPreset('phu-an').name,
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 148,
  revenueLastYear: 186_400_000_000,
  cashOnHand: 29_000_000_000,
  monthlyFixedCost: 1_200_000_000,
  description: '',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const KEY = `cos-aop-v1:${host.id}`;
const BROKEN = '{"broken":true}';
let explode = false;

/** Stands in for a graph evaluation that throws after a bad import was persisted. */
function Fragile() {
  const [, setTick] = useState(0);
  if (explode) {
    throw new Error('Rủi ro cơ hội o1 trỏ tới nút không có: item.o01.demand');
  }
  return (
    <button
      type="button"
      onClick={() => {
        explode = true;
        localStorage.setItem(KEY, BROKEN);
        setTick((t) => t + 1);
      }}
    >
      nạp sổ lỗi
    </button>
  );
}

function renderGuarded() {
  return render(
    <MemoryRouter>
      <CeoProvider
        company={host}
        mode="demo"
        askAdvisor={jest.fn()}
        attachFile={jest.fn()}
        theme="light"
        setTheme={jest.fn()}
        toggleTheme={jest.fn()}
      >
        <PlanBoundary companyId={host.id} theme="light">
          <AopGraphProvider hostCompany={host}>
            <PlanCheckpoint companyId={host.id} />
            <Fragile />
          </AopGraphProvider>
        </PlanBoundary>
      </CeoProvider>
    </MemoryRouter>,
  );
}

describe('PlanBoundary', () => {
  jest.setTimeout(30000);

  beforeEach(() => {
    localStorage.clear();
    explode = false;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows a plain message instead of a blank app and rewinds to the last plan that evaluated', async () => {
    const company = { ...aop.buildPreset('phu-an'), id: host.id };
    const good = JSON.stringify({
      company,
      batches: [],
      intakeV2: aop.createInitialIntakeV2State(company),
    });
    localStorage.setItem(KEY, good);

    renderGuarded();
    fireEvent.click(screen.getByRole('button', { name: 'nạp sổ lỗi' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Không tính được kế hoạch với thay đổi vừa rồi');
    expect(alert).not.toHaveTextContent('item.o01.demand');
    expect(localStorage.getItem(KEY)).toBe(BROKEN);

    const original = global.fetch;
    const bare = jest.fn();
    global.fetch = bare as unknown as typeof fetch;
    const authed = jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue({ ok: true, json: async () => ({}) } as unknown as Response);

    explode = false;
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại bản trước' }));

    expect(await screen.findByRole('button', { name: 'nạp sổ lỗi' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const restored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { company?: { id?: string } };
    expect(restored.company?.id).toBe(host.id);
    expect(authed).toHaveBeenCalledWith(
      `/api/ceo/companies/${host.id}/aop`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(bare).not.toHaveBeenCalled();
    global.fetch = original;
  });
});
