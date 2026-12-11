import { aop } from 'librechat-data-provider';
import { ownerRatios } from '../owner';
import { calcFor } from '../calc';

const c6 = (revenue: number, year = '2025'): aop.DossierItem => ({
  elementId: 'C6',
  status: 'sourced',
  summary: 'Báo cáo tài chính.',
  sources: [{ title: 'BCTC', url: 'https://cdn.example.vn/bctc.pdf' }],
  figures: [{ label: 'Doanh thu thuần', value: revenue, unit: 'tỷ đồng', period: year }],
});

describe('what the owner says in everyday numbers becomes the matching ratio, written in the company\'s own numbers', () => {
  it('customers owe 120 tỷ on a revenue of 1.460 tỷ: 120 ÷ 1.460 × 365 = 30 days, and the revenue is said to come from the dossier', () => {
    const out = ownerRatios(['Khách đang nợ công ty tôi khoảng 120 tỷ'], [c6(1460)]);
    expect(out.computed).toHaveLength(1);
    expect(out.computed[0].label).toBe('Số ngày thu tiền');
    expect(out.computed[0].text).toContain('120 ÷ 1.460 × 365 = khoảng 30 ngày');
    expect(out.computed[0].text).toContain('doanh thu năm 2025 lấy từ hồ sơ');
    expect(out.texts[0]).toBe(out.computed[0].text);
  });

  it('a revenue the owner says wins over the dossier, and is said to be the owner\'s', () => {
    const out = ownerRatios(['Doanh thu năm ngoái 730 tỷ', 'Khách nợ 60 tỷ'], [c6(1460)]);
    expect(out.computed[0].text).toContain('60 ÷ 730 × 365 = khoảng 30 ngày');
    expect(out.computed[0].text).toContain('doanh thu anh/chị nói');
  });

  it('stock, what customers owe and what the company owes suppliers give the money tied up in the business', () => {
    const out = ownerRatios(['Hàng trong kho khoảng 80 tỷ', 'Khách nợ 120 tỷ', 'Nợ nhà cung cấp 50 tỷ'], []);
    expect(out.computed.map((c) => c.label)).toEqual(['Tiền phải ứng ra để chạy việc']);
    expect(out.computed[0].text).toContain('80 (hàng trong kho) + 120 (khách nợ) - 50 (nợ nhà cung cấp) = 150');
  });

  it('cost per 100 đồng of sales gives the gross margin, and the year\'s gross money when a revenue is known', () => {
    const said = ['Cứ bán 100 đồng thì tiền hàng hết 70 đồng'];
    const bare = ownerRatios(said, []);
    expect(bare.computed[0].text).toContain('100 - 70');
    expect(bare.computed[0].text).toContain('lãi gộp 30%');
    const withRevenue = ownerRatios(said, [c6(500)]);
    expect(withRevenue.computed[0].text).toContain('500 × 30%');
    expect(ownerRatios(['Tiền hàng 65 đồng trên 100 đồng bán'], []).computed[0].text).toContain('lãi gộp 35%');
  });

  it('cash and the monthly spend give the months the company can last', () => {
    const out = ownerRatios(['Tiền mặt đang có 12 tỷ', 'Chi phí cố định 600 triệu/tháng'], []);
    expect(out.computed.map((c) => c.label)).toEqual(['Số tháng trụ được']);
    expect(out.computed[0].text).toContain('12 chia tiền chi mỗi tháng 0,6 = khoảng 20 tháng');
  });

  it('a missing input means no figure and no guess; a later correction replaces an earlier number', () => {
    expect(ownerRatios(['Khách nợ 120 tỷ'], []).computed).toEqual([]);
    expect(ownerRatios(['Tiền mặt 12 tỷ'], []).computed).toEqual([]);
    expect(ownerRatios(['Bán 100 đồng thì tiền hàng 200 đồng'], []).computed).toEqual([]);
    const fixed = ownerRatios(['Khách nợ 120 tỷ', 'Thực ra khách nợ 60 tỷ'], [c6(730)]);
    expect(fixed.computed[0].text).toContain('60 ÷ 730 × 365');
  });

  it('a bare number without a money unit is not read as an amount', () => {
    expect(ownerRatios(['Khách nợ 120'], [c6(1460)]).computed).toEqual([]);
  });

  it('calcFor carries the ratio into the same computed list, even when the question is not about money', () => {
    const calc = calcFor('Khách trả chậm có sao không?', [c6(1460)], ['Khách đang nợ công ty tôi khoảng 120 tỷ'], []);
    expect(calc.cash).toBe(false);
    expect(calc.computed.map((c) => c.label)).toEqual(['Số ngày thu tiền']);
    expect(calc.texts).toHaveLength(1);
  });
});
