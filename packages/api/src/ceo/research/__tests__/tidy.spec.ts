import { tidyNumbers, viApprox, viTidy } from '../tidy';

describe('tidyNumbers', () => {
  it('writes machine numbers the Vietnamese way with at most two decimals', () => {
    const out = tidyNumbers('giá vốn 2023 = 5156.984370216 − 2116.419970158 = 3040.564400058 tỷ đồng, mỗi 1% là 30.40564400058 tỷ đồng, 380000 tấn × 70% = 266000 tấn');
    expect(out).toBe('giá vốn 2023 = 5.157 − 2.116,4 = 3.040,6 tỷ đồng, mỗi 1% là 30,41 tỷ đồng, 380.000 tấn × 70% = 266.000 tấn');
  });
  it('leaves years, dates, codes, grouped numbers and short decimals alone', () => {
    const text = 'Năm 2025 (C6, Q3/2026), ngày 21/10/2026: doanh thu 35.410,59 tỷ, 2.970 tấn, 192,92 ngày, 55,1%';
    expect(tidyNumbers(text)).toBe(text);
  });
  it('turns a dot decimal into a comma decimal and cuts a long comma decimal', () => {
    expect(tidyNumbers('thuê kho 1.08 tỷ đồng, lãi 12,3456 tỷ')).toBe('thuê kho 1,08 tỷ đồng, lãi 12,35 tỷ');
  });
  it('a year that carries a unit is a number and gets its grouping', () => {
    expect(tidyNumbers('sản lượng 2030 tấn')).toBe('sản lượng 2.030 tấn');
  });
  it('rounds results sensibly', () => {
    expect(viApprox(27726.7)).toBe('27.730');
    expect(viApprox(277.267)).toBe('277');
    expect(viApprox(33.04)).toBe('33');
    expect(viApprox(2.46)).toBe('2,5');
    expect(viTidy(5509.58)).toBe('5.509,6');
  });
});
