import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { createChainedAiClient, createOpenAiCompatibleClient } from '../../ai/client';
import { snapshotJob, startResearch } from '../pipeline';
import { createMemoryResearchStore } from '../store';
import { createResponsesClient } from '../client';
import { adviseGrounded } from '../../ai/advise';
import { SECTION_ELEMENTS } from '../elements';
import { CeoAiError } from '../../ai/types';

const URL_A = 'https://example.gov.vn/bao-cao-2025.pdf';
const NOW = new Date('2026-12-11T00:00:00Z');
const call = { input: 'x', timeoutMs: 5_000 };
type Stub = () => Promise<Response>;
const responses = (fetchImpl: Stub) => createResponsesClient({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', fetchImpl: fetchImpl as unknown as typeof fetch });

describe('an account refusal is its own error code and is never retried', () => {
  it('403 with INSUFFICIENT_BALANCE, 401 and 402 are CEO_AI_QUOTA', async () => {
    for (const status of [401, 402, 403]) {
      const client = responses(async () => new Response(JSON.stringify({ code: 'INSUFFICIENT_BALANCE' }), { status }));
      await expect(client.search(call)).rejects.toMatchObject({ code: 'CEO_AI_QUOTA' });
    }
  });

  it('a 400 or 429 whose body names balance, quota or key is CEO_AI_QUOTA; a plain 429, 500 or 524 is not', async () => {
    await expect(responses(async () => new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 })).search(call)).rejects.toMatchObject({ code: 'CEO_AI_QUOTA' });
    await expect(responses(async () => new Response('{"error":"Incorrect API key provided"}', { status: 400 })).search(call)).rejects.toMatchObject({ code: 'CEO_AI_QUOTA' });
    await expect(responses(async () => new Response('{"error":"rate limited, slow down"}', { status: 429 })).search(call)).rejects.toMatchObject({ code: 'CEO_AI_UNAVAILABLE' });
    await expect(responses(async () => new Response('boom', { status: 500 })).search(call)).rejects.toMatchObject({ code: 'CEO_AI_UNAVAILABLE' });
    await expect(responses(async () => new Response('', { status: 524 })).search(call)).rejects.toMatchObject({ code: 'CEO_AI_UNAVAILABLE' });
  });

  it('the chat client and a chain that ends on another failure keep the quota code', async () => {
    const refused = createOpenAiCompatibleClient({ baseUrl: 'https://a.test/v1', apiKey: 'k', model: 'm', fetchImpl: (async () => new Response('{"code":"INSUFFICIENT_BALANCE"}', { status: 403 })) as unknown as typeof fetch });
    const down = createOpenAiCompatibleClient({ baseUrl: 'https://b.test/v1', apiKey: 'k', model: 'm', fetchImpl: (async () => new Response('', { status: 503 })) as unknown as typeof fetch });
    await expect(refused.text({ system: 's', user: 'u', timeoutMs: 5_000 })).rejects.toMatchObject({ code: 'CEO_AI_QUOTA' });
    await expect(createChainedAiClient([refused, down]).text({ system: 's', user: 'u', timeoutMs: 5_000 })).rejects.toMatchObject({ code: 'CEO_AI_QUOTA' });
  });
});

const reply = (ids: readonly string[]): string =>
  JSON.stringify({
    items: ids.map((id) => ({
      elementId: id,
      status: 'sourced',
      summary: `Dữ kiện của ${id}.`,
      sources: [{ title: 'Nguồn', url: `${URL_A}#page=3` }],
    })),
    company: { name: 'Công ty Mẫu', industryLabel: 'sản xuất thép', archetype: 'manufacturing_b2b' },
  });

