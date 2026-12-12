import type { Plan2 } from '../plan2';
import { ARTIFACT_IDS, makeEmptyFacts } from '../intake';
import { plan2 } from '../../../ceo/aop';
import { fmtNumber } from '../format';

const slider = (sample: Plan2, index: number, value: number) =>
  plan2.sliderOut(sample.extra.sliders[index], value, sample.company.plan, 1);

const billions = (text: string) => Number(text.replace(' tỷ', '').replace(',', '.'));

/** What build() proposes for the fixed cost on this sample's sheet, at one decimal. */
const proposalFor = (sample: Plan2) => {
  const month = sample.company.numbers.find((n) => n.id === 'fixedCost')?.value ?? '';
  const built = plan2.build({
    profile: {
      archetype: 'trade_retail',
      sourceInput: '',
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: 'Công ty thử',
      industry: 'bán lẻ',
      products: '',
      channels: '',
      customers: '',
      location: '',
      unitName: 'đơn',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts: makeEmptyFacts(),
    owner: { numbers: { fixedCost: billions(month) } },
  });
  const [, sum] = built.company.threshold.why.split('= ');
  return { month, proposal: `${fmtNumber(billions(sum), 1)} tỷ` };
};

describe('plan2 samples', () => {
  it.each([plan2.SAMPLE_A, plan2.SAMPLE_B])(
    'says the sample threshold is the owner’s choice over what the app proposes',
    (sample) => {
      const { month, proposal } = proposalFor(sample);
      expect(sample.company.threshold.source).toBe('Chu');
      expect(sample.company.threshold.why).toContain(
        `app đề xuất ${proposal} (1,5 tháng chi cố định ${month}); chủ chọn`,
      );
    },
  );

  it.each([
    [plan2.SAMPLE_A, '≥ 4,0 tỷ (chủ chọn; app đề xuất 3,5)'],
    [plan2.SAMPLE_B, '≥ 2,0 tỷ tiền rảnh (chủ chọn; app đề xuất 1,4)'],
  ])('writes the same choice on the cash line of the threshold table', (sample, limit) => {
    expect(sample.company.plan.thresholds[0].limit).toBe(limit);
  });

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
    expect(company.threshold).toEqual({
      value: '4,0 tỷ',
      source: 'Chu',
      how: 'tap',
      why: 'app đề xuất 3,5 tỷ (1,5 tháng chi cố định 2,3 tỷ); chủ chọn 4,0 để dư phòng',
    });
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
    expect(company.threshold).toEqual({
      value: '2,0 tỷ tiền rảnh',
      source: 'Chu',
      how: 'tap',
      why: 'app đề xuất 1,4 tỷ (1,5 tháng chi cố định 0,92 tỷ); chủ chọn 2,0 tỷ tiền rảnh, so với tiền rảnh chứ không so với tiền trong tài khoản',
    });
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
