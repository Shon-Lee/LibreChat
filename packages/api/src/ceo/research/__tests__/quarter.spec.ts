import { aop } from 'librechat-data-provider';
import { latestQuarter, newestAnnualYear, notesTargets, quarterGaps, thinNotes } from '../notes';
import { companyPrompt, notesPrompt } from '../prompts';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL_A = 'https://example.com/bctc-q3-2026.pdf#page=7';
const quarter = latestQuarter(NOW);
const fig = (label: string, value: number, period: string, unit = 'tỷ đồng'): aop.DossierFigure => ({ label, value, unit, period });
const item = (elementId: string, figures: aop.DossierFigure[], extra: Partial<aop.DossierItem> = {}): aop.DossierItem =>
  ({ elementId, status: 'sourced', summary: 'Đã đọc.', figures, sources: [{ title: 'BCTC', url: URL_A }], ...extra }) as aop.DossierItem;

// C6 của một công ty niêm yết như hồ sơ vòng 8: có ba năm và cột quý III, mất cả bốn số 9 tháng đầu năm 2026.
const quarterOnly = item('C6', [
  fig('Doanh thu thuần', 3100, '2025'),
  fig('Doanh thu thuần quý III', 1020, 'Q3/2026'),
  fig('Lợi nhuận gộp quý III', 210, 'Q3/2026'),
  fig('Lợi nhuận sau thuế quý III', 88, 'Q3/2026'),
]);
const full = item('C6', [
  ...(quarterOnly.figures ?? []),
  fig('Lũy kế 9 tháng doanh thu thuần', 2900, 'Q3/2026'),
  fig('Lũy kế 9 tháng lợi nhuận gộp', 600, 'Q3/2026'),
  fig('Lũy kế 9 tháng lợi nhuận sau thuế', 250, 'Q3/2026'),
  fig('Lũy kế 9 tháng lưu chuyển tiền thuần từ hoạt động kinh doanh', 140, 'Q3/2026'),
]);

describe('C6 of the newest quarter has both columns and the cash flow (follow-up 9, listed companies)', () => {
  it('the newest quarter at the run date is Q3/2026', () => {
    expect(quarter.label).toBe('Q3/2026');
  });

  it('a C6 with only the quarter column lacks the four year-to-date figures', () => {
    expect(quarterGaps(quarterOnly, quarter)).toEqual(['revenue year to date', 'gross profit year to date', 'profit after tax year to date', 'net operating cash flow year to date']);
  });

  it('a C6 with the quarter column, the year-to-date column and the cash flow lacks nothing', () => {
    expect(quarterGaps(full, quarter)).toEqual([]);
  });

  it('a C6 with a year-to-date column only lacks the quarter column', () => {
    const ytd = item('C6', (full.figures ?? []).filter((f) => f.label.startsWith('Lũy kế')));
    expect(quarterGaps(ytd, quarter)).toEqual(['revenue of the quarter alone', 'gross profit of the quarter alone', 'profit after tax of the quarter alone']);
  });

  it('a C6 with no figure of the newest quarter is left to the latest check; a missing C6 asks nothing here', () => {
    expect(quarterGaps(item('C6', [fig('Doanh thu thuần', 3100, '2025')]), quarter)).toEqual([]);
    expect(quarterGaps({ elementId: 'C6', status: 'missing', summary: '' } as aop.DossierItem, quarter)).toEqual([]);
  });

  it('for the first quarter the quarter is the year to date: only the cash flow needs its own figure', () => {
    const q1 = { rank: 202603, label: 'Q1/2026' };
    const c6 = item('C6', [fig('Doanh thu thuần quý I', 900, 'Q1/2026'), fig('Lợi nhuận gộp quý I', 200, 'Q1/2026'), fig('Lợi nhuận sau thuế quý I', 80, 'Q1/2026')]);
    expect(quarterGaps(c6, q1)).toEqual(['net operating cash flow year to date']);
  });

  it('the notes pass re-reads a C6 that has the quarter but lacks a column, and names what is lacking in the prompt', () => {
    expect(notesTargets([quarterOnly], quarter)).toContain('C6');
    expect(notesTargets([full], quarter)).not.toContain('C6');
    const text = notesPrompt(NOW, 'mau.vn', [], ['C6'], quarter.label, false, quarterGaps(quarterOnly, quarter));
    expect(text).toContain('C6 of Q3/2026 still lacks: revenue year to date; gross profit year to date');
    expect(notesPrompt(NOW, 'mau.vn', [], ['C6'], quarter.label)).not.toContain('still lacks');
  });
});

