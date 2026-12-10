import { describeCashRunway, describeCashShort, fmtRunway } from '../format';
import { explain } from '../explain';
import { answerQuestion } from '../chatAnswers';
import { PRESETS, evalWith, run } from '../__fixtures__/helpers';

jest.setTimeout(120000);

/** A plan that starts with no cash and still collects slowly: the balance goes under zero. */
const shortRun = () => evalWith('phu-an', { overrides: { opening_cash: 0, dso_days: 90 } });

describe('cash that runs out is said plainly, never as negative months', () => {
  it('names the first month a balance goes under zero', () => {
    const r = shortRun();
    expect(r.get('cash.minRunwayMonths')).toBeLessThan(0);
    const first = r.get('cash.firstShortMonth');
    expect(first).toBeGreaterThanOrEqual(1);
    expect(r.get(`cash.balance.month.${first}`)).toBeLessThan(0);
    for (let k = 1; k < first; k++) {
      expect(r.get(`cash.balance.month.${k}`)).toBeGreaterThanOrEqual(0);
    }
  });

  it('is zero when no month goes short', () => {
    expect(run('phu-an').get('cash.firstShortMonth')).toBe(0);
  });

  it('wording: a negative runway is "Hết tiền" and "tiền hết ở tháng N", not -0,2 tháng', () => {
    expect(fmtRunway(-0.2)).toBe('Hết tiền');
    expect(fmtRunway(2.4)).toBe('2,4 tháng');
    expect(describeCashShort(1)).toBe('kế hoạch đã thiếu tiền ngay từ tháng 1');
    expect(describeCashShort(5)).toBe('tiền hết ở tháng 5');
    const short = describeCashRunway(-0.7, 5, -403.9e6);
    expect(short).toBe('tiền hết ở tháng 5, cuối năm thiếu 403,9 triệu');
    expect(short).not.toMatch(/-\d/);
    expect(describeCashRunway(2.4, 0, 120e6)).toMatch(/2,4 tháng/);
  });

  it('every sentence the engine writes about this plan avoids a negative number of months', () => {
    const r = shortRun();
    const first = r.get('cash.firstShortMonth');
    const asked = answerQuestion('Tiền mặt đủ chi tính thế nào?', PRESETS['phu-an'], r);
    expect(asked?.topic).toBe('cash');
    const texts = [...explain(r), asked?.text ?? ''].join(' | ');
    expect(texts).not.toMatch(/-\d+(?:,\d+)? tháng/);
    expect(texts).toMatch(new RegExp(`tháng ${first}|ngay từ tháng 1`));
  });
});
