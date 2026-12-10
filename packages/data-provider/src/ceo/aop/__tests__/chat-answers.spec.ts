import * as aop from '../index';

const P03_STORY =
  'SBS HOUSE ở Đà Nẵng, thiết kế và xây nhà trọn gói, làm nội thất cho gia đình và nhà đầu tư. Có khoảng 130 nhân sự, làm công trình ở nhiều tỉnh.';
const P07_FIRST =
  'Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy, đồ gá và kết cấu thép cho nhà máy. Xưởng khoảng 30 người.';
const P07_FIX_1 = 'Tên công ty là Cơ khí Minh Hùng, ở Hải Phòng. Khoảng 31 người.';
const P07_FIX_2 = 'Sửa lại: xưởng gia công cơ khí ở Hải Phòng, khoảng 31 người.';
const P07_FIX_3 =
  'Xưởng cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy, đồ gá, kết cấu thép cho nhà máy. Khoảng 31 người.';
const P08_FIRST =
  'Công ty tôi phân phối hàng tiêu dùng cho các cửa hàng ở TP HCM và huyện lân cận, có đội xe giao hàng riêng.';
const P08_FIX =
  'Phân phối mì gói, nước giải khát, bánh kẹo và đồ gia dụng cho tạp hóa, cửa hàng nhỏ và quán ăn ở TP HCM, có đội xe giao hàng riêng.';

const stateFrom = (story: string) => aop.inferIntakeFromFreeText(story);

describe('mục 2: tên công ty', () => {
  it('lấy tên riêng đứng đầu câu giới thiệu', () => {
    expect(aop.extractCompanyName(P03_STORY)).toBe('SBS HOUSE');
    expect(aop.extractCompanyName(P07_FIRST)).toBe('Cơ khí Minh Hùng');
    expect(aop.extractCompanyName('Cơ sở May Minh Hạnh ở Bình Dương, may áo thun.')).toBe('Cơ sở May Minh Hạnh');
    expect(aop.extractCompanyName('Bếp Nhà Hạnh ở Hà Nội, bán cơm văn phòng.')).toBe('Bếp Nhà Hạnh');
  });

  it('lấy tên đứng sau Công ty, Xưởng, Trung tâm, Cửa hàng', () => {
    expect(aop.extractCompanyName('Công ty Hoàng Long chuyên bán tiêu xuất khẩu.')).toBe('Công ty Hoàng Long');
    expect(aop.extractCompanyName('Xưởng Thành Đạt gia công mộc, 20 người.')).toBe('Xưởng Thành Đạt');
    expect(aop.extractCompanyName('Trung tâm Bồi dưỡng Minh Tâm dạy toán và tiếng Anh.')).toBe(
      'Trung tâm Bồi dưỡng Minh Tâm',
    );
    expect(aop.extractCompanyName('Cửa hàng Gia Dụng An Tâm')).toBe('Cửa hàng Gia Dụng An Tâm');
  });

  it('câu chỉ tả hoạt động không bị cắt làm tên (p08)', () => {
    expect(aop.extractCompanyName(P08_FIRST)).toBeNull();
    expect(aop.extractCompanyName(P08_FIX)).toBeNull();
    const profile = stateFrom(P08_FIRST).profile;
    expect(profile.name).toBe('Công ty phân phối hàng tiêu dùng (TP HCM)');
    expect(profile.name).not.toMatch(/cửa h$/u);
    expect(stateFrom('xin chào anh').profile.name).toBe(aop.DEFAULT_COMPANY_NAME);
  });

  it('thứ tự ưu tiên: tên trong lời kể, rồi tên website, rồi tên mô tả, rồi tên miền, rồi mặc định', () => {
    expect(aop.deriveCompanyName({ story: P03_STORY, websiteName: 'Trang A', domain: 'a.vn' })).toEqual({
      name: 'SBS HOUSE',
      known: true,
    });
    expect(aop.deriveCompanyName({ story: P08_FIRST, websiteName: 'Trang A', domain: 'a.vn' })).toEqual({
      name: 'Trang A',
      known: true,
    });
    expect(aop.deriveCompanyName({ story: P08_FIRST, domain: 'sbshouse.vn' })).toEqual({
      name: 'Công ty phân phối hàng tiêu dùng (TP HCM)',
      known: true,
    });
    expect(aop.deriveCompanyName({ story: 'xin chào anh', domain: 'sbshouse.vn' })).toEqual({
      name: 'sbshouse.vn',
      known: true,
    });
    expect(aop.deriveCompanyName({ story: 'xin chào anh' })).toEqual({
      name: aop.DEFAULT_COMPANY_NAME,
      known: false,
    });
  });
});

