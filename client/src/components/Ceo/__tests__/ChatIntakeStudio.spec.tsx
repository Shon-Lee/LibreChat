import { getDefaultStore } from 'jotai';
import { aop } from 'librechat-data-provider';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { AopGraphProvider, DataIntakeModal, useAopGraph } from '../aop';
import { CeoChatIntakeStudio } from '../intake';
import LiquidSidebar from '../LiquidSidebar';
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

const BOOKS_DIALOG = 'Nhập nhanh từ sổ sách có sẵn';

/** The old demo sites left the front-door links but still open when typed. */
function typeSite(site: string) {
  const composer = screen.getByLabelText('Dán website, gửi file, hoặc kể về công ty anh/chị');
  fireEvent.change(composer, { target: { value: site } });
  fireEvent.keyDown(composer, { key: 'Enter' });
}
const SIDEBAR = /^Danh sách 11 tài liệu/;

/** jsdom's File has no text(), which the in-browser CSV reader relies on. */
function csvFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
  return file;
}

const EIGHT_VALUES: Record<aop.FactKey, string> = {
  name: 'Tiệm Cà Phê Độc Lập',
  revenue: '3',
  grossMargin: '55',
  fixedCost: '0,2',
  cash: '0',
  wc: '5',
  staff: '0',
  volume: '120',
};

