import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { isoWeekKey, startResearch, vnWeekKey } from '../pipeline';
import { normalizeSection, ObservedUrls } from '../normalize';
import { industryPrompt, macroPrompt } from '../prompts';
import { createMemoryResearchStore } from '../store';
import { periodKind, unpaired } from '../cadence';
import { researchTuningFromEnv } from '../tuning';
import { SECTION_ELEMENTS } from '../elements';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL_A = 'https://www.gso.gov.vn/bao-cao-kinh-te-xa-hoi-11-2026.pdf';
const fig = (label: string, value: number, period: string, unit = '%'): aop.DossierFigure => ({ label, value, unit, period });
const row = (elementId: string, figures: aop.DossierFigure[], status: aop.DossierItem['status'] = 'sourced'): aop.DossierItem =>
  ({ elementId, status, summary: 'Số mới nhất.', figures, sources: [{ title: 'Cục Thống kê', url: URL_A }] }) as aop.DossierItem;

describe('the macro week is the Vietnam week', () => {
  it('Sunday 18:00 UTC is already Monday 01:00 in Vietnam: it belongs to the next week', () => {
    const sunday = new Date('2026-12-13T18:00:00Z');
    expect(isoWeekKey(sunday)).not.toBe(vnWeekKey(sunday));
    expect(vnWeekKey(sunday)).toBe(isoWeekKey(new Date('2026-12-14T01:00:00Z')));
  });

  it('inside one Vietnam week every moment gives the same key', () => {
    const keys = ['2026-12-14T00:00:00+07:00', '2026-12-17T12:00:00+07:00', '2026-12-20T23:59:00+07:00'].map((t) => vnWeekKey(new Date(t)));
    expect(new Set(keys).size).toBe(1);
    expect(vnWeekKey(new Date('2026-12-21T00:00:00+07:00'))).not.toBe(keys[0]);
  });
});

describe('a monthly series gives the month and the year to date together (rule latest)', () => {
  it('names the kind of a figure from its label', () => {
    expect(periodKind(fig('Cộng dồn 11 tháng đầu năm 2026', 13.9, '11/2026'))).toBe('cumulative');
    expect(periodKind(fig('CPI bình quân 9 tháng', 4.52, '2026'))).toBe('cumulative');
    expect(periodKind(fig('Lũy kế từ đầu năm', 809, '11/2026', 'nghìn tỷ đồng'))).toBe('cumulative');
    expect(periodKind(fig('Tháng 11/2026 so với cùng kỳ', 9.1, '11/2026'))).toBe('single');
  });

  it('a retail-sales row with one 11/2026 figure and no label of its kind is asked again', () => {
    const only = row('A5', [fig('Tổng mức bán lẻ hàng hóa và doanh thu dịch vụ tiêu dùng tăng so với cùng kỳ', 13.9, '11/2026')]);
    expect(unpaired(only)).toBe('cumulative');
  });

  it('the pair passes; a year-to-date figure alone asks for the month', () => {
    const both = row('A5', [fig('Tháng 11/2026 so với cùng kỳ', 9.1, '11/2026'), fig('Cộng dồn 11 tháng đầu năm 2026 so với cùng kỳ', 13.9, '11/2026')]);
    expect(unpaired(both)).toBeUndefined();
    expect(unpaired(row('A8', [fig('Cộng dồn 11 tháng đầu năm 2026', 1137.17, '11/2026', 'tỷ USD')]))).toBe('single');
  });

  it('only the monthly series with a month figure are asked: quarterly GDP, the exchange rate and a missing row are not', () => {
    expect(unpaired(row('A1', [fig('GDP quý III', 8.2, 'Q3/2026')]))).toBeUndefined();
    expect(unpaired(row('A4', [fig('USD/VND', 26300, '11/2026', 'VND/USD')]))).toBeUndefined();
    expect(unpaired(row('A5', [fig('Bán lẻ', 9.1, '11/2026')], 'missing'))).toBeUndefined();
  });

  it('normalizeSection marks the one-figure row with rule latest and says what is missing', () => {
    const reply = JSON.stringify({
      items: [{ elementId: 'A5', status: 'sourced', summary: 'Bán lẻ tăng 13,9% trong 11 tháng.', figures: [fig('Tổng mức bán lẻ tăng so với cùng kỳ', 13.9, '11/2026')], sources: [{ title: 'Cục Thống kê', url: `${URL_A}#page=3` }] }],
    });
    const out = normalizeSection(reply, { allowed: ['A5'], observed: new ObservedUrls([URL_A]), now: NOW, host: 'mau.vn' });
    expect(out.rejected).toContainEqual({ elementId: 'A5', rule: 'latest' });
    expect(out.items[0].summary).toContain('chưa tìm được số cộng dồn từ đầu năm');
  });
});