describe('mục 1: lời sửa được nhớ và áp dụng (parseCorrection)', () => {
  it('p03: 130 nhân sự gõ ở bước tóm tắt vào hồ sơ chung, không bị hỏi lại, không thành 214', () => {
    const web = aop.buildUnreachableUrlIntake('https://sbshouse.vn/');
    const fixed = aop.parseCorrection(P03_STORY, web, { whole: true });
    expect(fixed.facts.staff.value).toBe(130);
    expect(fixed.facts.staff.source).toBe(aop.CORRECTION_SOURCE);
    expect(fixed.profile.location).toBe('Đà Nẵng');
    expect(fixed.facts.name.value).toBe('SBS HOUSE');
    expect(aop.getMissingFactKeys(fixed.facts)).not.toContain('staff');
    expect(aop.getMissingFactKeys(fixed.facts)).not.toContain('name');
    expect(fixed.reply).toMatch(/130 người/);
    expect(fixed.reply).toMatch(/Đà Nẵng/);
    expect(fixed.reply.split('.').filter(Boolean)).toHaveLength(1);
  });

  it('p03: bơm lại cùng câu thì không báo đổi gì nữa', () => {
    const web = aop.buildUnreachableUrlIntake('https://sbshouse.vn/');
    const once = aop.parseCorrection(P03_STORY, web, { whole: true });
    const twice = aop.parseCorrection(P03_STORY, once, { whole: true });
    expect(twice.changes).toEqual([]);
    expect(twice.reply).toBe('');
  });

  it('p07: ba lần sửa tên và vùng đều có phản hồi và hồ sơ đổi', () => {
    const first = stateFrom(P07_FIRST);
    expect(first.profile.name).toBe('Cơ khí Minh Hùng');

    const wrong = {
      profile: { ...first.profile, name: 'Xưởng khoảng 30 người', location: '' },
      facts: { ...first.facts, name: { ...first.facts.name, value: 'Xưởng khoảng 30 người' } },
    };
    const a = aop.parseCorrection(P07_FIX_1, wrong, { whole: true });
    expect(a.facts.name.value).toBe('Cơ khí Minh Hùng');
    expect(a.profile.name).toBe('Cơ khí Minh Hùng');
    expect(a.profile.location).toBe('Hải Phòng');
    expect(a.facts.staff.value).toBe(31);
    expect(a.reply).toMatch(/Cơ khí Minh Hùng/);
    expect(a.reply).toMatch(/Hải Phòng/);
    expect(a.reply).toMatch(/31 người/);

    const b = aop.parseCorrection(P07_FIX_2, a, { whole: true });
    expect(b.facts.staff.value).toBe(31);
    expect(b.profile.location).toBe('Hải Phòng');
    expect(b.profile.industry.toLowerCase()).toContain('gia công cơ khí');
    expect(b.reply).not.toBe('');

    const c = aop.parseCorrection(P07_FIX_3, b, { whole: true });
    expect(c.profile.industry.toLowerCase()).toContain('gia công chi tiết máy');
    expect(c.facts.staff.value).toBe(31);
    expect(c.facts.name.value).toBe('Cơ khí Minh Hùng');
  });

  it('p08: sửa thành nhà phân phối bán cho tạp hóa ở TP HCM đổi cả kênh bán, nhóm khách và vùng', () => {
    const first = stateFrom(P08_FIRST);
    const r = aop.parseCorrection(P08_FIX, first, { whole: true });
    expect(r.profile.customers.toLowerCase()).toContain('tạp hóa');
    expect(r.profile.customers.toLowerCase()).toContain('quán ăn');
    expect(r.profile.channels.toLowerCase()).toContain('phân phối');
    expect(r.profile.channels.toLowerCase()).toContain('đội xe');
    expect(r.profile.location).toBe('TP HCM');
    expect(r.profile.industry.toLowerCase()).toContain('phân phối');
    expect(r.changes.map((c) => c.field)).toEqual(expect.arrayContaining(['customers', 'channels', 'industry']));
    expect(r.reply).toMatch(/nhóm khách/);
    expect(r.reply).toMatch(/kênh bán/);
  });

  it('p08: cùng đoạn mô tả gõ trong khung chat của studio (không cần chữ "sửa lại") cũng đổi kênh bán, nhóm khách và vùng', () => {
    const first = stateFrom(P08_FIRST);
    const r = aop.parseCorrection(P08_FIX, first);
    expect(r.changes.map((c) => c.field)).toEqual(expect.arrayContaining(['customers', 'channels']));
    expect(r.profile.customers.toLowerCase()).toContain('tạp hóa');
    expect(r.profile.location).toBe('TP HCM');
    expect(aop.parseCorrection('Bán hàng cho khách lẻ thì tuần này chị nên làm gì?', first).changes).toHaveLength(0);
  });

  it('p03: "Có khoảng 130 nhân sự," trong lời kể đầu tiên được đọc thành 130 người, không để app tự ước', () => {
    const told = stateFrom(P03_STORY);
    expect(told.facts.staff).toMatchObject({ value: 130 });
    expect(told.facts.staff.source).not.toMatch(/Ước/);
  });

  it('nhận tiền mặt, công nợ, chi mỗi tháng và doanh thu gõ ở bất kỳ bước nào', () => {
    const base = stateFrom(P08_FIRST);
    const money = aop.parseCorrection('Doanh thu năm là 85 tỷ, tiền mặt 3,5 tỷ, chi cố định mỗi tháng 80 triệu', base);
    expect(money.facts.revenue.value).toBe(85);
    expect(money.facts.cash.value).toBe(3.5);
    expect(money.facts.fixedCost.value).toBeCloseTo(0.08, 6);
    expect(money.facts.revenue.source).toBe(aop.CORRECTION_SOURCE);
    expect(money.changes).toHaveLength(3);

    const owed = /công nợ|phải thu/i.test(base.profile.wcLabel);
    const debt = aop.parseCorrection(owed ? 'Khách còn nợ khoảng 12 tỷ' : 'Hàng tồn kho khoảng 12 tỷ', base);
    expect(debt.facts.wc.value).toBe(12);
    expect(debt.reply).toMatch(/12 tỷ/);
  });

  it('không nhầm doanh thu theo ngày với doanh thu năm, và không nhầm số giả định với số thật', () => {
    const base = stateFrom('Bếp Nhà Hạnh ở Hà Nội, bán cơm văn phòng, món gia đình và nhận mâm đặt trước.');
    const day = aop.parseCorrection('Doanh thu quán khoảng 10–14 triệu một ngày thường, suất cơm 45–65 nghìn.', base);
    expect(day.changes).toEqual([]);
    const hypo = aop.parseCorrection('Nếu tuyển thêm 20 người thì sao?', base);
    expect(hypo.changes).toEqual([]);
  });

  it('câu không phải lời sửa thì không đổi gì', () => {
    const base = stateFrom(P03_STORY);
    const r = aop.parseCorrection('Cho tôi xem bảng 6', base);
    expect(r.changes).toEqual([]);
    expect(r.reply).toBe('');
    expect(r.facts).toBe(base.facts);
  });
});

