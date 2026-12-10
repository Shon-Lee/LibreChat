import { logAiUsage } from '../ai/client';
import { CeoAiError } from '../ai/types';

/** Một lượt tìm web: chữ trả về, các địa chỉ mô hình thật sự đã mở hoặc trích, và số token. */
export interface ResearchCall {
  text: string;
  /** Địa chỉ đã gặp trong lượt này (kết quả tìm, trang đã mở, chú thích trích dẫn). Mọi nguồn nêu trong chữ phải nằm trong đây. */
  observedUrls: string[];
  model: string;
  usage: { input: number; output: number };
}

export interface ResearchCallOptions {
  /** Việc cần làm, đã gồm cả luật trả lời. */
  input: string;
  timeoutMs: number;
  effort?: 'low' | 'medium';
}

/** Việc tìm web mà bộ nghiên cứu cần từ nhà cung cấp; Worker và Express mỗi nơi tự đưa vào. */
export interface ResearchClient {
  search(options: ResearchCallOptions): Promise<ResearchCall>;
}

export interface ResponsesClientOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  /** Lượng trang web công cụ tìm được đưa cho mô hình đọc mỗi lần (`search_context_size`); nhỏ hơn thì ít token vào hơn. */
  searchContextSize?: 'low' | 'medium' | 'high';
  /** Số lần gọi công cụ tối đa mỗi lượt (`max_tool_calls`). */
  maxToolCalls?: number;
}

interface ResponsesBody {
  model?: string;
  status?: string;
  error?: { message?: unknown } | null;
  output?: Array<{
    type?: string;
    action?: { url?: unknown; sources?: Array<{ url?: unknown }> };
    content?: Array<{ type?: string; text?: unknown; annotations?: Array<{ type?: string; url?: unknown }> }>;
  }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

/**
 * Đọc luồng sự kiện của Responses API và lấy bản trả lời cuối. Gọi không luồng bị cổng chặn khoảng 120 giây
 * (HTTP 524) khi mô hình còn đang tìm; mở luồng thì kết nối luôn có dữ liệu chảy nên lượt tìm dài vẫn xong.
 */
async function finalResponse(res: Response): Promise<ResponsesBody> {
  if (!res.body) throw new CeoAiError('CEO_AI_INVALID', 'empty stream');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let last: ResponsesBody | null = null;
  const take = (block: string): void => {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('');
    if (!data || data === '[DONE]') return;
    let event: { type?: string; response?: ResponsesBody; error?: unknown };
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (event.type === 'response.completed' || event.type === 'response.incomplete') last = event.response ?? null;
    else if (event.type === 'response.failed' || event.type === 'error') throw new CeoAiError('CEO_AI_UNAVAILABLE', 'provider error');
  };
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    for (const block of blocks) take(block);
    if (done) break;
  }
  if (buffer.trim()) take(buffer);
  if (!last) throw new CeoAiError('CEO_AI_INVALID', 'stream ended without a result');
  return last;
}

/**
 * OpenAI Responses API với công cụ web_search có sẵn (AIXING). `text.format` json_schema chạy được cùng web_search
 * nhưng khi đó phản hồi không còn chú thích trích dẫn, nên ở đây xin JSON bằng lời nhắc và kiểm bằng zod phía sau.
 * Địa chỉ nguồn được đối chiếu với `web_search_call.action.sources`.
 */
export function createResponsesClient(options: ResponsesClientOptions): ResearchClient {
  const url = `${options.baseUrl.replace(/\/+$/, '')}/responses`;
  return {
    async search(o) {
      const doFetch = options.fetchImpl ?? fetch;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), o.timeoutMs);
      const startedAt = Date.now();
      try {
        const res = await doFetch(url, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${options.apiKey}` },
          body: JSON.stringify({
            model: options.model,
            reasoning: { effort: o.effort ?? 'low' },
            tools: [{ type: 'web_search', ...(options.searchContextSize ? { search_context_size: options.searchContextSize } : {}) }],
            ...(options.maxToolCalls ? { max_tool_calls: options.maxToolCalls } : {}),
            include: ['web_search_call.action.sources'],
            input: o.input,
            stream: true,
          }),
        });
        if (!res.ok) throw new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`);
        const body = (res.headers.get('content-type') ?? '').includes('text/event-stream')
          ? await finalResponse(res)
          : ((await res.json()) as ResponsesBody);
        if (body.error) throw new CeoAiError('CEO_AI_UNAVAILABLE', 'provider error');
        const urls = new Set<string>();
        const texts: string[] = [];
        for (const out of body.output ?? []) {
          if (out.type === 'web_search_call') {
            if (typeof out.action?.url === 'string') urls.add(out.action.url);
            for (const s of out.action?.sources ?? []) if (typeof s.url === 'string') urls.add(s.url);
          }
          if (out.type === 'message') {
            for (const c of out.content ?? []) {
              if (c.type !== 'output_text') continue;
              if (typeof c.text === 'string') texts.push(c.text);
              for (const a of c.annotations ?? []) if (typeof a.url === 'string') urls.add(a.url);
            }
          }
        }
        const text = texts.join('\n').trim();
        if (!text) throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
        const usage = { input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 };
        const model = body.model || options.model;
        logAiUsage('aixing-responses', model, usage, startedAt);
        return { text, observedUrls: [...urls], model, usage };
      } catch (error) {
        if (error instanceof CeoAiError) throw error;
        const aborted = (error as Error)?.name === 'AbortError';
        throw new CeoAiError(aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE', aborted ? '' : 'network');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** AIXING khi có đủ cấu hình; không thì không có bộ nghiên cứu (đường nghiên cứu trả lỗi nói rõ, không bịa). */
export function createResearchClientFromEnv(env: Record<string, string | undefined>): ResearchClient | undefined {
  if (env.CEO_OS_ADVISOR === 'demo') return undefined;
  const baseUrl = env.AIXING_BASE_URL || env.CEO_OS_BASE_URL;
  const apiKey = env.AIXING_API_KEY || env.CEO_OS_API_KEY;
  if (!baseUrl || !apiKey) return undefined;
  const context = (env.CEO_OS_RESEARCH_CONTEXT ?? '').trim().toLowerCase();
  const calls = /^\d{1,2}$/.test((env.CEO_OS_RESEARCH_MAX_TOOL_CALLS ?? '').trim()) ? Number(env.CEO_OS_RESEARCH_MAX_TOOL_CALLS) : 0;
  return createResponsesClient({
    baseUrl,
    apiKey,
    model: env.CEO_OS_MODEL || 'gpt-6.2-astra',
    ...(context === 'low' || context === 'medium' || context === 'high' ? { searchContextSize: context } : {}),
    ...(calls >= 1 ? { maxToolCalls: calls } : {}),
  });
}
