import type { Plan2 } from '../plan2';
import { ARTIFACT_IDS } from '../intake';
import { plan2 } from '../../../ceo/aop';

const slider = (sample: Plan2, index: number, value: number) =>
  plan2.sliderOut(sample.extra.sliders[index], value, sample.company.plan, 1);

describe('plan2 samples', () => {
  it('ports the factory sample from the prototype', () => {
    const { company, extra } = plan2.SAMPLE_A;
    expect(company.name).toBe('Công ty Mẫu');
    expect(company.switches.map((s) => s.name)).toEqual([
      'Giữ hàng',
      'Khách trả',
      'Giới hạn',
      'Doanh thu',
    ]);
    expect(company.numbers).toHaveLength(10);
    expect(company.questions).toHaveLength(5);
    expect(company.threshold).toEqual({ value: '4,0 tỷ', why: 'bằng khoảng 1,5 tháng chi' });
    expect(company.plan.cards.map((c) => c.money)).toEqual([
      '1,06 tỷ',
      '1,50 tỷ',
      '0,42 tỷ',
      '0,40 tỷ',
    ]);
    expect(company.plan.cash.free).toHaveLength(13);
    expect(extra.threshold).toBe(4);
  });

  it('ports the accounting sample from the prototype', () => {
    const { company, extra } = plan2.SAMPLE_B;
    expect(company.name).toBe('Công ty Mẫu B');
    expect(company.notApplicable.map((r) => r.name)).toEqual([
      'Hàng trong kho',
      'Giá nguyên liệu',
      'Tăng ca máy',
    ]);
    expect(company.plan.cards).toHaveLength(3);
    expect(company.plan.cash.acct).toHaveLength(13);
    expect(extra.threshold).toBe(2);
  });

  it('keys chat lines, flags and warnings by document id', () => {
    for (const sample of [plan2.SAMPLE_A, plan2.SAMPLE_B]) {
      const ids = [
        ...Object.keys(sample.company.plan.chat),
        ...Object.keys(sample.extra.warn),
        ...sample.extra.flagDocs,
      ];
      expect(ids.filter((id) => !(ARTIFACT_IDS as readonly string[]).includes(id))).toEqual([]);
    }
  });
});

describe('plan2 sliderOut', () => {
  it('lowers the cash low point when customers pay later', () => {
    expect(slider(plan2.SAMPLE_A, 0, 45)).toMatchObject({ txt: '4,4 tỷ', bad: false });
    expect(slider(plan2.SAMPLE_A, 0, 60)).toMatchObject({
      txt: '3,1 tỷ · dưới ngưỡng',
      txt0: '3,1 tỷ',
      bad: true,
    });
  });

  it('lowers the profit when input prices rise', () => {
    expect(slider(plan2.SAMPLE_A, 1, 15)).toMatchObject({ txt: '8,2 tỷ', bad: false });
  });

  it('widens the gap when more customers drop their package', () => {
    expect(slider(plan2.SAMPLE_B, 0, 12)).toMatchObject({ txt: '4,6 tỷ', bad: false });
    expect(slider(plan2.SAMPLE_B, 0, 15)).toMatchObject({ txt: '5,2 tỷ · khó lấp', bad: true });
  });
});
