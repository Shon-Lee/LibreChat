import * as aop from '../index';

const PAGE =
  'TVP Food chuyên sản xuất bánh mì và bột mì cho tiệm bánh. Nhà máy tại Bình Dương, hơn 130+ nhân viên, 3 chi nhánh. Liên hệ 0901234567.';

describe('readQuantities', () => {
  it('reads Vietnamese money and counts, digits and words', () => {
    const q = aop.readQuantities('Doanh thu 12 tỷ, thêm 1,5 tỷ, 450 triệu, tám chục người, 40%, 1 tỷ rưỡi');
    expect(q.map((x) => x.billions)).toEqual([12, 1.5, 0.45, null, null, 1.5]);
    expect(q.find((x) => x.unit === 'count')?.value).toBe(80);
    expect(q.find((x) => x.unit === 'percent')?.value).toBe(40);
  });
  it('does not read "năm ngoái" as a number', () => {
    expect(aop.readQuantities('doanh thu năm ngoái tầm 28 tỷ').map((x) => x.value)).toEqual([28]);
  });
});

describe('groundWebsiteExtraction', () => {
  const good = {
    name: 'TVP Food',
    sectorId: 'food_processing',
    archetype: 'manufacturing_b2b',
    industry: 'sản xuất bánh mì và bột mì',
    products: ['bánh mì', 'bột mì'],
    channels: null,
    customers: 'tiệm bánh',
    location: 'Bình Dương',
    scaleHints: [{ kind: 'staff', value: 130, floor: false, quote: '130+ nhân viên' }],
    evidence: [
      { field: 'name', quote: 'TVP Food' },
      { field: 'sectorId', quote: 'sản xuất bánh mì' },
      { field: 'archetype', quote: 'Nhà máy tại Bình Dương' },
      { field: 'industry', quote: 'chuyên sản xuất bánh mì và bột mì' },
      { field: 'products', quote: 'bánh mì và bột mì' },
      { field: 'customers', quote: 'cho tiệm bánh' },
      { field: 'location', quote: 'Bình Dương' },
    ],
  };

  it('keeps grounded fields and treats 130+ as a floor', () => {
    const g = aop.groundWebsiteExtraction(good, PAGE);
    expect(g?.name).toBe('TVP Food');
    expect(g?.sectorId).toBe('food_processing');
    expect(g?.scaleHints).toEqual([{ kind: 'staff', value: 130, floor: true, quote: '130+ nhân viên' }]);
  });

  it('drops fields whose quote is not in the page', () => {
    const bad = { ...good, evidence: good.evidence.map((e) => (e.field === 'customers' ? { ...e, quote: 'cho siêu thị lớn' } : e)) };
    const g = aop.groundWebsiteExtraction(bad, PAGE);
    expect(g?.customers).toBeNull();
    expect(g?.evidence.some((e) => e.field === 'customers')).toBe(false);
  });

  it('drops invented numbers and unknown sectors', () => {
    const bad = {
      ...good,
      sectorId: 'unicorn',
      scaleHints: [
        { kind: 'staff', value: 500, floor: false, quote: '130+ nhân viên' },
        { kind: 'branches', value: 9, floor: false, quote: '3 chi nhánh' },
        { kind: 'factories', value: 4, floor: false, quote: 'bốn nhà máy khắp cả nước' },
      ],
    };
    const g = aop.groundWebsiteExtraction(bad, PAGE);
    expect(g?.sectorId).toBeNull();
    expect(g?.scaleHints).toEqual([]);
  });

  it('drops a name that is not on the page and returns null for junk', () => {
    expect(aop.groundWebsiteExtraction({ ...good, name: 'Vinamilk' }, PAGE)?.name).toBeNull();
    expect(aop.groundWebsiteExtraction('not json', PAGE)).toBeNull();
    expect(aop.groundWebsiteExtraction({ name: null, products: [], evidence: [], scaleHints: [] }, PAGE)).toBeNull();
  });
});

describe('groundUnderstanding', () => {
  const TEXT = 'thật ra bên anh có 45 người, doanh thu năm ngoái tầm 28 tỷ, bán chủ yếu cho tiệm bánh mì';
  it('keeps numbers present in the text and converts units', () => {
    const g = aop.groundUnderstanding(
      {
        intent: 'correction',
        updates: [
          { key: 'staff', value: 45, quote: '45 người' },
          { key: 'revenue', value: 28, quote: '28 tỷ' },
          { key: 'customers', value: 'tiệm bánh mì', quote: 'cho tiệm bánh mì' },
        ],
      },
      TEXT,
    );
    expect(g?.updates.map((u) => [u.key, u.value])).toEqual([
      ['staff', 45],
      ['revenue', 28],
      ['customers', 'tiệm bánh mì'],
    ]);
  });
  it('drops numbers not in the text, wrong units and unknown keys', () => {
    const g = aop.groundUnderstanding(
      {
        intent: 'correction',
        updates: [
          { key: 'staff', value: 54, quote: '45 người' },
          { key: 'revenue', value: 28000, quote: '28 tỷ' },
          { key: 'cash', value: 5, quote: 'tiền mặt 5 tỷ' },
          { key: 'favouriteColor', value: 'xanh', quote: '45 người' },
        ],
      },
      TEXT,
    );
    expect(g?.updates).toEqual([]);
  });
  it('reads word numbers and million amounts', () => {
    const g = aop.groundUnderstanding(
      { intent: 'answer', updates: [{ key: 'staff', value: 80, quote: 'tám chục người' }, { key: 'cash', value: 0.45, quote: '450 triệu' }] },
      'tám chục người, tiền mặt 450 triệu',
    );
    expect(g?.updates.map((u) => u.value)).toEqual([80, 0.45]);
  });
  it('questions carry no updates', () => {
    const g = aop.groundUnderstanding({ intent: 'question', updates: [{ key: 'staff', value: 45, quote: '45 người' }], question: 'Vì sao lỗ?' }, TEXT);
    expect(g?.updates).toEqual([]);
    expect(g?.question).toBe('Vì sao lỗ?');
  });
});

describe('ungroundedNumbers', () => {
  const ctx = ['Tiền mặt: 450 triệu', 'Đủ chi trong 3,2 tháng', 'Doanh thu 28 tỷ'];
  it('accepts numbers that are in the context, in any unit form', () => {
    expect(aop.ungroundedNumbers('1. Còn đủ 3,2 tháng.\n2. Tiền mặt 0,45 tỷ so với doanh thu 28 tỷ.', ctx)).toEqual([]);
  });
  it('flags numbers that are not in the context', () => {
    expect(aop.ungroundedNumbers('Nên thu về 5 tỷ trong 2 tháng', ctx)).toEqual([5, 2]);
  });

  it('does not accept a partner or customer count as staff', () => {
    const page = '10 + NĂM KINH NGHIỆM 50 + CÔNG TRÌNH 600 + ĐỐI TÁC & KHÁCH HÀNG 50 + NHÂN SỰ';
    const hints = [
      { kind: 'staff', value: 600, floor: true, quote: '600 + ĐỐI TÁC & KHÁCH HÀNG' },
      { kind: 'staff', value: 50, floor: true, quote: '50 + NHÂN SỰ' },
    ];
    const g = aop.groundWebsiteExtraction(
      { name: null, sectorId: null, industry: 'xây dựng', products: [], evidence: [{ field: 'industry', quote: 'CÔNG TRÌNH' }], scaleHints: hints },
      page,
    );
    expect(g?.scaleHints).toEqual([{ kind: 'staff', value: 50, floor: true, quote: '50 + NHÂN SỰ' }]);
  });
});
