import {
  buildFreeSearchPlan,
  createFreeWebResearchClient,
  parseBingNewsRss,
  parseGoogleNewsRss,
} from '../freeSearch';
import { createResearchClientFromEnv } from '../client';

const SAMPLE_BING_RSS = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:News="https://www.bing.com/news">
  <channel>
    <item>
      <title>Traphaco doanh thu 9 th&#225;ng &#273;&#7841;t 2.068 t&#7927; &#273;&#7891;ng</title>
      <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fvietstock.vn%2f2026%2f12%2ftraphaco-q3-2026.htm&amp;c=1</link>
      <description>Doanh thu qu&#253; 3/2026 &#273;&#7841;t 704 t&#7927; &#273;&#7891;ng, t&#259;ng 4,2% so v&#7899;i c&#249;ng k&#7923;.</description>
      <pubDate>Mon, 14 Dec 2026 01:28:00 GMT</pubDate>
      <News:Source>Vietstock</News:Source>
    </item>
    <item>
      <title>Internal SSRF trap</title>
      <link>http://www.bing.com/news/apiclick.aspx?url=http%3a%2f%2f127.0.0.1%2fsecret</link>
      <description>Must be dropped</description>
    </item>
  </channel>
</rss>`;

const SAMPLE_GNEWS_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Ngành dược Việt Nam 2026 tăng trưởng hai chữ số - VnExpress</title>
      <link>https://news.google.com/rss/articles/CBMiTestArticle123</link>
      <pubDate>Tue, 15 Dec 2026 07:00:00 GMT</pubDate>
      <source url="https://vnexpress.net">VnExpress</source>
    </item>
  </channel>
</rss>`;

describe('freeSearch RSS & query planners', () => {
  it('unwraps direct publisher URLs from Bing News RSS and filters private hosts', () => {
    const items = parseBingNewsRss(SAMPLE_BING_RSS);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: 'https://vietstock.vn/2026/12/traphaco-q3-2026.htm',
      publishedAt: '2026-12-14',
      sourceName: 'Vietstock',
      origin: 'bing_rss',
    });
    expect(items[0].title).toContain('Traphaco doanh thu 9 tháng đạt 2.068 tỷ đồng');
  });

  it('parses Google News VN RSS items with date and publisher', () => {
    const items = parseGoogleNewsRss(SAMPLE_GNEWS_RSS);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: 'https://news.google.com/rss/articles/CBMiTestArticle123',
      publishedAt: '2026-12-15',
      sourceName: 'VnExpress',
      origin: 'google_news',
    });
  });

  it('builds targeted Vietnamese queries for company financials, industry competitors and chat web prompts', () => {
    const coPlan = buildFreeSearchPlan(
      'Today is 2026-12-16.\nCompany name: Công ty Cổ phần Traphaco\nWebsite: https://traphaco.com.vn\n\nElements:\n- C5 Mảng kinh doanh\n- C6 Doanh thu và lợi nhuận\n',
    );
    expect(coPlan.queries[0]).toContain('Traphaco');
    expect(coPlan.queries[0]).toContain('doanh thu');
    expect(coPlan.wikiTopics).toEqual(['Traphaco']);

    const chatPlan = buildFreeSearchPlan(
      'Bây giờ hồ sơ chưa đủ hay chưa mới, nên hãy tìm trên web: kết quả kinh doanh Traphaco quý 3 2026\nCÔNG TY CỦA CHỦ: Traphaco',
    );
    expect(chatPlan.isChatWeb).toBe(true);
    expect(chatPlan.queries[0]).toContain('Traphaco');

    const placeholderIndPlan = buildFreeSearchPlan(
      'Today is 2026-12-16.\nSECTION: the industry factors for the Vietnamese industry "ngành của công ty có tên miền traphaco.com.vn"\n\nElements:\n- B1 Quy mô ngành\n- B10 Đối thủ\n',
      { subject: 'Traphaco', industry: 'dược phẩm đông dược' },
    );
    expect(placeholderIndPlan.queries[0]).not.toContain('tên miền');
    expect(placeholderIndPlan.queries[0]).toContain('dược phẩm');

    const englishTechPlan = buildFreeSearchPlan(
      'Today is 2026-12-16.\nSECTION: the industry factors for the Vietnamese industry "We build scalable modern web and mobile apps"\n\nElements:\n- B1 Quy mô ngành\n- B10 Đối thủ\n',
    );
    expect(englishTechPlan.queries[0]).toContain('phát triển phần mềm');
    expect(englishTechPlan.queries[0]).not.toContain('We build');
  });
});

