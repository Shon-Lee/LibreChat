import type { aop } from 'librechat-data-provider';
import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';
import { buildPlanDraft } from './templates';
import { assignPlanIds } from '../content';
import { CeoAdvisorError } from './types';
import { createLlmAdvisor } from './llm';

const reply = (content: unknown, status = 200) =>
  new Response(
    JSON.stringify({
      choices: [
        { message: { content: typeof content === 'string' ? content : JSON.stringify(content) } },
      ],
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );

function advisorWith(responses: Array<Response | Error>) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetchFake = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    const next = responses.shift();
    if (!next || next instanceof Error) {
      throw next ?? new Error('no response queued');
    }
    return next;
  }) as unknown as typeof fetch;
  const advisor = createLlmAdvisor({
    baseUrl: 'https://llm.example.test/v1/',
    apiKey: 'test-key',
    model: 'test-model',
    systemPrompt: 'Luật quân sư',
    fetch: fetchFake,
  });
  return { advisor, calls };
}

const plan = buildPlanDraft(ceoTestCompany(), {
  year: 2027,
  revenueBase: 18.2e9,
  revenueSource: 'owner',
});

describe('LLM advisor', () => {
  it('returns a validated turn from an OpenAI-compatible reply', async () => {
    const { advisor, calls } = advisorWith([
      reply({
        text: 'Kế hoạch năm 2027: doanh thu 21 tỷ.',
        action: 'plan',
        plan,
        quickReplies: ['Bộ máy có thừa người không?'],
        companyPatch: { headcount: 46 },
        changeNote: null,
      }),
    ]);
    const turn = await advisor.reply(ceoTestInput('Lập kế hoạch năm 2027'));
    expect(advisor.mode).toBe('ai');
    expect(turn).toMatchObject({
      action: 'plan',
      quickReplies: ['Bộ máy có thừa người không?'],
      companyPatch: { headcount: 46 },
    });
    expect(turn.plan?.bottleneck).toBe(plan.bottleneck);
    expect(turn).not.toHaveProperty('changeNote');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://llm.example.test/v1/chat/completions');
    expect(calls[0].body).toMatchObject({ model: 'test-model' });
    const messages = calls[0].body.messages as { role: string; content: string }[];
    expect(messages[0].content).toContain('Luật quân sư');
    expect(messages[0].content).toContain('bottleneck');
    expect(messages[1].content).toContain('Bao Bì Phú An');
    expect(messages[messages.length - 1]).toEqual({
      role: 'user',
      content: 'Lập kế hoạch năm 2027',
    });
  });

  it('hands the knowledge lookup the same directory its own masker is built from', async () => {
    const lookups: Array<aop.PiiDirectory | undefined> = [];
    const advisor = createLlmAdvisor({
      baseUrl: 'https://llm.example.test/v1/',
      apiKey: 'test-key',
      model: 'test-model',
      systemPrompt: 'Luật quân sư',
      fetch: (async () => reply({ text: 'Dạ.', action: 'none' })) as unknown as typeof fetch,
      knowledge: (input) => {
        lookups.push(input.directory);
        return '';
      },
    });
    await advisor.reply(ceoTestInput('Chào em', { directory: { names: ['Nguyễn Văn Dũng'] } }));
    expect(lookups).toEqual([{ names: ['Nguyễn Văn Dũng'], companyNames: ['Bao Bì Phú An'] }]);
  });

  it('retries once on an invalid reply and then fails with CEO_ADVISOR_INVALID', async () => {
    const { advisor, calls } = advisorWith([
      reply('không phải JSON'),
      reply({ text: 'Thiếu kế hoạch', action: 'plan' }),
    ]);
    await expect(advisor.reply(ceoTestInput('Lập kế hoạch'))).rejects.toMatchObject({
      name: 'CeoAdvisorError',
      code: 'CEO_ADVISOR_INVALID',
    });
    expect(calls).toHaveLength(2);
    const retry = calls[1].body.messages as { role: string; content: string }[];
    expect(retry[retry.length - 1]?.content).toContain('ceo_turn');
  });

  it('recovers when the retry is valid', async () => {
    const { advisor } = advisorWith([reply('{}'), reply({ text: 'Dạ.', action: 'none' })]);
    await expect(advisor.reply(ceoTestInput('Chào em'))).resolves.toEqual({
      text: 'Dạ.',
      action: 'none',
    });
  });

  it('maps HTTP and network failures to CEO_ADVISOR_UNAVAILABLE', async () => {
    const http = advisorWith([new Response('upstream secret detail', { status: 503 })]);
    const error = await http.advisor.reply(ceoTestInput('Chào')).catch((caught) => caught);
    expect(error).toBeInstanceOf(CeoAdvisorError);
    expect(error.code).toBe('CEO_ADVISOR_UNAVAILABLE');
    expect(error.message).not.toContain('upstream secret detail');

    const network = advisorWith([new Error('ECONNREFUSED')]);
    await expect(network.advisor.reply(ceoTestInput('Chào'))).rejects.toMatchObject({
      code: 'CEO_ADVISOR_UNAVAILABLE',
    });
  });

  it('compresses plan context via TOON and expands compact patch_plan deltas deterministically', async () => {
    const existingDoc = {
      id: 'd'.repeat(24),
      companyId: 'c'.repeat(24),
      kind: 'annual_plan' as const,
      title: 'Kế hoạch năm 2027',
      status: 'locked' as const,
      version: 1,
      seriesId: 'e'.repeat(24),
      sourceFileIds: [],
      mode: 'ai' as const,
      createdAt: '2026-11-30T00:00:00.000Z',
      updatedAt: '2026-11-30T00:00:00.000Z',
      content: assignPlanIds(plan),
    };
    const { advisor, calls } = advisorWith([
      reply({
        text: 'Em đã nâng đích doanh thu lên 24 tỷ trên bản nháp.',
        action: 'patch_plan',
        planPatch: {
          headline: 'Năm 2027: doanh thu 24 tỷ, giữ 46 người',
          targetPatches: [{ targetId: 'sales-1', to: 24, budget: 150_000_000 }],
        },
        quickReplies: ['Xem 10 việc tuần này'],
      }),
    ]);

    const input = { ...ceoTestInput('Tăng doanh thu lên 24 tỷ'), plan: existingDoc };
    const turn = await advisor.reply(input);

    // Context sent to LLM uses compact TOON headers, saving >45% vs raw JSON
    const sysCtx = (calls[0].body.messages as { content: string }[])[1].content;
    expect(sysCtx).toContain('#CONG_TY:Bao Bì Phú An');
    expect(sysCtx).toContain('#DICH_NAM(');
    expect(sysCtx.length).toBeLessThan(JSON.stringify(existingDoc.content).length * 0.65);

    // Compact delta was normalized into a full validated revise_plan turn with scaled milestones
    expect(turn.action).toBe('revise_plan');
    expect(turn.changeNote).toContain('24 tỷ');
    const salesTarget = turn.plan?.functions.find((f) => f.key === 'sales')?.targets[0];
    expect(salesTarget).toMatchObject({
      to: 24,
      budget: 150_000_000,
      source: 'owner',
    });
    expect(salesTarget?.milestones[salesTarget.milestones.length - 1]?.value).toBe(24);
  });

  it('ignores unused sibling placeholders (empty weekly/planPatch, null companyPatch keys, code fences) on a valid plan turn', async () => {
    const fencedPayload = [
      '```json',
      JSON.stringify({
        text: 'Kế hoạch năm 2027 đã sẵn sàng.',
        action: 'plan',
        plan,
        weekly: { items: [] },
        planPatch: {},
        companyPatch: { headcount: null, revenueLastYear: 18_200_000_000 },
        quickReplies: ['Chốt bản này', '', 'Xem chi tiết', 'Câu thứ 4 dư thừa sẽ bị cắt'],
        insight: { badge: '', headline: '' },
      }),
      '```',
    ].join('\n');
    const { advisor, calls } = advisorWith([reply(fencedPayload)]);
    const turn = await advisor.reply(ceoTestInput('Lập kế hoạch năm 2027'));
    expect(calls).toHaveLength(1);
    expect(turn.action).toBe('plan');
    expect(turn.plan?.year).toBe(2027);
    expect(turn).not.toHaveProperty('weekly');
    expect(turn.companyPatch).toEqual({ revenueLastYear: 18_200_000_000 });
    expect(turn.quickReplies).toEqual([
      'Chốt bản này',
      'Xem chi tiết',
      'Câu thứ 4 dư thừa sẽ bị cắt',
    ]);
  });
});
