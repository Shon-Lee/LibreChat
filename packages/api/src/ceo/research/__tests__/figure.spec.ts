import { aop } from 'librechat-data-provider';
import { checkRates, checkShares, completeShares, keepPrecision, spanOf } from '../figure';
import { ObservedUrls, normalizeSection } from '../normalize';

const NOW = new Date('2026-12-11T00:00:00Z');
const PAGE = 'https://congty.example.vn/bao-cao.html';
const fig = (label: string, value: number, unit: string, period: string, extra: Partial<aop.DossierFigure> = {}): aop.DossierFigure => ({ label, value, unit, period, ...extra });
const read = (items: unknown[], allowed: string[]) => normalizeSection(JSON.stringify({ items }), { allowed: allowed as aop.ElementId[], observed: new ObservedUrls([PAGE]), now: NOW, host: 'mau.vn' });
const row = (elementId: string, summary: string, figures: aop.DossierFigure[]) => ({ elementId, status: 'sourced', summary, figures, sources: [{ title: 'Báo cáo', url: PAGE }] });

describe('a rate keeps its measure and its period', () => {
  it('reads the measure from the label: year to date, full year, as of a date, same period of last year', () => {
    expect(spanOf('Tăng trưởng doanh thu lũy kế 11 tháng')).toBe('ytd');
    expect(spanOf('Tăng trưởng doanh thu cả năm')).toBe('year');
    expect(spanOf('Lãi suất tiết kiệm tại ngày 20/11/2026')).toBe('point');
    expect(spanOf('Doanh thu tăng so với cùng kỳ')).toBe('yoy');
    expect(spanOf('Lợi nhuận tăng')).toBeUndefined();
  });

  it('a growth rate that does not say compared with what loses to one that does, which is kept with its span', () => {
    const out = checkRates([
      fig('Tăng trưởng doanh thu', 14.4, '%', '2026'),
      fig('Tăng trưởng doanh thu lũy kế so với cùng kỳ', 13.63, '%', '2026'),
      fig('Doanh thu', 100, 'tỷ đồng', '2026'),
    ]);
    expect(out.dropped.map((f) => f.value)).toEqual([14.4]);
    expect(out.figures.map((f) => [f.value, f.span])).toEqual([[13.63, 'yoy'], [100, undefined]]);
  });

  it('a span the model gives is trusted, and a date in the label moves the period to that date, so two as-of dates are two measures', () => {
    const early = checkRates([fig('Tăng trưởng doanh thu đến 20/11/2026', 13.63, '%', '11/2026')]).figures[0];
    const late = checkRates([fig('Tăng trưởng doanh thu đến 30/11/2026', 14.4, '%', '11/2026', { span: 'ytd' })]).figures[0];
    expect([early.period, late.period]).toEqual(['20/11/2026', '30/11/2026']);
    expect(early.period).not.toBe(late.period);
    expect(late.span).toBe('ytd');
  });

  it('in a section, a bare growth rate that is the only one of its measure is kept as "không rõ kỳ", logged rate_span, with a note', () => {
    const out = read([row('A3', 'Tăng trưởng.', [fig('Tăng trưởng doanh thu', 14.4, '%', '2026'), fig('Lãi suất tiền gửi hiện hành', 4.5, '%', '2026')])], ['A3']);
    expect(out.rejected).toEqual(expect.arrayContaining([{ elementId: 'A3', rule: 'rate_span' }]));
    expect(out.items[0].figures?.map((f) => [f.value, f.label])).toEqual([[14.4, 'Tăng trưởng doanh thu (không rõ kỳ)'], [4.5, 'Lãi suất tiền gửi hiện hành']]);
    expect(out.items[0].figures?.[1].span).toBe('point');
    expect(out.items[0].summary).toContain('không rõ kỳ');
  });

  it('in a section, a bare growth rate beside one with a period for the same measure is dropped and only logged', () => {
    const out = read([row('A3', 'Tăng trưởng.', [fig('Tăng trưởng doanh thu', 14.4, '%', '2026'), fig('Tăng trưởng doanh thu so với cùng kỳ', 13.6, '%', '2026')])], ['A3']);
    expect(out.rejected).toEqual(expect.arrayContaining([{ elementId: 'A3', rule: 'rate_span' }]));
    expect(out.items[0].figures?.map((f) => f.value)).toEqual([13.6]);
  });
});

