import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { createMemoryResearchStore } from '../store';
import { startResearch } from '../pipeline';
import { checkRates } from '../figure';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL = 'https://www.sbv.gov.vn/bao-cao-tin-dung.html';
const fig = (label: string, value: number, unit = '%') => ({ label, value, unit, period: '11/2026' });
const BARE = fig('Tăng trưởng dư nợ cho vay', 14.4);
const SPANNED = fig('Tăng trưởng dư nợ cho vay từ đầu năm', 13.1);

/** Lượt vĩ mô trả A3 theo `first` rồi `second`; mục khác chưa tìm thấy. */
function client(first: ReturnType<typeof fig>[], second: ReturnType<typeof fig>[], inputs: string[]): ResearchClient {
  return {
    async search({ input }): Promise<ResearchCall> {
      const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
      const macro = input.includes('SECTION: general Vietnam macro');
      if (macro && asked.includes('A3')) inputs.push(input);
      const retry = input.includes('Your previous reply for these elements was rejected');
      const items = asked.map((id) =>
        macro && id === 'A3'
          ? { elementId: 'A3', status: 'sourced', summary: 'Tín dụng đến cuối tháng 11/2026.', asOf: '2026-11', figures: retry ? second : first, sources: [{ title: 'NHNN', url: URL }] }
          : { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' },
      );
      return { text: JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'ống nhựa', archetype: 'manufacturing_b2b' } }), observedUrls: [URL], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

async function run(first: ReturnType<typeof fig>[], second: ReturnType<typeof fig>[]): Promise<{ a3: aop.DossierItem | undefined; inputs: string[] }> {
  const inputs: string[] = [];
  const events: ResearchEvent[] = [];
  await startResearch({ client: client(first, second, inputs), store: createMemoryResearchStore(), newId: () => 'job1', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => NOW, tuning: { splitKinds: false } }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
  const last = events[events.length - 1];
  if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
  return { a3: aop.dossierItemMap(last.dossier).get('A3'), inputs };
}

describe('a bare growth rate is asked about once, then kept as unknown or lost to a dated one', () => {
  it('retried and fixed: the second reply names the period, so the figure keeps it and carries no unknown mark', async () => {
    const { a3, inputs } = await run([BARE], [SPANNED]);
    expect(inputs).toHaveLength(2);
    expect(inputs[1]).toContain('- A3: a growth or change rate must say what it is measured against');
    expect(inputs[1]).not.toContain('- A2 ');
    expect(a3?.figures?.map((f) => [f.label, f.span])).toEqual([['Tăng trưởng dư nợ cho vay từ đầu năm', 'ytd']]);
    expect(a3?.summary).not.toContain('không rõ kỳ');
  });

  it('kept as the only one: still bare after the retry, so it stays once, marked "không rõ kỳ", with a note', async () => {
    const { a3, inputs } = await run([BARE], [BARE]);
    expect(inputs).toHaveLength(2);
    expect(a3?.figures?.map((f) => f.label)).toEqual(['Tăng trưởng dư nợ cho vay (không rõ kỳ)']);
    expect(a3?.figures?.[0].span).toBeUndefined();
    expect(a3?.summary).toContain('không rõ kỳ');
  });

  it('lost to a figure with a period: the bare one is dropped, with no second call', async () => {
    const { a3, inputs } = await run([BARE, SPANNED], [BARE, SPANNED]);
    expect(inputs).toHaveLength(1);
    expect(a3?.figures?.map((f) => f.label)).toEqual(['Tăng trưởng dư nợ cho vay từ đầu năm']);
    expect(a3?.summary).not.toContain('(không rõ kỳ)');
  });
});

describe('checkRates on made-up figures', () => {
  it('the bare one beside a dated one of the same measure is dropped; one of another measure is kept as unknown', () => {
    const out = checkRates([BARE, SPANNED, fig('Tăng trưởng huy động vốn', 9.2), fig('Lãi suất tiền gửi tại ngày 20/11/2026', 4.5)]);
    expect(out.dropped.map((f) => f.value)).toEqual([14.4]);
    expect(out.bare.map((f) => f.label)).toEqual(['Tăng trưởng huy động vốn (không rõ kỳ)']);
    expect(out.figures.map((f) => f.value)).toEqual([13.1, 9.2, 4.5]);
  });

  it('running it again does not stack the mark', () => {
    const once = checkRates([BARE]).figures;
    expect(checkRates(once).figures.map((f) => f.label)).toEqual(['Tăng trưởng dư nợ cho vay (không rõ kỳ)']);
  });
});
