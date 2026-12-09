import { aop } from 'librechat-data-provider';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { AopGraphProvider, DataIntakeModal, useAopGraph } from '../aop';
import { CeoChatIntakeStudio } from '../intake';
import LiquidSidebar from '../LiquidSidebar';
import { CeoProvider } from '../context';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ logout: jest.fn() }),
}));

jest.mock('~/data-provider', () => ({
  useCeoThreadsQuery: () => ({ data: { items: [] } }),
  useCeoDocsQuery: () => ({ data: { items: [] } }),
}));

const BOOKS_DIALOG = 'Nhập nhanh từ sổ sách có sẵn';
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

  it('walks through website intake -> 5 missing questions -> builds & confirms Hôm nay into grouped left sidebar -> syncs customized 2,5-month threshold to Trò chuyện và dữ liệu -> preserves confirmed status on books upload', async () => {
    renderIntakeApp();

    // Screen 01: minimal front door, no artifact sidebar competing
    expect(
      screen.getByRole('heading', { name: /Bắt đầu kế hoạch năm bằng một cuộc trò chuyện/i }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(SIDEBAR)).not.toBeInTheDocument();

    // Enter the sample website
    fireEvent.click(screen.getByRole('button', { name: /^baobiphuan\.vn$/i }));

    // Screen 02: summary shown with 3/8 pre-filled facts and [Đúng] / [Sửa lại]
    await waitFor(() => {
      expect(screen.getByText(/Đã hiểu 3\/8/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Sản xuất thùng carton và bao bì giấy cho nhà máy/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đúng' }));

    // Screen 03..04: asks only the 5 missing questions one at a time (revenue, grossMargin, fixedCost, cash, wc)
    fireEvent.click(screen.getByRole('button', { name: '100 đến 250 tỷ' }));
    fireEvent.click(screen.getByRole('button', { name: '20% đến 28%' }));
    fireEvent.click(screen.getByRole('button', { name: 'Không rõ, ước theo ngành giúp' }));
    fireEvent.click(screen.getByRole('button', { name: '20 đến 35 tỷ' }));
    fireEvent.click(screen.getByRole('button', { name: '20 đến 35 tỷ' }));

    // Screen 05: Studio opens with grouped 11-artifact left sidebar and Hôm nay asking its 1 build question
    const sidebar = await screen.findByLabelText(SIDEBAR);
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
    expect(within(sidebar).getByText('1 đã chốt')).toBeInTheDocument();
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

    expect(within(sidebar).getByText('1 đã chốt')).toBeInTheDocument();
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

    // Starts Hôm nay in 'questioning' with its answer chips visible
    const sidebar = await screen.findByLabelText(SIDEBAR);
    const todayBtn = sidebar.querySelector('[data-select-artifact="today"]');
    expect(todayBtn?.getAttribute('data-status')).toBe('questioning');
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
  ])('opens the %s sample on the matching industry plan', async (link, archetype) => {
    renderIntakeApp(<ArchetypeProbe />);

    fireEvent.click(screen.getByRole('button', { name: link }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đúng' }));

    for (let i = 0; i < aop.QUESTION_ORDER.length; i++) {
      if (screen.queryByLabelText(SIDEBAR)) {
        break;
      }
      fireEvent.click(await screen.findByRole('button', { name: 'Không rõ, ước theo ngành giúp' }));
    }

    await screen.findByLabelText(SIDEBAR);
    expect(screen.getByTestId('aop-archetype')).toHaveTextContent(archetype);
  });

  it('opens any document out of order with its purpose and one question, then advises from the company numbers with 2-3 options', async () => {
    renderIntakeApp();
    fireEvent.click(screen.getByRole('button', { name: /^baobiphuan\.vn$/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đúng' }));
    for (let i = 0; i < aop.QUESTION_ORDER.length; i++) {
      if (screen.queryByLabelText(SIDEBAR)) {
        break;
      }
      fireEvent.click(await screen.findByRole('button', { name: 'Không rõ, ước theo ngành giúp' }));
    }
    const sidebar = await screen.findByLabelText(SIDEBAR);

    // Jump straight to Sheet 6 without touching the earlier documents
    fireEvent.click(within(sidebar).getByRole('button', { name: /6\. Tiền mặt và lãi lỗ/i }));
    expect(screen.getByText(/tháng nào có thể thiếu tiền/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Lựa chọn cho 6\. Tiền mặt/ })).toBeInTheDocument();
    expect(screen.queryByText('Nhận xét từ số của công ty')).not.toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/ước theo ngành/);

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

  it('does not send the front door while Telex is still composing, only on a plain Enter', async () => {
    renderIntakeApp();
    const composer = screen.getByLabelText('Dán website, gửi file, hoặc kể về công ty anh/chị');
    fireEvent.change(composer, { target: { value: 'baobiphuan.vn' } });

    fireEvent.keyDown(composer, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(composer, { key: 'Enter', keyCode: 229 });
    expect(screen.queryByRole('button', { name: 'Đúng' })).not.toBeInTheDocument();
    expect(composer).toHaveValue('baobiphuan.vn');

    fireEvent.keyDown(composer, { key: 'Enter' });
    expect(await screen.findByRole('button', { name: 'Đúng' })).toBeInTheDocument();
  });

  describe('front door: link and story in one box', () => {
    const COMPOSER = 'Dán website, gửi file, hoặc kể về công ty anh/chị';
    const STORY = 'gaithanh.com, công ty tôi bán tiêu, 12 người';

    function sendFrontDoor(text: string) {
      const composer = screen.getByLabelText(COMPOSER);
      fireEvent.change(composer, { target: { value: text } });
      fireEvent.keyDown(composer, { key: 'Enter' });
    }

    it('reads the address apart from the story, keeps 12 people and never says the system will not guess', async () => {
      renderIntakeApp();
      sendFrontDoor(STORY);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/Chưa đọc được nội dung công khai từ địa chỉ gaithanh\.com/);
      expect(alert).not.toHaveTextContent(/không tự đoán/i);
      expect(alert).toHaveTextContent(/ước theo ngành/i);
      // The whole message stays visible as the owner's own words
      expect(screen.getAllByText(STORY).length).toBeGreaterThan(0);
      // The head count they said is a company fact, not something to ask again
      const staffRow = document.querySelector('[data-fact-key="staff"]') as HTMLElement;
      expect(within(staffRow).getByText('12 người')).toBeInTheDocument();
      expect(within(staffRow).getByRole('button', { name: /^Sửa /i })).toBeInTheDocument();
      // They can move on without filling anything
      expect(screen.getByRole('button', { name: 'Ước phần còn thiếu' })).toBeInTheDocument();
    });

    it('asks revenue in ranges around 12 people with small tiers, and a missing fact reads as an industry guess with a way to fix it', async () => {
      renderIntakeApp();
      sendFrontDoor(STORY);
      fireEvent.click(await screen.findByRole('button', { name: 'Lưu mô tả và hỏi tiếp phần số liệu' }));

      expect(await screen.findByRole('button', { name: 'Dưới 5 tỷ' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '10 đến 25 tỷ' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '100 đến 250 tỷ' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Không rõ, ước theo ngành giúp' }));
      const revenueRow = document.querySelector('[data-fact-key="revenue"]') as HTMLElement;
      await waitFor(() => {
        expect(revenueRow).toHaveTextContent(/Chưa biết, tạm ước khoảng/);
      });
      expect(revenueRow).toHaveTextContent(/theo ngành/);
      expect(
        within(revenueRow).getByRole('button', { name: /^Nhập số thật /i }),
      ).toBeInTheDocument();
    });

    it('takes a monthly amount typed in millions', async () => {
      renderIntakeApp();
      sendFrontDoor(STORY);
      fireEvent.click(await screen.findByRole('button', { name: 'Lưu mô tả và hỏi tiếp phần số liệu' }));
      fireEvent.click(await screen.findByRole('button', { name: '5 đến 10 tỷ' }));
      fireEvent.click(await screen.findByRole('button', { name: '20% đến 28%' }));

      expect(
        await screen.findByText(/Chọn mức gần nhất hoặc gõ số tiền mỗi tháng, ví dụ: 80 triệu, 80tr hoặc 1,2 tỷ/),
      ).toBeInTheDocument();
      const dock = screen.getByPlaceholderText(/80 triệu, 80tr, 1,2 tỷ/);
      fireEvent.change(dock, { target: { value: '80 triệu' } });
      fireEvent.submit(dock.closest('form') as HTMLFormElement);

      await waitFor(() => {
        const fixedRow = document.querySelector('[data-fact-key="fixedCost"]') as HTMLElement;
        expect(fixedRow).toHaveTextContent(/0,08 tỷ/);
      });
      const fixedRow = document.querySelector('[data-fact-key="fixedCost"]') as HTMLElement;
      expect(fixedRow).not.toHaveTextContent(/Chưa biết, tạm ước/);
    });
  });
});
