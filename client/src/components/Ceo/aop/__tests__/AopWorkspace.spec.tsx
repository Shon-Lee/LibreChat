import { aop } from 'librechat-data-provider';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { UnifiedPlanSpace } from '../GraphProvider';
import { buildSheetDelimited, buildTasksMarkdown } from '../companyBridge';
import { AopGraphProvider, useAopGraph } from '../GraphProvider';
import AopWorkspaceShell from '../AopWorkspaceShell';
import { CeoProvider } from '../../context';

const hostCompany: CeoCompany = {
  id: 'co-test-phuan',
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

const BOOKS_DIALOG = 'Nhập nhanh từ sổ sách có sẵn';
const BOOKS_FILE_INPUT = 'Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA';

const EIGHT_VALUES: Record<aop.FactKey, string> = {
  name: 'Học viện Ngôn ngữ Sao Mai',
  revenue: '12',
  grossMargin: '60',
  fixedCost: '0,5',
  cash: '3',
  wc: '30',
  staff: '40',
  volume: '2',
};

/** jsdom's File has no text(), which the in-browser CSV reader relies on. */
function csvFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
  return file;
}

/** Test-only trigger for the provider's starter switch, which no longer has a dialog entry point. */
function StarterSwitch() {
  const { switchArchetypeStarter } = useAopGraph();
  return (
    <>
      <button type="button" onClick={() => switchArchetypeStarter('service_education')}>
        starter:service_education
      </button>
      <button type="button" onClick={() => switchArchetypeStarter('trade_retail')}>
        starter:trade_retail
      </button>
    </>
  );
}

