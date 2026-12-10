import { aop } from 'librechat-data-provider';
import { ObservedUrls, normalizeSection } from '../normalize';
import { amountKind, checkUnits, toBillions } from '../units';
import { calcFor } from '../../chat/calc';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL_A = 'https://chinhphu.vn/muc-luong-toi-thieu-vung-2026.pdf';
const fig = (label: string, value: number, unit: string, period = '2026'): aop.DossierFigure => ({ label, value, unit, period });

describe('an amount per person or per item keeps its natural unit', () => {
  // Sáu dòng A11 của sáu hồ sơ vòng 8: ba hồ sơ ghi 5.31 "tỷ đồng" (sai 1.000 lần), ba hồ sơ ghi 0.00531 "tỷ đồng" (đúng nhưng không đọc được).
  const summary = 'Từ ngày 01/01/2026, lương tối thiểu tháng vùng I là 5,31 triệu đồng, vùng II là 4,73 triệu đồng. Thu nhập bình quân của lao động năm 2025 là 8,4 triệu đồng một tháng, tăng 823.800 đồng.';

  it('BMP, Nghĩa, Pizza: 5.31 "tỷ đồng" is read back as 5,31 triệu đồng/tháng from the source text', () => {
    const out = checkUnits([fig('Lương tối thiểu tháng vùng I', 5.31, 'tỷ đồng'), fig('Lương tối thiểu tháng vùng II', 4.73, 'tỷ đồng')], summary);
    expect(out.figures).toEqual([fig('Lương tối thiểu tháng vùng I', 5.31, 'triệu đồng/tháng'), fig('Lương tối thiểu tháng vùng II', 4.73, 'triệu đồng/tháng')]);
    expect(out.dropped).toEqual([]);
    expect(out.converted).toHaveLength(2);
  });

  it('PNJ, HPG, TVP: 0.00531 and 0.0084 tỷ đồng become 5,31 and 8,4 triệu đồng; 0.0008238 tỷ becomes 823.800 đồng', () => {
    const out = checkUnits(
      [
        fig('Lương tối thiểu tháng vùng I', 0.00531, 'tỷ đồng'),
        fig('Thu nhập bình quân của lao động', 0.0084, 'tỷ đồng', '2025'),
        fig('Mức tăng thu nhập bình quân của lao động', 0.0008238, 'tỷ đồng', '2025'),
      ],
      summary,
    );
    expect(out.figures.map((f) => [f.value, f.unit])).toEqual([
      [5.31, 'triệu đồng/tháng'],
      [8.4, 'triệu đồng/người'],
      [823800, 'đồng/người'],
    ]);
    expect(out.dropped).toEqual([]);
  });

  it('a per-person figure of company scale whose number the source text does not state with a unit is dropped', () => {
    const out = checkUnits([fig('Lương tối thiểu tháng vùng III', 4.14, 'tỷ đồng')], 'Lương tối thiểu vùng III tăng so với năm 2025.');
    expect(out.figures).toEqual([]);
    expect(out.dropped).toHaveLength(1);
  });

  it('a gold price per chỉ: 0.0185 tỷ đồng is 18,5 triệu đồng/chỉ; 18.5 tỷ đồng is dropped unless the text says triệu', () => {
    const label = 'Giá vàng nhẫn mỗi chỉ';
    expect(checkUnits([fig(label, 0.0185, 'tỷ đồng', '12/2026')], '').figures).toEqual([fig(label, 18.5, 'triệu đồng/chỉ', '12/2026')]);
    expect(checkUnits([fig(label, 18.5, 'tỷ đồng', '12/2026')], 'Giá vàng nhẫn 18,5 triệu đồng/chỉ.').figures).toEqual([fig(label, 18.5, 'triệu đồng/chỉ', '12/2026')]);
    expect(checkUnits([fig(label, 18.5, 'tỷ đồng', '12/2026')], 'Giá vàng nhẫn tăng.').dropped).toHaveLength(1);
  });

  it('a range keeps both ends in the same unit', () => {
    const out = checkUnits([{ label: 'Lương công nhân bình quân tháng', low: 0.007, high: 0.009, unit: 'tỷ đồng', period: '2026' }], '');
    expect(out.figures[0]).toMatchObject({ low: 7, high: 9, unit: 'triệu đồng/tháng' });
  });

  it('totals are left alone: a payroll, a revenue, a per-store cost of billions, an amount already in triệu đồng', () => {
    const figs = [fig('Tổng quỹ lương năm 2025', 1250, 'tỷ đồng', '2025'), fig('Doanh thu thuần', 138855.1, 'tỷ đồng', '2025'), fig('Chi phí mỗi cửa hàng mới', 3.2, 'tỷ đồng'), fig('Lương tối thiểu vùng I', 5.31, 'triệu đồng/tháng')];
    expect(checkUnits(figs, '').figures).toEqual(figs);
  });

  it('knows which labels are per person and which per item', () => {
    expect(amountKind('Thu nhập bình quân của lao động')).toBe('person');
    expect(amountKind('Giá vàng SJC mỗi chỉ')).toBe('person');
    expect(amountKind('Chi phí mỗi cửa hàng mới')).toBe('unit');
    expect(amountKind('Tổng quỹ lương')).toBeUndefined();
    expect(amountKind('Doanh thu thuần')).toBeUndefined();
  });

  it('reads any money unit back in tỷ đồng, suffix or not', () => {
    expect(toBillions(fig('x', 800, 'triệu đồng'))).toBeCloseTo(0.8);
    expect(toBillions(fig('x', 5.31, 'triệu đồng/tháng'))).toBeCloseTo(0.00531);
    expect(toBillions(fig('x', 3.2, 'tỷ đồng'))).toBe(3.2);
    expect(toBillions(fig('x', 12, '%'))).toBeUndefined();
  });
});

