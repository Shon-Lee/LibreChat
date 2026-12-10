import * as aop from '../index';

const RICE =
  'Tôi mở quán cơm văn phòng ở Hà Nội, 8 người, mỗi tháng bán khoảng 300 triệu, tiền mặt 50 triệu.';
const PEPPER = 'gaithanh.com, công ty tôi bán tiêu, 12 người';

describe('tên công ty dựng từ nghề và nơi đã kể', () => {
  it('quán cơm văn phòng ở Hà Nội thành "Quán cơm văn phòng (Hà Nội)", không phải tên mặc định', () => {
    expect(aop.describeBusinessName(RICE)).toBe('Quán cơm văn phòng (Hà Nội)');
    const { profile, facts } = aop.inferIntakeFromFreeText(RICE);
    expect(profile.name).toBe('Quán cơm văn phòng (Hà Nội)');
    expect(facts.name.value).toBe('Quán cơm văn phòng (Hà Nội)');
    expect(profile.name).not.toBe(aop.DEFAULT_COMPANY_NAME);
  });

  it('tên riêng trong lời kể vẫn thắng tên mô tả', () => {
    expect(aop.inferIntakeFromFreeText('Bếp Nhà Hạnh ở Hà Nội, bán cơm văn phòng.').profile.name).toBe(
      'Bếp Nhà Hạnh',
    );
  });

  it('câu chỉ có một ý (không loại hình, không nơi chốn) không bịa tên', () => {
    expect(aop.describeBusinessName('Tôi bán tiêu')).toBeNull();
    expect(aop.describeBusinessName('')).toBeNull();
    expect(aop.deriveCompanyName({ story: 'Tôi bán tiêu' }).name).toBe(aop.DEFAULT_COMPANY_NAME);
  });

  it('một việc làm không kèm nơi chốn ("công ty tôi bán tiêu") không đủ làm tên, tên miền được giữ', () => {
    expect(aop.describeBusinessName(PEPPER)).toBeNull();
    const base = aop.buildUnreachableUrlIntake('https://gaithanh.com');
    const merged = aop.mergeStoryIntoIntake(base, PEPPER);
    expect(merged.profile.name).toBe('gaithanh.com');
  });

  it('việc làm kèm nơi chốn thắng tên miền trần', () => {
    const story = 'gaithanh.com, công ty tôi bán tiêu ở Gia Lai, 12 người';
    expect(aop.describeBusinessName(story)).toBe('Công ty bán tiêu (Gia Lai)');
    const merged = aop.mergeStoryIntoIntake(aop.buildUnreachableUrlIntake('https://gaithanh.com'), story);
    expect(merged.profile.name).toBe('Công ty bán tiêu (Gia Lai)');
    expect(merged.facts.name.value).toBe('Công ty bán tiêu (Gia Lai)');
  });

  it('tên miền chỉ được giữ khi lời kể không cho tên nào tốt hơn', () => {
    const base = aop.buildUnreachableUrlIntake('https://gaithanh.com');
    const merged = aop.mergeStoryIntoIntake(base, 'gaithanh.com, 12 người');
    expect(merged.profile.name).toBe('gaithanh.com');
    expect(aop.deriveCompanyName({ story: 'xin chào', domain: 'gaithanh.com' }).name).toBe('gaithanh.com');
  });

  it('thứ tự: tên website đứng trước tên mô tả, tên mô tả đứng trước tên miền', () => {
    expect(aop.deriveCompanyName({ story: RICE, websiteName: 'Cơm Cô Ba', domain: 'x.vn' }).name).toBe(
      'Cơm Cô Ba',
    );
    expect(aop.deriveCompanyName({ story: RICE, domain: 'x.vn' }).name).toBe('Quán cơm văn phòng (Hà Nội)');
  });
});
