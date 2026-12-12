import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { cadenceFloors, lateNote, lateSeries } from '../cadence';
import { ObservedUrls, normalizeSection } from '../normalize';
import { createMemoryResearchStore } from '../store';
import { startResearch } from '../pipeline';
import { macroPrompt } from '../prompts';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL = 'https://www.sbv.gov.vn/bao-cao-tin-dung.html';
const fig = (label: string, value: number, period: string, unit = '%') => ({ label, value, unit, period });
const row = (elementId: string, figures: ReturnType<typeof fig>[], asOf?: string, status: aop.DossierItem['status'] = 'sourced'): aop.DossierItem =>
  ({ elementId, status, summary: 'Số của kỳ gần nhất.', figures, ...(asOf ? { asOf } : {}), sources: [{ title: 'NHNN', url: URL }] }) as aop.DossierItem;

describe('macro series follow their own cadence (rule latest)', () => {
  it('PNJ A3: credit growth to 28/09/2026 is late on 11/12/2026 for a monthly series; the November figure is not', () => {
    const old = row('A3', [fig('Tăng trưởng tín dụng tính đến 28/09/2026', 11.2, '28/09/2026')], '2026-09-28');
    expect(lateSeries(old, NOW)).toEqual({ cadence: 'month', newest: '28/09/2026' });
    const fresh = row('A3', [fig('Tăng trưởng tín dụng đến 30/11/2026', 13.1, '11/2026')], '2026-11-30');
    expect(lateSeries(fresh, NOW)).toBeUndefined();
  });

  it('a month that ended 41 days ago is current; one that ended 71 days ago is not', () => {
    expect(lateSeries(row('A2', [fig('CPI', 3.1, '10/2026')]), NOW)).toBeUndefined();
    expect(lateSeries(row('A2', [fig('CPI', 3.1, '09/2026')]), NOW)?.cadence).toBe('month');
  });

  it('a quarter is current for 100 days, a year for 15 months', () => {
    expect(lateSeries(row('A1', [fig('GDP', 8.2, 'Q3/2026')]), NOW)).toBeUndefined();
    expect(lateSeries(row('A1', [fig('GDP', 7.9, 'Q2/2026')]), NOW)?.cadence).toBe('quarter');
    expect(lateSeries(row('A7', [fig('FDI thực hiện', 25, '2025', 'tỷ USD')]), NOW)).toBeUndefined();
    expect(lateSeries(row('A7', [fig('FDI thực hiện', 24, '2024', 'tỷ USD')]), NOW)?.cadence).toBe('year');
  });

  it('judges the finest series of the row: a yearly forecast beside a stale monthly index does not hide it', () => {
    const mixed = row('A2', [fig('CPI', 3.1, '08/2026'), fig('Mục tiêu lạm phát', 4.5, '2026')]);
    expect(lateSeries(mixed, NOW)).toEqual({ cadence: 'month', newest: '08/2026' });
  });

  it('a row with no period on its figures is judged by asOf at the cadence of the element', () => {
    expect(lateSeries(row('A1', [], '2026-06-30'), NOW)?.cadence).toBe('quarter');
    expect(lateSeries(row('A4', [], '2026-12-05'), NOW)).toBeUndefined();
  });

  it('only sourced rows of A1 to A8 are judged', () => {
    expect(lateSeries(row('A3', [fig('Tín dụng', 11, '03/2026')], undefined, 'inferred'), NOW)).toBeUndefined();
    expect(lateSeries(row('B1', [fig('Sản lượng', 11, '03/2026')]), NOW)).toBeUndefined();
  });

  it('names the late period and the limit in words', () => {
    expect(lateNote({ cadence: 'month', newest: '09/2026' })).toContain('tháng 9/2026');
    expect(lateNote({ cadence: 'month', newest: '09/2026' })).toContain('45 ngày');
    expect(lateNote({ cadence: 'quarter', newest: 'Q2/2026' })).toContain('100 ngày');
  });
});