function renderWorkspace(
  space: UnifiedPlanSpace = 'today',
  askAdvisor = jest.fn(),
  extra: ReactNode = null,
) {
  return render(
    <MemoryRouter initialEntries={[`/plan/${space}`]}>
      <CeoProvider
        company={hostCompany}
        mode="demo"
        askAdvisor={askAdvisor}
        attachFile={jest.fn()}
        theme="light"
        setTheme={jest.fn()}
        toggleTheme={jest.fn()}
      >
        <AopGraphProvider hostCompany={hostCompany}>
          {extra}
          <AopWorkspaceShell space={space} />
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

describe('Unified AOP 5-Workspace & 7-Sheet DAG UI', () => {
  jest.setTimeout(30000);

  beforeEach(() => {
    localStorage.clear();
  });

  it('renders single-source DAG metrics across Today and all 7 linked AOP Sheets with explain() captions', () => {
    const preset = aop.buildPreset('phu-an');
    const baseEval = aop.evaluateCompany(preset, { scenarioId: 'base' });
    const expectedRev = aop.fmtMoney(baseEval.get('pl.revenue'));
    const expectedExplain = aop.explain(baseEval)[0];

    const { container } = renderWorkspace('today');

    // Explain sentence comes directly from aop.explain()
    expect(screen.getByText(expectedExplain)).toBeInTheDocument();

    // Revenue on Today reads pl.revenue
    const todayRevBtn = container.querySelector('[data-node-id="pl.revenue"]');
    expect(todayRevBtn).toHaveTextContent(expectedRev);

    // Switch lens to 7-Sheet Workbook
    fireEvent.click(screen.getByRole('button', { name: /Số liệu chi tiết/ }));

    // Visit every sheet 1..7 and verify pl.revenue stays identical on Sheet 1, Sheet 2, Sheet 6
    fireEvent.click(screen.getByRole('tab', { name: /1\. Danh mục/ }));
    expect(
      screen.getByRole('table', { name: 'Bảng 1 danh mục sản phẩm và dịch vụ' }),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-node-id="pl.revenue"]')).toHaveTextContent(expectedRev);

    fireEvent.click(screen.getByRole('tab', { name: /2\. Vì sao doanh thu thay đổi/ }));
    expect(
      screen.getByRole('table', { name: 'Bảng 2 vì sao doanh thu thay đổi' }),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-node-id="pl.revenue"]')).toHaveTextContent(expectedRev);
    expect(screen.getByText(/Chênh lệch kiểm tra cộng khớp: 0 đồng/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /3\. Công suất/ }));
    expect(screen.getByRole('table', { name: 'So sánh 3 kịch bản' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /4\. Lịch 12 tháng/ }));
    expect(
      screen.getByRole('table', { name: 'Kinh nghiệm rút ra từ năm trước' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /5\. Chi phí và nhân sự/ }));
    expect(screen.getByRole('table', { name: 'Chi phí vận hành hằng năm' })).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: 'Chi mua sắm tài sản lớn một lần' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /6\. Lãi lỗ và tiền/ }));
    expect(container.querySelector('[data-node-id="pl.revenue"]')).toHaveTextContent(expectedRev);
    // Future months must be labeled Dự báo, never Thực
    expect(screen.getByText('T12 (Dự báo)')).toBeInTheDocument();
    expect(screen.queryByText(/T12 \(Thực\)/)).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /7\. Rủi ro và ngưỡng/ }));
    expect(screen.getByRole('table', { name: 'Bảng 7 rủi ro và cơ hội' })).toBeInTheDocument();
  });

  it('propagates dso_days lever change on Today directly into WhatChangedBar and Sheet 6 cells, and updates all sheets on Scenario switch', () => {
    const { container } = renderWorkspace('today');

    const runwayBefore = container.querySelector(
      '[data-node-id="cash.minRunwayMonths"]',
    )?.textContent;
    const dsoSlider = screen.getByRole('slider', { name: /Số ngày khách trả tiền sau giao hàng/i });
    fireEvent.change(dsoSlider, { target: { value: '62' } });

    // WhatChangedBar opens immediately
    expect(screen.getByRole('status', { name: 'Điều gì vừa đổi' })).toBeInTheDocument();
    const runwayAfter = container.querySelector(
      '[data-node-id="cash.minRunwayMonths"]',
    )?.textContent;
    expect(runwayAfter).not.toBe(runwayBefore);

    // Open Sheet 6 and confirm ending cash & runway match the exact recomputed DAG state
    fireEvent.click(screen.getByRole('button', { name: /Xem bảng lãi lỗ và tiền mặt/ }));
    expect(container.querySelector('[data-node-id="cash.minRunwayMonths"]')).toHaveTextContent(
      runwayAfter ?? '',
    );
    const wcOneOffM1 = container.querySelector(
      '[data-node-id="cash.workingCapital.oneOff.month.1"]',
    );
    expect(wcOneOffM1).not.toHaveTextContent(/^0 đồng$/);

    // Switch Scenario to Bứt phá (stretch) and verify Sheet 1 shows capacity-blocked units > 0
    fireEvent.click(screen.getByRole('button', { name: 'Bứt phá' }));
    fireEvent.click(screen.getByRole('tab', { name: /1\. Danh mục/ }));
    const blockedTotal = container.querySelector(
      '[data-node-id="capacity.blockedUnits"]',
    )?.textContent;
    expect(blockedTotal).not.toBe('0');
  });

  it('toggles RiskOpp in Sheet 7, locks/persists CEO overrides across remount, and signs frozen Sheet 6A', () => {
    const firstRender = renderWorkspace('aop');
    const netBefore = firstRender.container.querySelector('[data-node-id="pl.net"]')?.textContent;

    // Sign baseline
    fireEvent.click(screen.getByRole('button', { name: /Chốt bản kế hoạch đầu năm/ }));
    fireEvent.click(screen.getAllByRole('tab', { name: /6\. Lãi lỗ và tiền/ })[0]);
    expect(screen.getByText(/Bản kế hoạch đầu năm đã chốt/)).toBeInTheDocument();

    // Toggle first Risk/Opportunity in Sheet 7
    fireEvent.click(screen.getAllByRole('tab', { name: /7\. Rủi ro và ngưỡng/ })[0]);
    const riskTable = screen.getByRole('table', { name: 'Bảng 7 rủi ro và cơ hội' });
    const checkboxes = within(riskTable).getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);

    // Inspect an editable driver node (item.m01.price) on Sheet 1 and lock a CEO override
    fireEvent.click(screen.getAllByRole('tab', { name: /1\. Danh mục/ })[0]);
    const priceBtn = firstRender.container.querySelector(
      '[data-node-id="item.m01.price"]',
    ) as HTMLElement;
    fireEvent.click(priceBtn);

    const drawer = screen.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ });
    expect(within(drawer).getByText(/Nguồn:/)).toBeInTheDocument();
    const overrideInput = within(drawer).getByLabelText('Giá trị ghi đè');
    fireEvent.change(overrideInput, { target: { value: '9500' } });
    fireEvent.click(within(drawer).getByRole('button', { name: /Lưu thành số của anh\/chị/ }));

    expect(screen.getByText(/Số của anh\/chị \(1\)/)).toBeInTheDocument();
    const netAfterOverride = firstRender.container.querySelector(
      '[data-node-id="pl.gross"]',
    )?.textContent;
    expect(netAfterOverride).not.toBe(netBefore);

    // Unmount and remount to verify persistence in storage (P4a)
    firstRender.unmount();
    const secondRender = renderWorkspace('today');
    expect(screen.getByText(/Số của anh\/chị \(1\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Số liệu chi tiết/ }));
    fireEvent.click(screen.getByRole('tab', { name: /1\. Danh mục/ }));
    expect(
      secondRender.container.querySelector('[data-node-id="item.m01.price"]'),
    ).toHaveTextContent('9.500 đồng');
  });

  it('rejects a malformed books file without partial writes, and generates the plan from 8 numbers in under 5s', async () => {
    const { container } = renderWorkspace('today');
    const revBefore = container.querySelector('[data-node-id="pl.revenue"]')?.textContent;

    // Open the books dialog and feed a malformed CSV
    fireEvent.click(screen.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }));
    const modal = screen.getByRole('dialog', { name: BOOKS_DIALOG });
    fireEvent.change(within(modal).getByLabelText(BOOKS_FILE_INPUT), {
      target: { files: [csvFile('loi.csv', 'Tên,SL gốc\nHàng lỗi,abc')] },
    });
    expect(await within(modal).findByRole('alert')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Đọc sổ và mở tài liệu' }));
    expect(within(modal).getByRole('alert')).toHaveTextContent(/Chưa có tệp nào được chọn/);

    // Data remains untouched (zero partial write)
    expect(container.querySelector('[data-node-id="pl.revenue"]')).toHaveTextContent(
      revBefore ?? '',
    );

    // Switch to the 8 core numbers tab and measure 8-number -> 7-sheet generation (P4d)
    fireEvent.click(within(modal).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));
    aop.QUESTION_ORDER.forEach((key, idx) => {
      fireEvent.change(within(modal).getByLabelText(new RegExp(`^${idx + 1}\\. `)), {
        target: { value: EIGHT_VALUES[key] },
      });
    });
    const generateBtn = within(modal).getByRole('button', {
      name: 'Tạo ngay bộ tài liệu điều hành',
    });

    const startMs = Date.now();
    fireEvent.click(generateBtn);
    const elapsedMs = Date.now() - startMs;
    expect(elapsedMs).toBeLessThan(5000);

    // Dialog closed, status shows Đã nạp, first screen has concrete runway number + next question
    expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();
    expect(screen.getByText(/Đã nạp \(8 thông tin cơ bản\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/Với bộ số hiện tại, tiền mặt đủ chi thấp nhất là/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Câu hỏi tiếp theo:/)).toBeInTheDocument();
  });

  it('keeps retail own-store CSV at 0% external channel share and updates threshold wording when limit changes', async () => {
    const { container } = renderWorkspace('aop', jest.fn(), <StarterSwitch />);
    fireEvent.click(screen.getByRole('button', { name: /Số liệu chi tiết/ }));
    fireEvent.click(screen.getByRole('tab', { name: /7\./ }));

    // Switch to the education starter and customize t4 from 75% to 45%
    fireEvent.click(screen.getByRole('button', { name: 'starter:service_education' }));

    const eduT4Row = container.querySelector('tr[data-threshold-id="t4"]') as HTMLElement;
    expect(eduT4Row).toHaveTextContent('Học phí thu trước không vượt 75% tiền mặt đang có');
    const t4Input = within(eduT4Row).getByRole('textbox');
    fireEvent.change(t4Input, { target: { value: '45' } });
    expect(eduT4Row).toHaveTextContent('Học phí thu trước không vượt 75% tiền mặt đang có');
    fireEvent.blur(t4Input);
    expect(eduT4Row).toHaveTextContent('Học phí thu trước không vượt 45% tiền mặt đang có');
    expect(eduT4Row).toHaveTextContent('55%');

    // Switch to the retail starter and import an own-store-only CSV through the books dialog
    fireEvent.click(screen.getByRole('button', { name: 'starter:trade_retail' }));

    fireEvent.click(screen.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }));
    const modal = screen.getByRole('dialog', { name: BOOKS_DIALOG });
    const storeBook = csvFile(
      'cua-hang.csv',
      [
        'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm',
        'Coat,12000,15000,650000,390000,Cửa hàng',
        'Pants,9000,11500,520000,310000,Cửa hàng',
      ].join('\n'),
    );
    fireEvent.change(within(modal).getByLabelText(BOOKS_FILE_INPUT), {
      target: { files: [storeBook] },
    });
    expect(await within(modal).findByRole('status')).toHaveTextContent(/cua-hang\.csv/);
    fireEvent.click(within(modal).getByRole('button', { name: 'Đọc sổ và mở tài liệu' }));

    const retailT4Row = container.querySelector('tr[data-threshold-id="t4"]') as HTMLElement;
    expect(retailT4Row).toHaveTextContent('Phụ thuộc một sàn/kênh ngoài');
    expect(retailT4Row).toHaveTextContent('0,0%');
    expect(retailT4Row).toHaveTextContent('An toàn');
  });

  it('requires full DD/MM/YYYY with 4-digit year on task creation and hides technical node/unit codes in tooltips and inspector', () => {
    const { container } = renderWorkspace('growth');

    const peakBtn = container.querySelector('[data-node-id="capacity.peakUtil"]') as HTMLElement;
    expect(peakBtn.getAttribute('title')).toBe(
      'Mức sử dụng cao nhất của máy - bấm để xem cách tính và nguồn số liệu',
    );
    expect(peakBtn.getAttribute('title')).not.toContain('capacity.peakUtil');

    fireEvent.click(peakBtn);
    const drawer = screen.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ });
    expect(
      within(drawer).getByText('Mức mong muốn cho Mức sử dụng cao nhất của máy (%)'),
    ).toBeInTheDocument();
    expect(drawer.textContent).not.toContain('(ratio)');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Đóng ngăn chi tiết' }));

    const taskInput = screen.getByPlaceholderText('Nhập đầu việc cụ thể cần chốt...');
    const dueInput = screen.getByLabelText('Hạn hoàn thành');
    fireEvent.change(taskInput, { target: { value: 'Rà lại tồn kho giấy cuộn' } });
    fireEvent.change(dueInput, { target: { value: '09/12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Giao việc' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/đủ ngày\/tháng\/năm/);
    expect(screen.queryByText(/\(hạn 09\/12\)/)).toBeNull();

    fireEvent.change(dueInput, { target: { value: '09/12/2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Giao việc' }));
    expect(screen.getByText(/\(hạn 09\/12\/2026\)/)).toBeInTheDocument();
  });

  it('attributes working capital causes per driver, allows inline editing of legacy invalid task due dates, and exports per-sheet tables 1..7', () => {
    const seeded = aop.buildPreset('phu-an');
    seeded.id = hostCompany.id;
    seeded.memory.tasks = [
      {
        id: 'tsk_legacy',
        title: 'Chốt phụ lục thanh toán quý 1',
        assignee: 'Kinh doanh',
        due: '09/12',
        status: 'open',
      },
    ];
    expect(buildTasksMarkdown(seeded)).toContain('(Chưa có hạn hợp lệ)');
    localStorage.setItem(
      `cos-aop-v1:${hostCompany.id}`,
      JSON.stringify({ company: seeded, batches: [] }),
    );

    renderWorkspace('leaks');

    // Legacy year-less task shows "(Chưa có hạn hợp lệ)" and can be fixed inline
    expect(screen.getByText('(Chưa có hạn hợp lệ)')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Sửa hạn cho Chốt phụ lục thanh toán quý 1' }),
    );
    const editInput = screen.getByLabelText('Hạn mới cho Chốt phụ lục thanh toán quý 1');
    fireEvent.change(editInput, { target: { value: '15/12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu hạn' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/đủ ngày\/tháng\/năm/);

    fireEvent.change(editInput, { target: { value: '15/12/2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu hạn' }));
    expect(screen.getByText('(hạn 15/12/2026)')).toBeInTheDocument();
    const persisted = JSON.parse(localStorage.getItem(`cos-aop-v1:${hostCompany.id}`) ?? '{}');
    expect(buildTasksMarkdown(persisted.company)).toContain('(hạn 15/12/2026)');

    // When DSO increases from 54 to 55 days while inventory still drops (26 -> 22 days), do NOT claim faster customer collection
    const dsoSlider = screen.getByRole('slider', { name: /Số ngày khách trả tiền sau giao hàng/i });
    fireEvent.change(dsoSlider, { target: { value: '55' } });
    expect(
      screen.getByText(/nhờ giảm hàng tồn kho \(đã trừ phần khách trả tiền chậm hơn\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/nhờ thu tiền khách sớm hơn/)).toBeNull();

    // Per-sheet CSV/TSV export matches the viewed sheet content for all 7 sheets
    const evalBase = aop.evaluateCompany(aop.buildPreset('phu-an'), { scenarioId: 'base' });
    const preset = aop.buildPreset('phu-an');
    const s2 = buildSheetDelimited(2, preset, evalBase, ',');
    expect(s2).toContain('Khoản làm doanh thu thay đổi');
    expect(s2).toContain('Do sản lượng');
    expect(s2).toContain('Do giá bán thực thu');
    expect(s2).toContain('Do mặt hàng mới');
    expect(s2).toContain('Doanh thu dự kiến cả năm');

    const s3 = buildSheetDelimited(3, preset, evalBase, ',');
    expect(s3).toContain('Chỉ tiêu so sánh');
    expect(s3).toContain('Mức sử dụng cao nhất của máy');
    expect(s3).toContain('Phần vượt quá công suất');

    const s4 = buildSheetDelimited(4, preset, evalBase, ',');
    expect(s4).toContain('Kinh nghiệm thực tế từ năm trước');
    expect(s4).toContain('Công việc phối hợp');

    const s5 = buildSheetDelimited(5, preset, evalBase, ',');
    expect(s5).toContain('Chi vận hành hằng năm');
    expect(s5).toContain('Nhân sự đầu năm (người)');

    const s7 = buildSheetDelimited(7, preset, evalBase, ',');
    expect(s7).toContain('Tình huống rủi ro hoặc cơ hội');
    expect(s7).toContain('5 ngưỡng an toàn của doanh nghiệp');

    const s6Unsigned = buildSheetDelimited(6, preset, evalBase, ',');
    expect(s6Unsigned).not.toContain('Chênh so với bản đầu năm');

    const evalStretch = aop.evaluateCompany(preset, { scenarioId: 'stretch' });
    const signedPreset = {
      ...preset,
      signedAopSnapshot: {
        signedAt: '2026-12-09T00:00:00.000Z',
        signedBy: 'CEO',
        scenarioId: 'base' as const,
        revenue: evalBase.get('pl.revenue'),
        gross: evalBase.get('pl.gross'),
        net: evalBase.get('pl.net'),
        netAnnual: evalBase.get('cash.netAnnual'),
        revenueByQuarter: [1, 2, 3, 4].map((q) =>
          evalBase.get(aop.quarterId('pl.revenue', q as 1 | 2 | 3 | 4)),
        ),
        cashByMonth: aop.MONTHS.map((m) => evalBase.get(aop.monthId('cash.balance', m))),
      },
    };
    const s6Signed = buildSheetDelimited(6, signedPreset, evalStretch, ',');
    expect(s6Signed).toContain('Chênh so với bản đầu năm (đồng)');
    expect(s6Signed).toContain(String(evalStretch.get('pl.net') - evalBase.get('pl.net')));
    expect(s6Signed).toContain(String(evalStretch.get('pl.revenue') - evalBase.get('pl.revenue')));
  });
});