const hostPhuAn: CeoCompany = {
  id: '65f000000000000000000099',
  name: aop.buildPreset('phu-an').name,
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 214,
  revenueLastYear: 186_400_000_000,
  cashOnHand: 29_000_000_000,
  monthlyFixedCost: 1_650_000_000,
  description: 'Sản xuất bao bì carton',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

/** Test-only readout of the plan the provider is evaluating. */
function ArchetypeProbe() {
  const { company } = useAopGraph();
  return <output data-testid="aop-archetype">{company.archetype}</output>;
}

function renderIntakeApp(extra: ReactNode = null) {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <CeoProvider
        company={hostPhuAn}
        mode="demo"
        askAdvisor={jest.fn()}
        attachFile={jest.fn()}
        theme="light"
        setTheme={jest.fn()}
        toggleTheme={jest.fn()}
      >
        <AopGraphProvider hostCompany={hostPhuAn}>
          <div style={{ display: 'flex', height: 900, width: 1440 }}>
            <LiquidSidebar
              company={hostPhuAn}
              route={{ screen: 'chat' }}
              largeFont={false}
              onToggleLargeFont={jest.fn()}
              onOpenSettings={jest.fn()}
            />
            <CeoChatIntakeStudio />
            <DataIntakeModal />
            {extra}
          </div>
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

describe('CEO OS Chat-First Intake v2 & 11 Standalone Artifacts Studio (Client)', () => {
  jest.setTimeout(120000);

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('goes from a website straight to Hôm nay, answers Tiền tháng này, then builds & confirms Hôm nay -> syncs customized 2,5-month threshold to Trò chuyện và dữ liệu -> preserves confirmed status on books upload', async () => {
    renderIntakeApp();

    // Screen 01: minimal front door, no artifact sidebar competing
    expect(
      screen.getByRole('heading', { name: /Bắt đầu kế hoạch năm bằng một cuộc trò chuyện/i }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(SIDEBAR)).not.toBeInTheDocument();

    // Enter the sample website
    typeSite('baobiphuan.vn');

    // No summary to confirm and no eight questions: Studio opens on Hôm nay
    const sidebar = await screen.findByLabelText(SIDEBAR);
    expect(screen.queryByRole('button', { name: 'Đúng' })).not.toBeInTheDocument();
    const understood = screen.getByRole('region', { name: /^App đang hiểu về / });
    expect(understood).toHaveTextContent('đoán từ website');
    expect(understood).toHaveTextContent('ước theo ngành');

    // Tiền tháng này asks one number at a time, each with why and a way out
    const month = screen.getByRole('region', { name: 'Tiền tháng này' });
    expect(within(month).getByRole('status')).toHaveTextContent('Chưa đủ số để kết luận');
    // Cash is asked once, in the Quân sư column; the card shows it waiting there.
    expect(within(month).getByText('Chờ anh/chị trả lời ở cột Quân sư')).toBeInTheDocument();
    const cashAsk = screen.getByLabelText(/két và tài khoản ngân hàng/);
    fireEvent.change(cashAsk, { target: { value: '3 tỷ' } });
    fireEvent.click(
      within(cashAsk.closest('form') as HTMLElement).getByRole('button', { name: 'Lưu' }),
    );
    fireEvent.change(within(month).getByLabelText(/lương, tiền thuê/), {
      target: { value: '1,5 tỷ' },
    });
    fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));
    fireEvent.click(within(month).getByRole('button', { name: 'Chưa biết' }));
    fireEvent.click(within(month).getByRole('button', { name: 'Chưa biết' }));
    expect(within(month).getByRole('status')).toHaveTextContent(
      'Đủ để trả lương và chi cố định tháng này, còn dư 1,5 tỷ.',
    );
    expect(within(sidebar).getByText('Góc nhìn điều hành')).toBeInTheDocument();
    expect(within(sidebar).getByText('Kế hoạch năm (7 bảng)')).toBeInTheDocument();
    expect(within(sidebar).queryByText(/chưa làm|đang làm/)).not.toBeInTheDocument();
    expect(screen.getByText('Tài liệu này để làm gì')).toBeInTheDocument();

    // Answer Hôm nay build question with "Thận trọng 2,5 tháng"
    fireEvent.click(screen.getByRole('button', { name: 'Thận trọng 2,5 tháng' }));

    // Verify threshold reason dynamically updated to 2,5 tháng (not stale 2 tháng)
    expect(
      screen.getByText(/Giữ tối thiểu 2,5 tháng chi phí vận hành và nguyên liệu/i),
    ).toBeInTheDocument();

    // Chốt is optional and only records a date in the sidebar
    expect(screen.queryByText(/Xác nhận và lưu vào danh sách/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chốt bản này' }));
    const todayItem = sidebar.querySelector<HTMLElement>('[data-select-artifact="today"]');
    expect(within(todayItem as HTMLElement).getByText(/^chốt /)).toBeInTheDocument();
    expect(screen.getByText(/^Đã chốt ngày /)).toBeInTheDocument();

    // Jump directly to standalone "Trò chuyện và dữ liệu" and verify live 2,5 tháng goal-seek sync
    fireEvent.click(within(sidebar).getByRole('button', { name: /Trò chuyện và dữ liệu/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /Mở kèm bài dò ngược khi giá đầu vào tăng 12%/i }),
    );
    expect(
      screen.getByText(
        /Bài toán dò ngược hạn thu tiền theo ngưỡng tiền mặt đang đặt \(>= 2,5 tháng\)/i,
      ),
    ).toBeInTheDocument();

    // Jump directly to standalone Sheet 6 ("6. Tiền mặt và lãi lỗ")
    fireEvent.click(within(sidebar).getByRole('button', { name: /6\. Tiền mặt và lãi lỗ/i }));
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Bảng 6: Đối chiếu bản chốt đầu năm với lãi lỗ và tiền mặt 12 tháng/i,
      }),
    ).toBeInTheDocument();

    // Upload a CSV sales book through "Sổ sách" and verify Hôm nay stays confirmed
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Sổ sách' }));
    const dialog = screen.getByRole('dialog', { name: BOOKS_DIALOG });
    const books = csvFile(
      'so-ban-hang.csv',
      [
        'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm',
        'Thùng carton xuất khẩu,10000000,12500000,15000,11000,Chủ lực',
      ].join('\n'),
    );
    fireEvent.change(within(dialog).getByLabelText('Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA'), {
      target: { files: [books] },
    });
    expect(await within(dialog).findByRole('status')).toHaveTextContent(/so-ban-hang\.csv/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đọc sổ và mở tài liệu' }));
    expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();

    expect(within(todayItem as HTMLElement).getByText(/^chốt /)).toBeInTheDocument();
    const todaySbBtn = sidebar.querySelector('[data-select-artifact="today"]');
    expect(todaySbBtn?.getAttribute('data-status')).toBe('confirmed');
  });

  it('preserves 0 employees in the fallback 8-number form and starts Hôm nay waiting on its first build question', async () => {
    renderIntakeApp();

    fireEvent.click(screen.getByRole('button', { name: /Đã có sẵn sổ sách\?/i }));
    const dialog = screen.getByRole('dialog', { name: BOOKS_DIALOG });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));

    aop.QUESTION_ORDER.forEach((key, idx) => {
      fireEvent.change(within(dialog).getByLabelText(new RegExp(`^${idx + 1}\\. `)), {
        target: { value: EIGHT_VALUES[key] },
      });
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }));

    // Starts Hôm nay in 'questioning': cash and monthly spend from the form already answer
    // Tiền tháng này, so it asks receivables next, and its own chips follow
    const sidebar = await screen.findByLabelText(SIDEBAR);
    const todayBtn = sidebar.querySelector('[data-select-artifact="today"]');
    expect(todayBtn?.getAttribute('data-status')).toBe('questioning');
    const month = screen.getByRole('region', { name: 'Tiền tháng này' });
    expect(within(month).getByRole('status')).toHaveTextContent(
      'Thiếu 200 triệu để trả lương và chi cố định tháng này.',
    );
    expect(within(month).getByLabelText(/Khách đang nợ/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Giữ mức ngành hiện tại / })).toBeNull();
    fireEvent.click(within(month).getByRole('button', { name: 'Chưa biết' }));
    fireEvent.click(within(month).getByRole('button', { name: 'Chưa biết' }));
    expect(screen.getByRole('button', { name: /^Giữ mức ngành hiện tại / })).toBeInTheDocument();

    // Open Sheet 5, answer its build question, and confirm 0 nhân sự was preserved (never coerced to 1)
    fireEvent.click(within(sidebar).getByRole('button', { name: /5\. Chi phí và nhân sự/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Không rõ, ước theo ngành giúp' }));
    expect(screen.getByText(/Tổng nhân sự cuối năm:/i).parentElement?.textContent).toContain('0');
  });

  it.each([
    ['baobiphuan.vn', 'manufacturing_b2b'],
    ['anhngusaomai.edu.vn', 'service_education'],
    ['lời kể mẫu', 'trade_retail'],
  ])('opens the %s demo on the matching industry plan', async (link, archetype) => {
    renderIntakeApp(<ArchetypeProbe />);

    if (link === 'lời kể mẫu') {
      fireEvent.click(screen.getByRole('button', { name: link }));
    } else {
      typeSite(link);
    }

    await screen.findByLabelText(SIDEBAR);
    expect(screen.getByRole('region', { name: 'Tiền tháng này' })).toBeInTheDocument();
    expect(screen.getByTestId('aop-archetype')).toHaveTextContent(archetype);
  });

  it('opens any document out of order with its purpose and one question, then advises from the company numbers with 2-3 options', async () => {
    renderIntakeApp();
    typeSite('baobiphuan.vn');
    const sidebar = await screen.findByLabelText(SIDEBAR);

    // Jump straight to Sheet 6 without touching the earlier documents
    fireEvent.click(within(sidebar).getByRole('button', { name: /6\. Tiền mặt và lãi lỗ/i }));
    expect(screen.getByText(/tháng nào có thể thiếu tiền/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Lựa chọn cho 6\. Tiền mặt/ })).toBeInTheDocument();
    expect(screen.queryByText('Nhận xét từ số của công ty')).not.toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Số đang ước' })).toHaveTextContent(
      /^Đang ước: doanh thu năm trước/,
    );
    // The sheet asks for the base fact it needs, with a way to keep the estimate for now
    expect(screen.getByRole('button', { name: 'Để sau, tạm dùng số ước' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Không rõ, ước theo ngành giúp' }));
    expect(screen.getByText('Nhận xét từ số của công ty')).toBeInTheDocument();
    const notes = document.querySelector('.ci-advice-notes');
    expect(notes?.textContent).not.toMatch(/NaN|undefined|Infinity/);
    const options = within(screen.getByRole('group', { name: 'Lựa chọn tiếp theo' })).getAllByRole(
      'button',
    );
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(options.length).toBeLessThanOrEqual(3);

    // A suggestion, not a push: the next document opens only on click and nothing gets confirmed
    const next = screen.getByRole('button', { name: /^Nên xem tiếp: / });
    fireEvent.click(next);
    expect(screen.getByText('Tài liệu này để làm gì')).toBeInTheDocument();
    expect(sidebar.querySelector('[data-status="confirmed"]')).toBeNull();
  });

  it("shows the version 2 plan for a real company and asks next year's target in the chat", async () => {
    renderIntakeApp();
    typeSite('baobiphuan.vn');
    await screen.findByLabelText(SIDEBAR);

    const doc = document.querySelector('[data-plan2-doc]');
    expect(doc).not.toBeNull();
    expect(doc?.textContent).not.toMatch(/NaN|undefined|Infinity/);
    expect(screen.getByText('Bản này còn là bản nháp vì:')).toBeInTheDocument();
    // One banner for what is estimated and why it is a draft, inside the plan, as the samples show
    const banners = document.querySelectorAll('#ci-artifact-stage :is(.ci-est-banner, .p2-banner)');
    expect(banners).toHaveLength(1);
    expect(doc?.contains(banners[0])).toBe(true);
    expect(banners[0]).toHaveTextContent('Bản này còn là bản nháp vì:');

    const ask = document.querySelector<HTMLElement>('.p2-embed-ask');
    expect(ask).not.toBeNull();
    const card = within(ask as HTMLElement);
    expect(card.getByText(/chỉ anh\/chị biết/)).toBeInTheDocument();
    const before = ask?.textContent ?? '';
    fireEvent.change(card.getByRole('textbox'), { target: { value: '20%' } });
    fireEvent.click(card.getByRole('button', { name: 'Lưu' }));
    await waitFor(() =>
      expect(document.querySelector('.p2-embed-ask')?.textContent ?? '').not.toBe(before),
    );
  });

  it('keeps a cash range the owner tapped with the saved session, as a range', async () => {
    const CASH = /có sẵn khoảng bao nhiêu tiền mặt/;
    const { unmount } = renderIntakeApp();
    typeSite('baobiphuan.vn');
    await screen.findByLabelText(SIDEBAR);
    const card = within(document.querySelector<HTMLElement>('.p2-embed-ask') as HTMLElement);
    expect(card.getByText(CASH)).toBeInTheDocument();
    fireEvent.click(card.getByRole('button', { name: '10 đến 20 tỷ' }));
    await waitFor(() => expect(screen.queryByText(CASH)).not.toBeInTheDocument());

    unmount();
    renderIntakeApp();
    await screen.findByLabelText(SIDEBAR);
    expect(document.querySelector('[data-plan2-doc]')).not.toBeNull();
    expect(screen.queryByText(CASH)).not.toBeInTheDocument();
  });

  it('shows a tapped cash range as that range, tagged as chosen, on Hôm nay, the inputs and the chat', async () => {
    renderIntakeApp();
    typeSite('baobiphuan.vn');
    await screen.findByLabelText(SIDEBAR);
    const card = within(document.querySelector<HTMLElement>('.p2-embed-ask') as HTMLElement);
    fireEvent.click(card.getByRole('button', { name: '10 đến 20 tỷ' }));

    const month = await screen.findByRole('region', { name: 'Tiền tháng này' });
    const cashLine = within(month).getByText('Tiền đang có').closest('div') as HTMLElement;
    await waitFor(() => expect(cashLine).toHaveTextContent('10 đến 20 tỷ'));
    expect(cashLine).toHaveTextContent('Anh/chị chọn');

    fireEvent.click(screen.getByRole('button', { name: 'Thông tin gốc' }));
    const fact = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-fact-key="cash"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(fact).toHaveTextContent('10 đến 20 tỷ');
    expect(within(fact).getByText('Anh/chị chọn')).toBeInTheDocument();
    expect(fact).not.toHaveTextContent('Anh/chị nhập');
    const said = Array.from(document.querySelectorAll('.ci-msg-user'), (m) => m.textContent ?? '');
    const cashSaid = said.filter((t) => /^Tiền mặt/.test(t));
    expect(cashSaid).toHaveLength(1);
    expect(cashSaid[0]).toContain('10 đến 20 tỷ');
    expect(cashSaid[0]).not.toContain('Không rõ, ước theo ngành giúp');
    // Auto-estimated facts must never fabricate owner chat bubbles saying "Không rõ, ước theo ngành giúp"
    expect(said.filter((t) => t.includes('Không rõ, ước theo ngành giúp'))).toHaveLength(0);
  });

  it('keeps cash unestimated on Thông tin gốc until answered, and reconciles Sheet 6 baseline with plan2 cards', async () => {
    renderIntakeApp();
    fireEvent.click(screen.getByRole('button', { name: 'lời kể mẫu' }));
    const sidebar = await screen.findByLabelText(SIDEBAR);

    // Sheet 6 explains the difference between plan2 (with change cards) and the baseline detail table below
    fireEvent.click(within(sidebar).getByRole('button', { name: /6\. Tiền mặt và lãi lỗ/i }));
    const note = document.querySelector('.p2-legacy-note');
    expect(note).not.toBeNull();
    expect(note).toHaveTextContent(/mức nền trước khi cộng \d+ thẻ việc đổi/);

    // Thông tin gốc shows cash as missing (matching Hôm nay) and zero fabricated "Không rõ" owner bubbles
    fireEvent.click(screen.getByRole('button', { name: 'Thông tin gốc' }));
    const cashFact = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-fact-key="cash"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(cashFact).toHaveTextContent('Còn thiếu');
    expect(cashFact).not.toHaveTextContent('tỷ');
    const userBubbles = Array.from(
      document.querySelectorAll('.ci-msg-user'),
      (m) => m.textContent ?? '',
    );
    expect(userBubbles).toHaveLength(1);
    expect(userBubbles[0]).toContain('Minh Tâm');
    expect(userBubbles.some((t) => t.includes('Không rõ, ước theo ngành giúp'))).toBe(false);
  });

  it('collapses the document list to icons and keeps it so, with a resizable line between chat and document', async () => {
    const { unmount } = renderIntakeApp();
    typeSite('baobiphuan.vn');
    const sidebar = await screen.findByLabelText(SIDEBAR);
    expect(sidebar).not.toHaveAttribute('data-collapsed');

    const collapse = screen.getByRole('button', { name: 'Thu gọn danh sách tài liệu' });
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    expect(collapse).toHaveAttribute('aria-controls', sidebar.id);
    fireEvent.click(collapse);
    expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    const expand = screen.getByRole('button', { name: 'Mở rộng danh sách tài liệu' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    // Every document stays one click away while collapsed
    expect(within(sidebar).getByRole('button', { name: /6\. Tiền mặt và lãi lỗ/i })).toBeVisible();

    const handle = screen.getByRole('separator', { name: 'Độ rộng khung Quân sư' });
    expect(handle).toHaveAttribute('aria-controls', 'ci-studio-chat');
    expect(document.getElementById('ci-studio-chat')).toHaveClass('ci-studio-chat');

    unmount();
    renderIntakeApp();
    expect(await screen.findByLabelText(SIDEBAR)).toHaveAttribute('data-collapsed', 'true');
  });

  it('does not send the front door while Telex is still composing, only on a plain Enter', async () => {
    renderIntakeApp();
    const composer = screen.getByLabelText('Dán website, gửi file, hoặc kể về công ty anh/chị');
    fireEvent.change(composer, { target: { value: 'baobiphuan.vn' } });

    fireEvent.keyDown(composer, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(composer, { key: 'Enter', keyCode: 229 });
    expect(screen.queryByLabelText(SIDEBAR)).not.toBeInTheDocument();
    expect(composer).toHaveValue('baobiphuan.vn');

    fireEvent.keyDown(composer, { key: 'Enter' });
    expect(await screen.findByLabelText(SIDEBAR)).toBeInTheDocument();
  });

  describe('front door: link and story in one box', () => {
    const COMPOSER = 'Dán website, gửi file, hoặc kể về công ty anh/chị';
    const STORY = 'gaithanh.com, công ty tôi bán tiêu, 12 người';

    function sendFrontDoor(text: string) {
      const composer = screen.getByLabelText(COMPOSER);
      fireEvent.change(composer, { target: { value: text } });
      fireEvent.keyDown(composer, { key: 'Enter' });
    }

    it('reads the address apart from the story, keeps 12 people as said and marks the rest as estimates', async () => {
      renderIntakeApp();
      sendFrontDoor(STORY);

      await screen.findByLabelText(/^Danh sách 11 tài liệu/);
      expect(document.body).not.toHaveTextContent(/không tự đoán/i);
      // The head count they said is the owner's, not a guess and not asked again
      const understood = screen.getByRole('region', { name: /^App đang hiểu về / });
      const staff = understood.querySelector('[data-item="staff"]') as HTMLElement;
      expect(staff).toHaveTextContent('12 người');
      expect(staff).toHaveTextContent('anh/chị nói');
      const revenue = understood.querySelector('[data-item="revenue"]') as HTMLElement;
      expect(revenue).toHaveTextContent('ước theo ngành');
      expect(
        within(revenue).getByRole('button', { name: 'Sửa doanh thu năm trước' }),
      ).toBeInTheDocument();
      // Nothing to fill before the first answer
      expect(screen.getByRole('region', { name: 'Tiền tháng này' })).toBeInTheDocument();
    });

    it('asks revenue in ranges around 12 people with small tiers, and a picked range stays a range', async () => {
      renderIntakeApp();
      sendFrontDoor(STORY);
      await screen.findByLabelText(/^Danh sách 11 tài liệu/);
      const note = screen.getByRole('note', { name: 'Số đang ước' });
      expect(note).toHaveTextContent(/^Đang ước: doanh thu năm trước/);
      fireEvent.click(within(note).getByRole('button', { name: 'Sửa doanh thu năm trước' }));

      expect(within(note).getByRole('button', { name: 'Dưới 5 tỷ' })).toBeInTheDocument();
      expect(within(note).getByRole('button', { name: '10 đến 25 tỷ' })).toBeInTheDocument();
      expect(within(note).queryByRole('button', { name: '100 đến 250 tỷ' })).toBeNull();

      fireEvent.click(within(note).getByRole('button', { name: 'Dưới 5 tỷ' }));
      const revenue = document.querySelector('[data-item="revenue"]') as HTMLElement;
      expect(revenue).toHaveTextContent('anh/chị chọn');
      expect(revenue).not.toHaveTextContent('anh/chị chọn khoảng');
      expect(screen.getByRole('note', { name: 'Số đang ước' })).not.toHaveTextContent(
        'doanh thu năm trước',
      );
    });

    it('takes a monthly amount typed in millions and counts it as a given number everywhere', async () => {
      renderIntakeApp();
      sendFrontDoor(STORY);
      const month = await screen.findByRole('region', { name: 'Tiền tháng này' });
      // Cash is asked once, in the Quân sư column; the card shows it waiting there.
      expect(within(month).getByText('Chờ anh/chị trả lời ở cột Quân sư')).toBeInTheDocument();
      const cashAsk = screen.getByLabelText(/két và tài khoản ngân hàng/);
      fireEvent.change(cashAsk, { target: { value: '800 triệu' } });
      fireEvent.click(
        within(cashAsk.closest('form') as HTMLElement).getByRole('button', { name: 'Lưu' }),
      );
      fireEvent.change(within(month).getByLabelText(/lương, tiền thuê/), {
        target: { value: '80' },
      });
      fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));

      const spend = month.querySelector('[data-status="known"]:nth-child(2)') as HTMLElement;
      expect(spend).toHaveTextContent('80 triệu');
      expect(within(month).getByRole('status')).toHaveTextContent(/^Đủ để trả lương/);
      expect(screen.getByRole('note', { name: 'Số đang ước' })).not.toHaveTextContent(
        'chi cố định mỗi tháng',
      );
      expect(screen.getByRole('note', { name: 'Số đang ước' })).not.toHaveTextContent(
        'tiền mặt đang có',
      );
    });
  });

  describe('corrections and questions typed in chat', () => {
    const COMPOSER = 'Dán website, gửi file, hoặc kể về công ty anh/chị';
    const SAVE = 'Lưu mô tả và hỏi tiếp phần số liệu';
    const STUDIO_INPUT = 'Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu';
    const P03_STORY =
      'SBS HOUSE ở Đà Nẵng, thiết kế và xây nhà trọn gói, làm nội thất cho gia đình và nhà đầu tư. Có khoảng 130 nhân sự, làm công trình ở nhiều tỉnh.';
    const P07_FIRST =
      'Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy, đồ gá và kết cấu thép cho nhà máy. Xưởng khoảng 30 người.';
    const P08_FIRST =
      'Công ty tôi phân phối hàng tiêu dùng cho các cửa hàng ở TP HCM và huyện lân cận, có đội xe giao hàng riêng.';
    const P08_FIX =
      'Phân phối mì gói, nước giải khát, bánh kẹo và đồ gia dụng cho tạp hóa, cửa hàng nhỏ và quán ăn ở TP HCM, có đội xe giao hàng riêng.';

    function sendFrontDoor(text: string) {
      const composer = screen.getByLabelText(COMPOSER);
      fireEvent.change(composer, { target: { value: text } });
      fireEvent.keyDown(composer, { key: 'Enter' });
    }

    function typeInStudio(text: string) {
      const input = screen.getByLabelText(STUDIO_INPUT);
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest('form') as HTMLFormElement);
    }

    it('p07: three corrections of name, region and head count typed in the studio chat each get a reply and change the shared profile', async () => {
      renderIntakeApp();
      sendFrontDoor(P07_FIRST);
      await screen.findByLabelText(STUDIO_INPUT);

      typeInStudio('Tên công ty là Cơ khí Minh Hùng, ở Hải Phòng. Khoảng 31 người.');
      expect(
        (await screen.findAllByText(/số nhân sự từ 30 người thành 31 người/)).length,
      ).toBeGreaterThan(0);

      typeInStudio('Sửa lại: xưởng gia công cơ khí ở Hải Phòng, khoảng 32 người.');
      expect(
        (await screen.findAllByText(/số nhân sự từ 31 người thành 32 người/)).length,
      ).toBeGreaterThan(0);

      typeInStudio(P07_FIRST);
      expect(
        (await screen.findAllByText(/số nhân sự từ 32 người thành 30 người/)).length,
      ).toBeGreaterThan(0);
    });

    it('p08: the corrected description typed in the studio chat changes channel, customers and region together', async () => {
      renderIntakeApp();
      sendFrontDoor(P08_FIRST);
      await screen.findByLabelText(STUDIO_INPUT);

      typeInStudio(P08_FIX);
      const replies = await screen.findAllByText(/nhóm khách/);
      expect(replies.length).toBeGreaterThan(0);
      expect(replies[0]).toHaveTextContent(/kênh bán/);
      expect(replies[0]).toHaveTextContent(/tạp hóa/i);
      expect(replies[0]).toHaveTextContent(/TP HCM/);
    });

    it('p03: a head count told in the first story is kept and shown as the owner said it, never asked again', async () => {
      renderIntakeApp();
      sendFrontDoor(P03_STORY);
      await screen.findByLabelText(STUDIO_INPUT);
      expect(screen.queryByText(/Mục đang hỏi: Tổng nhân sự hiện tại/)).not.toBeInTheDocument();

      typeInStudio('Các số này lấy ở đâu?');
      const sources = await screen.findAllByText(/Nguồn từng số hiện có/);
      expect(sources[0]).toHaveTextContent(/nhân sự hiện tại: anh\/chị đã nói/);
    });

    it('a figure typed after the summary, like cash on hand, applies at once and says what changed', async () => {
      renderIntakeApp();
      sendFrontDoor('minhhung.vn');
      fireEvent.click(await screen.findByRole('button', { name: SAVE }));
      await screen.findByText(/Mục đang hỏi/);
      const dock = document.querySelector('form input, form textarea') as HTMLInputElement;
      fireEvent.change(dock, { target: { value: 'Tiền mặt hiện có khoảng 3,5 tỷ' } });
      fireEvent.submit(dock.closest('form') as HTMLFormElement);
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(/tiền mặt thành 3,5 tỷ/);
      });
      const cashRow = document.querySelector('[data-fact-key="cash"]') as HTMLElement;
      expect(cashRow).toHaveTextContent(/3,5 tỷ/);
    });

    it('studio chat: a correction replies at once, and a why or where-from question gets the components and sources', async () => {
      renderIntakeApp();
      sendFrontDoor(P07_FIRST);
      await screen.findByLabelText(STUDIO_INPUT);

      typeInStudio('Xưởng có 31 người');
      expect(
        await screen.findByText(/Đã đổi số nhân sự (từ .+ )?thành 31 người/),
      ).toBeInTheDocument();

      typeInStudio('Khấu hao và lãi vay lấy từ đâu ra?');
      expect(await screen.findByText(/gồm khấu hao tài sản hiện có/)).toBeInTheDocument();
      expect(screen.getByText(/dư nợ vay/)).toBeInTheDocument();

      typeInStudio('Thời tiết Hà Nội cuối tuần thế nào?');
      expect(await screen.findByText(/Tôi chưa hiểu câu hỏi này/)).toBeInTheDocument();
      expect(screen.queryByText(/Theo đúng bộ số đang mở/)).not.toBeInTheDocument();
    });

    it('sidebar never shows false green checkmarks or 4/4 counts on untouched real-company documents', async () => {
      renderIntakeApp();
      sendFrontDoor(P07_FIRST);
      const sidebar = await screen.findByLabelText(SIDEBAR);

      expect(sidebar.querySelectorAll('.ci-sb-ico-done')).toHaveLength(0);
      expect(sidebar.querySelectorAll('.ci-sb-doc-ico')).toHaveLength(11);

      // Company switcher opens a listbox with company switching & add-new-company actions, closes on Escape
      const switcher = within(sidebar).getByRole('button', { name: /^Đổi công ty/ });
      fireEvent.click(switcher);
      const listbox = within(sidebar).getByRole('listbox', { name: 'Danh sách công ty' });
      expect(within(listbox).getByRole('button', { name: 'Thêm công ty mới' })).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(within(sidebar).queryByRole('listbox', { name: 'Danh sách công ty' })).toBeNull();
      const decisionGroup = within(sidebar).getByRole('group', { name: 'Góc nhìn điều hành' });
      const sheetsGroup = within(sidebar).getByRole('group', { name: 'Kế hoạch năm (7 bảng)' });
      expect(decisionGroup).toHaveTextContent('0/4');
      expect(sheetsGroup).toHaveTextContent('0/7');

      // Answer Tiền tháng này and Hôm nay threshold question: still 0 green ticks until explicitly confirmed
      const month = screen.getByRole('region', { name: 'Tiền tháng này' });
      const cashAsk = screen.getByLabelText(/két và tài khoản ngân hàng/);
      fireEvent.change(cashAsk, { target: { value: '3 tỷ' } });
      fireEvent.click(
        within(cashAsk.closest('form') as HTMLElement).getByRole('button', { name: 'Lưu' }),
      );
      fireEvent.change(within(month).getByLabelText(/lương, tiền thuê/), {
        target: { value: '1,2 tỷ' },
      });
      fireEvent.click(within(month).getByRole('button', { name: 'Lưu' }));
      fireEvent.click(within(month).getByRole('button', { name: 'Chưa biết' }));
      fireEvent.click(within(month).getByRole('button', { name: 'Chưa biết' }));
      fireEvent.click(screen.getByRole('button', { name: 'Thận trọng 2,5 tháng' }));

      expect(sidebar.querySelectorAll('.ci-sb-ico-done')).toHaveLength(0);
      expect(decisionGroup).toHaveTextContent('0/4');

      fireEvent.click(screen.getByRole('button', { name: 'Chốt bản này' }));
      await waitFor(() => {
        expect(sidebar.querySelectorAll('.ci-sb-ico-done')).toHaveLength(1);
      });
      expect(decisionGroup).toHaveTextContent('1/4');
      expect(sheetsGroup).toHaveTextContent('0/7');
    });
  });
});
