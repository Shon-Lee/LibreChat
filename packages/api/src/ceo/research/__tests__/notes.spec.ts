import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { hasLatest, latestQuarter, mergeNotes, notesTargets, settleSameDoc } from '../notes';
import { createMemoryResearchStore } from '../store';
import { startResearch } from '../pipeline';

const AR = 'https://cdn.example.vn/bao-cao-thuong-nien-2025.pdf';
const Q3 = 'https://cdn.example.vn/bctc-hop-nhat-quy-3-2026.pdf';
const fig = (label: string, value: number, period: string, unit = 'tỷ đồng', key?: 'cash' | 'term_deposits') => ({ label, value, unit, period, consolidated: true, ...(key ? { key } : {}) });
const item = (elementId: string, status: aop.DossierItem['status'], summary: string, figures: aop.DossierFigure[] = [], url = `${AR}#page=100`): aop.DossierItem =>
  ({ elementId, status, summary, figures, ...(status === 'missing' ? {} : { sources: [{ title: 'BCTN 2025', url }] }) }) as aop.DossierItem;

describe('latest quarter (latest)', () => {
  it('a listed company must have the quarter that ended more than 45 days ago', () => {
    expect(latestQuarter(new Date('2026-12-11T00:00:00Z'))).toEqual({ rank: 202609, label: 'Q3/2026' });
    expect(latestQuarter(new Date('2026-11-10T00:00:00Z'))).toEqual({ rank: 202606, label: 'Q2/2026' });
    expect(latestQuarter(new Date('2027-01-05T00:00:00Z')).label).toBe('Q3/2026');
    expect(latestQuarter(new Date('2027-02-20T00:00:00Z')).label).toBe('Q4/2026');
  });

  it('BMP stops at 2025 so C6 is re-read; PNJ has Q3/2026 so C6 is left alone', () => {
    const q = latestQuarter(new Date('2026-12-11T00:00:00Z'));
    const bmp = [item('C6', 'sourced', 'Năm 2025.', [fig('Doanh thu thuần', 5200, '2025')]), item('E7', 'missing', 'Chưa tìm thấy.')];
    const pnj = [item('C6', 'sourced', 'Q3/2026.', [fig('Doanh thu thuần quý III', 12000, 'Q3/2026'), fig('Lợi nhuận gộp quý III', 2000, 'Q3/2026'), fig('Lợi nhuận sau thuế quý III', 700, 'Q3/2026'), fig('Lũy kế 9 tháng doanh thu thuần', 33000, 'Q3/2026'), fig('Lũy kế 9 tháng lợi nhuận gộp', 5500, 'Q3/2026'), fig('Lũy kế 9 tháng lợi nhuận sau thuế', 1900, 'Q3/2026'), fig('Lũy kế 9 tháng lưu chuyển tiền thuần từ hoạt động kinh doanh', 900, 'Q3/2026')])];
    const quarterOnly = [item('C6', 'sourced', 'Q3/2026.', [fig('Doanh thu thuần', 12000, 'Q3/2026')])];
    expect(hasLatest(bmp[0], q)).toBe(false);
    expect(notesTargets(bmp, q)).toEqual(expect.arrayContaining(['C6', 'E7', 'E6', 'D4', 'D5', 'D6', 'D8', 'E1', 'C5']));
    expect(notesTargets(pnj, q)).not.toContain('C6');
    expect(notesTargets(quarterOnly, q)).toContain('C6');
  });

  it('a re-read adds the quarter to C6 and keeps the old years', () => {
    const base = item('C6', 'sourced', 'Năm 2025.', [fig('Doanh thu thuần', 5200, '2025')]);
    const extra = item('C6', 'sourced', 'Quý III/2026.', [fig('Doanh thu thuần', 1500, 'Q3/2026'), fig('Doanh thu thuần', 5200, '2025')], `${Q3}#page=4`);
    const merged = mergeNotes(base, extra);
    expect(merged.figures?.map((f) => f.period)).toEqual(['2025', 'Q3/2026']);
    expect(merged.sources?.length).toBe(2);
  });
});

describe('same_doc', () => {
  it('an element left generic while the statements are open is reported unread; "đã đọc <mục>, không có" is a valid answer', () => {
    const items = [
      item('C6', 'sourced', 'Năm 2025.', [fig('Doanh thu thuần', 5200, '2025')]),
      item('E7', 'missing', 'Chưa tìm được nguồn công khai kiểm chứng được cho mục này.'),
      item('E6', 'missing', 'Đã đọc thuyết minh cam kết thuê hoạt động của BCTC hợp nhất quý III/2026, không có.'),
    ];
    const { unread, fixed } = settleSameDoc(items);
    expect(unread).toContain('E7');
    expect(unread).not.toContain('E6');
    expect(fixed.find((i) => i.elementId === 'E7')?.summary).toContain('chưa lấy được');
  });

  it('nothing is reported when no statement was opened', () => {
    expect(settleSameDoc([item('C6', 'missing', 'Chưa tìm thấy.')]).unread).toEqual([]);
  });
});

