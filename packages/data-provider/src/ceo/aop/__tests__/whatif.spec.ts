import * as aop from '../index';

const STORY =
  'Chuỗi bán lẻ trang sức ở TP HCM, có 400 cửa hàng, khoảng 8000 người, doanh thu năm ngoái 35000 tỷ.';
const state = () => {
  const s = aop.inferIntakeFromFreeText(STORY);
  return { profile: s.profile, facts: s.facts };
};
const fix = (text: string) => aop.parseCorrection(text, state());

describe('câu hỏi giả định đi tới quân sư, không sửa hồ sơ', () => {
  const WHAT_IF = [
    'Nếu tôi mở thêm 10 cửa hàng, mỗi cửa hàng khoảng 15 tỷ, thì tiền có đủ không?',
    'Nếu rút 200 tỷ tiền mặt để trả nợ sớm thì tháng nào thiếu tiền?',
    'Giả sử tuyển thêm 500 nhân viên bán hàng thì chi phí mỗi tháng tăng bao nhiêu?',
    'Nếu tăng giá bán 5% thì doanh thu năm nay được bao nhiêu?',
    'Nếu vay thêm 300 tỷ lãi 9% một năm thì có trả nổi không?',
    'Nếu xuất khẩu 20% sản lượng sang Mỹ, doanh thu năm sau 40000 tỷ, thì có nên không?',
  ];

  it.each(WHAT_IF)('%s', (text) => {
    const said = aop.splitOwnerMessage(text);
    expect(said).toEqual({ assertion: '', question: text, whatIf: true });
    expect(fix(text).changes).toEqual([]);
  });

  it('số trong câu giả định không thành số cửa hàng, tiền mặt, số người hay doanh thu', () => {
    const before = state();
    for (const text of WHAT_IF) {
      const out = aop.parseCorrection(text, before);
      expect(out.profile.channels).toBe(before.profile.channels);
      expect(out.facts.cash.value).toBe(before.facts.cash.value);
      expect(out.facts.staff.value).toBe(before.facts.staff.value);
      expect(out.facts.revenue.value).toBe(before.facts.revenue.value);
    }
  });

  it('một câu hỏi thường cũng là câu hỏi, nhưng không phải giả định', () => {
    expect(
      aop.splitOwnerMessage('Có nên dùng 300 tỷ tiền mặt để mua lại một xưởng chế tác không?'),
    ).toEqual({
      assertion: '',
      question: 'Có nên dùng 300 tỷ tiền mặt để mua lại một xưởng chế tác không?',
      whatIf: false,
    });
    expect(fix('Có nên dùng 300 tỷ tiền mặt để mua lại một xưởng chế tác không?').changes).toEqual(
      [],
    );
  });
});

describe('lời đính chính điều đang đúng hôm nay vẫn sửa hồ sơ', () => {
  it('thực ra công ty có 420 cửa hàng', () => {
    expect(aop.splitOwnerMessage('Thực ra công ty có 420 cửa hàng.').question).toBe('');
    expect(fix('Thực ra công ty có 420 cửa hàng.').profile.channels).toMatch(/420 cửa hàng/u);
  });

  it('doanh thu năm ngoái', () => {
    expect(fix('Doanh thu năm ngoái 36000 tỷ').facts.revenue.value).toBe(36000);
  });

  it('sửa số người', () => {
    expect(fix('Sửa lại: công ty có 8200 người').facts.staff.value).toBe(8200);
  });

  it('tiền mặt hiện có', () => {
    expect(fix('Tiền mặt hiện có 1500 tỷ').facts.cash.value).toBe(1500);
  });

  it('đã mở thêm là việc đã xảy ra, không phải giả định', () => {
    const said = aop.splitOwnerMessage('Năm nay đã mở thêm 12 cửa hàng, nay có 412 cửa hàng.');
    expect(said.question).toBe('');
    expect(
      fix('Năm nay đã mở thêm 12 cửa hàng, nay có 412 cửa hàng.').changes.length,
    ).toBeGreaterThan(0);
  });
});

describe('câu vừa khẳng định vừa hỏi', () => {
  it('giữ lời khẳng định làm đính chính, gửi phần hỏi cho quân sư', () => {
    const text = 'Công ty có 5 cửa hàng, nếu mở thêm 3 thì sao?';
    expect(aop.splitOwnerMessage(text)).toEqual({
      assertion: 'Công ty có 5 cửa hàng',
      question: 'nếu mở thêm 3 thì sao?',
      whatIf: true,
    });
    const out = fix(text);
    expect(out.profile.channels).toMatch(/(?<!\d)5 cửa hàng/u);
    expect(out.profile.channels).not.toMatch(/(?<!\d)3 cửa hàng/u);
  });

  it('doanh thu năm ngoái là dữ kiện, phần trăm tăng là của câu hỏi', () => {
    const text = 'Năm ngoái bán được 36000 tỷ, nếu năm nay tăng 10% thì lãi bao nhiêu?';
    expect(aop.splitOwnerMessage(text)).toEqual({
      assertion: 'Năm ngoái bán được 36000 tỷ',
      question: 'nếu năm nay tăng 10% thì lãi bao nhiêu?',
      whatIf: true,
    });
    expect(fix(text).facts.revenue.value).toBe(36000);
  });
});

describe('lệnh đổi giả định vẫn là đổi giả định', () => {
  it.each(['thu tiền 45 ngày', 'tăng giá 5%'])('%s', (text) => {
    expect(aop.splitOwnerMessage(text)).toEqual({ assertion: text, question: '', whatIf: false });
  });
});
