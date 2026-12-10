import type { aop } from 'librechat-data-provider';
import { ceilingItem, e1Ceiling, liquidityItem } from '../cash';
import { datesIn, periodRank } from '../period';

type Fig = aop.DossierFigure;
const fig = (label: string, value: number, period: string, unit = 'tỷ đồng', key?: 'cash' | 'term_deposits'): Fig => ({ label, value, unit, period, consolidated: true, ...(key ? { key } : {}) });
const item = (elementId: string, summary: string, figures: Fig[] = [], status: aop.DossierItem['status'] = 'sourced'): aop.DossierItem =>
  ({ elementId, status, summary, figures, sources: [{ title: 'nguồn', url: 'https://example.vn/doc.pdf#page=4' }] }) as aop.DossierItem;

/** Số thật của hồ sơ Bình Minh: tiền và tiền gửi Q3/2026, tạm ứng cổ tức đợt 1/2026 (532,1 tỷ đồng) duyệt 28/10/2026, sau ngày khóa sổ. */
const BMP = (): aop.DossierItem[] => [
  item('E1', 'Tiền và tiền gửi có kỳ hạn tại 30/09/2026.', [fig('Tiền và tương đương tiền', 713.155875013, 'Q3/2026', 'tỷ đồng', 'cash'), fig('Tiền gửi có kỳ hạn', 1435.645958907, 'Q3/2026', 'tỷ đồng', 'term_deposits')]),
  item('E7', 'HĐQT duyệt tạm ứng cổ tức đợt 1/2026 ngày 28/10/2026.', [fig('Tạm ứng cổ tức đợt 1/2026 đã duyệt chi', 532.1, '28/10/2026')]),
];

/** Số thật của hồ sơ PNJ: tiền 1.242,214 và tiền gửi 82,583 ở Q3/2026; vay ngắn hạn 4.320,57 trong đó 700 tỷ vay cá nhân lãi 10%/năm đến hạn 25/09/2027. */
const PNJ = (): aop.DossierItem[] => [
  item('E1', 'Theo báo cáo hợp nhất quý III/2026.', [fig('Tiền và tương đương tiền', 1242.214, 'Q3/2026', 'tỷ đồng', 'cash'), fig('Tiền gửi có kỳ hạn', 82.583, 'Q3/2026', 'tỷ đồng', 'term_deposits')]),
  item('E7', 'Vay theo thuyết minh 16.', [fig('Vay và nợ thuê tài chính ngắn hạn', 4320.57, 'Q3/2026'), fig('Vay cá nhân không tài sản bảo đảm, lãi suất', 10, 'Q3/2026', '%')]),
];

describe('E1 ceiling after the balance date (after_period)', () => {
  it('BMP: the interim dividend approved 28/10/2026 is subtracted and named with its source and date', () => {
    const c = e1Ceiling(BMP());
    expect(c?.total).toBeCloseTo(713.155875013 + 1435.645958907 - 532.1, 6);
    expect(c?.text).toContain('1.616,7');
    expect(c?.text).toContain('cổ tức đã duyệt 532,1 (E7, 28/10/2026)');
    expect(c?.text).not.toContain('2.148,8');
  });

  it('BMP: a dividend named only in words after the date is reported as not subtracted, never silently dropped', () => {
    const items = BMP();
    items[1] = item('E7', 'HĐQT duyệt tạm ứng cổ tức đợt 1/2026 ngày 28/10/2026.', []);
    const c = e1Ceiling(items);
    expect(c?.total).toBeCloseTo(2148.8, 1);
    expect(c?.restricted).toContain('chưa trừ khoản chi đã duyệt 10/2026');
  });

  it('a dividend dated before the balance date is already in the cash and is not subtracted', () => {
    const items = BMP();
    items[1] = item('E7', 'Cổ tức 2025 đã trả 15/05/2026.', [fig('Cổ tức 2025 đã duyệt', 400, '05/2026')]);
    expect(e1Ceiling(items)?.total).toBeCloseTo(2148.8, 1);
  });

  it('PNJ: short-term borrowings and the highest rate stand beside the ceiling', () => {
    const c = e1Ceiling(PNJ());
    expect(c?.text).toContain('1.324,8');
    expect(c?.debt).toContain('vay ngắn hạn 4.320,57 tỷ đồng');
    expect(c?.debt).toContain('lãi suất cao nhất 10%/năm');
  });

  it('the ceiling sentence is written into E1 once, with the debt, so the reader of E1 sees the number the checks use', () => {
    const items = PNJ();
    const written = ceilingItem(items);
    expect(written?.summary).toContain('Trần tiền dùng được: 1.324,8 tỷ đồng');
    expect(written?.summary).toContain('vay ngắn hạn 4.320,57');
    expect(ceilingItem([written as aop.DossierItem, items[1]])).toBeUndefined();
  });

  it('with nothing to subtract and no debt, E1 is left as the model wrote it', () => {
    const items = [BMP()[0]];
    expect(ceilingItem(items)).toBeUndefined();
  });

  it('E1 is built from C6 when the statements hold the cash', () => {
    const c6 = item('C6', 'BCTC hợp nhất.', [fig('Tiền', 1242.214, 'Q3/2026', 'tỷ đồng', 'cash'), fig('Tiền gửi', 82.583, 'Q3/2026', 'tỷ đồng', 'term_deposits')]);
    expect(liquidityItem([c6])?.summary).toContain('1.324,8');
  });
});

describe('period helpers', () => {
  it('ranks a full date by its month and finds dates written in words', () => {
    expect(periodRank('28/10/2026')).toBe(202610);
    expect(datesIn('duyệt ngày 28/10/2026, chi tháng 12/2026 và quý IV/2026')).toEqual([202610, 202612, 202612]);
  });
});

describe('a plan that says there will be no cash dividend subtracts nothing', () => {
  it('PNJ C12: "không chia cổ tức tiền mặt" approved 21/10/2026 is not a pending payout', () => {
    const items = PNJ();
    items.push(item('C12', 'Ngày 21/10/2026, đại hội cổ đông bất thường thông qua kế hoạch điều chỉnh năm 2026: lỗ sau thuế 6.270,554 tỷ đồng và không chia cổ tức tiền mặt.'));
    const c = e1Ceiling(items);
    expect(c?.total).toBeCloseTo(1324.8, 1);
    expect(c?.restricted).not.toContain('chưa trừ khoản chi đã duyệt');
  });
});