describe('createFreeWebResearchClient ($0 search + plain DeepSeek + fallback)', () => {
  it('fetches Bing RSS, Google News RSS, Wikipedia VI and direct article text, then calls plain DeepSeek without :online', async () => {
    const visited: string[] = [];
    let llmBody: Record<string, unknown> = {};
    const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = String(input);
      visited.push(url);
      if (url.startsWith('https://www.bing.com/news/search')) {
        return new Response(SAMPLE_BING_RSS, {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        });
      }
      if (url.startsWith('https://news.google.com/rss/search')) {
        return new Response(SAMPLE_GNEWS_RSS, {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        });
      }
      if (url.startsWith('https://vi.wikipedia.org/w/api.php') && url.includes('list=search')) {
        return Response.json({ query: { search: [{ pageid: 101, title: 'Traphaco' }] } });
      }
      if (url.startsWith('https://vi.wikipedia.org/w/api.php') && url.includes('pageids=101')) {
        return Response.json({
          query: {
            pages: {
              '101': {
                title: 'Traphaco',
                fullurl: 'https://vi.wikipedia.org/wiki/Traphaco',
                extract: 'Công ty Cổ phần Traphaco thành lập năm 1972, niêm yết HOSE: TRA.',
              },
            },
          },
        });
      }
      if (url === 'https://vietstock.vn/2026/12/traphaco-q3-2026.htm') {
        return new Response(
          '<html><head><title>Traphaco Q3 2026</title></head><body><article>' +
            'Trong quý 3/2026, Công ty Cổ phần Traphaco đạt doanh thu thuần 704 tỷ đồng, tăng 4,2% so với cùng kỳ. Lũy kế 9 tháng đầu năm 2026 đạt 2.068 tỷ đồng và lợi nhuận sau thuế 197 tỷ đồng.' +
            '</article></body></html>',
          { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
        );
      }
      if (url === 'https://nano-gpt.com/api/v1/chat/completions') {
        llmBody = JSON.parse(String(init?.body ?? '{}'));
        return Response.json({
          model: 'deepseek/deepseek-v4.1-flash-1214',
          usage: { prompt_tokens: 450, completion_tokens: 120 },
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [
                    {
                      elementId: 'C6',
                      status: 'sourced',
                      summary: 'Quý 3/2026 doanh thu thuần 704 tỷ đồng.',
                      sources: [
                        {
                          title: 'Vietstock',
                          url: 'https://vietstock.vn/2026/12/traphaco-q3-2026.htm',
                          publishedAt: '2026-12-14',
                        },
                      ],
                    },
                  ],
                }),
              },
            },
          ],
        });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const progress: string[] = [];
    const client = createFreeWebResearchClient({
      baseUrl: 'https://nano-gpt.com/api/v1',
      apiKey: 'sk-nano-test',
      model: 'deepseek/deepseek-v4.1-flash-1214',
      fetchImpl,
    });

    const out = await client.search({
      input:
        'Today is 2026-12-16.\nCompany name: Công ty Cổ phần Traphaco\nWebsite: https://traphaco.com.vn\n\nElements:\n- C6 Doanh thu và lợi nhuận\n',
      timeoutMs: 10_000,
      effort: 'low',
      onProgress: (p) => progress.push(p.kind),
    });

    expect(llmBody.model).toBe('deepseek/deepseek-v4.1-flash-1214');
    expect(String(llmBody.model)).not.toContain(':online');
    expect(llmBody.max_completion_tokens).toBe(3072);
    expect(visited.some((u) => u.includes('/api/web'))).toBe(false);
    expect(out.observedUrls).toEqual(
      expect.arrayContaining([
        'https://vietstock.vn/2026/12/traphaco-q3-2026.htm',
        'https://vi.wikipedia.org/wiki/Traphaco',
        'https://news.google.com/rss/articles/CBMiTestArticle123',
      ]),
    );
    expect(progress).toContain('search');
    expect(progress).toContain('read');

    // Synthesis skips external RSS/Wiki fetches completely.
    const beforeSynth = visited.length;
    await client.search({
      input: 'SECTION: synthesis\nUse the findings below.',
      timeoutMs: 10_000,
      effort: 'medium',
    });
    expect(visited.slice(beforeSynth)).toEqual(['https://nano-gpt.com/api/v1/chat/completions']);
  });

  it('falls back to secondary AI when primary returns HTTP 402 quota refusal and supports env mode="free"', async () => {
    const fetchImpl = (async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input);
      if (url.endsWith('/chat/completions')) {
        return Response.json({ error: { message: 'Insufficient USD balance' } }, { status: 402 });
      }
      return new Response('', { status: 200 });
    }) as typeof fetch;

    const client = createFreeWebResearchClient({
      baseUrl: 'https://nano-gpt.com/api/v1',
      apiKey: 'sk-nano-test',
      model: 'deepseek/deepseek-v4.1-flash-1214',
      fetchImpl,
      fallbackAi: {
        json: async () => ({ value: {}, model: 'workers-ai', usage: { input: 10, output: 10 } }),
        text: async () => ({
          value:
            '{"items":[{"elementId":"D1","status":"inferred","summary":"Giữ tiền mặt","basis":["E1"]}]}',
          model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
          usage: { input: 100, output: 40 },
        }),
      },
    });

    const out = await client.search({
      input: 'SECTION: synthesis\nUse the findings below.',
      timeoutMs: 10_000,
      effort: 'medium',
    });
    expect(out.model).toBe('@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    expect(out.text).toContain('"elementId":"D1"');

    const envClient = createResearchClientFromEnv({
      CEO_OS_RESEARCH_MODE: 'free',
      CEO_OS_BASE_URL: 'https://nano-gpt.com/api/v1',
      CEO_OS_API_KEY: 'sk-nano-test',
      CEO_OS_MODEL: 'deepseek/deepseek-v4.1-flash-1214',
    });
    expect(envClient).toBeDefined();
  });
});
