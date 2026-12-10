import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { request } from 'librechat-data-provider';
import type { CeoCompany, CeoCompanyInput, CeoCompanyPatch } from 'librechat-data-provider';
import { AopGraphProvider } from '../aop';
import { CeoChatIntakeStudio } from '../intake';
import LiquidSidebar from '../LiquidSidebar';
import { CeoProvider } from '../context';
import CeoApp from '../index';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ logout: jest.fn() }),
}));

const COMPOSER = 'Dán website, gửi file, hoặc kể về công ty anh/chị';
const STUDIO_INPUT = 'Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu';
const SIDEBAR = /^Danh sách 11 tài liệu/;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

describe('CEO OS intake audit fixes (zero-company Start entry, 4-category PII filter, 11/11 sample preview isolation)', () => {
  jest.setTimeout(90000);

  beforeEach(() => {
    window.localStorage.clear();
    jest.spyOn(request, 'get').mockImplementation(async (url: string) => {
      if (url.endsWith('/api/ceo/status')) {
        return { mode: 'demo' } as never;
      }
      if (url.endsWith('/overview')) {
        return { company: null, plan: null, pendingPlan: null, weekly: null } as never;
      }
      return { items: [] } as never;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (global as unknown as { fetch?: unknown }).fetch;
    window.localStorage.clear();
  });

  it('zero-company account opens Start directly (no Onboarding form), creates CeoCompany on first Start submit, asks missing CompanyForm fields and syncs every field downstream', async () => {
    const serverCompanies: CeoCompany[] = [];
    const createdInputs: CeoCompanyInput[] = [];
    const patches: Array<{ id: string; patch: CeoCompanyPatch }> = [];
    const aopSaves: Array<{ url: string; body: Record<string, unknown> }> = [];

    (global as unknown as { fetch: unknown }).fetch = jest.fn();
    jest.spyOn(request, 'authenticatedFetch').mockImplementation(async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/aop')) {
        const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        aopSaves.push({ url, body });
        return { ok: true, status: 200, json: async () => body } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    jest.spyOn(request, 'get').mockImplementation(async (url: string) => {
      if (url.endsWith('/api/ceo/status')) {
        return { mode: 'demo' } as never;
      }
      if (url.endsWith('/api/ceo/companies')) {
        return { items: [...serverCompanies] } as never;
      }
      const ovMatch = url.match(/\/api\/ceo\/companies\/([^/]+)\/overview$/);
      if (ovMatch) {
        const co = serverCompanies.find((c) => c.id === ovMatch[1]) ?? serverCompanies[0] ?? null;
        return {
          company: co,
          plan: null,
          pendingPlan: null,
          weekly: null,
        } as never;
      }
      return { items: [] } as never;
    });
    jest.spyOn(request, 'post').mockImplementation(async (url: string, data?: unknown) => {
      if (url.endsWith('/api/ceo/companies')) {
        const input = data as CeoCompanyInput;
        createdInputs.push(input);
        const created: CeoCompany = {
          id: '65f000000000000000000abc',
          name: input.name,
          industry: input.industry,
          ...(input.customIndustry ? { customIndustry: input.customIndustry } : {}),
          region: input.region ?? '',
          headcount: input.headcount ?? 0,
          revenueLastYear: input.revenueLastYear ?? 0,
          cashOnHand: input.cashOnHand ?? 0,
          monthlyFixedCost: input.monthlyFixedCost ?? 0,
          description: input.description ?? '',
          roles: input.roles ?? [],
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        };
        serverCompanies.push(created);
        return created as never;
      }
      return {} as never;
    });
    jest.spyOn(request, 'patch').mockImplementation(async (url: string, data?: unknown) => {
      const m = url.match(/\/api\/ceo\/companies\/([^/]+)$/);
      const companyId = m ? m[1] : '';
      const patch = (data ?? {}) as CeoCompanyPatch;
      patches.push({ id: companyId, patch });
      const idx = serverCompanies.findIndex((c) => c.id === companyId);
      const cur = serverCompanies[idx];
      const updated: CeoCompany = {
        ...cur,
        ...patch,
        updatedAt: '2026-12-10T01:00:00.000Z',
      };
      serverCompanies[idx] = updated;
      return updated as never;
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chat']}>
          <CeoApp />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // 1. Zero-company account opens Start directly — old Onboarding CompanyForm is retired as entry screen
    const composer = await screen.findByLabelText(COMPOSER);
    expect(composer).toBeInTheDocument();
    expect(screen.queryByText('com_cos_onboard_title')).not.toBeInTheDocument();
    expect(createdInputs).toHaveLength(0);

    // 2. Viewing the isolated 11/11 sample preview on a zero-company account does NOT create a company or save AOP
    fireEvent.click(screen.getByRole('button', { name: /^Xem mẫu đã hoàn tất/ }));
    expect(screen.getByText('Phiên mẫu minh họa')).toBeInTheDocument();
    expect(createdInputs).toHaveLength(0);
    expect(aopSaves).toHaveLength(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Thoát xem mẫu' })[0]);
    expect(await screen.findByLabelText(COMPOSER)).toBeInTheDocument();

    // 3. First Start submit gives only company name and headcount (missing industry, location/region, products, revenue, cash, fixedCost)
    fireEvent.change(screen.getByLabelText(COMPOSER), {
      target: { value: 'Công ty Minh Phát, 25 nhân sự' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu cùng quân sư' }));

    await screen.findByLabelText(SIDEBAR);
    expect(createdInputs).toHaveLength(1);
    expect(serverCompanies[0]).toMatchObject({
      id: '65f000000000000000000abc',
      name: 'Công ty Minh Phát',
      headcount: 25,
      region: '',
      revenueLastYear: 0,
      cashOnHand: 0,
      monthlyFixedCost: 0,
    });
    expect(aopSaves.some((s) => s.url === '/api/ceo/companies/65f000000000000000000abc/aop')).toBe(
      true,
    );

    // 4. Advisor asks missing cash & monthly fixed cost in Tiền tháng này
    const month = screen.getByRole('region', { name: 'Tiền tháng này' });
    fireEvent.change(within(month).getByLabelText(/trong tài khoản và két/), {
      target: { value: '800 triệu' },
    });
    fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));
    fireEvent.change(within(month).getByLabelText(/lương, tiền thuê/), {
      target: { value: '120 triệu' },
    });
    fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));

    // 5. Advisor asks missing industry, location (region) and products one at a time in Understood
    const understood = screen.getByRole('region', { name: /^App đang hiểu về / });
    fireEvent.click(within(understood).getByRole('button', { name: 'Xưởng sản xuất, gia công' }));
    fireEvent.click(within(understood).getByRole('button', { name: 'Bình Dương' }));
    const prodInput = within(understood).getByLabelText(
      'Công ty bán những sản phẩm hoặc dịch vụ chính nào?',
    );
    fireEvent.change(prodInput, { target: { value: 'Linh kiện inox công nghiệp' } });
    fireEvent.click(within(understood).getByRole('button', { name: 'Ghi nhận' }));

    // 6. Owner supplies revenueLastYear in EstimateNote
    const estNote = screen.getByRole('note', { name: 'Số đang ước' });
    fireEvent.click(within(estNote).getByRole('button', { name: 'Sửa doanh thu năm trước' }));
    const revInput = within(estNote).getByRole('textbox');
    fireEvent.change(revInput, { target: { value: '15 tỷ' } });
    fireEvent.click(within(estNote).getByRole('button', { name: 'Lưu' }));

    // 7. Every single field Onboarding used to collect is synced downstream onto CeoCompany!
    await waitFor(() => {
      expect(serverCompanies[0]).toMatchObject({
        name: 'Công ty Minh Phát',
        industry: 'manufacturing',
        customIndustry: 'Xưởng sản xuất, gia công',
        region: 'Bình Dương',
        headcount: 25,
        revenueLastYear: 15_000_000_000,
        cashOnHand: 800_000_000,
        monthlyFixedCost: 120_000_000,
        description: 'Sản phẩm: Linh kiện inox công nghiệp',
      });
    });
    expect(patches.length).toBeGreaterThanOrEqual(4);
  });

  it('strips all 4 PII categories from post-intake studio chat turns, localStorage, /aop save payloads, and background /aop/understand & /aop/advise calls', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    (global as unknown as { fetch: unknown }).fetch = jest.fn();
    jest.spyOn(request, 'authenticatedFetch').mockImplementation(async (url, init) => {
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url, body });
      if (url.endsWith('/aop/advise')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ answer: 'Tiền đủ chi đang ổn.', source: 'ai' }),
        } as Response;
      }
      if (url.endsWith('/aop/understand')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ intent: 'other', updates: [], source: 'ai' }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => body } as Response;
    });

    const host: CeoCompany = {
      id: '65f000000000000000000088',
      name: 'Cơ khí Minh Hùng',
      industry: 'manufacturing',
      region: 'Hải Phòng',
      headcount: 30,
      revenueLastYear: 12_000_000_000,
      cashOnHand: 1_500_000_000,
      monthlyFixedCost: 180_000_000,
      description: 'Gia công chi tiết máy',
      roles: [],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const qc = makeQueryClient();
    function Wrapper() {
      const [co] = useState(host);
      return (
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/chat']}>
            <CeoProvider
              company={co}
              mode="demo"
              askAdvisor={jest.fn()}
              attachFile={jest.fn()}
              theme="light"
              setTheme={jest.fn()}
              toggleTheme={jest.fn()}
            >
              <AopGraphProvider hostCompany={co}>
                <LiquidSidebar
                  company={co}
                  route={{ screen: 'chat' }}
                  largeFont={false}
                  onToggleLargeFont={jest.fn()}
                  onOpenSettings={jest.fn()}
                />
                <CeoChatIntakeStudio />
              </AopGraphProvider>
            </CeoProvider>
          </MemoryRouter>
        </QueryClientProvider>
      );
    }

    render(<Wrapper />);
    fireEvent.change(screen.getByLabelText(COMPOSER), {
      target: { value: 'Cơ khí Minh Hùng ở Hải Phòng, 30 người, gia công chi tiết máy.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu cùng quân sư' }));
    const studioInput = await screen.findByLabelText(STUDIO_INPUT);
    calls.length = 0;

    // 1. Send a question with all 4 PII categories (triggers /aop save + /aop/advise)
    const piiQuestion =
      'Có nên mua máy mới không, gửi cho Nguyễn Văn An qua email an.nguyen@personal.vn, SĐT 0909888777 kèm chân dung portrait.jpg?';
    await act(async () => {
      fireEvent.change(studioInput, { target: { value: piiQuestion } });
      fireEvent.submit(studioInput.closest('form') as HTMLFormElement);
    });

    // 2. Send a statement with all 4 PII categories (triggers /aop save + /aop/understand)
    const piiCommand =
      'Đổi giả định thu tiền 45 ngày, liên hệ chị Lan 0912345678 lan@gmail.com avatar.png';
    await act(async () => {
      fireEvent.change(studioInput, { target: { value: piiCommand } });
      fireEvent.submit(studioInput.closest('form') as HTMLFormElement);
    });

    await waitFor(() => {
      expect(calls.some((c) => c.url.endsWith('/aop/advise'))).toBe(true);
      expect(calls.some((c) => c.url.endsWith('/aop/understand'))).toBe(true);
    });

    const forbidden = [
      'Nguyễn Văn An',
      'an.nguyen@personal.vn',
      '0909888777',
      'portrait.jpg',
      'chị Lan',
      '0912345678',
      'lan@gmail.com',
      'avatar.png',
    ];
    const networkDump = JSON.stringify(calls);
    const localDump = window.localStorage.getItem(`cos-aop-v1:${host.id}`) ?? '';
    const domDump = document.body.textContent ?? '';
    for (const token of forbidden) {
      expect(networkDump).not.toContain(token);
      expect(localDump).not.toContain(token);
      expect(domDump).not.toContain(token);
    }
  });

  it('isolates the 11/11 sample preview so it never overwrites localStorage, never posts /aop, and restores the active company on exit', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    (global as unknown as { fetch: unknown }).fetch = jest.fn();
    jest.spyOn(request, 'authenticatedFetch').mockImplementation(async (url, init) => {
      calls.push({ url, method: init?.method });
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    const activeHost: CeoCompany = {
      id: '65f000000000000000000091',
      name: 'Nhà thuốc Tâm An',
      industry: 'retail_fnb',
      region: 'Đà Nẵng',
      headcount: 14,
      revenueLastYear: 9_000_000_000,
      cashOnHand: 700_000_000,
      monthlyFixedCost: 95_000_000,
      description: 'Bán lẻ dược phẩm',
      roles: [],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chat']}>
          <CeoProvider
            company={activeHost}
            mode="demo"
            askAdvisor={jest.fn()}
            attachFile={jest.fn()}
            theme="light"
            setTheme={jest.fn()}
            toggleTheme={jest.fn()}
          >
            <AopGraphProvider hostCompany={activeHost}>
              <LiquidSidebar
                company={activeHost}
                route={{ screen: 'chat' }}
                largeFont={false}
                onToggleLargeFont={jest.fn()}
                onOpenSettings={jest.fn()}
              />
              <CeoChatIntakeStudio />
            </AopGraphProvider>
          </CeoProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    calls.length = 0;
    fireEvent.click(screen.getByRole('button', { name: /^Xem mẫu đã hoàn tất/ }));

    expect(screen.getByText('Phiên mẫu minh họa')).toBeInTheDocument();
    expect(
      screen.getByText(/Thanh bên trái giữ trọn bộ 11\/11 tài liệu đã chốt/),
    ).toBeInTheDocument();

    // Open one document inside the sample preview and confirm still zero writes to localStorage or /aop POST
    fireEvent.click(screen.getAllByRole('button', { name: /^Mở cạnh chat: / })[0]);
    expect(screen.getByText(/Đang xem bộ mẫu minh họa/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(window.localStorage.getItem(`cos-aop-v1:${activeHost.id}`)).toBeNull();

    // Exit sample preview -> returns cleanly to Start with active company untouched and 0/11 confirmed
    fireEvent.click(screen.getByRole('button', { name: 'Thoát xem mẫu' }));
    expect(screen.getByLabelText(COMPOSER)).toBeInTheDocument();
    expect(window.localStorage.getItem(`cos-aop-v1:${activeHost.id}`)).toBeNull();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });
});
