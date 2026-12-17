import {
  createNanoGptResearchClient,
  createResearchClientFromEnv,
  createResponsesClient,
} from '../client';
import { CeoAiError } from '../../ai/types';

const completed = {
  model: 'astra',
  usage: { input_tokens: 120, output_tokens: 30 },
  output: [
    { type: 'web_search_call', action: { sources: [{ url: 'https://gso.gov.vn/a' }] } },
    {
      type: 'message',
      content: [
        {
          type: 'output_text',
          text: '{"items":[]}',
          annotations: [{ type: 'url_citation', url: 'https://sbv.gov.vn/b' }],
        },
      ],
    },
  ],
};

const sse = (events: unknown[]): Response =>
  new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });

const make = (
  fetchImpl: (url: Parameters<typeof fetch>[0], init?: RequestInit) => Promise<Response>,
) =>
  createResponsesClient({
    baseUrl: 'https://api.test/v1/',
    apiKey: 'k',
    model: 'astra',
    fetchImpl: fetchImpl as typeof fetch,
  });
const call = { input: 'x', timeoutMs: 5_000 };

describe('responses client', () => {
  it('asks for a stream and reads the final response, with every url the model met', async () => {
    let sent: Record<string, unknown> = {};
    const client = make(async (url, init) => {
      expect(String(url)).toBe('https://api.test/v1/responses');
      sent = JSON.parse(String(init?.body));
      return sse([
        { type: 'response.created' },
        { type: 'response.output_text.delta', delta: 'x' },
        { type: 'response.completed', response: completed },
      ]);
    });
    const out = await client.search(call);
    expect(sent).toMatchObject({ stream: true, tools: [{ type: 'web_search' }] });
    expect(out.text).toBe('{"items":[]}');
    expect(out.observedUrls.sort()).toEqual(['https://gso.gov.vn/a', 'https://sbv.gov.vn/b']);
    expect(out.usage).toEqual({ input: 120, output: 30 });
  });

  it('still reads a plain json answer', async () => {
    const out = await make(async () => Response.json(completed)).search(call);
    expect(out.text).toBe('{"items":[]}');
  });

  it('maps a gateway timeout, a failed stream and a stream with no result to coded errors', async () => {
    await expect(
      make(async () => new Response('', { status: 524 })).search(call),
    ).rejects.toMatchObject({ code: 'CEO_AI_UNAVAILABLE' });
    await expect(
      make(async () => sse([{ type: 'response.failed', response: {} }])).search(call),
    ).rejects.toBeInstanceOf(CeoAiError);
    await expect(
      make(async () => sse([{ type: 'response.created' }])).search(call),
    ).rejects.toMatchObject({ code: 'CEO_AI_INVALID' });
  });

  it('does not leak the key or the provider message in the error', async () => {
    const err = (await make(async () => new Response('secret k body', { status: 500 }))
      .search(call)
      .catch((e: Error) => e)) as Error;
    expect(String(err.message)).not.toMatch(/secret|\bk\b/);
  });
});

