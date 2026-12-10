import type { aop } from 'librechat-data-provider';
import { conflicts, consistentItems, mentions } from '../consistent';

const fig = (label: string, value: number, period: string, unit = 'cửa hàng'): aop.DossierFigure => ({ label, value, unit, period, consolidated: true });
const item = (elementId: string, summary: string, figures: aop.DossierFigure[] = []): aop.DossierItem => ({ elementId, status: 'sourced', summary, figures, sources: [{ title: 's', url: 'https://x.vn/a' }] }) as aop.DossierItem;

/** Hồ sơ PNJ thật: C3 có 424 cửa hàng ở Q3/2026, E8 nói "403 điểm tại 31 tỉnh" đến 30/09/2026. */
const PNJ = (): aop.DossierItem[] => [
  item('C3', '7.123 nhân viên và 424 cửa hàng theo báo cáo hợp nhất.', [fig('Cửa hàng toàn hệ thống', 424, 'Q3/2026'), fig('Nhân viên toàn tập đoàn', 7123, 'Q3/2026', 'người')]),
  item('E8', 'Đến 30/09/2026, hệ thống phân phối có 403 điểm tại 31 tỉnh, thành phố, trong đó có một trung tâm kinh doanh sỉ.'),
];

describe('consistent: the same count at the same date must agree across elements', () => {
  it('reads counts from figures and from the words with the date of the sentence', () => {
    expect(mentions(PNJ()[1])).toEqual([{ id: 'E8', measure: 'stores', value: 403, rank: 202609 }]);
    expect(mentions(PNJ()[0]).filter((m) => m.measure === 'stores').map((m) => m.value)).toEqual([424, 424]);
  });

  it('PNJ: 424 stores in C3 against 403 in E8 at Q3/2026 is a conflict and both elements say so', () => {
    const out = consistentItems(PNJ());
    expect(out.conflicts).toHaveLength(1);
    expect(out.items.map((i) => i.elementId).sort()).toEqual(['C3', 'E8']);
    expect(out.items[1].summary).toContain('số cửa hàng ở E8 là 403 còn ở C3 là 424 cùng kỳ 09/2026');
  });

  it('is exempt when one line writes both numbers to explain the gap', () => {
    const items = PNJ();
    items.push(item('B17', 'Hệ thống có 424 cửa hàng, trong đó 403 điểm bán lẻ và 21 trung tâm sỉ, đến 30/09/2026.'));
    expect(conflicts(items)).toEqual([]);
  });

  it('is not a conflict across different dates, when a period is unknown, or for percentages', () => {
    const items = [item('C3', 'Có 424 cửa hàng.', [fig('Cửa hàng', 424, 'Q3/2026')]), item('E8', 'Cuối năm 2024 có 403 điểm tại 31 tỉnh.'), item('B17', 'Có 380 cửa hàng.'), item('A5', 'x', [fig('Tỷ lệ cửa hàng', 65, 'Q3/2026', '%')])];
    expect(conflicts(items)).toEqual([]);
  });

  it('writes the note once', () => {
    const first = consistentItems(PNJ());
    const items = PNJ().map((i) => first.items.find((c) => c.elementId === i.elementId) ?? i);
    expect(consistentItems(items).items).toEqual([]);
  });
});
