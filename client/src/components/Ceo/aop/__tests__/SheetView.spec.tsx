import { aop } from 'librechat-data-provider';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import type { AopSheetIndex } from '../GraphProvider';
import {
  monthSpanText,
  roundEstimate,
  findQ1Priority,
  calendarSegments,
  buildPlCells,
  parseThresholdInput,
} from '../SheetView';
import { AopGraphProvider, useAopGraph } from '../GraphProvider';
import { apportion, formatSteps, pickScale, toSteps } from '../rounding';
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

describe('rounding helpers', () => {
  it('spreads rounded parts so they add up to the rounded total', () => {
    const parts = [6_602e6, 4_142e6, 2.57e6, 4_522e6, -6_151e6];
    const step = 1e8;
    const target = Math.round(parts.reduce((a, b) => a + b, 0) / step);
    const out = apportion(parts, target, step);
    expect(out.reduce((a, b) => a + b, 0)).toBe(target);
    expect(out[2]).toBe(0);
    expect(apportion([0, 0, 0], 0, 1)).toEqual([0, 0, 0]);
    expect(apportion([1.4, 1.4, 1.4], 5, 1)).toEqual([2, 2, 1]);
  });

  it('keeps one unit for the whole table', () => {
    const scale = pickScale([2.4e9, 3e5]);
    expect(scale).toEqual({ unit: 'ty', digits: 1 });
    expect(formatSteps(3, scale, true)).toBe('+0,3 tỷ');
    expect(formatSteps(0, scale)).toBe('0,0 tỷ');
    expect(pickScale([4e6, 2e5]).unit).toBe('trieu');
  });
});

describe('yearly profit table rounding', () => {
  const companies = aop.PRESET_IDS.flatMap((id) => {
    const base = aop.buildPreset(id);
    return [
      [id, base],
      ...base.riskOpps.map((r) => [
        `${id} with ${r.id} on`,
        { ...base, riskOpps: base.riskOpps.map((x) => ({ ...x, on: x.id === r.id })) },
      ]),
    ] as Array<[string, ReturnType<typeof aop.buildPreset>]>;
  });

  it.each(companies)('%s: the year column prints the rounded true totals and every column adds up', (_n, company) => {
    const result = aop.evaluateCompany(company);
    const { scale, steps } = buildPlCells(result);
    for (const id of ['pl.revenue', 'pl.gross', 'pl.ebit', 'pl.net']) {
      expect(steps[id][0]).toBe(toSteps(result.get(id), scale));
    }
    for (let i = 0; i < 5; i++) {
      const gross = steps['pl.revenue'][i] - steps['pl.cogs'][i];
      expect(steps['pl.gross'][i]).toBe(gross);
      const ebit = gross - steps['pl.opex'][i] - steps['pl.depreciation'][i] + steps['pl.otherIncome'][i];
      expect(steps['pl.ebit'][i]).toBe(ebit);
      expect(steps['pl.net'][i]).toBe(ebit - steps['pl.interest'][i] - steps['pl.tax'][i]);
    }
    for (const id of ['pl.revenue', 'pl.net', 'pl.tax']) {
      expect(steps[id].slice(1).reduce((a, b) => a + b, 0)).toBe(steps[id][0]);
    }
  });
});

/** Reads a printed amount such as "+1,23 tỷ" back to a number in that unit. */
const amount = (text: string): number =>
  Number(
    text
      .replace(/\s*(tỷ|triệu|đồng|%)\s*$/, '')
      .replace(/\./g, '')
      .replace(',', '.'),
  );
const unitOf = (text: string): string => (text.match(/(tỷ|triệu|đồng)\s*$/) ?? [''])[0];
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);

/** Cell texts for each body row of a table, the first cell being the label. */
function tableRows(name: string): string[][] {
  const table = screen.getByRole('table', { name });
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .queryAllByRole('cell')
        .map((cell) => cell.textContent ?? ''),
    );
}