describe('the section normalizer applies the unit check', () => {
  it('the A11 reply of three companies comes out in triệu đồng with the page check passing', () => {
    const reply = JSON.stringify({
      items: [
        {
          elementId: 'A11',
          status: 'sourced',
          summary: 'Từ 01/01/2026 lương tối thiểu tháng vùng I là 5,31 triệu đồng, vùng II là 4,73 triệu đồng.',
          figures: [fig('Lương tối thiểu tháng vùng I', 5.31, 'tỷ đồng'), fig('Lương tối thiểu tháng vùng II', 0.00473, 'tỷ đồng')],
          sources: [{ title: 'Chính phủ', url: URL_A }],
        },
      ],
    });
    const out = normalizeSection(reply, { allowed: ['A11'], observed: new ObservedUrls([URL_A]), now: NOW, host: 'mau.vn' });
    expect(out.items[0].figures?.map((f) => [f.value, f.unit])).toEqual([
      [5.31, 'triệu đồng/tháng'],
      [4.73, 'triệu đồng/tháng'],
    ]);
    expect(out.rejected).toContainEqual({ elementId: 'A11', rule: 'unit' });
  });

  it('a dropped figure is named in the summary', () => {
    const reply = JSON.stringify({
      items: [{ elementId: 'A11', status: 'sourced', summary: 'Lương tối thiểu tăng.', figures: [fig('Lương tối thiểu tháng vùng I', 5.31, 'tỷ đồng')], sources: [{ title: 'Chính phủ', url: URL_A }] }],
    });
    const out = normalizeSection(reply, { allowed: ['A11'], observed: new ObservedUrls([URL_A]), now: NOW, host: 'mau.vn' });
    expect(out.items[0].figures ?? []).toEqual([]);
    expect(out.items[0].summary).toContain('Lương tối thiểu tháng vùng I');
  });
});

describe('the free chat reads the same unit as the dossier: cost per store × number of stores', () => {
  const item = (figures: aop.DossierFigure[]): aop.DossierItem => ({ elementId: 'E2', status: 'sourced', summary: 'Chi phí mở cửa hàng.', figures, sources: [{ title: 'Nguồn', url: URL_A }] }) as aop.DossierItem;
  const ask = 'Công ty mở thêm 3 cửa hàng thì tiền có đủ không?';

  it('800 triệu đồng a store × 3 = 2,4 tỷ đồng', () => {
    const calc = calcFor(ask, [item([fig('Chi phí đầu tư mỗi cửa hàng mới', 800, 'triệu đồng')])], [], []);
    expect(calc.computed.some((c) => c.text.includes('3 cửa hàng × 800 triệu đồng') && c.text.includes('= 2,4 tỷ đồng'))).toBe(true);
  });

  it('3,2 tỷ đồng a store × 3 = 9,6 tỷ đồng, as before', () => {
    const calc = calcFor(ask, [item([fig('Chi phí đầu tư mỗi cửa hàng mới', 3.2, 'tỷ đồng')])], [], []);
    expect(calc.computed.some((c) => c.text.includes('= 9,6 tỷ đồng'))).toBe(true);
  });
});
