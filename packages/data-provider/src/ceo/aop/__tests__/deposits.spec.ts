import type { Dossier, DossierFigure, DossierItem, ElementId } from '../dossier';
import { DossierSchema } from '../dossier';
import { hoaPhatDossier } from '../__fixtures__/hoaphat';
import { liquidCash, suggestPosture } from '../posture';
import { companyFromDossier } from '../dossierbridge';

const TY = 1e9;
const SRC = { title: 'Báo cáo tài chính quý 3/2026', url: 'https://example.test/bmp/bctc-q3-2026.pdf#page=4', publishedAt: '2026-10' };
const fig = (label: string, value: number, period: string, key?: DossierFigure['key']): DossierFigure => ({
  label,
  value,
  unit: 'tỷ đồng',
  period,
  consolidated: true,
  ...(key ? { key } : {}),
});

/** Số dạng công ty niêm yết giữ phần lớn tiền ở tiền gửi có kỳ hạn: tiền mặt 297 tỷ, tiền gửi 1.435,6 tỷ. */
function withCash(c6: DossierFigure[], e1: DossierFigure[]): Dossier {
  const keep = hoaPhatDossier.items.filter((i) => i.elementId !== 'C6' && i.elementId !== 'E1');
  const base = hoaPhatDossier.items.find((i) => i.elementId === 'C6') as DossierItem;
  const money = base.figures?.filter((f) => !/tien va tuong duong|Tiền và tương đương/i.test(f.label)) ?? [];
  const c6Item: DossierItem = { ...base, figures: [...money, ...c6] };
  const e1Item: DossierItem = { elementId: 'E1' as ElementId, status: 'sourced', summary: 'Vốn dùng được.', sources: [SRC], figures: e1 };
  return { ...hoaPhatDossier, items: [...keep, c6Item, e1Item] };
}

const cash = fig('Tiền và tương đương tiền', 297, '2024', 'cash');
const deposits = fig('Tiền gửi có kỳ hạn và đầu tư giữ đến đáo hạn', 1435.6, '2024', 'term_deposits');

describe('tiền gửi có kỳ hạn là một số riêng, và động cơ tính nó là tiền', () => {
  const dossier = withCash([cash, deposits], [fig('Tiền và tương đương tiền', 297, 'Q3/2026', 'cash'), fig('Tiền gửi có kỳ hạn', 1435.6, 'Q3/2026', 'term_deposits')]);

  it('hồ sơ vẫn hợp lệ: trường mới chỉ thêm, không đổi tên hay bỏ trường nào', () => {
    expect(DossierSchema.safeParse(dossier).success).toBe(true);
    const c6 = dossier.items.find((i) => i.elementId === 'C6');
    expect(c6?.figures?.filter((f) => f.key === 'term_deposits')).toHaveLength(1);
    expect(c6?.figures?.find((f) => f.key === 'cash')?.value).toBe(297);
  });

  it('lịch sử giữ tiền mặt và tiền gửi thành hai số, không gộp', () => {
    const { company } = companyFromDossier(dossier);
    const y = company.history?.find((h) => h.year === 2024);
    expect(y?.cash).toBe(297 * TY);
    expect(y?.deposits).toBeCloseTo(1435.6 * TY, -3);
    expect(liquidCash(y ?? {})).toBeCloseTo((297 + 1435.6) * TY, -3);
  });

  it('tiền đầu kỳ và gợi ý D3 tính cả tiền gửi', () => {
    const { company } = companyFromDossier(dossier);
    const opening = company.assumptions.find((a) => a.id === 'opening_cash');
    expect(opening?.value).toBeCloseTo((297 + 1435.6) * TY, -3);
    const d3 = suggestPosture(company).find((p) => p.id === 'D3');
    expect(d3).toBeDefined();
    const why = JSON.stringify(d3?.prov ?? {});
    expect(why).toMatch(/gồm 1\.436 tỷ tiền gửi có kỳ hạn/);
    expect(why).toMatch(/có 1\.733 tỷ tiền và tiền gửi/);
  });

  it('vốn dùng được ở E1 cộng tiền gửi vào tiền mặt', () => {
    const { company } = companyFromDossier(dossier);
    expect(company.caps?.capital?.usableCash).toBeCloseTo((297 + 1435.6) * TY, -3);
  });

  it('không có số tiền gửi thì kết quả y như cũ: chỉ tiền mặt', () => {
    const plain = withCash([cash], [fig('Tiền và tương đương tiền', 297, 'Q3/2026', 'cash')]);
    const { company } = companyFromDossier(plain);
    expect(company.history?.find((h) => h.year === 2024)?.deposits).toBeUndefined();
    expect(company.assumptions.find((a) => a.id === 'opening_cash')?.value).toBe(297 * TY);
  });

  it('nhận ra tiền gửi theo nhãn khi mô hình quên đặt `key`', () => {
    const noKeys = withCash([fig('Tiền và tương đương tiền', 297, '2024'), fig('Tiền gửi có kỳ hạn', 1435.6, '2024')], []);
    const y = companyFromDossier(noKeys).company.history?.find((h) => h.year === 2024);
    expect(y?.cash).toBe(297 * TY);
    expect(y?.deposits).toBeCloseTo(1435.6 * TY, -3);
  });
});