describe('a share by region or group says what it is a share of, and for which period', () => {
  it('a bare "Miền Bắc 38%" is dropped; with the base in the label or in "of" and a period it is kept', () => {
    const out = checkShares([
      fig('Miền Bắc', 38, '%', '2026'),
      fig('Miền Nam', 62, '%', '2026', { of: 'doanh thu cả nước năm 2026' }),
      fig('Tỷ trọng doanh thu miền Trung', 10, '%', '2026'),
      fig('Chiếm thị phần', 20, '%', ''),
      fig('Lãi suất vay', 9, '%', '2026'),
    ]);
    expect(out.dropped.map((f) => f.label)).toEqual(['Miền Bắc', 'Chiếm thị phần']);
    expect(out.figures.map((f) => f.label)).toEqual(['Miền Nam', 'Tỷ trọng doanh thu miền Trung', 'Lãi suất vay']);
  });

  it('in a section, the bare share is rejected with share_base', () => {
    const out = read([row('C5', 'Cơ cấu.', [fig('Miền Bắc', 38, '%', '2025'), fig('Tỷ trọng doanh thu miền Nam', 62, '%', '2025')])], ['C5']);
    expect(out.rejected).toEqual(expect.arrayContaining([{ elementId: 'C5', rule: 'share_base' }]));
    expect(out.items[0].figures?.map((f) => f.label)).toEqual(['Tỷ trọng doanh thu miền Nam']);
  });
});

describe('a published figure keeps the digits the source prints', () => {
  it('takes 83,55 from what the source shows when value came rounded to 84', () => {
    const [f] = keepPrecision([fig('Tỷ lệ nội địa hóa', 84, '%', '2025', { shown: '83,55%' })]);
    expect(f.value).toBe(83.55);
  });

  it('takes 61,3 tỷ from "61.300 triệu" and leaves a figure that already has the digits', () => {
    expect(keepPrecision([fig('Lợi nhuận', 61, 'tỷ đồng', '2025', { shown: '61,3 tỷ đồng' })])[0].value).toBe(61.3);
    expect(keepPrecision([fig('Lợi nhuận', 61.3, 'tỷ đồng', '2025', { shown: '61,3 tỷ đồng' })])[0].value).toBe(61.3);
    expect(keepPrecision([fig('Lợi nhuận', 61, 'tỷ đồng', '2025', { shown: '61 tỷ đồng' })])[0].value).toBe(61);
  });

  it('a shown text that does not round to the value is not used', () => {
    expect(keepPrecision([fig('Lợi nhuận', 61, 'tỷ đồng', '2025', { shown: '75,2 tỷ đồng' })])[0].value).toBe(61);
  });

  it('a "gần 84%" beside an exact "83,55%" of the same measure and period gives way to the exact one', () => {
    const out = keepPrecision([
      fig('Tỷ lệ nội địa hóa', 84, '%', '2025', { shown: 'gần 84%' }),
      fig('Tỷ lệ nội địa hóa', 83.55, '%', '2025', { shown: '83,55%' }),
    ]);
    expect(out.map((f) => f.value)).toEqual([83.55]);
  });

  it('an approximate figure with no exact one beside it stays', () => {
    expect(keepPrecision([fig('Tỷ lệ nội địa hóa', 84, '%', '2025', { shown: 'gần 84%' })])).toHaveLength(1);
  });
});

describe('a segment share says what it is a share of', () => {
  it('a bare percentage beside a revenue with a year becomes a share of that year\'s revenue; without a year it is left as it is', () => {
    const out = completeShares([
      { kind: 'segment', name: 'Kênh A', revenue: '1.200 tỷ đồng năm 2025', share: '69,6%' },
      { kind: 'segment', name: 'Kênh B', revenue: '520 tỷ đồng năm 2025', share: '30,4% doanh thu năm 2025' },
      { kind: 'segment', name: 'Kênh C', share: '5%' },
    ]);
    expect(out.map((e) => (e.kind === 'segment' ? e.share : ''))).toEqual(['69,6% doanh thu năm 2025', '30,4% doanh thu năm 2025', '5%']);
  });

  it('in a section, a C5 segment share comes out with its base', () => {
    const out = read([{ ...row('C5', 'Cơ cấu doanh thu.', []), entries: [{ kind: 'segment', name: 'Kênh A', revenue: '1.200 tỷ đồng năm 2025', share: '69,6%' }] }], ['C5']);
    expect((out.items[0].entries?.[0] as aop.SegmentEntry).share).toBe('69,6% doanh thu năm 2025');
  });
});