describe('the notes of the statements are read again when they are thin', () => {
  it('E7 with a lender line and an interim dividend is complete; without either it is thin', () => {
    expect(thinNotes(item('E7', [fig('Vay Ngân hàng A', 300, '2026'), fig('Cổ tức tạm ứng 2026', 6500, '10/2026', 'đồng/cổ phiếu')]))).toBe(false);
    expect(thinNotes(item('E7', [fig('Vay Ngân hàng A', 300, '2026')]))).toBe(true);
    expect(thinNotes(item('E7', [fig('Cổ tức tạm ứng 2026', 6500, '10/2026', 'đồng/cổ phiếu')]))).toBe(true);
  });

  it('D6 with one figure, C5 with a segment lacking its share, E6 with no figure are thin; a missing row is handled elsewhere', () => {
    expect(thinNotes(item('D6', [fig('Mua từ nhóm SCG', 800, '2025')]))).toBe(true);
    expect(thinNotes(item('D6', [fig('Mua từ nhóm SCG', 800, '2025'), fig('Mua từ nhóm SCG', 610, 'Q3/2026')]))).toBe(false);
    expect(thinNotes(item('C5', [], { entries: [{ kind: 'segment', name: 'Bán lẻ', revenue: '2.000 tỷ đồng năm 2025' }] }))).toBe(true);
    expect(thinNotes(item('C5', [], { entries: [{ kind: 'segment', name: 'Bán lẻ', revenue: '2.000 tỷ đồng năm 2025', share: '70%' }] }))).toBe(false);
    expect(thinNotes(item('E6', []))).toBe(true);
    expect(thinNotes({ elementId: 'E7', status: 'missing', summary: '' } as aop.DossierItem)).toBe(false);
    expect(thinNotes(item('D8', []))).toBe(false);
  });

  it('a thin row is a target of the notes pass; a complete one is not', () => {
    const thin = item('E7', [fig('Vay Ngân hàng A', 300, '2026')]);
    expect(notesTargets([full, thin], quarter)).toContain('E7');
    expect(notesTargets([full, item('E7', [fig('Vay Ngân hàng A', 300, '2026'), fig('Cổ tức tạm ứng', 6500, '10/2026', 'đồng/cổ phiếu')])], quarter)).not.toContain('E7');
  });

  it('the notes prompt asks for every lender, the dividend per share and total, related parties by group, hedging yes or no', () => {
    const text = notesPrompt(NOW, 'mau.vn', [], ['C5', 'D6', 'D8', 'E6', 'E7'], 'Q3/2026');
    expect(text).toContain('every lender listed');
    expect(text).toContain('đồng/cổ phiếu');
    expect(text).toContain('totalled by counterparty group');
    expect(text).toContain('yes or no');
    expect(text).toContain('Read every page');
  });
});

describe('the newest annual report comes first', () => {
  it('the newest annual report of a listed company on 11/12/2026 is the one for 2025; in March 2026 it is still the one for 2024', () => {
    expect(newestAnnualYear(NOW)).toBe(2025);
    expect(newestAnnualYear(new Date('2026-03-31T00:00:00Z'))).toBe(2024);
    expect(newestAnnualYear(new Date('2026-04-01T00:00:00Z'))).toBe(2025);
  });

  it('the company prompt of a listed company names it; a private company does not get the rule', () => {
    const seed = { companyName: 'Mẫu', industryLabel: '', archetype: 'manufacturing_b2b' as const, products: [], pagesRead: [], summary: '' };
    const listed = companyPrompt(NOW, 'mau.vn', seed, undefined, ['C7', 'C9'], false, true);
    expect(listed).toContain('is the one for 2025');
    expect(listed).toContain('names that report');
    expect(companyPrompt(NOW, 'mau.vn', seed, undefined, ['C7', 'C9'], false, false)).not.toContain('is the one for 2025');
  });
});
