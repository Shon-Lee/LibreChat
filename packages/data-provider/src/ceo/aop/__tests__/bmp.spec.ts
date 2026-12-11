import type { Dossier, DossierFigure, DossierItem, ElementId } from '../dossier';
import { DossierSchema } from '../dossier';
import { companyFromDossier, headcountOf, liquidNow, periodEnd } from '../dossierbridge';
import bmpJson from '../__fixtures__/bmp.json';

/** Hồ sơ thật của Nhựa Bình Minh (BMP), rút gọn: các mục có nhãn dễ nhầm với một luật của cầu nối. */
const bmp = bmpJson as unknown as Dossier;
const assumption = (d: Dossier, id: string) => companyFromDossier(d).company.assumptions.find((a) => a.id === id);

const only = (d: Dossier, id: ElementId, figures: DossierFigure[]): Dossier => ({
  ...d,
  items: d.items.map((i) => (i.elementId === id ? ({ ...i, figures } as DossierItem) : i)),
});
const fig = (label: string, value: number, unit: string, period = '2026'): DossierFigure => ({ label, value, unit, period, consolidated: true });

describe('hồ sơ BMP vào bộ máy', () => {
  it('hồ sơ rút gọn vẫn hợp lệ', () => {
    expect(DossierSchema.safeParse(bmp).success).toBe(true);
  });

  it('thuế suất là 20% của mô hình, không phải mức giảm 30% của A10 hay thuế giá trị gia tăng 8%', () => {
    const tax = assumption(bmp, 'tax_rate');
    expect(tax?.value).toBe(0.2);
    expect(tax?.prov?.status).not.toBe('sourced');
    const a10 = bmp.items.find((i) => i.elementId === 'A10');
    expect(a10?.figures?.some((f) => f.value === 30 && /giảm/.test(f.label))).toBe(true);
    const lines = companyFromDossier(bmp).report.filter((l) => l.target === 'finance.tax');
    expect(lines).toHaveLength(0);
  });

  it('thuế suất đúng nhãn thì được lấy, kể cả khi mục A10 còn mức giảm đứng cạnh', () => {
    const d = only(bmp, 'A10', [
      ...(bmp.items.find((i) => i.elementId === 'A10')?.figures ?? []),
      fig('Thuế suất thuế thu nhập doanh nghiệp phổ thông', 20, '%'),
    ]);
    expect(assumption(d, 'tax_rate')?.value).toBe(0.2);
    expect(companyFromDossier(d).report.some((l) => l.target === 'finance.tax' && l.elementId === 'A10')).toBe(true);
    const odd = only(bmp, 'A10', [fig('Thuế suất thuế thu nhập doanh nghiệp phổ thông', 22, '%')]);
    expect(assumption(odd, 'tax_rate')?.value).toBeCloseTo(0.22, 5);
  });

  it('không lấy số có nhãn giảm, miễn, ưu đãi, hoàn, gia tăng hay GTGT làm thuế suất', () => {
    for (const label of [
      'Thuế suất thu nhập doanh nghiệp được giảm',
      'Thuế suất thu nhập doanh nghiệp ưu đãi',
      'Mức miễn thuế thu nhập doanh nghiệp',
      'Thuế suất thu nhập doanh nghiệp hoàn lại',
      'Thuế suất giá trị gia tăng, thu nhập doanh nghiệp không đổi',
      'Thuế suất GTGT thu nhập doanh nghiệp',
    ]) {
      expect(assumption(only(bmp, 'A10', [fig(label, 15, '%')]), 'tax_rate')?.value).toBe(0.2);
    }
  });

  it('lãi suất vay lấy khoảng 8,4 đến 10,9%, không lấy trần 4% của lĩnh vực ưu tiên', () => {
    const rate = assumption(bmp, 'interest_rate');
    expect(rate?.range?.low).toBeCloseTo(0.084, 5);
    expect(rate?.range?.high).toBeCloseTo(0.109, 5);
    expect(rate?.value).toBeCloseTo(0.0965, 5);
    const a3 = bmp.items.find((i) => i.elementId === 'A3');
    const priority = (a3?.figures ?? []).filter((f) => /ưu tiên/.test(f.label));
    // Đảo thứ tự để chắc không phụ thuộc vào thứ tự trong hồ sơ.
    const flipped = only(bmp, 'A3', [...priority, ...(a3?.figures ?? []).filter((f) => !/ưu tiên/.test(f.label))]);
    expect(assumption(flipped, 'interest_rate')?.range?.high).toBeCloseTo(0.109, 5);
    expect(assumption(only(bmp, 'A3', priority), 'interest_rate')?.value).not.toBeCloseTo(0.04, 5);
  });

  it('chênh quỹ lương không lấy tỷ lệ thiếu việc làm 1,31% hay số người', () => {
    const wage = assumption(bmp, 'payroll_delta');
    expect(wage?.value).not.toBeCloseTo(0.0131, 5);
    expect(wage?.prov?.status).not.toBe('sourced');
    const withHeadcount = only(bmp, 'A11', [fig('Lao động đang làm việc', 52, '%'), fig('Tỷ lệ lao động qua đào tạo', 29, '%'), fig('Tăng lương tối thiểu vùng', 7.2, '%')]);
    expect(assumption(withHeadcount, 'payroll_delta')?.value).toBeCloseTo(0.072, 5);
  });

  it('tăng trưởng sản lượng lấy số của ngành (B2), không lấy GDP, bán lẻ hay đầu tư của mục A', () => {
    const growth = assumption(bmp, 'existing_growth_delta');
    expect(growth?.value).toBeCloseTo(0.24, 5);
    expect(growth?.prov?.cite).toBe('B2');
  });

  it('tiền đầu kỳ là tiền cộng tiền gửi của E1 tại 30/09/2026, mới hơn cuối năm 2025 của C6', () => {
    const cash = assumption(bmp, 'opening_cash');
    expect(cash?.value).toBeCloseTo(2148.801833920e9, -3);
    expect(cash?.prov?.cite).toBe('E1');
    expect(cash?.prov?.basis).toContain('30/09/2026');
    expect(cash?.note).toContain('30/09/2026');
    expect(companyFromDossier(bmp).report.some((l) => l.elementId === 'E1' && /30\/09\/2026/.test(l.text))).toBe(true);
  });

  it('E1 cũ hơn hay bằng cuối năm của C6 thì giữ số C6, ghi ngày cuối năm', () => {
    const e1 = bmp.items.find((i) => i.elementId === 'E1');
    const older = {
      ...bmp,
      items: bmp.items.map((i) =>
        i.elementId === 'E1' ? ({ ...i, figures: (e1?.figures ?? []).map((f) => ({ ...f, period: 'Q3/2025' })) } as DossierItem) : i,
      ),
    };
    const cash = assumption(older, 'opening_cash');
    expect(cash?.value).toBeCloseTo((297.407970324 + 1760) * 1e9, -3);
    expect(cash?.note).toContain('31/12/2025');
  });

  it('nhân sự cuối năm 1.300 người của BMP được nhận', () => {
    expect(headcountOf(bmp)?.amount.value).toBe(1300);
    expect(companyFromDossier(bmp).company.facts?.find((f) => f.key === 'staff')?.value).toBe(1300);
  });
});