/** Lượt công ty của một công ty niêm yết dừng ở năm 2025; lượt đọc lại thuyết minh thấy quý III/2026, cổ tức đã duyệt, mua hàng của TPC Vina. */
function client(): ResearchClient {
  return {
    async search({ input }): Promise<ResearchCall> {
      const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
      if (input.includes('read the financial statements of')) {
        const items = [
          { elementId: 'C6', status: 'sourced', summary: 'Quý III/2026: doanh thu thuần 1.500 tỷ đồng.', sources: [{ title: 'BCTC quý III/2026', url: `${Q3}#page=4` }], figures: [fig('Doanh thu thuần quý III', 1500, 'Q3/2026')] },
          { elementId: 'E7', status: 'sourced', summary: 'HĐQT duyệt tạm ứng cổ tức đợt 1/2026 ngày 28/10/2026.', sources: [{ title: 'BCTC quý III/2026', url: `${Q3}#page=20` }], figures: [fig('Tạm ứng cổ tức đợt 1/2026 đã duyệt', 532.1, '10/2026')] },
          { elementId: 'D6', status: 'sourced', summary: 'Mua của TPC Vina 9 tháng 2026.', sources: [{ title: 'BCTC quý III/2026', url: `${Q3}#page=21` }], figures: [fig('Mua hàng từ TPC Vina', 301.4, 'Q3/2026')] },
          { elementId: 'E6', status: 'missing', summary: 'Đã đọc thuyết minh cam kết thuê hoạt động của BCTC hợp nhất quý III/2026, không có.' },
        ].filter((i) => asked.includes(i.elementId));
        return { text: JSON.stringify({ items }), observedUrls: [Q3], model: 'fake', usage: { input: 10, output: 5 } };
      }
      const company = input.includes('SECTION: the company itself');
      const items = asked.map((id) =>
        company && id === 'C6'
          ? { elementId: 'C6', status: 'sourced', summary: 'Năm 2025.', sources: [{ title: 'BCTN 2025', url: `${AR}#page=100` }], figures: [fig('Doanh thu thuần', 5200, '2025')] }
          : { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' },
      );
      return { text: JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'ống nhựa', archetype: 'manufacturing_b2b', listed: true, ticker: 'MAU' } }), observedUrls: [AR], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

describe('the statements pass in a run', () => {
  it('fills C6 (latest quarter), E7 (approved dividend) and D6 from the files already opened, and says what stayed unread', async () => {
    const events: ResearchEvent[] = [];
    await startResearch({ client: client(), store: createMemoryResearchStore(), newId: () => 'job1', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => new Date('2026-12-11T00:00:00Z') }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
    const last = events[events.length - 1];
    if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
    const map = aop.dossierItemMap(last.dossier);
    expect(map.get('C6')?.figures?.map((f) => f.period)).toEqual(expect.arrayContaining(['2025', 'Q3/2026']));
    expect(map.get('E7')?.status).toBe('sourced');
    expect(map.get('D6')?.figures?.[0]?.value).toBe(301.4);
    expect(map.get('E6')?.summary).toContain('Đã đọc thuyết minh cam kết thuê');
    expect(last.dossier.failures.some((f) => f.elementIds?.includes('D8'))).toBe(true);
    expect(map.get('D8')?.summary).toContain('chưa lấy được');
  });
});

describe('the page check in a run (rule page)', () => {
  it('moves the dividend to the page that prints it, drops the figure printed nowhere, and keeps what is on its page', async () => {
    const filler = 'Công ty cổ phần báo cáo tài chính hợp nhất cho kỳ kế toán kết thúc ngày 30 tháng 9 năm 2026 đơn vị tính tỷ đồng thuyết minh 1.111 2.222 3.333';
    const pages = Array.from({ length: 22 }, (_, i) => `${filler} trang ${i + 1}${i === 3 ? ' doanh thu thuần 1.500' : ''}${i === 20 ? ' tạm ứng cổ tức đợt 1/2026 532,1' : ''}`);
    const readPages = async (url: string) => (url === Q3 ? ({ kind: 'text', pages: pages.length, read: async (n: number) => pages[n - 1] ?? '' } as const) : null);
    const events: ResearchEvent[] = [];
    await startResearch({ client: client(), store: createMemoryResearchStore(), newId: () => 'job2', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => new Date('2026-12-11T00:00:00Z'), readPages }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
    const last = events[events.length - 1];
    if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
    const map = aop.dossierItemMap(last.dossier);
    expect(map.get('C6')?.sources?.some((s) => s.page === 4)).toBe(true);
    expect(map.get('E7')?.sources?.find((s) => s.url.startsWith(Q3))?.page).toBe(21);
    expect(map.get('D6')?.figures ?? []).toEqual([]);
    expect(map.get('D6')?.summary).toContain('Bỏ số không thấy trên trang đã trích');
  });
});
