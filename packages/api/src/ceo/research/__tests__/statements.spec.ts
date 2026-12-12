import { aop } from 'librechat-data-provider';
import type { ResearchDeps, ResearchEvent } from '../pipeline';
import type { ResearchCall, ResearchClient } from '../client';
import { createMemoryResearchStore } from '../store';
import { citedUrls, verifyCited } from '../verify';
import { startResearch } from '../pipeline';
import { ObservedUrls } from '../normalize';
import { e1Ceiling } from '../synth';

const SEEN = 'https://cdn.example.vn/images/bao-cao-thuong-nien-2024.pdf';
const STATEMENTS = 'https://cdn.example.vn/images/bctc-hop-nhat-2025.pdf';
const SCOPE = { userId: 'u1', companyId: 'c1' };
const META = { name: 'Công ty Mẫu', industryLabel: 'trang sức', archetype: 'trade_retail', listed: true, ticker: 'MAU' };

const fig = (label: string, value: number, period: string, key?: 'cash' | 'term_deposits') => ({ label, value, unit: 'tỷ đồng', period, consolidated: true, ...(key ? { key } : {}) });

/** Lượt công ty: C6 nêu báo cáo hợp nhất kiểm toán mà lượt tìm không báo đã mở; mọi lượt khác trả mục `missing`. */
function client(): ResearchClient {
  return {
    async search({ input }): Promise<ResearchCall> {
      const company = input.includes('SECTION: the company itself');
      const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
      const items = asked.map((id) =>
        company && id === 'C6'
          ? {
              elementId: 'C6',
              status: 'sourced',
              summary: 'Báo cáo hợp nhất 2025.',
              sources: [{ title: 'BCTC hợp nhất 2025', url: `${STATEMENTS}#page=7` }],
              figures: [fig('Doanh thu thuần', 35410.59, '2025'), fig('Tiền và tương đương tiền', 700, '2025', 'cash'), fig('Tiền gửi có kỳ hạn', 1400, '2025', 'term_deposits')],
            }
          : { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' },
      );
      return { text: JSON.stringify({ items, company: META }), observedUrls: [SEEN], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

async function run(verifyUrl?: ResearchDeps['verifyUrl']): Promise<aop.Dossier> {
  const events: ResearchEvent[] = [];
  const store = createMemoryResearchStore();
  await startResearch({ client: client(), store, newId: () => 'job1', callTimeoutMs: 5_000, totalBudgetMs: 60_000, ...(verifyUrl ? { verifyUrl } : {}) }, SCOPE, { url: 'https://example.vn' }, (e) => events.push(e));
  const last = events[events.length - 1];
  if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
  return last.dossier;
}

describe('statements the model read but the search tool did not report', () => {
  it('a cited file that opens on a host the search reached is accepted, so C6 lands with its figures', async () => {
    const probed: string[] = [];
    const dossier = await run(async (url) => (probed.push(url), url === STATEMENTS));
    const c6 = aop.dossierItemMap(dossier).get('C6');
    expect(c6?.status).toBe('sourced');
    expect(c6?.figures?.length).toBe(3);
    expect(c6?.sources?.[0]?.url).toBe(`${STATEMENTS}#page=7`);
    expect(probed).toEqual([STATEMENTS]);
  });

  it('a cited file that does not open is refused, and C6 is "unread, try again" rather than "not public"', async () => {
    const dossier = await run(async () => false);
    expect(aop.dossierItemMap(dossier).get('C6')?.status).toBe('missing');
    expect(dossier.failures.some((f) => f.group === 'company' && f.elementIds?.includes('C6'))).toBe(true);
  });

  it('without a probe nothing unseen is accepted, and the statements are unread, not "not public"', async () => {
    const dossier = await run();
    expect(aop.dossierItemMap(dossier).get('C6')?.status).toBe('missing');
    expect(dossier.failures.some((f) => f.elementIds?.includes('C6'))).toBe(true);
  });
});

describe('verifyCited', () => {
  const observed = new ObservedUrls([SEEN]);
  it('probes only addresses on a host already reached or the company host, never an unknown host or an address literal', async () => {
    const text = `${STATEMENTS}#page=3 https://evil.example.org/x.pdf http://127.0.0.1/a https://www.example.vn/bctc.html ${SEEN}`;
    const probed: string[] = [];
    const out = await verifyCited(text, observed, 'example.vn', async (u) => (probed.push(u), true));
    expect(probed.sort()).toEqual([STATEMENTS, 'https://www.example.vn/bctc.html'].sort());
    expect(out.opened.length).toBe(2);
  });
  it('reads addresses from text, without the fragment and the trailing punctuation', () => {
    expect(citedUrls('xem (https://a.vn/x.pdf#page=3), và https://a.vn/y.')).toEqual(['https://a.vn/x.pdf', 'https://a.vn/y']);
  });
});

describe('the cash ceiling when E1 has no cash', () => {
  const c6 = (figures: aop.DossierFigure[]): aop.DossierItem => ({ elementId: 'C6', status: 'sourced', summary: 'Báo cáo.', figures, sources: [{ title: 'BCTC', url: STATEMENTS }] });
  it('takes the two keyed cash figures of C6 and says so', () => {
    const ceiling = e1Ceiling([c6([fig('Tiền và tương đương tiền', 700, '2025', 'cash'), fig('Tiền gửi có kỳ hạn', 1400, '2025', 'term_deposits')]), { elementId: 'E1', status: 'missing', summary: 'Chưa có.' }]);
    expect(ceiling?.total).toBe(2100);
    expect(ceiling?.text).toContain('C6:');
  });
  it('still prefers E1 when E1 has them', () => {
    const e1: aop.DossierItem = { elementId: 'E1', status: 'sourced', summary: 'Vốn.', figures: [fig('Tiền và tương đương tiền', 10, '2025', 'cash')], sources: [{ title: 'BCTC', url: STATEMENTS }] };
    expect(e1Ceiling([e1, c6([fig('Tiền và tương đương tiền', 700, '2025', 'cash')])])?.total).toBe(10);
  });
});
