import { aop } from 'librechat-data-provider';
import { grossFromCost, inputShock, loanRoom, perPerson, receivableDays, runwayMonths, workingMoney } from '../ratio';
import { JARGON, MAX_OPEN_QUESTIONS, OWNER_TELL, TEMPLATES, buildOpenQuestions, withOwnerLines } from '../questions';
import { OWNER_KNOWS } from '../elements';

const missing = (elementId: aop.ElementId): aop.DossierItem => ({ elementId, status: 'missing', summary: 'Chưa tìm thấy dữ kiện công khai cho mục này.' });
const nothingFound = (): aop.DossierItem[] => aop.ELEMENT_IDS.map(missing);
const only = (ids: aop.ElementId[]) => new Set(aop.ELEMENT_IDS.filter((x) => !ids.includes(x)));
const idsOf = (qs: aop.OpenQuestion[]) => qs.map((q) => q.elementId);

describe('ask the owner what only the owner knows', () => {
  it('an unlisted company with B4, B5 and B6 missing is asked for its own peak months, raw materials and selling price', () => {
    const asked = buildOpenQuestions([missing('B4'), missing('B5'), missing('B6')], only(['B4', 'B5', 'B6']));
    expect(idsOf(asked)).toEqual(expect.arrayContaining(['B4', 'B5', 'B6']));
    expect(asked.find((q) => q.elementId === 'B4')?.question).toContain('Tháng nào');
    expect(asked.find((q) => q.elementId === 'B5')?.question).toContain('nguyên liệu');
    expect(asked.find((q) => q.elementId === 'B6')?.question).toContain('Giá bán');
  });

  it('a missing macro, regulation or industry-wide item gets no question and keeps the plain line', () => {
    const everything = buildOpenQuestions(nothingFound());
    for (const id of ['A1', 'A4', 'A7', 'A11', 'B1', 'B3', 'B7', 'B8', 'B10', 'B14', 'B19', 'F4', 'G4'] as aop.ElementId[]) expect(idsOf(everything)).not.toContain(id);
    const lines = withOwnerLines(nothingFound(), everything);
    expect(lines.find((i) => i.elementId === 'A7')?.summary).toBe('Chưa tìm thấy dữ kiện công khai cho mục này.');
    expect(lines.find((i) => i.elementId === 'B10')?.summary).not.toContain(OWNER_TELL);
  });

  it('every element the owner can answer has a question and every question belongs to such an element', () => {
    for (const id of OWNER_KNOWS) expect(TEMPLATES.some((t) => t.elementId === id)).toBe(true);
    for (const t of TEMPLATES) expect(OWNER_KNOWS.has(t.elementId)).toBe(true);
  });

  it('cash and debt come first, then revenue and margin, then the rest; the first five are priority 1 and priorities never go back', () => {
    const asked = buildOpenQuestions(nothingFound());
    const at = (id: aop.ElementId, part: string) => asked.findIndex((q) => q.elementId === id && q.question.includes(part));
    expect(asked.length).toBeGreaterThan(8);
    expect(asked.length).toBeLessThanOrEqual(MAX_OPEN_QUESTIONS);
    expect(asked.slice(0, 5).every((q) => q.priority === 1)).toBe(true);
    expect(asked.slice(5).every((q) => q.priority !== 1)).toBe(true);
    const priorities = asked.map((q) => q.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));
    const cashDebt = Math.max(at('E1', 'dùng được ngay'), at('D4', 'nợ vay'), at('E7', 'điều kiện'), at('E6', 'cam kết'));
    const revenue = Math.min(at('C6', 'Doanh thu'), at('C6', 'bán 100 đồng'), at('C8', 'Khách đang nợ'));
    const rest = Math.min(at('C3', 'người'), at('B4', 'Tháng nào'), at('C4', 'Khách chính'));
    expect(cashDebt).toBeGreaterThanOrEqual(0);
    expect(cashDebt).toBeLessThan(revenue);
    expect(revenue).toBeLessThan(rest);
  });

  it('a missing line the owner can answer says so in one line, only when that question is really asked', () => {
    const asked = buildOpenQuestions([missing('B4')], only(['B4']));
    const lines = withOwnerLines([missing('B4'), missing('B5')], asked);
    expect(lines.find((i) => i.elementId === 'B4')?.summary).toContain('Anh/chị cho biết tháng nào công ty bán nhiều nhất');
    expect(lines.find((i) => i.elementId === 'B5')?.summary).not.toContain(OWNER_TELL);
    expect(withOwnerLines(lines, asked).find((i) => i.elementId === 'B4')?.summary.split(OWNER_TELL)).toHaveLength(2);
  });
});