describe('the macro prompt gives the cadence floors', () => {
  it('says which month, quarter and year the newest data must reach on the run date', () => {
    expect(cadenceFloors(NOW)).toEqual({ month: '2026-10-27', quarter: '2026-09-02', year: '2025-09-11' });
    const prompt = macroPrompt(NOW);
    expect(prompt).toContain('a month ending on or after 2026-10-27');
    expect(prompt).toContain('a quarter ending on or after 2026-09-02');
    expect(prompt).toContain('a year ending on or after 2025-09-11');
  });
});

describe('normalizeSection on a macro row', () => {
  const reply = (figures: ReturnType<typeof fig>[], asOf: string): string =>
    JSON.stringify({ items: [{ elementId: 'A3', status: 'sourced', summary: 'Tín dụng tăng 11,2%.', asOf, figures, sources: [{ title: 'NHNN', url: URL }] }] });

  it('logs rule latest and writes the late period into the row, keeping the figure', () => {
    const out = normalizeSection(reply([fig('Tăng trưởng tín dụng từ đầu năm', 11.2, '09/2026')], '2026-09'), { allowed: ['A3'], observed: new ObservedUrls([URL]), now: NOW });
    expect(out.rejected).toEqual([{ elementId: 'A3', rule: 'latest' }]);
    expect(out.items[0].summary).toContain('tháng 9/2026');
    expect(out.items[0].figures).toHaveLength(1);
  });

  it('a current row has no rejection and no note', () => {
    const out = normalizeSection(reply([fig('Tăng trưởng tín dụng từ đầu năm', 13.1, '11/2026')], '2026-11'), { allowed: ['A3'], observed: new ObservedUrls([URL]), now: NOW });
    expect(out.rejected).toEqual([]);
    expect(out.items[0].summary).not.toContain('chưa tìm được kỳ mới hơn');
  });
});

/** Lượt vĩ mô đầu trả A3 đến tháng 9/2026; lượt hỏi lại, nêu rõ quy tắc, trả tháng 11/2026. */
function client(inputs: string[]): ResearchClient {
  return {
    async search({ input }): Promise<ResearchCall> {
      const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
      const macro = input.includes('SECTION: general Vietnam macro');
      if (macro) inputs.push(input);
      const retry = input.includes('Your previous reply for these elements was rejected');
      const items = asked.map((id) =>
        macro && id === 'A3'
          ? { elementId: 'A3', status: 'sourced', summary: retry ? 'Tín dụng đến cuối tháng 11/2026.' : 'Tín dụng đến cuối tháng 9/2026.', asOf: retry ? '2026-11' : '2026-09', figures: [fig('Tăng trưởng tín dụng từ đầu năm', retry ? 13.1 : 11.2, retry ? '11/2026' : '09/2026')], sources: [{ title: 'NHNN', url: URL }] }
          : { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' },
      );
      return { text: JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'ống nhựa', archetype: 'manufacturing_b2b' } }), observedUrls: [URL], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

describe('a macro row with an old period is asked again once, naming the rule', () => {
  it('the second answer lands, and only A3 is asked in the second call', async () => {
    const inputs: string[] = [];
    const events: ResearchEvent[] = [];
    await startResearch({ client: client(inputs), store: createMemoryResearchStore(), newId: () => 'job1', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => NOW, tuning: { splitKinds: false } }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
    const last = events[events.length - 1];
    if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
    const a3 = aop.dossierItemMap(last.dossier).get('A3');
    expect(a3?.figures?.[0]?.period).toBe('11/2026');
    expect(a3?.summary).not.toContain('chưa tìm được kỳ mới hơn');
    const second = inputs.find((i) => i.includes('Your previous reply for these elements was rejected'));
    expect(second).toContain('- A3: a newer period exists');
    expect(second).not.toContain('- A2 ');
  });
});