describe('nhãn nhân sự, kỳ và tiền E1', () => {
  const c3 = (figures: DossierFigure[]): Dossier => only(bmp, 'C3', figures);

  it('"Lao động toàn tập đoàn cuối năm" được nhận và thắng số công ty mẹ cùng kỳ', () => {
    const d = c3([fig('Lao động công ty mẹ cuối năm', 9000, 'người', '2025'), fig('Lao động toàn tập đoàn cuối năm', 32780, 'người', '2025')]);
    expect(headcountOf(d)?.amount.value).toBe(32780);
    for (const label of ['Nhân sự toàn công ty', 'Nhân viên hợp nhất cuối năm', 'Số lao động toàn tập đoàn']) {
      expect(headcountOf(c3([fig(label, 4200, 'người', '2025')]))?.amount.value).toBe(4200);
    }
  });

  it('số người đang tuyển, tỷ lệ và thu nhập không phải nhân sự', () => {
    const d = c3([
      fig('Lao động đang tuyển tại nhà máy', 5, 'người', '2026'),
      fig('Tỷ lệ lao động nữ', 40, '%', '2026'),
      fig('Thu nhập bình quân mỗi lao động', 0.0092, 'tỷ đồng', '2026'),
      fig('Doanh thu thuần trên mỗi lao động', 4.8, 'tỷ đồng', '2026'),
    ]);
    expect(headcountOf(d)).toBeNull();
  });

  it('đọc ngày cuối kỳ từ quý, tháng, năm hoặc ngày đầy đủ', () => {
    expect(periodEnd('Q3/2026')?.text).toBe('30/09/2026');
    expect(periodEnd('09/2026')?.text).toBe('30/09/2026');
    expect(periodEnd('2025')?.text).toBe('31/12/2025');
    expect(periodEnd('30/09/2026')?.text).toBe('30/09/2026');
    expect(periodEnd('cuối kỳ')).toBeNull();
  });

  it('chỉ cộng tiền và tiền gửi có khóa của kỳ mới nhất; không lấy số không khóa', () => {
    const e1 = (figures: DossierFigure[]) => liquidNow(only(bmp, 'E1', figures));
    const keyed = (period: string, cash: number, dep: number): DossierFigure[] => [
      { ...fig('Tiền và tương đương tiền', cash, 'tỷ đồng', period), key: 'cash' },
      { ...fig('Tiền gửi có kỳ hạn', dep, 'tỷ đồng', period), key: 'term_deposits' },
    ];
    expect(e1([...keyed('Q2/2026', 100, 200), ...keyed('Q3/2026', 700, 1400)])?.value).toBe(2100e9);
    // Số không khóa ở E1 không bao giờ được dùng; khi E1 không có số có khóa thì lấy tiền và tiền gửi có khóa cuối năm ở C6, kèm ngày của nó.
    const unkeyed = e1([fig('Tiền dùng được', 2057, 'tỷ đồng', 'Q3/2026')]);
    expect(unkeyed?.value).not.toBe(2057e9);
    expect(unkeyed?.date).toBe('31/12/2025');
    expect(unkeyed?.text).toContain('tại 31/12/2025');
    // Cả E1 lẫn C6 đều không có số có khóa thì không có kết quả.
    const bare = only(only(bmp, 'E1', [fig('Tiền dùng được', 2057, 'tỷ đồng', 'Q3/2026')]), 'C6', [fig('Doanh thu thuần', 5000, 'tỷ đồng', '2025')]);
    expect(liquidNow(bare)).toBeNull();
  });
});