describe('mục 3: trả lời đúng câu hỏi (answerQuestion)', () => {
  const company = aop.buildPreset('phu-an');
  const result = aop.evaluateCompany(company);
  const facts = aop.createInitialIntakeV2State(company).facts;

  it('p06: vì sao lỗ liệt kê các khoản cấu thành, cách tính và nguồn từng số', () => {
    const ans = aop.answerQuestion('Vì sao dự báo lỗ 4,6 tỷ? Cần xem chỗ nào trước?', company, result, facts);
    expect(ans?.understood).toBe(true);
    expect(ans?.topic).toBe('net');
    expect(ans?.text).toMatch(/doanh thu/);
    expect(ans?.text).toMatch(/giá vốn/);
    expect(ans?.text).toMatch(/khấu hao/);
    expect(ans?.text).toMatch(/lãi vay/);
    expect(ans?.text).toMatch(/Nguồn từng số/);
    expect(ans?.text).toMatch(/Nên xem trước/);
  });

  it('p02: lỗ tính kiểu gì và khấu hao, lãi vay lấy ở đâu', () => {
    const net = aop.answerQuestion('Doanh thu quán khoảng 10–14 triệu một ngày thường. Số lỗ này tính kiểu gì?', company, result, facts);
    expect(net?.topic).toBe('net');
    const dep = aop.answerQuestion('Khấu hao 3 tỷ với lãi vay 1,6 tỷ là lấy số ở đâu ra?', company, result, facts);
    expect(dep?.understood).toBe(true);
    expect(dep?.topic).toBe('dep-interest');
    expect(dep?.text).toMatch(/Khấu hao .* gồm khấu hao tài sản hiện có/);
    expect(dep?.text).toMatch(/Lãi vay .* dư nợ vay .* lãi suất/);
    expect(dep?.text).not.toBe(net?.text);
  });

  it('số này lấy ở đâu trả về nguồn từng số', () => {
    const ans = aop.answerQuestion('Số này lấy ở đâu?', company, result, facts);
    expect(ans?.topic).toBe('sources');
    expect(ans?.text).toMatch(/Nguồn từng số hiện có/);
  });

  it('số ước theo ngành được gọi đúng là số ước, số anh/chị khai được gọi là anh/chị đã nói', () => {
    const base = aop.inferIntakeFromFreeText(P03_STORY);
    const estimated = aop.answerQuestion('Số này lấy ở đâu?', company, result, base.facts);
    expect(estimated?.text).toMatch(/số ước theo ngành/);
    expect(aop.describeSource(aop.CORRECTION_SOURCE)).toBe('anh/chị đã nói');
    expect(aop.describeSource('Ước theo ngành')).toMatch(/ước theo ngành/);
    expect(aop.describeSource('Từ tệp sổ sách')).toBe('từ file anh/chị gửi');
  });

  it('p10: câu hỏi việc cần làm không thuộc loại này thì nói chưa hiểu và gợi ý câu hỏi được', () => {
    const ans = aop.answerQuestion('Nồi chảo nằm kho lâu thì tuần này chị nên làm gì trước?', company, result, facts);
    expect(ans?.understood).toBe(false);
    expect(ans?.text).toMatch(/chưa hiểu/);
    expect(aop.SUGGESTED_QUESTIONS.length).toBeGreaterThanOrEqual(2);
    for (const q of aop.SUGGESTED_QUESTIONS) {
      expect(ans?.text).toContain(q);
    }
  });

  it('lệnh đổi giả định và đặt mục tiêu không bị chặn', () => {
    expect(aop.answerQuestion('Khách trả chậm tối đa bao nhiêu ngày thì vẫn giữ ngưỡng?', company, result, facts)).toBeNull();
    expect(aop.answerQuestion('thu tiền 45 ngày', company, result, facts)).toBeNull();
  });

  it('câu chung của khung chat vẫn mở đầu bằng đoạn đọc lại bộ số, để chỗ nối nhận ra và thay bằng câu "chưa hiểu"', () => {
    const state = aop.createInitialIntakeV2State(company);
    const out = aop.interpretStudioChatMessage(
      {
        company,
        scenarioId: 'base',
        activeArtifactId: state.activeArtifactId,
        artifacts: state.artifacts,
        studioTurns: [],
        showGoalSeekCard: false,
      },
      'Nồi chảo nằm kho lâu thì tuần này chị nên làm gì trước?',
    );
    const last = out.studioTurns[out.studioTurns.length - 1];
    expect(last.text.startsWith(aop.SUMMARY_READBACK_PREFIX)).toBe(true);
  });
});