describe('token levers on the request', () => {
  const bodyOf = async (
    options: Partial<Parameters<typeof createResponsesClient>[0]>,
  ): Promise<Record<string, unknown>> => {
    let sent: Record<string, unknown> = {};
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return Response.json(completed);
    }) as typeof fetch;
    await createResponsesClient({
      baseUrl: 'https://api.test/v1',
      apiKey: 'k',
      model: 'astra',
      fetchImpl,
      ...options,
    }).search(call);
    return sent;
  };

  it('sends nothing extra by default', async () => {
    const sent = await bodyOf({});
    expect(sent.tools).toEqual([{ type: 'web_search' }]);
    expect(sent).not.toHaveProperty('max_tool_calls');
  });

  it('sends the search context size and the tool-call cap when set', async () => {
    const sent = await bodyOf({ searchContextSize: 'low', maxToolCalls: 4 });
    expect(sent.tools).toEqual([{ type: 'web_search', search_context_size: 'low' }]);
    expect(sent.max_tool_calls).toBe(4);
  });

  it('reads both from the environment and ignores bad values', async () => {
    const env = { AIXING_BASE_URL: 'https://api.test/v1', AIXING_API_KEY: 'k' };
    expect(
      createResearchClientFromEnv({
        ...env,
        CEO_OS_RESEARCH_CONTEXT: 'LOW',
        CEO_OS_RESEARCH_MAX_TOOL_CALLS: '3',
      }),
    ).toBeDefined();
    let sent: Record<string, unknown> = {};
    const real = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return Response.json(completed);
    }) as typeof fetch;
    try {
      await createResearchClientFromEnv({
        ...env,
        CEO_OS_RESEARCH_CONTEXT: 'LOW',
        CEO_OS_RESEARCH_MAX_TOOL_CALLS: '3',
      })!.search(call);
      expect(sent.tools).toEqual([{ type: 'web_search', search_context_size: 'low' }]);
      expect(sent.max_tool_calls).toBe(3);
      await createResearchClientFromEnv({
        ...env,
        CEO_OS_RESEARCH_CONTEXT: 'huge',
        CEO_OS_RESEARCH_MAX_TOOL_CALLS: '0',
      })!.search(call);
      expect(sent.tools).toEqual([{ type: 'web_search' }]);
      expect(sent).not.toHaveProperty('max_tool_calls');
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('NanoGPT research client (:online fast path and tools fallback)', () => {
  it('uses single-shot :online with explicit max_completion_tokens by default and base model for synthesis', async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return Response.json({
        model: sent[sent.length - 1].body.model,
        usage: { prompt_tokens: 120, completion_tokens: 45 },
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content:
                '{"items":[{"elementId":"A1","sources":[{"title":"NSO","url":"https://www.nso.gov.vn/gdp-2026"}]}]}',
            },
          },
        ],
      });
    }) as typeof fetch;

    const client = createNanoGptResearchClient({
      baseUrl: 'https://nano-gpt.com/api/v1',
      apiKey: 'sk-nano-test',
      model: 'deepseek/deepseek-v4.1-flash-1214',
      fetchImpl,
    });
    const out = await client.search({
      input: 'SECTION: macro\nGDP Việt Nam 2026',
      timeoutMs: 10_000,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://nano-gpt.com/api/v1/chat/completions');
    expect(sent[0].body.model).toBe('deepseek/deepseek-v4.1-flash-1214:online');
    expect(sent[0].body.max_completion_tokens).toBe(6144);
    expect(out.observedUrls).toEqual(['https://www.nso.gov.vn/gdp-2026']);

    const synth = await client.search({
      input: 'SECTION: synthesis. Use the findings below.',
      timeoutMs: 10_000,
    });
    expect(sent[1].body.model).toBe('deepseek/deepseek-v4.1-flash-1214');
    expect(sent[1].body.max_completion_tokens).toBe(6144);
    expect(synth.observedUrls).toEqual([]);
  });

  it('routes searchMode="tools" through chat/completions + /api/web with Round-0 required tool_choice', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const target = String(url);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      requests.push({ url: target, body });
      if (
        target.endsWith('/chat/completions') &&
        requests.filter((r) => r.url.endsWith('/chat/completions')).length === 1
      ) {
        return Response.json({
          model: 'deepseek/deepseek-v4.1-flash-1214',
          usage: { prompt_tokens: 100, completion_tokens: 40 },
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: '',
                tool_calls: [
                  {
                    id: 'tc_1',
                    type: 'function',
                    function: {
                      name: 'web_search',
                      arguments: JSON.stringify({ query: 'GDP Việt Nam 2026 gso' }),
                    },
                  },
                ],
              },
            },
          ],
        });
      }
      if (target === 'https://nano-gpt.com/api/web') {
        return Response.json({
          data: [
            {
              title: 'Tổng cục Thống kê',
              url: 'https://gso.gov.vn/gdp-2026',
              snippet: 'GDP tăng 7,09%',
            },
          ],
        });
      }
      return Response.json({
        model: 'deepseek/deepseek-v4.1-flash-1214',
        usage: { prompt_tokens: 180, completion_tokens: 60 },
        choices: [
          {
            finish_reason: 'stop',
            message: { role: 'assistant', content: '{"items":[]}' },
          },
        ],
      });
    }) as typeof fetch;

    const client = createNanoGptResearchClient({
      baseUrl: 'https://nano-gpt.com/api/v1',
      apiKey: 'sk-nano-test',
      model: 'deepseek/deepseek-v4.1-flash-1214',
      searchMode: 'tools',
      fetchImpl,
    });
    const out = await client.search({ input: 'Lát cắt A1-A8 vĩ mô', timeoutMs: 10_000 });
    expect(requests[0].url).toBe('https://nano-gpt.com/api/v1/chat/completions');
    expect(requests[0].body.tool_choice).toBe('required');
    expect(requests[0].body.max_completion_tokens).toBe(6144);
    expect(requests[1].url).toBe('https://nano-gpt.com/api/web');
    expect(requests[2].body.tool_choice).toBe('auto');
    expect(out.text).toBe('{"items":[]}');
    expect(out.observedUrls).toEqual(['https://gso.gov.vn/gdp-2026']);
    expect(out.usage).toEqual({ input: 280, output: 100 });
  });
});

