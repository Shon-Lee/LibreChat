import * as XLSX from 'xlsx';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { aop, request } from 'librechat-data-provider';
import type { CeoCompany, CeoCompanyInput, CeoCompanyPatch } from 'librechat-data-provider';
import { AopGraphProvider } from '../aop';
import { CeoChatIntakeStudio } from '../intake';
import LiquidSidebar from '../LiquidSidebar';
import ChatScreen from '../chat/ChatScreen';
import { CeoProvider } from '../context';
import mockViTranslations from '~/locales/vi/translation.json';
import CeoApp from '../index';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => (mockViTranslations as Record<string, string>)[key] ?? key,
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

describe('CEO OS intake audit fixes Round 2 (Start entry, Decision 1 own-data persistence, M3/M4 sync, m2-m6 resilience)', () => {
  jest.setTimeout(90000);

  beforeEach(() => {
    window.localStorage.clear();
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal =
        HTMLDialogElement.prototype.showModal ||
        function showModal(this: HTMLDialogElement) {
          this.setAttribute('open', '');
        };
      HTMLDialogElement.prototype.close =
        HTMLDialogElement.prototype.close ||
        function close(this: HTMLDialogElement) {
          this.removeAttribute('open');
        };
    }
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

  it('zero-company account opens Start, attaches idempotencyKey (m2), syncs known fields without 0-overwrite, and handles Settings rename without stale data (M4) or failed-PATCH lockup (m3)', async () => {
    const serverCompanies: CeoCompany[] = [];
    const byIdemKey = new Map<string, CeoCompany>();
    const createdInputs: CeoCompanyInput[] = [];
    const patches: Array<{ id: string; patch: CeoCompanyPatch }> = [];
    const aopSaves: Array<{ url: string; body: Record<string, unknown> }> = [];
    let failNextPatch = false;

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
        if (input.idempotencyKey && byIdemKey.has(input.idempotencyKey)) {
          return byIdemKey.get(input.idempotencyKey) as never;
        }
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
        if (input.idempotencyKey) {
          byIdemKey.set(input.idempotencyKey, created);
        }
        return created as never;
      }
      return {} as never;
    });
    jest.spyOn(request, 'patch').mockImplementation(async (url: string, data?: unknown) => {
      if (failNextPatch) {
        failNextPatch = false;
        throw new Error('transient network failure');
      }
      const m = url.match(/\/api\/ceo\/companies\/([^/]+)$/);
      const companyId = m ? m[1] : '';
      const patch = (data ?? {}) as CeoCompanyPatch;
      patches.push({ id: companyId, patch });
      const idx = serverCompanies.findIndex((c) => c.id === companyId);
      const cur = serverCompanies[idx];
      const updated: CeoCompany = {
        ...cur,
        ...patch,
        updatedAt: `2026-12-10T01:00:0${patches.length}.000Z`,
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

    const composer = await screen.findByLabelText(COMPOSER);
    expect(composer).toBeInTheDocument();
    expect(screen.queryByText(mockViTranslations.com_cos_onboard_title)).not.toBeInTheDocument();

    // Decision 1: Company name "Phở Nguyễn Văn Bình" is stored intact (never stripped)
    fireEvent.change(composer, {
      target: { value: 'Phở Nguyễn Văn Bình, 25 nhân sự' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu cùng quân sư' }));

    await screen.findByLabelText(SIDEBAR);
    expect(createdInputs).toHaveLength(1);
    expect(createdInputs[0]?.idempotencyKey).toMatch(/^cos-idem-/);
    // MN-5: idempotency key is cleared from localStorage after successful zero-company creation
    expect(window.localStorage.getItem('cos-zero-create-idem')).toBeNull();
    // m6: no archive key is ever written under the zero-company draft ID
    expect(window.localStorage.getItem(`cos-aop-v1:${aop.ZERO_COMPANY_DRAFT_ID}:prev`)).toBeNull();
    expect(serverCompanies[0]).toMatchObject({
      id: '65f000000000000000000abc',
      name: 'Phở Nguyễn Văn Bình',
      headcount: 25,
    });

    // m3: simulate one failed PATCH on cash, then save spend -> cash + spend both retry & land!
    failNextPatch = true;
    const month = screen.getByRole('region', { name: 'Tiền tháng này' });
    fireEvent.change(within(month).getByLabelText(/trong tài khoản và két/), {
      target: { value: '800 triệu' },
    });
    fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));
    fireEvent.change(within(month).getByLabelText(/lương, tiền thuê/), {
      target: { value: '120 triệu' },
    });
    fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));

    const understood = screen.getByRole('region', { name: /^App đang hiểu về / });
    fireEvent.click(within(understood).getByRole('button', { name: 'TP.HCM' }));
    const prodInput = within(understood).getByLabelText(
      'Công ty bán những sản phẩm hoặc dịch vụ chính nào?',
    );
    fireEvent.change(prodInput, { target: { value: 'Phở bò truyền thống' } });
    fireEvent.click(within(understood).getByRole('button', { name: 'Ghi nhận' }));

    const estNote = screen.getByRole('note', { name: 'Số đang ước' });
    fireEvent.click(within(estNote).getByRole('button', { name: 'Sửa doanh thu năm trước' }));
    const revInput = within(estNote).getByRole('textbox');
    fireEvent.change(revInput, { target: { value: '15 tỷ' } });
    fireEvent.click(within(estNote).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(serverCompanies[0]).toMatchObject({
        name: 'Phở Nguyễn Văn Bình',
        industry: 'retail_fnb',
        region: 'TP.HCM',
        headcount: 25,
        revenueLastYear: 15_000_000_000,
        cashOnHand: 800_000_000,
        monthlyFixedCost: 120_000_000,
        description: expect.stringContaining('Sản phẩm: Phở bò truyền thống'),
      });
    });

    // M4: Rename in Settings -> header & Studio sidebar show new name immediately; second save keeps new values
    fireEvent.click(screen.getByRole('button', { name: 'Cài đặt doanh nghiệp' }));
    const dialog = await screen.findByRole('dialog');
    const nameField = within(dialog).getByLabelText(mockViTranslations.com_cos_co_name);
    fireEvent.change(nameField, { target: { value: 'Phở Nguyễn Văn Bình Mới' } });
    fireEvent.click(within(dialog).getByRole('button', { name: mockViTranslations.com_cos_save }));

    await waitFor(() => {
      expect(serverCompanies[0]?.name).toBe('Phở Nguyễn Văn Bình Mới');
      expect(document.title).toContain('Phở Nguyễn Văn Bình Mới');
    });
    expect(
      within(screen.getByLabelText(SIDEBAR)).getByText('Phở Nguyễn Văn Bình Mới'),
    ).toBeInTheDocument();

    // Open Settings a second time and save without edits -> must post the NEW name, never the stale old name
    const patchesBeforeSecondSave = patches.length;
    fireEvent.click(screen.getByRole('button', { name: 'Cài đặt doanh nghiệp' }));
    const dialog2 = await screen.findByRole('dialog');
    expect(
      (within(dialog2).getByLabelText(mockViTranslations.com_cos_co_name) as HTMLInputElement)
        .value,
    ).toBe('Phở Nguyễn Văn Bình Mới');
    fireEvent.click(within(dialog2).getByRole('button', { name: mockViTranslations.com_cos_save }));
    await waitFor(() => {
      expect(patches.length).toBeGreaterThan(patchesBeforeSecondSave);
    });
    expect(patches[patches.length - 1]?.patch.name).toBe('Phở Nguyễn Văn Bình Mới');
  });

  it('M3 + Decision 1 + M1 + M2: preserves existing CeoCompany positive figures without 0-overwrites and keeps own names, money (84.000.000.000 đ) and places (Bà Rịa - Vũng Tàu) intact in user storage', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const patches: CeoCompanyPatch[] = [];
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
      name: 'Phở Nguyễn Văn Bình',
      industry: 'retail_fnb',
      customIndustry: 'Chuỗi phở gia truyền',
      region: 'Bà Rịa - Vũng Tàu',
      headcount: 25,
      revenueLastYear: 12_000_000_000,
      cashOnHand: 1_500_000_000,
      monthlyFixedCost: 180_000_000,
      description: 'Bán phở bò gia truyền',
      roles: [],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const syncHost = jest.fn(async (_id: string, patch: CeoCompanyPatch) => {
      patches.push(patch);
      return { ...host, ...patch, updatedAt: '2026-12-10T02:00:00.000Z' };
    });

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
              <AopGraphProvider hostCompany={co} onSyncHostCompany={syncHost}>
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
    // Start submit with only name -> revenue/cash/fixedCost/staff are estimated by industry, NOT known!
    fireEvent.change(screen.getByLabelText(COMPOSER), {
      target: { value: 'Phở Nguyễn Văn Bình ở Bà Rịa - Vũng Tàu' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu cùng quân sư' }));
    const studioInput = await screen.findByLabelText(STUDIO_INPUT);

    // M3: None of the PATCHes (if any) may overwrite headcount/revenue/cash/fixedCost with 0 or region/description with ""
    for (const p of patches) {
      expect(p.headcount).not.toBe(0);
      expect(p.revenueLastYear).not.toBe(0);
      expect(p.cashOnHand).not.toBe(0);
      expect(p.monthlyFixedCost).not.toBe(0);
      expect(p.region).not.toBe('');
      expect(p.description).not.toBe('');
    }

    const ownMessage =
      'Đổi giả định thu tiền 45 ngày, doanh thu 84.000.000.000 đ tại Bà Rịa - Vũng Tàu, người phụ trách Nguyễn Văn An 0909888777';
    await act(async () => {
      fireEvent.change(studioInput, { target: { value: ownMessage } });
      fireEvent.submit(studioInput.closest('form') as HTMLFormElement);
    });

    const localDump = window.localStorage.getItem(`cos-aop-v1:${host.id}`) ?? '';
    expect(localDump).toContain('Phở Nguyễn Văn Bình');
    expect(localDump).toContain('84.000.000.000 đ');
    expect(localDump).toContain('Bà Rịa - Vũng Tàu');
    expect(localDump).toContain('Nguyễn Văn An');
    expect(localDump).toContain('0909888777');
    expect(calls.some((c) => c.url.endsWith('/aop'))).toBe(true);
  });

  it('m4 + m5: shows error & preserves typed 8-field text when company create fails, and supports Excel (.xlsx) upload inside 11/11 sample preview without touching real company', async () => {
    const ingestCalls: string[] = [];
    const aopSaves: string[] = [];
    (global as unknown as { fetch: unknown }).fetch = jest.fn();

    jest.spyOn(request, 'post').mockImplementation(async () => {
      throw new Error('500 create failed');
    });
    jest.spyOn(request, 'authenticatedFetch').mockImplementation(async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/aop/ingest')) {
        ingestCalls.push(url);
        const body = JSON.parse(String(init.body)) as { base64?: string; sourceName?: string };
        const buf = Buffer.from(body.base64 ?? '', 'base64');
        const wb = XLSX.read(buf, { type: 'buffer' });
        const matrix = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
          header: 1,
          raw: true,
          defval: '',
        }) as unknown[][];
        const parsed = aop.parseIntakeSpreadsheetMatrix(body.sourceName ?? 'sample.xlsx', matrix);
        return { ok: true, status: 200, json: async () => parsed } as Response;
      }
      if (init?.method === 'POST' && url.endsWith('/aop')) {
        aopSaves.push(url);
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chat']}>
          <CeoApp />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByLabelText(COMPOSER);

    // m4: Open 8-field modal on zero-company account, fill 8 fields, submit while create fails -> error shown, typed text preserved!
    fireEvent.click(screen.getByRole('button', { name: /Đã có sẵn sổ sách/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));
    const inputs = within(dialog).getAllByRole('textbox') as HTMLInputElement[];
    const values = ['Xưởng Gốm Bát Tràng', '12', '28', '0,15', '1,2', '0,8', '18', '50'];
    inputs.forEach((el, idx) => {
      fireEvent.change(el, { target: { value: values[idx] } });
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }));

    const errAlert = await within(dialog).findByRole('alert');
    expect(errAlert).toHaveTextContent('Chưa tạo được hồ sơ doanh nghiệp trên máy chủ');
    // MN-5: While create failed, idempotency key stays stored for safe retry
    const pendingIdemKey = window.localStorage.getItem('cos-zero-create-idem');
    expect(pendingIdemKey).toMatch(/^cos-idem-/);
    expect((within(dialog).getAllByRole('textbox')[0] as HTMLInputElement).value).toBe(
      'Xưởng Gốm Bát Tràng',
    );
    expect(aopSaves).toHaveLength(0);

    // Discard draft and close modal
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Bỏ bản nháp và đóng' }));

    // m5: Enter 11/11 sample preview, open books dialog, upload .xlsx -> calls /sample-preview/aop/ingest (200) and stays isolated in preview!
    fireEvent.click(screen.getByRole('button', { name: /^Xem mẫu đã hoàn tất/ }));
    expect(screen.getByText('Phiên mẫu minh họa')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^Mở cạnh chat: / })[0]);
    fireEvent.click(
      within(screen.getByLabelText(SIDEBAR)).getByRole('button', { name: 'Sổ sách' }),
    );

    const previewDialog = await screen.findByRole('dialog');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Chỉ tiêu', 'Giá trị'],
      ['Tên doanh nghiệp', 'Bao Bì Phú An'],
      ['Doanh thu năm trước (tỷ)', 210],
      ['Tỷ lệ lãi gộp (%)', 24],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'TongHop');
    const xlsxBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsxFile = new File([xlsxBuf], 'phu-an-update.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    if (typeof xlsxFile.arrayBuffer !== 'function') {
      Object.defineProperty(xlsxFile, 'arrayBuffer', {
        value: async () => xlsxBuf,
      });
    }

    const fileInput = previewDialog.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [xlsxFile] } });
    });
    expect(
      await within(previewDialog).findByText(/Đã chọn phu-an-update\.xlsx/),
    ).toBeInTheDocument();
    expect(ingestCalls).toContain('/api/ceo/companies/sample-preview/aop/ingest');

    fireEvent.click(within(previewDialog).getByRole('button', { name: 'Đọc sổ và mở tài liệu' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Đang xem bộ mẫu minh họa/)).toBeInTheDocument();
    expect(aopSaves).toHaveLength(0);
  });

  it('Round 7 M-2: shows the Vietnamese ceo_seed_unavailable text with Retry and preserved draft in ChatScreen, and shows the intake fallback notice on 503 ceo_seed_unavailable while keeping other errors silent', async () => {
    const host: CeoCompany = {
      id: '65f000000000000000000099',
      name: 'Bao Bì Phú An',
      industry: 'manufacturing',
      region: 'TP.HCM',
      headcount: 40,
      revenueLastYear: 30_000_000_000,
      cashOnHand: 3_000_000_000,
      monthlyFixedCost: 400_000_000,
      description: 'Sản xuất thùng carton',
      roles: [],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };
    const threadId = '65f0000000000000000000aa';

    jest.spyOn(request, 'get').mockImplementation(async (url: string) => {
      if (url.endsWith('/threads')) {
        return {
          items: [
            {
              id: threadId,
              companyId: host.id,
              title: 'Hỏi quân sư',
              messages: [
                {
                  id: 'm0',
                  role: 'advisor',
                  text: 'Chào anh/chị.',
                  fileIds: [],
                  createdAt: '2026-12-10T00:00:00.000Z',
                },
              ],
              createdAt: '2026-12-10T00:00:00.000Z',
              updatedAt: '2026-12-10T00:00:00.000Z',
            },
          ],
        } as never;
      }
      if (url.endsWith(`/threads/${threadId}`)) {
        return {
          id: threadId,
          companyId: host.id,
          title: 'Hỏi quân sư',
          messages: [
            {
              id: 'm0',
              role: 'advisor',
              text: 'Chào anh/chị.',
              fileIds: [],
              createdAt: '2026-12-10T00:00:00.000Z',
            },
          ],
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        } as never;
      }
      return { company: host, plan: null, pendingPlan: null, weekly: null } as never;
    });

    // 1. ChatScreen path: stream returns 503 { code: 'ceo_seed_unavailable' } (message omitted to prove client translation key mapping)
    let streamCalls = 0;
    (global as unknown as { fetch: unknown }).fetch = jest.fn(async () => {
      streamCalls += 1;
      return {
        ok: false,
        status: 503,
        json: async () => ({ code: 'ceo_seed_unavailable' }),
      } as Response;
    });

    const qcChat = makeQueryClient();
    const { unmount: unmountChat } = render(
      <QueryClientProvider client={qcChat}>
        <MemoryRouter initialEntries={[`/chat/${threadId}`]}>
          <CeoProvider
            company={host}
            mode="ai"
            askAdvisor={jest.fn()}
            attachFile={jest.fn()}
            theme="light"
            setTheme={jest.fn()}
            toggleTheme={jest.fn()}
          >
            <ChatScreen
              threadId={threadId}
              historyOpen={false}
              onHistoryOpen={jest.fn()}
              takePending={() => null}
            />
          </CeoProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const chatBox = await screen.findByRole('textbox');
    fireEvent.change(chatBox, { target: { value: 'Kiểm tra dòng tiền quý 1' } });
    fireEvent.click(screen.getByRole('button', { name: mockViTranslations.com_cos_send }));

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent(
      'Máy chủ chưa sẵn sàng để hỏi trợ lý an toàn. Câu hỏi vẫn còn trong ô nhập, anh/chị bấm Thử lại sau ít phút.',
    );
    expect((chatBox as HTMLTextAreaElement).value).toBe('Kiểm tra dòng tiền quý 1');
    const retryBtn = within(alertBanner).getByRole('button', {
      name: mockViTranslations.com_cos_retry,
    });
    expect(retryBtn).toBeInTheDocument();
    fireEvent.click(retryBtn);
    await waitFor(() => expect(streamCalls).toBe(2));
    unmountChat();

    // 2. Intake / Studio path: 500 stays silent; 503 ceo_seed_unavailable shows the localized intake notice
    let intakeStatus = 500;
    let intakeCode = 'CEO_INTERNAL';
    jest.spyOn(request, 'authenticatedFetch').mockImplementation(async (url) => {
      if (url.endsWith('/aop/understand') || url.endsWith('/aop/advise')) {
        return {
          ok: false,
          status: intakeStatus,
          json: async () => ({ code: intakeCode }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });

    const qcIntake = makeQueryClient();
    render(
      <QueryClientProvider client={qcIntake}>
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
            <AopGraphProvider hostCompany={host} onSyncHostCompany={jest.fn(async () => host)}>
              <CeoChatIntakeStudio />
            </AopGraphProvider>
          </CeoProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(COMPOSER), {
      target: { value: 'Bao Bì Phú An ở TP.HCM, xưởng 40 người' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu cùng quân sư' }));
    const studioInput = await screen.findByLabelText(STUDIO_INPUT);

    // 500 error -> silent fallback, no seed notice
    await act(async () => {
      fireEvent.change(studioInput, { target: { value: 'Có nên mua thêm máy in mới không?' } });
      fireEvent.submit(studioInput.closest('form') as HTMLFormElement);
    });
    expect(
      screen.queryByText(mockViTranslations.com_cos_intake_seed_unavailable),
    ).not.toBeInTheDocument();

    // 503 ceo_seed_unavailable -> shows plain fallback notice
    intakeStatus = 503;
    intakeCode = 'ceo_seed_unavailable';
    await act(async () => {
      fireEvent.change(studioInput, { target: { value: 'Có nên mở thêm kho mới không?' } });
      fireEvent.submit(studioInput.closest('form') as HTMLFormElement);
    });
    expect(
      await screen.findByText(mockViTranslations.com_cos_intake_seed_unavailable),
    ).toBeInTheDocument();
  });
});
