import type { Dossier, DossierFigure, DossierItem, ElementId } from '../dossier';
import { companyFromDossier } from '../dossierbridge';
import bmpJson from '../__fixtures__/bmp.json';

const base = bmpJson as unknown as Dossier;
const growth = (d: Dossier) => companyFromDossier(d).company.assumptions.find((a) => a.id === 'existing_growth_delta');
const withB2 = (figures: DossierFigure[]): Dossier => ({
  ...base,
  items: base.items.map((i) => (i.elementId === ('B2' as ElementId) ? ({ ...i, figures } as DossierItem) : i)),
});
const fig = (label: string, value: number): DossierFigure => ({ label, value, unit: '%', period: '2026', consolidated: true });

describe('một tỷ lệ tăng trưởng không rõ kỳ không được dùng để so mục tiêu với thị trường', () => {
  it('số có kỳ là số thị trường của mức tăng sản lượng', () => {
    const out = growth(withB2([fig('Mức tăng lượng hàng tiêu thụ trong 9 tháng đầu năm so với cùng kỳ', 24)]));
    expect(out?.value).toBeCloseTo(0.24, 5);
    expect(out?.prov?.cite).toBe('B2');
  });

  it('cùng số ấy mang dấu "không rõ kỳ" thì bị bỏ qua, mô hình dùng số mặc định của ngành', () => {
    const out = growth(withB2([fig('Mức tăng lượng hàng tiêu thụ (không rõ kỳ)', 24)]));
    expect(out?.value).not.toBeCloseTo(0.24, 5);
    expect(out?.prov?.cite).not.toBe('B2');
  });
});
