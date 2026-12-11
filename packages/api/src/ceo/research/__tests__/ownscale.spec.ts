import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { ObservedUrls, mergeAddendum, normalizeSection } from '../normalize';
import { createMemoryResearchStore } from '../store';
import { SEASON_MARK, seasonItem } from '../season';
import { applyAssets, totalAssets } from '../scale';
import { startResearch } from '../pipeline';
import { OWNER_NOTE } from '../owner';

const NOW = new Date('2026-12-11T00:00:00Z');
const PAGE = 'https://congty.example.vn/bao-cao-thuong-nien.html';
const SRC = [{ title: 'Báo cáo', url: PAGE }];
const fig = (label: string, value: number, unit: string, period: string): aop.DossierFigure => ({ label, value, unit, period });
const read = (items: unknown[], allowed: string[]) => normalizeSection(JSON.stringify({ items }), { allowed: allowed as aop.ElementId[], observed: new ObservedUrls([PAGE]), now: NOW, host: 'mau.vn' });
const row = (elementId: string, summary: string, figures: aop.DossierFigure[] = [], extra: Record<string, unknown> = {}) => ({ elementId, status: 'sourced', summary, figures, sources: SRC, ...extra });

describe('own_scale outside F4: C3, C7, E2, G4 carry the size of this company', () => {
  it('a headcount or a capacity that says the whole country or the whole industry is dropped, with a note', () => {
    const out = read(
      [
        row('C3', 'Toàn ngành có nhiều lao động; công ty có 800 người.', [fig('Số lao động toàn ngành', 500000, 'người', '2025'), fig('Nhân viên toàn công ty', 800, 'người', '2025')]),
        row('C7', 'Công suất.', [fig('Công suất toàn ngành', 9000000, 'tấn', '2025'), fig('Công suất thiết kế', 60000, 'tấn', '2025')]),
      ],
      ['C3', 'C7'],
    );
    const [c3, c7] = out.items;
    expect(c3.figures?.map((f) => f.value)).toEqual([800]);
    expect(c3.summary).toContain('nói cả nước hay cả ngành');
    expect(c7.figures?.map((f) => f.value)).toEqual([60000]);
    expect(out.rejected).toEqual(expect.arrayContaining([{ elementId: 'C3', rule: 'own_scale' }, { elementId: 'C7', rule: 'own_scale' }]));
  });

  it('an element that is not about the size of the company keeps an industry-wide label', () => {
    const out = read([row('B1', 'Sản lượng toàn ngành.', [fig('Sản lượng toàn ngành', 9000000, 'tấn', '2025')])], ['B1']);
    expect(out.items[0].figures).toHaveLength(1);
    expect(out.rejected.map((r) => r.rule)).not.toContain('own_scale');
  });

  it('an amount above three times the total assets of C6 is not the size of the company; below it, it stays', () => {
    const c6 = (assets: number): aop.DossierItem => ({ elementId: 'C6', status: 'sourced', summary: 'Báo cáo tài chính.', sources: SRC, figures: [fig('Tổng tài sản', 2000, 'tỷ đồng', '2024'), fig('Tổng tài sản', assets, 'tỷ đồng', '2025')] });
    const g4: aop.DossierItem = { elementId: 'G4', status: 'sourced', summary: 'Rủi ro tỷ giá.', sources: SRC, figures: [fig('Mức thiệt tối đa', 15000, 'tỷ đồng', '2026'), fig('Mức thiệt kỳ vọng', 120, 'tỷ đồng', '2026')] };
    expect(totalAssets([c6(3000)])).toBe(3000);
    const small = applyAssets([c6(3000), g4]).find((i) => i.elementId === 'G4');
    expect(small?.figures?.map((f) => f.value)).toEqual([120]);
    expect(small?.summary).toContain('lớn hơn 3 lần tổng tài sản');
    const large = applyAssets([c6(6000), g4]).find((i) => i.elementId === 'G4');
    expect(large?.figures).toHaveLength(2);
    expect(applyAssets([g4]).find((i) => i.elementId === 'G4')?.figures).toHaveLength(2);
  });
});

describe('owner_call is a hard rule', () => {
  it('a choice of the owner is never "sourced": with a basis it is a suggestion, without one nothing is written', () => {
    const out = read([row('D9', 'Công ty không vay nóng.', [], { basis: ['C1'] }), row('F6', 'Chọn mở rộng sang miền Bắc.'), row('D7', 'Khẩu vị lớn.', [], { status: 'inferred', basis: ['C6'] })], ['D9', 'F6', 'D7']);
    const [d9, f6, d7] = out.items;
    expect(d9).toMatchObject({ status: 'inferred', suggested: true });
    expect(f6).toMatchObject({ status: 'missing', summary: OWNER_NOTE });
    expect(f6.figures).toBeUndefined();
    expect(d7).toMatchObject({ status: 'inferred', suggested: true });
    expect(out.rejected.filter((r) => r.rule === 'owner_call').map((r) => r.elementId)).toEqual(['D9', 'F6']);
  });

  it('a half-fact element keeps the sourced state, and only the threshold the owner would set is dropped', () => {
    const out = read([row('D4', 'Nợ vay 500 tỷ, đến hạn 12 tháng 200 tỷ.', [fig('Nợ vay', 500, 'tỷ đồng', '2025'), fig('Ngưỡng nợ chủ chấp nhận', 800, 'tỷ đồng', '2026')])], ['D4']);
    expect(out.items[0].status).toBe('sourced');
    expect(out.items[0].figures?.map((f) => f.value)).toEqual([500]);
    expect(out.items[0].summary).toContain('là mức của chủ');
    expect(out.rejected).toContainEqual({ elementId: 'D4', rule: 'owner_call' });
  });

  it('a fact element is untouched', () => {
    const out = read([row('C1', 'Pháp nhân, lập 2010.')], ['C1']);
    expect(out.items[0]).toMatchObject({ status: 'sourced' });
    expect(out.items[0].suggested).toBeUndefined();
  });
});

