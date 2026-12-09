import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import type { AopSheetIndex } from '../GraphProvider';
import {
  monthSpanText,
  roundEstimate,
  findQ1Priority,
  calendarSegments,
  parseThresholdInput,
} from '../SheetView';
import { AopGraphProvider, useAopGraph } from '../GraphProvider';
import { CeoProvider } from '../../context';
import SheetView from '../SheetView';

const hostCompany: CeoCompany = {
  id: 'co-test-sheets',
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

type ThresholdProbe = { id: string; unit: string; limit: number; label: string };

/** Exposes the provider's stored values so tests check what was saved, not only what is shown. */
function Probe() {
  const { company } = useAopGraph();
  const thresholds: ThresholdProbe[] = company.thresholds.map((t) => ({
    id: t.id,
    unit: t.unit,
    limit: t.limit,
    label: t.label,
  }));
  return (
    <>
      <pre data-testid="thresholds">{JSON.stringify(thresholds)}</pre>
      <span data-testid="signed-at">{company.signedAopSnapshot?.signedAt ?? ''}</span>
      <span data-testid="history">{(company.signedAopHistory ?? []).length}</span>
    </>
  );
}

function renderSheet(sheet: AopSheetIndex) {
  return render(
    <MemoryRouter initialEntries={['/plan/aop']}>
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
          <SheetView standaloneSheet={sheet} />
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

const readThresholds = (): ThresholdProbe[] =>
  JSON.parse(screen.getByTestId('thresholds').textContent ?? '[]');

describe('SheetView helpers', () => {
  it('reads Vietnamese decimals and treats an empty box as no value', () => {
    expect(parseThresholdInput('2,5')).toBe(2.5);
    expect(parseThresholdInput('12,55')).toBe(12.55);
    expect(parseThresholdInput('2.5')).toBe(2.5);
    expect(parseThresholdInput('')).toBeNull();
    expect(parseThresholdInput('   ')).toBeNull();
    expect(parseThresholdInput('abc')).toBeNull();
  });

  it('finds the quarter-1 priority by label when the id differs', () => {
    const calendar = [
      {
        id: 'a1',
        dept: 'Kinh doanh',
        label: 'Mở đại lý mới',
        startMonth: 2,
        endMonth: 4,
        owner: 'An',
        nodeIds: [],
      },
      {
        id: 'from-file-7',
        dept: 'Tài chính',
        label: 'Trọng tâm Quý 1: thu hồi công nợ',
        startMonth: 1,
        endMonth: 3,
        owner: 'Bình',
        nodeIds: [],
      },
    ];
    expect(findQ1Priority(calendar)).toEqual({ activity: calendar[1], chosen: true });
    expect(findQ1Priority([calendar[0]])).toEqual({ activity: calendar[0], chosen: false });
    expect(findQ1Priority([{ ...calendar[0], startMonth: 6 }])).toBeNull();
  });

  it('clamps calendar months and splits a bar that runs over the year end', () => {
    expect(calendarSegments(3, 5)).toEqual([[3, 5]]);
    expect(calendarSegments(11, 2)).toEqual([
      [11, 12],
      [1, 2],
    ]);
    expect(calendarSegments(0, 14)).toEqual([[1, 12]]);
    expect(monthSpanText({ startMonth: 11, endMonth: 2 })).toBe('tháng 11 đến tháng 2 năm sau');
    expect(monthSpanText({ startMonth: 4, endMonth: 4 })).toBe('tháng 4');
  });

  it('rounds industry estimates to two significant digits', () => {
    expect(roundEstimate(47.6)).toBe(48);
    expect(roundEstimate(18_437)).toBe(18_000);
    expect(roundEstimate(1_260)).toBe(1_300);
  });
});

describe('SheetView sheet 7 thresholds', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('names the real threshold count in the title and table label', () => {
    renderSheet(7);
    const count = readThresholds().length;
    expect(
      screen.getByRole('region', { name: `Bảng 7: Các rủi ro, cơ hội và ${count} ngưỡng an toàn` }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: `Bảng ${count} ngưỡng an toàn bắt buộc` }),
    ).toBeInTheDocument();
  });

  it('accepts "2,5", applies only on blur or Enter, and never while composing', () => {
    renderSheet(7);
    const target = readThresholds().find((t) => t.unit !== '%' && t.unit !== 'ratio');
    expect(target).toBeDefined();
    if (!target) {
      return;
    }
    const input = screen.getByRole('textbox', { name: `Ngưỡng ${target.label}` });

    fireEvent.change(input, { target: { value: '2,5' } });
    expect(readThresholds().find((t) => t.id === target.id)?.limit).toBe(target.limit);

    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(readThresholds().find((t) => t.id === target.id)?.limit).toBe(target.limit);

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(readThresholds().find((t) => t.id === target.id)?.limit).toBe(2.5);
    expect(input).toHaveValue('2,5');

    fireEvent.change(input, { target: { value: '12,55' } });
    fireEvent.blur(input);
    expect(readThresholds().find((t) => t.id === target.id)?.limit).toBe(12.55);
  });

  it('keeps the old limit when the box is cleared instead of writing 0', () => {
    renderSheet(7);
    const target = readThresholds()[0];
    const input = screen.getByRole('textbox', { name: `Ngưỡng ${target.label}` });
    const before = (input as HTMLInputElement).value;

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    expect(readThresholds()[0].limit).toBe(target.limit);
    expect(input).toHaveValue(before);
    expect(screen.getByRole('status')).toHaveTextContent('Giữ mức cũ vì ô cần một con số');
  });

  it('stores a percent threshold typed as "12,55" as a ratio', () => {
    renderSheet(7);
    const target = readThresholds().find((t) => t.unit === '%' || t.unit === 'ratio');
    if (!target) {
      return;
    }
    const input = screen.getByRole('textbox', { name: `Ngưỡng ${target.label}` });
    fireEvent.change(input, { target: { value: '12,55' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(readThresholds().find((t) => t.id === target.id)?.limit).toBeCloseTo(0.1255, 6);
  });
});

describe('SheetView sheet 6 baseline', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('signs the first baseline straight away, then asks with the old date before re-signing', () => {
    renderSheet(6);
    fireEvent.click(screen.getByRole('button', { name: 'Chốt bản kế hoạch đầu năm' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    const firstSignedAt = screen.getByTestId('signed-at').textContent ?? '';
    expect(firstSignedAt).not.toBe('');
    const oldDate = aop.fmtDateVN(firstSignedAt);

    fireEvent.click(screen.getByRole('button', { name: 'Chốt lại bản kế hoạch đầu năm' }));
    const ask = screen.getByRole('alertdialog', {
      name: `Thay mốc đầu năm đã chốt ngày ${oldDate}?`,
    });
    const keep = within(ask).getByRole('button', { name: `Giữ mốc ngày ${oldDate}` });
    expect(keep).toHaveFocus();
    expect(ask).toHaveTextContent(`chốt ngày ${oldDate}`);

    fireEvent.click(keep);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('history')).toHaveTextContent('0');
    expect(screen.getByTestId('signed-at')).toHaveTextContent(firstSignedAt);

    fireEvent.click(screen.getByRole('button', { name: 'Chốt lại bản kế hoạch đầu năm' }));
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Chốt lại bản kế hoạch đầu năm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chốt lại mốc mới' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('history')).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: `Quay về mốc ngày ${oldDate}` })).toBeInTheDocument();
  });
});
