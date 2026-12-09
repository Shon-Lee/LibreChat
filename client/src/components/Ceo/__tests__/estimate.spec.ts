import type { aop } from 'librechat-data-provider';
import { formatFactDisplay, isIndustryEstimate } from '../intake/parts';

const fact = (value: number | string, unit: string, source: string): aop.FactEntry => ({
  label: 'x',
  value,
  unit,
  source,
});

describe('estimated facts read as estimates', () => {
  it('rounds an industry estimate to two significant figures and marks it', () => {
    expect(formatFactDisplay('revenue', fact(186.4, 'tỷ', 'Ước theo ngành'))).toBe(
      'Chưa biết, tạm ước khoảng 190 tỷ theo ngành',
    );
    expect(formatFactDisplay('staff', fact(218, 'người', 'Mô phỏng từ website'))).toBe(
      'khoảng 220 người',
    );
    expect(formatFactDisplay('grossMargin', fact(22.4, '%', 'Ước theo ngành'))).toBe(
      'Chưa biết, tạm ước khoảng 22% theo ngành',
    );
    expect(formatFactDisplay('fixedCost', fact(1.65, 'tỷ', 'Dữ liệu mẫu khởi tạo'))).toMatch(
      /^khoảng 1,[67] tỷ$/,
    );
    expect(formatFactDisplay('wc', fact(0.34, 'tỷ', 'Ước theo ngành'))).toBe(
      'Chưa biết, tạm ước khoảng 0,34 tỷ theo ngành',
    );
  });

  it('keeps what the owner typed or a file gave exactly as it is', () => {
    expect(formatFactDisplay('revenue', fact(186.4, 'tỷ', 'Anh/chị sửa'))).toBe('186,4 tỷ');
    expect(formatFactDisplay('revenue', fact(186.4, 'tỷ', 'Từ tệp đính kèm'))).toBe('186,4 tỷ');
    expect(formatFactDisplay('name', fact('Bao bì Phú An', '', 'Mô phỏng từ website'))).toBe(
      'Bao bì Phú An',
    );
    expect(formatFactDisplay('cash', fact(0, 'tỷ', 'Anh/chị sửa'))).toBe('0,0 tỷ');
  });

  it('says an industry guess is not known yet and an owner figure is not a guess', () => {
    const cash = fact(29, 'tỷ', 'Ước theo ngành');
    expect(formatFactDisplay('cash', cash)).toBe('Chưa biết, tạm ước khoảng 29 tỷ theo ngành');
    expect(isIndustryEstimate(cash)).toBe(true);
    expect(formatFactDisplay('cash', fact(0, 'tỷ', 'Ước theo ngành'))).toBe(
      'Chưa biết, tạm ước 0,0 tỷ theo ngành',
    );
    expect(isIndustryEstimate(fact(29, 'tỷ', 'Anh/chị sửa'))).toBe(false);
    expect(isIndustryEstimate(fact(29, 'tỷ', 'Mô phỏng từ website'))).toBe(false);
    expect(formatFactDisplay('staff', fact(214, 'người', 'Mô phỏng từ website'))).toBe(
      'khoảng 210 người',
    );
  });
});