describe('split DeepSeek core + AIXING web research client', () => {
  it('routes web search to AIXING Responses API (gpt-6.2-astra) and synthesis to plain DeepSeek without :online, falling back to AIXING on quota error', async () => {
    const calls: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];
    let failSynthesis = false;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const target = String(url);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url: target, auth: headers.Authorization ?? '', body });
      if (target.startsWith('https://aixing.test/v1/responses')) {
        return Response.json(completed);
      }
      if (failSynthesis) {
        return Response.json({ error: { message: 'Insufficient USD balance' } }, { status: 402 });
      }
      return Response.json({
        model: 'deepseek/deepseek-v4.1-flash-1214',
        usage: { prompt_tokens: 200, completion_tokens: 80 },
        choices: [{ message: { content: '{"items":[{"elementId":"D1"}]}' } }],
      });
    }) as typeof fetch;

    try {
      const client = createResearchClientFromEnv({
        AIXING_BASE_URL: 'https://aixing.test/v1',
        AIXING_API_KEY: 'sk-aixing',
        CEO_OS_BASE_URL: 'https://nano-gpt.com/api/v1',
        CEO_OS_API_KEY: 'sk-nano',
        CEO_OS_MODEL: 'deepseek/deepseek-v4.1-flash-1214',
      });
      expect(client).toBeDefined();

      const webRes = await client!.search({
        input: 'SECTION: industry\nTìm thị phần ngành nhựa Việt Nam 2026',
        timeoutMs: 5_000,
        effort: 'low',
      });
      expect(calls[0].url).toBe('https://aixing.test/v1/responses');
      expect(calls[0].auth).toBe('Bearer sk-aixing');
      expect(calls[0].body.model).toBe('gpt-6.2-astra');
      expect(calls[0].body.tools).toEqual([{ type: 'web_search' }]);
      expect(webRes.observedUrls).toContain('https://gso.gov.vn/a');

      const synthRes = await client!.search({
        input: 'SECTION: synthesis\nUse the findings below to draft D1.',
        timeoutMs: 5_000,
        effort: 'medium',
      });
      expect(calls[1].url).toBe('https://nano-gpt.com/api/v1/chat/completions');
      expect(calls[1].auth).toBe('Bearer sk-nano');
      expect(calls[1].body.model).toBe('deepseek/deepseek-v4.1-flash-1214');
      expect(calls[1].body.max_completion_tokens).toBe(6144);
      expect(synthRes.text).toBe('{"items":[{"elementId":"D1"}]}');

      failSynthesis = true;
      const fallbackRes = await client!.search({
        input: 'SECTION: synthesis\nUse the findings below to draft F4.',
        timeoutMs: 5_000,
        effort: 'medium',
      });
      expect(calls[2].url).toBe('https://nano-gpt.com/api/v1/chat/completions');
      expect(calls[3].url).toBe('https://aixing.test/v1/responses');
      expect(calls[3].body.model).toBe('gpt-6.2-astra');
      expect(fallbackRes.text).toBe('{"items":[]}');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
