import { aop } from 'librechat-data-provider';
import { thresholdWords } from '../companyBridge';

describe('thresholdWords', () => {
  it.each(aop.PRESET_IDS)('names the real threshold count for %s', (pid) => {
    const company = aop.buildPreset(pid);
    expect(thresholdWords(company)).toBe(`${company.thresholds.length} ngưỡng an toàn`);
  });

  it('drops the number when the company has no thresholds', () => {
    expect(thresholdWords({ thresholds: [] })).toBe('các ngưỡng an toàn');
  });
});