describe('plain questions: explained, everyday numbers, said what the app computes', () => {
  const questions = [...buildOpenQuestions(nothingFound()), ...TEMPLATES.map((t) => ({ ...t }))];

  it('every question has explain, example and computes', () => {
    for (const q of questions) {
      expect(typeof q.explain === 'string' && q.explain.length > 10).toBe(true);
      expect(typeof q.example === 'string' && q.example.length > 0).toBe(true);
      expect(typeof q.computes === 'string' && q.computes.length > 10).toBe(true);
      expect(q.computes).toMatch(/^Em /);
    }
  });

  it('no question uses a finance term without explaining it in the same question', () => {
    for (const q of questions) {
      for (const term of JARGON) {
        if (q.question.toLowerCase().includes(term.toLowerCase())) expect((q.explain ?? '').toLowerCase()).toContain(term.toLowerCase());
        expect(q.computes ?? '').not.toMatch(new RegExp(term, 'i'));
      }
    }
  });

  it('the questions ask for what the owner has in their head, not a ratio', () => {
    const all = buildOpenQuestions(nothingFound());
    const text = (id: aop.ElementId, part: string) => all.find((q) => q.elementId === id && q.question.includes(part));
    expect(text('C8', 'Khách đang nợ công ty')?.computes).toContain('khách trả tiền chậm bao nhiêu ngày');
    expect(text('C6', 'bán 100 đồng')).toBeDefined();
    expect(text('E7', 'nợ không được quá mấy lần vốn')?.question).toContain('chưa để ý');
    expect(text('C8', 'Hàng đang nằm trong kho')?.question).toContain('nợ nhà cung cấp');
    expect(all.some((q) => /ngày thu tiền|tỷ lệ|đòn bẩy/i.test(q.question))).toBe(false);
  });

  it('a question for a direction kind that waits for a figure carries the three fields', () => {
    const f4 = {
      elementId: 'F4',
      status: 'inferred',
      summary: 'x',
      basis: ['C6'],
      kindsConsidered: [{ directionKind: 'region', kept: false, line: 'Chưa có số.', basis: [], awaiting: { question: 'Vùng mới bán thêm được khoảng bao nhiêu phần trăm?', unit: '%' } }],
    } as unknown as aop.DossierItem;
    const q = buildOpenQuestions([f4], only([])).find((x) => x.directionKind === 'region');
    expect(q?.explain).toBeTruthy();
    expect(q?.example).toBe('5%');
    expect(q?.computes).toMatch(/^Em /);
  });
});

describe('the app computes for the owner, in plain words with the arithmetic shown once', () => {
  it('gross margin from the cost of 100 đồng of sales, and the year with revenue', () => {
    expect(grossFromCost(70)).toBe('Bán 100 đồng thì còn 30 đồng sau tiền hàng (100 - 70), tức lãi gộp 30%.');
    expect(grossFromCost(70, 15)).toBe('Bán 100 đồng thì còn 30 đồng sau tiền hàng (100 - 70), tức lãi gộp 30%; với doanh thu 15 tỷ đồng thì lãi gộp cả năm khoảng 4,5 tỷ đồng (15 × 30%).');
    expect(grossFromCost(120)).toBeUndefined();
  });

  it('days of receivables from what customers owe and the year revenue', () => {
    expect(receivableDays(2, 15)).toBe('Khách đang nợ 2 trên doanh thu 15 một năm: 2 ÷ 15 × 365 = khoảng 48,7 ngày, tức khách trả tiền sau chừng ấy ngày.');
    expect(receivableDays(2, 0)).toBeUndefined();
  });

  it('money the company fronts, from stock, owed by customers and owed to suppliers', () => {
    expect(workingMoney(3, 2, 1.5)).toBe('3 (hàng trong kho) + 2 (khách nợ) - 1,5 (nợ nhà cung cấp) = 3,5: đó là số tiền công ty đang phải ứng ra để chạy việc kinh doanh.');
    expect(workingMoney(1, 0, 2)).toContain('nhà cung cấp đang cho chịu nhiều hơn');
  });

  it('room under the bank limit on debt, and the overshoot when over', () => {
    expect(loanRoom(8, 4, 3)).toBe('Nợ 8 trên vốn 4 là 2 lần, ngân hàng cho phép 3 lần: còn vay thêm được tối đa 4 (3 × 4 - 8) trước khi chạm mức đó.');
    expect(loanRoom(14, 4, 3)).toContain('đã vượt mức 2');
    expect(loanRoom(8, 0, 3)).toBeUndefined();
  });

  it('months the cash lasts, the hit of a price rise on margin, and revenue per person', () => {
    expect(runwayMonths(3, 0.5)).toBe('Tiền dùng được 3 chia tiền chi mỗi tháng 0,5 = khoảng 6 tháng nếu không thu thêm đồng nào.');
    expect(inputShock(70, 60, 10)).toContain('= 4,2 đồng');
    expect(perPerson(15, 25)).toBe('Doanh thu 15 tỷ đồng chia 25 người = khoảng 600 triệu đồng mỗi người một năm.');
    expect(perPerson(15, 0)).toBeUndefined();
  });
});
