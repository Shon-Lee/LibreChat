import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { describeCompanyReplacement, fieldUnitLabel } from '../DataIntakeModal';
import { AopGraphProvider, useAopGraph } from '../GraphProvider';
import { CeoProvider } from '../../context';
import DataIntakeModal from '../DataIntakeModal';

const SAMPLE_NAME = aop.buildPreset('phu-an').name;
const OWN_NAME = 'Học viện Ngôn ngữ Sao Mai';
const BOOKS_DIALOG = 'Nhập nhanh từ sổ sách có sẵn';

const hostCompany: CeoCompany = {
  id: 'co-test-modal',
  name: SAMPLE_NAME,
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

const EIGHT_VALUES: Record<aop.FactKey, string> = {
  name: OWN_NAME,
  revenue: '12',
  grossMargin: '60',
  fixedCost: '0,5',
  cash: '3',
  wc: '30',
  staff: '40',
  volume: '2',
};

function Probe() {
  const { company, setIntakeOpen } = useAopGraph();
  return (
    <>
      <span data-testid="company-name">{company.name}</span>
      <button type="button" onClick={() => setIntakeOpen(true)}>
        mở hộp nhập
      </button>
    </>
  );
}

function renderModal() {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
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
          <Probe />
          <DataIntakeModal />
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

function openDialog(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: 'mở hộp nhập' }));
  return screen.getByRole('dialog', { name: BOOKS_DIALOG });
}

function fillEight(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));
  aop.QUESTION_ORDER.forEach((key, idx) => {
    fireEvent.change(within(dialog).getByLabelText(new RegExp(`^${idx + 1}\\. `)), {
      target: { value: EIGHT_VALUES[key] },
    });
  });
}

/** Saves the user's own company through the 8-field tab so later imports have progress to lose. */
function saveOwnCompany() {
  const dialog = openDialog();
  fillEight(dialog);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }));
  expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();
  expect(screen.getByTestId('company-name')).toHaveTextContent(OWN_NAME);
}

const parsedWithName = (
  name: string,
): Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }> => ({
  ok: true,
  extractedFacts: {
    name: { label: 'Tên doanh nghiệp', value: name, unit: '', source: 'Từ tệp đính kèm' },
  },
  tabularRows: null,
  summaryNote: '',
});

