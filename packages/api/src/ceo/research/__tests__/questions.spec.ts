import { aop } from 'librechat-data-provider';
import { MAX_OPEN_QUESTIONS, buildOpenQuestions } from '../questions';

const missing = (elementId: aop.ElementId): aop.DossierItem => ({ elementId, status: 'missing', summary: 'Chưa tìm thấy.' });
const nothingFound = (): aop.DossierItem[] => aop.ELEMENT_IDS.map(missing);

describe('owner questions for a company with no public statements (sourced_or_asked)', () => {
  it('Kềm Nghĩa-like dossier, everything missing: usable cash, debt due, loan terms and commitments are asked inside the 8-question limit', () => {
    const asked = buildOpenQuestions(nothingFound());
    const ids = asked.map((q) => q.elementId);
    expect(asked.length).toBeLessThanOrEqual(MAX_OPEN_QUESTIONS);
    expect(ids).toEqual(expect.arrayContaining(['C3', 'C6', 'E1', 'D4', 'E7', 'E6']));
    expect(asked.find((q) => q.elementId === 'D4')?.question).toContain('đến hạn trong 12 tháng');
    expect(asked.find((q) => q.elementId === 'E1' && q.unit === 'tỷ đồng')?.question).toContain('dùng được ngay');
    expect(asked.find((q) => q.elementId === 'E6')?.acceptsRange).toBe(true);
  });

  it('the hard ceilings come before the softer owner choices: priority order is kept', () => {
    const asked = buildOpenQuestions(nothingFound());
    const priorities = asked.map((q) => q.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));
    expect(asked.findIndex((q) => q.elementId === 'D4')).toBeLessThan(asked.findIndex((q) => q.elementId === 'D2'));
  });

  it('a listed company is not asked for what its statements publish', () => {
    const asked = buildOpenQuestions(nothingFound(), new Set<aop.ElementId>(['C3', 'C5', 'C6']), true);
    const ids = asked.map((q) => q.elementId);
    expect(ids).not.toContain('D4');
    expect(ids).not.toContain('E6');
    expect(ids).not.toContain('E7');
    // Chỉ còn câu tiền dùng được, vì chưa có số tiền nào để làm trần cho phương án.
    expect(asked.filter((q) => q.question.includes('dùng được ngay'))).toHaveLength(1);
    const withMoney = nothingFound().map((i) => (i.elementId === 'E1' ? ({ ...i, status: 'sourced', summary: 'Tiền.', sources: [{ title: 'BCTC', url: 'https://example.gov.vn/bc.pdf' }], figures: [{ label: 'Tiền và tương đương tiền', value: 120, unit: 'tỷ đồng', period: '2025', key: 'cash' }] } as aop.DossierItem) : i));
    expect(buildOpenQuestions(withMoney, new Set<aop.ElementId>(['C3', 'C5', 'C6']), true).some((q) => q.question.includes('dùng được ngay'))).toBe(false);
  });

  it('an element the research did read is not asked again', () => {
    const items = nothingFound().map((i) => (i.elementId === 'D4' ? ({ ...i, status: 'sourced', summary: 'Vay ngắn hạn 120 tỷ đồng.', sources: [{ title: 'Trái phiếu HNX', url: 'https://hnx.vn/tp.pdf' }] } as aop.DossierItem) : i));
    expect(buildOpenQuestions(items).map((q) => q.elementId)).not.toContain('D4');
  });
});
