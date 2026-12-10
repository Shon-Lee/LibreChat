import { groundUnderstanding } from '../grounding';
import { isSiteCount, readSiteCounts, withSites } from '../sites';
import { parseCorrection } from '../chatAnswers';
import { inferIntakeFromFreeText, makeEmptyFacts } from '../intake';

describe('rules reader: monthly sales and role nouns', () => {
  it('turns "mỗi tháng bán khoảng 300 triệu" into a yearly revenue with the conversion in the source', () => {
    const { facts } = inferIntakeFromFreeText('tiệm bánh ở Thủ Đức, mỗi tháng bán khoảng 300 triệu');
    expect(facts.revenue.value).toBeCloseTo(3.6, 3);
    expect(facts.revenue.source).toMatch(/300 triệu mỗi tháng/);
    expect(facts.revenue.source).toMatch(/12/);
  });

  it('reads "2 tỷ một tháng" after doanh thu as monthly, but plain doanh thu stays yearly', () => {
    expect(inferIntakeFromFreeText('xưởng may, doanh thu 2 tỷ một tháng').facts.revenue.value).toBeCloseTo(24, 3);
    expect(inferIntakeFromFreeText('xưởng may, doanh thu năm ngoái 28 tỷ').facts.revenue.value).toBe(28);
  });

  it.each([
    ['trung tâm tiếng Anh có 15 giáo viên', 15],
    ['quán có 6 đầu bếp', 6],
    ['xưởng cơ khí 12 thợ', 12],
    ['công ty có 8 kỹ sư và 3 tư vấn viên', 8],
  ])('counts role nouns as staff: %s', (text, n) => {
    expect(inferIntakeFromFreeText(text).facts.staff.value).toBe(n);
  });

  it('accepts a yearly figure the model derived from a quoted monthly one, and nothing else', () => {
    const text = 'mỗi tháng bán khoảng 300 triệu';
    const ok = groundUnderstanding(
      { intent: 'correction', updates: [{ key: 'revenue', value: 3.6, quote: 'mỗi tháng bán khoảng 300 triệu' }] },
      text,
    );
    expect(ok?.updates.map((u) => u.key)).toEqual(['revenue']);
    const bad = groundUnderstanding(
      { intent: 'correction', updates: [{ key: 'revenue', value: 5, quote: 'mỗi tháng bán khoảng 300 triệu' }] },
      text,
    );
    expect(bad?.updates).toEqual([]);
    const notMonthly = groundUnderstanding(
      { intent: 'correction', updates: [{ key: 'revenue', value: 3.6, quote: 'bán khoảng 300 triệu' }] },
      'bán khoảng 300 triệu',
    );
    expect(notMonthly?.updates).toEqual([]);
  });
  it('parseCorrection (the chat fallback) reads the same two phrasings', () => {
    const base = inferIntakeFromFreeText('Công ty bánh mì ở Bình Dương');
    const out = parseCorrection('mỗi tháng bán khoảng 300 triệu, có 15 giáo viên', {
      profile: base.profile,
      facts: makeEmptyFacts(),
    });
    expect(out.facts.revenue.value).toBeCloseTo(3.6, 3);
    expect(out.facts.revenue.source).toMatch(/mỗi tháng.*nhân 12/);
    expect(out.facts.staff.value).toBe(15);
    expect(parseCorrection('doanh thu năm ngoái 28 tỷ', { profile: base.profile, facts: makeEmptyFacts() }).facts.revenue.value).toBe(28);
  });
  it('reads spelled-out numbers and keeps money and customer clauses out of the industry', () => {
    const base = inferIntakeFromFreeText('Công ty cơ khí ở Bình Dương');
    const state = { profile: base.profile, facts: makeEmptyFacts() };
    const out = parseCorrection('Bán được tầm hai mươi tám tỷ, khách chính là các nhà máy ô tô', state);
    expect(out.facts.revenue.value).toBe(28);
    expect(out.profile.industry).toBe(base.profile.industry);
    expect(out.profile.customers.toLowerCase()).toContain('nhà máy ô tô');
    const fix = parseCorrection('Sửa lại: xưởng 45 người, năm rồi bán được tầm hai mươi tám tỷ, khách chính là các nhà máy ô tô', state);
    expect(fix.facts.staff.value).toBe(45);
    expect(fix.facts.revenue.value).toBe(28);
    expect(fix.profile.industry).toBe(base.profile.industry);
    expect(parseCorrection('có tám chục người', state).facts.staff.value).toBe(80);
    expect(inferIntakeFromFreeText('xưởng may có tám chục người, doanh thu hai mươi tám tỷ').facts.staff.value).toBe(80);
    expect(parseCorrection('mỗi tháng bán được ba trăm triệu', state).facts.revenue.value).toBeCloseTo(3.6, 3);
  });

  it('grounding accepts a spelled-out amount the owner said', () => {
    const text = 'Bán được tầm hai mươi tám tỷ, có tám chục người';
    const g = groundUnderstanding(
      {
        intent: 'correction',
        updates: [
          { key: 'revenue', value: 28, quote: 'Bán được tầm hai mươi tám tỷ' },
          { key: 'staff', value: 80, quote: 'có tám chục người' },
          { key: 'cash', value: 5, quote: 'Bán được tầm hai mươi tám tỷ' },
        ],
      },
      text,
    );
    expect(g?.updates.map((u) => u.key).sort()).toEqual(['revenue', 'staff']);
  });
});

describe('a count of premises is a scale, not a location', () => {
  it('reads and writes the counts', () => {
    expect(readSiteCounts('trung tâm có 2 cơ sở')).toBe('2 cơ sở');
    expect(readSiteCounts('3 chi nhánh và 1 xưởng')).toBe('3 chi nhánh và 1 xưởng');
    expect(readSiteCounts('xưởng 45 người')).toBeNull();
    expect(isSiteCount('2 cơ sở')).toBe(true);
    expect(isSiteCount('có 3 chi nhánh')).toBe(true);
    expect(isSiteCount('Cầu Giấy')).toBe(false);
    expect(withSites('Tuyển sinh và phục vụ trực tiếp tại cơ sở', '2 cơ sở')).toBe('Tuyển sinh và phục vụ trực tiếp tại 2 cơ sở');
    expect(withSites('Bán qua đại lý', '3 chi nhánh')).toBe('Bán qua đại lý; 3 chi nhánh');
  });

  it('the story reading keeps "2 cơ sở" out of the location and in the profile', () => {
    const { profile } = inferIntakeFromFreeText('Tôi mở trung tâm học thêm, 15 giáo viên, 2 cơ sở');
    expect(profile.location).not.toMatch(/cơ sở|trung tâm/iu);
    expect(profile.channels).toContain('2 cơ sở');
  });

  it('a correction naming "2 cơ sở" never changes the location', () => {
    const start = inferIntakeFromFreeText('Trung tâm học thêm ở Cầu Giấy');
    const out = parseCorrection('sửa lại: ở 2 cơ sở', { profile: start.profile, facts: start.facts });
    expect(out.profile.location).toBe(start.profile.location);
    expect(out.profile.channels).toContain('2 cơ sở');
  });
});