describe('DataIntakeModal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('asks before the sample book replaces a saved company, offers a preview, and keeps the company on cancel', () => {
    renderModal();
    saveOwnCompany();

    const dialog = openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: /Dùng thử tệp mẫu/ }));
    expect(within(dialog).getByText(new RegExp(`số liệu của ${SAMPLE_NAME}`))).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đọc sổ và mở tài liệu' }));

    const confirm = within(dialog).getByRole('alertdialog', {
      name: `Thay ${OWN_NAME} bằng ${SAMPLE_NAME}?`,
    });
    expect(confirm).toHaveTextContent(`khác với công ty đang làm là ${OWN_NAME}`);
    expect(confirm).toHaveTextContent('Hiện chưa có tài liệu nào được chốt');
    expect(confirm).toHaveTextContent(`bấm “Lấy lại ${OWN_NAME}”`);
    expect(within(confirm).getByRole('button', { name: `Giữ ${OWN_NAME}` })).toHaveFocus();

    fireEvent.click(within(confirm).getByRole('button', { name: 'Chỉ xem thử, chưa thay' }));
    const preview = within(confirm).getByRole('group', {
      name: `Số liệu xem thử của ${SAMPLE_NAME}`,
    });
    expect(preview).toHaveTextContent('Doanh thu năm trước');
    expect(screen.getByTestId('company-name')).toHaveTextContent(OWN_NAME);

    fireEvent.click(within(confirm).getByRole('button', { name: `Giữ ${OWN_NAME}` }));
    expect(within(dialog).queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('company-name')).toHaveTextContent(OWN_NAME);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Đọc sổ và mở tài liệu' }));
    fireEvent.click(within(dialog).getByRole('button', { name: `Thay bằng ${SAMPLE_NAME}` }));
    expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();
    expect(screen.getByTestId('company-name')).toHaveTextContent(SAMPLE_NAME);

    const reopened = openDialog();
    expect(reopened).toHaveTextContent(`Bản trước của ${OWN_NAME} đang được cất trên máy này`);
    fireEvent.click(within(reopened).getByRole('button', { name: `Lấy lại ${OWN_NAME}` }));
    expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();
    expect(screen.getByTestId('company-name')).toHaveTextContent(OWN_NAME);
  });

  it('asks before the 8-field tab replaces a saved company with a differently named one', () => {
    renderModal();
    saveOwnCompany();

    const dialog = openDialog();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));
    fireEvent.change(within(dialog).getByLabelText(/^1\. /), {
      target: { value: 'Cửa hàng Hòa Bình' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }));
    expect(
      within(dialog).getByRole('alertdialog', { name: `Thay ${OWN_NAME} bằng Cửa hàng Hòa Bình?` }),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(within(dialog).queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^1\. /)).toHaveValue('Cửa hàng Hòa Bình');
    expect(screen.getByTestId('company-name')).toHaveTextContent(OWN_NAME);
  });

  it('describes the replacement with the number of confirmed documents that would be lost', () => {
    const intake = aop.createInitialIntakeV2State();
    expect(describeCompanyReplacement(intake, OWN_NAME, parsedWithName('Công ty Khác'))).toBeNull();

    const artifacts = aop.makeDefaultArtifactsMap();
    const [first, second] = aop.ARTIFACT_CATALOG;
    artifacts[first.id] = { ...artifacts[first.id], status: 'confirmed' };
    artifacts[second.id] = { ...artifacts[second.id], status: 'confirmed' };
    const saved = { ...intake, artifacts };

    expect(describeCompanyReplacement(saved, OWN_NAME, parsedWithName('Công ty Khác'))).toEqual({
      currentName: OWN_NAME,
      incomingName: 'Công ty Khác',
      confirmedCount: 2,
    });
    expect(
      describeCompanyReplacement(saved, OWN_NAME, parsedWithName(` ${OWN_NAME.toUpperCase()} `)),
    ).toBeNull();
    expect(
      describeCompanyReplacement(saved, OWN_NAME, { ...parsedWithName(''), extractedFacts: {} }),
    ).toBeNull();
  });

  it('asks before Escape drops a half-typed 8-field draft and keeps the draft', () => {
    const addSpy = jest.spyOn(window, 'addEventListener');
    renderModal();
    const dialog = openDialog();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));
    fireEvent.change(within(dialog).getByLabelText(/^2\. /), { target: { value: '12,5' } });
    fireEvent.change(within(dialog).getByLabelText(/^3\. /), { target: { value: '40' } });

    const keydownRegistrations = addSpy.mock.calls.filter(([type]) => type === 'keydown').length;
    expect(keydownRegistrations).toBe(1);
    addSpy.mockRestore();

    fireEvent.keyDown(window, { key: 'Escape', isComposing: true });
    expect(within(dialog).queryByRole('alertdialog')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    const ask = within(dialog).getByRole('alertdialog', {
      name: 'Bỏ những gì vừa gõ ở mục 8 thông tin?',
    });
    expect(within(ask).getByRole('button', { name: 'Tiếp tục điền' })).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: BOOKS_DIALOG })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^2\. /)).toHaveValue('12,5');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bỏ bản nháp và đóng' }));
    expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();
  });

  it('closes on Escape straight away when nothing was typed', () => {
    renderModal();
    openDialog();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: BOOKS_DIALOG })).not.toBeInTheDocument();
  });

  it('does not offer PDF in the picker and keeps the per-month unit label', () => {
    renderModal();
    const dialog = openDialog();
    const input = within(dialog).getByLabelText('Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA');
    expect(input.getAttribute('accept')).not.toMatch(/pdf/);
    expect(fieldUnitLabel('tỷ/tháng')).toBe('tỷ/tháng');
    expect(fieldUnitLabel('tỷ')).toBe('tỷ đồng');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }));
    const fixedIdx = aop.QUESTION_ORDER.indexOf('fixedCost') + 1;
    expect(
      within(dialog).getByText(new RegExp(`^${fixedIdx}\\. .*\\(tỷ/tháng\\)$`)),
    ).toBeInTheDocument();
  });
});