describe('the macro prompt', () => {
  it('asks for the month and the year to date, the newest release of the forecaster, and the acts issued but not yet in force', () => {
    const text = macroPrompt(NOW);
    expect(text).toContain('TWO figures together');
    expect(text).toContain('newest month already released before 2026-12-11');
    expect(text).toContain('newer release');
    expect(text).toContain('takes effect later');
    expect(text).toContain('effective date');
  });

  it('a slice without the monthly or the rule elements does not carry those rules', () => {
    const text = macroPrompt(NOW, ['A12', 'A13', 'A14']);
    expect(text).not.toContain('TWO figures together');
    expect(text).not.toContain('Coming changes');
    expect(macroPrompt(NOW, ['A9', 'A10', 'A11'])).toContain('Coming changes');
  });

  it('is the same for every company: nothing in it names a company or an industry', () => {
    expect(macroPrompt(NOW)).toBe(macroPrompt(new Date(NOW)));
    expect(macroPrompt(NOW)).not.toMatch(/Company website|industry "/);
  });

  it('the industry prompt leaves the national picture to the shared pass and asks only its own angle', () => {
    const text = industryPrompt(NOW, 'sản xuất thép', 'manufacturing_b2b', ['B2', 'B5', 'B8']);
    expect(text).toContain('shared by every company');
    expect(text).toContain('B2 names the demand series');
  });
});

describe('the weekly switch', () => {
  it('CEO_OS_RESEARCH_REFRESH_MACRO turns the forced refresh on; empty or 0 leaves it off', () => {
    expect(researchTuningFromEnv({})).toEqual({});
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_REFRESH_MACRO: '0' })).toEqual({});
    expect(researchTuningFromEnv({ CEO_OS_RESEARCH_REFRESH_MACRO: '1' })).toEqual({ refreshMacro: true });
  });
});

const SECTIONS = { macro: 'SECTION: general Vietnam macro', industry: 'SECTION: the industry factors', company: 'SECTION: the company itself', regulation: 'SECTION: regulation' } as const;

function counting(log: string[]): ResearchClient {
  return {
    async search({ input }): Promise<ResearchCall> {
      const key = (['macro', 'industry', 'company', 'regulation'] as const).find((k) => input.includes(SECTIONS[k])) ?? 'synthesis';
      log.push(key);
      const asked = key === 'synthesis' ? [] : SECTION_ELEMENTS[key].filter((id) => input.includes(`- ${id} `));
      const items = asked.map((id) => ({
        elementId: id,
        status: 'sourced',
        summary: `Dữ kiện của ${id}.`,
        figures: [fig('Tháng 11/2026', 1, '11/2026'), fig('Cộng dồn 11 tháng đầu năm 2026', 2, '11/2026')],
        sources: [{ title: 'Nguồn', url: `${URL_A}#page=3` }],
      }));
      const reply = JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b' } });
      return { text: reply, observedUrls: [URL_A], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

async function job(store: ReturnType<typeof createMemoryResearchStore>, host: string, log: string[], at: Date, tuning?: { refreshMacro?: boolean }): Promise<ResearchEvent[]> {
  const events: ResearchEvent[] = [];
  await startResearch({ client: counting(log), store, newId: () => `job-${host}`, callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => at, ...(tuning ? { tuning } : {}) }, { userId: 'u', companyId: host }, { url: `https://${host}` }, (e) => events.push(e));
  return events;
}

describe('the national macro is researched once a week and shared by every company', () => {
  const macroCalls = (log: string[]): number => log.filter((k) => k === 'macro').length;

  it('the second company of the same week makes no macro call and has the same macro items as the first', async () => {
    const store = createMemoryResearchStore();
    const first: string[] = [];
    const second: string[] = [];
    const a = await job(store, 'mot.vn', first, new Date('2026-12-14T10:00:00+07:00'));
    const b = await job(store, 'hai.vn', second, new Date('2026-12-18T10:00:00+07:00'));
    expect(macroCalls(first)).toBe(4);
    expect(macroCalls(second)).toBe(0);
    expect(second.length).toBe(first.length - 4);
    const doneA = a[a.length - 1];
    const doneB = b[b.length - 1];
    if (doneA?.type !== 'done' || doneB?.type !== 'done') throw new Error('not done');
    const macro = (d: aop.Dossier) => d.items.filter((i) => i.elementId.startsWith('A') && !['A15', 'A16'].includes(i.elementId));
    expect(macro(doneB.dossier)).toEqual(macro(doneA.dossier));
  });

  it('a new Vietnam week researches the macro again', async () => {
    const store = createMemoryResearchStore();
    await job(store, 'mot.vn', [], new Date('2026-12-14T10:00:00+07:00'));
    const next: string[] = [];
    await job(store, 'hai.vn', next, new Date('2026-12-21T09:00:00+07:00'));
    expect(macroCalls(next)).toBe(4);
  });

  it('the forced refresh researches it again within the week and the next company reuses the new copy', async () => {
    const store = createMemoryResearchStore();
    await job(store, 'mot.vn', [], new Date('2026-12-14T10:00:00+07:00'));
    const forced: string[] = [];
    await job(store, 'hai.vn', forced, new Date('2026-12-15T10:00:00+07:00'), { refreshMacro: true });
    expect(macroCalls(forced)).toBe(4);
    const after: string[] = [];
    await job(store, 'ba.vn', after, new Date('2026-12-16T10:00:00+07:00'));
    expect(macroCalls(after)).toBe(0);
  });
});
