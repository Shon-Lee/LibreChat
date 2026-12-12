import { createResearchClientFromEnv, createResponsesClient } from '../client';
import { CeoAiError } from '../../ai/types';

const completed = {
  model: 'astra',
  usage: { input_tokens: 120, output_tokens: 30 },
  output: [
    { type: 'web_search_call', action: { sources: [{ url: 'https://gso.gov.vn/a' }] } },
    { type: 'message', content: [{ type: 'output_text', text: '{"items":[]}', annotations: [{ type: 'url_citation', url: 'https://sbv.gov.vn/b' }] }] },
  ],
};

const sse = (events: unknown[]): Response =>
  new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });

const make = (fetchImpl: (url: Parameters<typeof fetch>[0], init?: RequestInit) => Promise<Response>) => createResponsesClient({ baseUrl: 'https://api.test/v1/', apiKey: 'k', model: 'astra', fetchImpl: fetchImpl as typeof fetch });
const call = { input: 'x', timeoutMs: 5_000 };

describe('responses client', () => {
  it('asks for a stream and reads the final response, with every url the model met', async () => {
    let sent: Record<string, unknown> = {};
    const client = make(async (url, init) => {
      expect(String(url)).toBe('https://api.test/v1/responses');
      sent = JSON.parse(String(init?.body));
      return sse([{ type: 'response.created' }, { type: 'response.output_text.delta', delta: 'x' }, { type: 'response.completed', response: completed }]);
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
    await expect(make(async () => new Response('', { status: 524 })).search(call)).rejects.toMatchObject({ code: 'CEO_AI_UNAVAILABLE' });
    await expect(make(async () => sse([{ type: 'response.failed', response: {} }])).search(call)).rejects.toBeInstanceOf(CeoAiError);
    await expect(make(async () => sse([{ type: 'response.created' }])).search(call)).rejects.toMatchObject({ code: 'CEO_AI_INVALID' });
  });

  it('does not leak the key or the provider message in the error', async () => {
    const err = await make(async () => new Response('secret k body', { status: 500 })).search(call).catch((e: Error) => e) as Error;
    expect(String(err.message)).not.toMatch(/secret|\bk\b/);
  });
});

describe('token levers on the request', () => {
  const bodyOf = async (options: Partial<Parameters<typeof createResponsesClient>[0]>): Promise<Record<string, unknown>> => {
    let sent: Record<string, unknown> = {};
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return Response.json(completed);
    }) as typeof fetch;
    await createResponsesClient({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'astra', fetchImpl, ...options }).search(call);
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
    expect(createResearchClientFromEnv({ ...env, CEO_OS_RESEARCH_CONTEXT: 'LOW', CEO_OS_RESEARCH_MAX_TOOL_CALLS: '3' })).toBeDefined();
    let sent: Record<string, unknown> = {};
    const real = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return Response.json(completed);
    }) as typeof fetch;
    try {
      await createResearchClientFromEnv({ ...env, CEO_OS_RESEARCH_CONTEXT: 'LOW', CEO_OS_RESEARCH_MAX_TOOL_CALLS: '3' })!.search(call);
      expect(sent.tools).toEqual([{ type: 'web_search', search_context_size: 'low' }]);
      expect(sent.max_tool_calls).toBe(3);
      await createResearchClientFromEnv({ ...env, CEO_OS_RESEARCH_CONTEXT: 'huge', CEO_OS_RESEARCH_MAX_TOOL_CALLS: '0' })!.search(call);
      expect(sent.tools).toEqual([{ type: 'web_search' }]);
      expect(sent).not.toHaveProperty('max_tool_calls');
    } finally {
      globalThis.fetch = real;
    }
  });
});