/** Trả lời bình thường cho mọi lượt, trừ lượt mà `refuse` chọn: lượt đó bị từ chối vì tài khoản. */
function client(refuse: (input: string) => boolean, log: string[]): ResearchClient {
  return {
    async search({ input }): Promise<ResearchCall> {
      const key = (['macro', 'industry', 'company', 'regulation'] as const).find((k) => input.includes({ macro: 'SECTION: general Vietnam macro', industry: 'SECTION: the industry factors', company: 'SECTION: the company itself', regulation: 'SECTION: regulation' }[k])) ?? 'synthesis';
      log.push(key);
      await new Promise((r) => setTimeout(r, 15));
      if (refuse(input)) throw new CeoAiError('CEO_AI_QUOTA', 'http 403');
      const asked = key === 'synthesis' ? [] : SECTION_ELEMENTS[key].filter((id) => input.includes(`- ${id} `));
      return { text: reply(asked), observedUrls: [URL_A], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

async function run(c: ResearchClient): Promise<{ events: ResearchEvent[]; store: ReturnType<typeof createMemoryResearchStore> }> {
  const store = createMemoryResearchStore();
  const events: ResearchEvent[] = [];
  await startResearch({ client: c, store, newId: () => 'job1', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => NOW, quotaProbeMs: 2_000 }, { userId: 'u', companyId: 'c' }, { url: 'https://mau.vn' }, (e) => events.push(e));
  return { events, store };
}

describe('a research job whose provider refuses the account', () => {
  it('makes one call, stops, and ends with the one reason and the code', async () => {
    const log: string[] = [];
    const { events, store } = await run(client(() => true, log));
    expect(log).toHaveLength(1);
    const last = events[events.length - 1];
    expect(last).toEqual({ type: 'error', message: aop.AI_QUOTA_REASON, code: 'CEO_AI_QUOTA' });
    const job = await store.getJob({ userId: 'u', companyId: 'c' }, 'job1');
    expect(job?.errorCode).toBe('CEO_AI_QUOTA');
    expect(snapshotJob(job!)).toMatchObject({ errorMessage: aop.AI_QUOTA_REASON, errorCode: 'CEO_AI_QUOTA' });
    expect(job?.dossier?.items).toHaveLength(87);
    expect(job?.dossier?.failures.every((f) => f.code === 'CEO_AI_QUOTA' && f.message === aop.AI_QUOTA_REASON)).toBe(true);
  });

  it('keeps every element already done when the account runs out at the synthesis', async () => {
    const log: string[] = [];
    const { events } = await run(client((input) => input.includes('SECTION: synthesis'), log));
    const done = events[events.length - 1];
    if (done?.type !== 'done') throw new Error(`not done: ${done?.type}`);
    const map = aop.dossierItemMap(done.dossier);
    expect(map.get('A1')?.status).toBe('sourced');
    expect(map.get('C6')?.status).toBe('sourced');
    const synth = done.dossier.failures.find((f) => f.group === 'synthesis');
    expect(synth).toMatchObject({ message: aop.AI_QUOTA_REASON, code: 'CEO_AI_QUOTA' });
    expect(map.get('F4')?.summary).toBe(aop.AI_QUOTA_REASON);
    expect(done.dossier.failures.filter((f) => f.code !== 'CEO_AI_QUOTA')).toEqual([]);
    expect(log.filter((k) => k === 'synthesis')).toHaveLength(1);
    expect(done.dossier.openQuestions.every((q) => q.elementId !== 'F4')).toBe(true);
  });

  it('a healthy run has no code on anything', async () => {
    const { events } = await run(client(() => false, []));
    const done = events[events.length - 1];
    if (done?.type !== 'done') throw new Error('not done');
    expect(done.dossier.failures.some((f) => f.code)).toBe(false);
  });
});

describe('free chat on a refused account', () => {
  const req = { question: 'Tiền mặt còn bao nhiêu?', context: { numbers: [{ label: 'Tiền', text: '450 triệu' }], trace: [], sources: [] } };

  it('gives the template answer, the same reason and the code, and stops after the first call', async () => {
    let calls = 0;
    const ai = {
      async json() {
        throw new Error('unused');
      },
      async text(): Promise<never> {
        calls += 1;
        throw new CeoAiError('CEO_AI_QUOTA', 'http 403');
      },
    };
    const out = await adviseGrounded(ai, req, () => 'Tiền mặt 450 triệu.');
    expect(calls).toBe(1);
    expect(out).toMatchObject({ source: 'template', code: 'CEO_AI_QUOTA' });
    expect(out.answer).toContain('Tiền mặt 450 triệu.');
    expect(out.answer).toContain(aop.AI_QUOTA_ASK);
  });
});
