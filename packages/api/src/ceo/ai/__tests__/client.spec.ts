import { createOpenAiCompatibleClient } from '../client';

describe('createOpenAiCompatibleClient usage log', () => {
  it('logs one structured line per call with model, tokens and ms, and no text, key or address', async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          model: 'gpt-6.2-astra',
          choices: [{ message: { content: 'Xin chào bí mật' } }],
          usage: { prompt_tokens: 411, completion_tokens: 145 },
        }),
        { status: 200 },
      )) as unknown as typeof fetch;
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const client = createOpenAiCompatibleClient({ baseUrl: 'https://aixing.example/v1', apiKey: 'sk-secret', model: 'gpt-6.2-astra', fetchImpl });
      await client.text({ system: 'hệ thống riêng', user: 'câu hỏi riêng', timeoutMs: 5000 });
      expect(log).toHaveBeenCalledTimes(1);
      const line = String(log.mock.calls[0][0]);
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(parsed).toMatchObject({ event: 'ceo_ai_usage', provider: 'aixing', model: 'gpt-6.2-astra', tokensIn: 411, tokensOut: 145 });
      expect(typeof parsed.ms).toBe('number');
      for (const secret of ['sk-secret', 'aixing.example', 'bí mật', 'riêng']) expect(line).not.toContain(secret);
    } finally {
      log.mockRestore();
    }
  });
});