describe('B4 seasonality from the company\'s own quarters', () => {
  const quarters = (rows: [string, number][], label = 'Doanh thu thuần quý'): aop.DossierFigure[] => rows.map(([p, v]) => fig(label, v, 'tỷ đồng', p));
  const c6 = (figures: aop.DossierFigure[]): aop.DossierItem => ({ elementId: 'C6', status: 'sourced', summary: 'BCTC quý.', sources: SRC, figures });
  const EIGHT: [string, number][] = [['Q4/2024', 300], ['Q1/2025', 200], ['Q2/2025', 150], ['Q3/2025', 250], ['Q4/2025', 400], ['Q1/2026', 220], ['Q2/2026', 160], ['Q3/2026', 270]];

  it('takes the newest four quarters in a row, and names the peak and the low with their shares', () => {
    const item = seasonItem([c6(quarters(EIGHT))]);
    expect(item?.elementId).toBe('B4');
    expect(item?.summary).toContain(SEASON_MARK);
    expect(item?.summary).toContain('từ Q4/2025 đến Q3/2026');
    expect(item?.summary).toContain('quý cao nhất là Q4/2025 chiếm 38,1%');
    expect(item?.summary).toContain('quý thấp nhất là Q2/2026 chiếm 15,2%');
    expect(item?.figures?.map((f) => f.period)).toEqual(['Q4/2025', 'Q1/2026', 'Q2/2026', 'Q3/2026']);
    expect(aop.DossierItemSchema.safeParse(item).success).toBe(true);
  });

  it('three quarters, a gap, year-to-date columns and gross revenue give nothing to say about seasons', () => {
    expect(seasonItem([c6(quarters(EIGHT.slice(5)))])).toBeUndefined();
    expect(seasonItem([c6(quarters([EIGHT[0], EIGHT[1], EIGHT[3], EIGHT[4], EIGHT[5]]))])).toBeUndefined();
    expect(seasonItem([c6(quarters(EIGHT, 'Lũy kế doanh thu thuần'))])).toBeUndefined();
    expect(seasonItem([c6(quarters(EIGHT, 'Doanh thu gộp'))])).toBeUndefined();
    expect(seasonItem([{ elementId: 'C6', status: 'missing', summary: 'Không có.' }])).toBeUndefined();
  });

  it('it joins the industry line of B4 as "Với công ty này", and a missing B4 becomes the company\'s own', () => {
    const own = seasonItem([c6(quarters(EIGHT))]) as aop.DossierItem;
    const base: aop.DossierItem = { elementId: 'B4', status: 'sourced', summary: 'Ngành cao điểm tháng 11 và tháng 12.', sources: [{ title: 'Hiệp hội', url: 'https://hiephoi.example.vn/mua-vu.html' }] };
    const merged = mergeAddendum(base, own);
    expect(merged.summary).toContain('Ngành cao điểm');
    expect(merged.summary).toContain(SEASON_MARK);
    expect(mergeAddendum({ elementId: 'B4', status: 'missing', summary: 'Chưa có.' }, own).status).toBe('sourced');
  });

  /** Công ty niêm yết: lượt tìm công ty trả C6 có tám quý; B4 ở lượt ngành chỉ có chữ của ngành. */
  function client(): ResearchClient {
    return {
      async search({ input }): Promise<ResearchCall> {
        const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
        const found: Record<string, unknown> = {
          C6: row('C6', 'BCTC quý.', quarters(EIGHT)),
          B4: row('B4', 'Ngành cao điểm tháng 11 và tháng 12.'),
        };
        const items = asked.map((id) => found[id] ?? { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' });
        return { text: JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'ống nhựa', archetype: 'manufacturing_b2b', listed: true } }), observedUrls: [PAGE], model: 'fake', usage: { input: 10, output: 5 } };
      },
    };
  }

  it('the run writes the company part once into B4', async () => {
    const events: ResearchEvent[] = [];
    await startResearch({ client: client(), store: createMemoryResearchStore(), newId: () => 'job', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => NOW }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
    const last = events[events.length - 1];
    if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
    const b4 = aop.dossierItemMap(last.dossier).get('B4');
    expect(b4?.summary).toContain('Ngành cao điểm');
    expect(b4?.summary.split(SEASON_MARK)).toHaveLength(2);
  });
});