describe.each(aop.PRESET_IDS)('SheetView with the %s preset', (presetId) => {
  const preset = aop.buildPreset(presetId);

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      `cos-aop-v1:${hostCompany.id}`,
      JSON.stringify({ company: { ...preset, id: hostCompany.id }, batches: [] }),
    );
  });

  it("sheet 2 rows add up on screen and speak the trade's words", () => {
    renderSheet(2);
    const rows = tableRows('Bảng 2 vì sao doanh thu thay đổi');
    const base = rows[0];
    const revenue = rows[rows.length - 1];
    const total = rows[rows.length - 2];
    const comps = rows.slice(1, -2);
    const unit = unitOf(base[1]);
    for (const row of [...comps, total, revenue]) {
      expect(unitOf(row[1])).toBe(unit);
    }
    close(
      comps.reduce((sum, row) => sum + amount(row[1]), 0),
      amount(total[1]),
    );
    close(amount(base[1]) + amount(total[1]), amount(revenue[1]));
    close(
      comps.reduce((sum, row) => sum + amount(row[2]), 0),
      amount(total[2]),
    );
    const labels = comps.map((row) => row[0]).join(' | ');
    if (preset.archetype === 'service_education') {
      expect(labels).toContain('học phí thu trước');
      expect(labels).toContain('học viên');
      expect(screen.getByText(/học phí, số học viên/)).toBeInTheDocument();
    } else {
      expect(labels).not.toContain('học phí');
    }
  });

  it('sheet 1 explains any gap between line-by-line gross profit and the total', () => {
    renderSheet(1);
    const rows = tableRows('Bảng 1 danh mục sản phẩm và dịch vụ');
    const totalRow = rows[rows.length - 1];
    const gapRow = rows.find((row) => row[0].startsWith('Phần '));
    if (presetId === 'english-center') {
      expect(gapRow?.[0]).toContain('học phí thu trước');
      const lineRow = rows.find((row) => row[0].startsWith('Lãi gộp cộng theo từng dòng'));
      expect(lineRow).toBeDefined();
      const grossText = totalRow[2].replace(/^Lãi gộp:\s*/, '');
      close(amount(lineRow?.[1] ?? '') + amount(gapRow?.[1] ?? ''), amount(grossText));
    } else {
      expect(gapRow).toBeUndefined();
    }
    expect(screen.queryByText(/sổ bán hàng/)).not.toBeInTheDocument();
  });

  it('sheet 6 prints one unit per table and every column adds up', () => {
    renderSheet(6);
    const pl = Object.fromEntries(
      tableRows('Báo cáo lãi lỗ và dòng tiền theo quý').map((row) => [row[0], row.slice(1, 6)]),
    );
    const plUnits = new Set(Object.values(pl).flat().map(unitOf));
    expect(plUnits.size).toBe(1);
    for (const cells of Object.values(pl)) {
      close(
        cells.slice(1).reduce((sum, c) => sum + amount(c), 0),
        amount(cells[0]),
      );
    }
    const n = (label: string, i: number) => amount(pl[label][i]);
    const cogsLabel = Object.keys(pl)[1];
    for (let i = 0; i < 5; i++) {
      close(n('Doanh thu ghi nhận', i) - n(cogsLabel, i), n('Lãi gộp', i));
      close(
        n('Lợi nhuận hoạt động', i) - n('Chi phí lãi vay', i) - n('Thuế thu nhập doanh nghiệp', i),
        n('Lãi ròng sau thuế', i),
      );
    }

    const cash = tableRows('Đường tiền mặt cuốn chiếu 12 tháng');
    const cashUnits = new Set(cash.flatMap((row) => row.slice(1).map(unitOf)));
    expect(cashUnits.size).toBe(1);
    const net = cash[cash.length - 2];
    const balance = cash[cash.length - 1];
    const streams = cash.slice(0, -2);
    for (let m = 1; m <= 12; m++) {
      close(
        streams.reduce((sum, row) => sum + amount(row[m]), 0),
        amount(net[m]),
      );
      if (m > 1) {
        close(amount(balance[m - 1]) + amount(net[m]), amount(balance[m]));
      }
    }
  });

  it('sheet 4 uses an example and 6P words that fit the trade', () => {
    renderSheet(4);
    const text = document.body.textContent ?? '';
    if (preset.archetype === 'service_education') {
      expect(text).not.toContain('Kênh phân phối');
      expect(text).not.toContain('thu hồi công nợ');
    }
    if (preset.sixP.some((row) => row.p === 'place')) {
      expect(text).toContain(
        preset.archetype === 'service_education' ? 'Cơ sở và hình thức học' : 'Kênh phân phối',
      );
    }
  });

  it('sheet 7 says the combined risk figure is not a plain sum', () => {
    renderSheet(7);
    expect(screen.getByText(/Ảnh hưởng chung lên lãi ròng/)).toBeInTheDocument();
    if (preset.riskOpps.length > 1) {
      expect(screen.getByText(/không bằng cộng từng dòng/)).toBeInTheDocument();
    }
  });
});
