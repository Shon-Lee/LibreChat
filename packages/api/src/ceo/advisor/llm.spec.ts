import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';
import { buildPlanDraft } from './templates';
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
});
