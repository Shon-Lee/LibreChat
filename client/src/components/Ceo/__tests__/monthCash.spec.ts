import { aop } from 'librechat-data-provider';
import type { MonthCashKey } from '../intake/monthCash';
import {
  monthCashVerdict,
  nextMonthCashQuestion,
  parseMonthCashAmount,
  readMonthCash,
} from '../intake/monthCash';

const TR = 1_000_000;
const facts = () => aop.makeEmptyFacts('Công nợ khách chưa thu', 'triệu thùng');

const verdictOf = (monthCash: Partial<Record<MonthCashKey, number | null>>) =>
  monthCashVerdict(readMonthCash({ monthCash, facts: facts() }));

describe('Tiền tháng này', () => {
  it('asks cash, then monthly spend, then receivables, then supplier payments', () => {
    const order: string[] = [];
    let monthCash: Partial<Record<MonthCashKey, number | null>> = {};
    for (;;) {
      const next = nextMonthCashQuestion(readMonthCash({ monthCash, facts: facts() }));
      if (!next) {
        break;
      }
      order.push(next.key);
      monthCash = { ...monthCash, [next.key]: null };
    }
    expect(order).toEqual(['cash', 'spend', 'receivable', 'payable']);
  });

  it('gives no answer until it has cash and monthly spend, and says which is missing', () => {
    const v = verdictOf({ cash: 800 * TR, spend: null });
    expect(v.kind).toBe('pending');
    expect(v.headline).toBe('Chưa đủ số để kết luận');
    expect(v.caveats.join(' ')).toContain('chi mỗi tháng');
  });

  it('says how much is short and what to collect or put off first', () => {
    const v = verdictOf({
      cash: 300 * TR,
      spend: 450 * TR,
      receivable: 100 * TR,
      payable: 200 * TR,
    });
    expect(v.kind).toBe('short');
    expect(v.headline).toBe('Thiếu 250 triệu tháng này, kể cả khi thu hết khách nợ.');
    expect(v.steps.join(' ')).toContain('Đòi đủ 100 triệu');
    expect(v.steps.join(' ')).toContain('hoãn 200 triệu');
  });

  it('says it is enough only if a named amount is collected', () => {
    const v = verdictOf({
      cash: 500 * TR,
      spend: 450 * TR,
      receivable: 300 * TR,
      payable: 200 * TR,
    });
    expect(v.kind).toBe('collect');
    expect(v.headline).toContain('nếu thu được 150 triệu');
  });

  it('says it is enough and names the numbers it did not count', () => {
    const v = verdictOf({ cash: 1.2e9, spend: 450 * TR, receivable: null, payable: null });
    expect(v.kind).toBe('enough');
    expect(v.headline).toBe('Đủ để trả lương và chi cố định tháng này, còn dư 750 triệu.');
    expect(v.caveats).toHaveLength(2);
  });

  it('takes cash the owner already gave but never an estimated one', () => {
    const given = facts();
    given.cash = { ...given.cash, value: 2.5, source: 'Từ lời kể' };
    given.fixedCost = { ...given.fixedCost, value: 0.4, source: aop.INDUSTRY_ESTIMATE_SOURCE };
    const lines = readMonthCash({ facts: given });
    expect(lines.find((l) => l.key === 'cash')).toMatchObject({ status: 'known', value: 2.5e9 });
    expect(lines.find((l) => l.key === 'spend')?.status).toBe('unasked');
    expect(nextMonthCashQuestion(lines)?.key).toBe('spend');
  });

  it('reads 450 as 450 triệu and 1,2 tỷ as 1.2 billion đồng', () => {
    expect(parseMonthCashAmount('450')).toBe(450 * TR);
    expect(parseMonthCashAmount('1,2 tỷ')).toBe(1.2e9);
    expect(parseMonthCashAmount('800 triệu')).toBe(800 * TR);
    expect(parseMonthCashAmount('không rõ')).toBeNull();
  });
});
