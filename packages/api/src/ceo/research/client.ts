import type { ResearchCall, ResearchCallOptions, ResearchClient, ResearchProgress } from './types';
import { createFreeWebResearchClient } from './freeSearch';
import { readPage as parseHtmlPage } from '../ai/html';
import { findBlockedUrlHost } from '../onboard';
import { accountRefusal } from '../ai/quota';
import { logAiUsage } from '../ai/client';
import { CeoAiError } from '../ai/types';
import { fetchPage } from '../ai/fetch';
import { fetchPages } from './pages';
import { citedUrls } from './verify';

export type { ResearchCall, ResearchCallOptions, ResearchClient, ResearchProgress };

export interface ResponsesClientOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  /** Lượng trang web công cụ tìm được đưa cho mô hình đọc mỗi lần (`search_context_size`); nhỏ hơn thì ít token vào hơn. */
  searchContextSize?: 'low' | 'medium' | 'high';
  /** Số lần gọi công cụ tối đa mỗi lượt (`max_tool_calls`). */
  maxToolCalls?: number;
  /** Chế độ tìm kiếm cho NanoGPT: `'online'` (mặc định, dùng `:online` 1 lượt siêu tốc) hoặc `'tools'` (vòng gọi `/api/web` + `read_page`). */
  searchMode?: 'online' | 'tools';
}

interface WebSearchAction {
  type?: string;
  query?: unknown;
  queries?: unknown;
  url?: unknown;
  sources?: Array<{ url?: unknown }>;
}

interface ResponsesBody {
  model?: string;
  status?: string;
  error?: { message?: unknown } | null;
  output?: Array<{
    type?: string;
    action?: WebSearchAction;
    content?: Array<{
      type?: string;
      text?: unknown;
      annotations?: Array<{ type?: string; url?: unknown }>;
    }>;
  }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

/**
 * Đọc luồng sự kiện của Responses API và lấy bản trả lời cuối. Gọi không luồng bị cổng chặn khoảng 120 giây
 * (HTTP 524) khi mô hình còn đang tìm; mở luồng thì kết nối luôn có dữ liệu chảy nên lượt tìm dài vẫn xong.
 */
/** Việc mô hình làm trong một lần gọi công cụ tìm web, nếu hành động đã có đủ để nói. */
function progressOf(action: WebSearchAction | undefined): ResearchProgress | null {
  if (!action) return null;
  const queries = Array.isArray(action.queries)
    ? action.queries.filter((q): q is string => typeof q === 'string')
    : [];
  const query = typeof action.query === 'string' ? action.query : queries[0];
  if (
    (action.type === 'open_page' || action.type === 'find_in_page') &&
    typeof action.url === 'string'
  )
    return { kind: 'read', url: action.url };
  if (action.type === 'search' || (!action.type && query))
    return query?.trim() ? { kind: 'search', query } : null;
  return null;
}

async function finalResponse(
  res: Response,
  onProgress?: (p: ResearchProgress) => void,
): Promise<ResponsesBody> {
  if (!res.body) throw new CeoAiError('CEO_AI_INVALID', 'empty stream');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let last: ResponsesBody | null = null;
  const told = new Set<string>();
  const take = (block: string): void => {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('');
    if (!data || data === '[DONE]') return;
    let event: {
      type?: string;
      response?: ResponsesBody;
      error?: unknown;
      item?: { id?: unknown; type?: string; action?: WebSearchAction };
    };
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (
      onProgress &&
      (event.type === 'response.output_item.added' || event.type === 'response.output_item.done') &&
      event.item?.type === 'web_search_call'
    ) {
      const progress = progressOf(event.item.action);
      const id = typeof event.item.id === 'string' ? event.item.id : '';
      // Mỗi lần gọi công cụ chỉ nói một lần, dù hành động đến ở sự kiện "thêm" hay "xong".
      if (progress && (!id || !told.has(id))) {
        if (id) told.add(id);
        try {
          onProgress(progress);
        } catch {
          // Việc báo tiến độ không được làm hỏng lượt tìm.
        }
      }
    }
    if (event.type === 'response.completed' || event.type === 'response.incomplete')
      last = event.response ?? null;
    else if (event.type === 'response.failed' || event.type === 'error')
      throw new CeoAiError('CEO_AI_UNAVAILABLE', 'provider error');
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
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: options.model,
            reasoning: { effort: o.effort ?? 'low' },
            tools: [
              {
                type: 'web_search',
                ...(options.searchContextSize
                  ? { search_context_size: options.searchContextSize }
                  : {}),
              },
            ],
            ...(options.maxToolCalls ? { max_tool_calls: options.maxToolCalls } : {}),
            include: ['web_search_call.action.sources'],
            input: o.input,
            stream: true,
          }),
        });
        if (!res.ok)
          throw (
            (await accountRefusal(res)) ??
            new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`)
          );
        const body = (res.headers.get('content-type') ?? '').includes('text/event-stream')
          ? await finalResponse(res, o.onProgress)
          : ((await res.json()) as ResponsesBody);
        if (body.error) throw new CeoAiError('CEO_AI_UNAVAILABLE', 'provider error');
        const urls = new Set<string>();
        const texts: string[] = [];
        for (const out of body.output ?? []) {
          if (out.type === 'web_search_call') {
            if (typeof out.action?.url === 'string') urls.add(out.action.url);
            for (const s of out.action?.sources ?? [])
              if (typeof s.url === 'string') urls.add(s.url);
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
        const usage = {
          input: body.usage?.input_tokens ?? 0,
          output: body.usage?.output_tokens ?? 0,
        };
        const model = body.model || options.model;
        logAiUsage('aixing-responses', model, usage, startedAt);
        return { text, observedUrls: [...urls], model, usage };
      } catch (error) {
        if (error instanceof CeoAiError) throw error;
        const aborted = (error as Error)?.name === 'AbortError';
        throw new CeoAiError(
          aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE',
          aborted ? '' : 'network',
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

const NANOGPT_MAX_COMPLETION_TOKENS = 6144;

const NANOGPT_ONLINE_RESEARCH_SYSTEM = [
  'You are a precise Vietnamese & English business/financial web research analyst. Follow the requested output format in the user prompt exactly.',
  'Use the live web search results provided to cite exact published figures with their unit, period, and real public URLs (official statistics nso.gov.vn/gso.gov.vn, sbv.gov.vn, company annual/financial reports, CafeF/Vietstock/24hmoney filings, official company websites). Never invent a URL or a number that is not supported by the search results.',
  'Strict figure & item hygiene: (1) Every growth/change rate `%` figure MUST include `"span"` (`"yoy"`, `"ytd"`, `"year"`, or `"point"`). (2) Every percentage share `%` figure (market share, segment/region/channel share) MUST include `"of"` naming the denominator with its period (e.g. `"tổng doanh thu thuần năm 2025"`) plus `"period"`. (3) Every `"status": "inferred"` item MUST carry a non-empty `"basis"` array. (4) In synthesis: for `G5` put 5 to 10 numbered rules each on its own `\\n` line (`1. ...\\n2. ...`); for `G7` populate `"figures"` with 3 to 6 exact `{ "label", "value", "unit", "period" }` objects copied verbatim from FINDINGS; for `F4` write `"direction"` in pure Vietnamese (`"<Nhãn tiếng Việt>: <tên ngắn>"`, never English prefixes like `defend:` or `region:`).',
  'When the user prompt asks for JSON, output ONE valid JSON object only and nothing else (no markdown fences, no commentary before or after).',
].join(' ');

function toNanoGptOnlineModel(model: string): string {
  return /:online$/i.test(model) ? model : `${model}:online`;
}

function isSynthesisPrompt(input: string, effort?: string): boolean {
  return (
    effort === 'medium' ||
    /Use the findings below|Không (?:cần )?tìm thêm|Do not search/i.test(input)
  );
}

function progressQueryOf(input: string): string {
  const sec = /SECTION:\s*([^\n]+)/i.exec(input)?.[1]?.trim();
  if (sec) return sec.slice(0, 140);
  const first = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  return (first || 'Tra cứu thông tin công khai').slice(0, 140);
}

function extractSearchFocus(input: string): { queryLine: string; progressLabel: string } {
  const year = /Today is (\d{4})/.exec(input)?.[1] ?? String(new Date().getFullYear());
  const companyName =
    /Company name on the site:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ||
    /Company name:\s*([^\n]+)/i.exec(input)?.[1]?.trim() ||
    /The company being studied is "([^"]+)"/i.exec(input)?.[1]?.trim() ||
    '';
  const host =
    /Company website:\s*(?:https?:\/\/)?([^/\s\n]+)/i.exec(input)?.[1]?.trim() ||
    /Website:\s*(?:https?:\/\/)?([^/\s\n]+)/i.exec(input)?.[1]?.trim() ||
    /for (?:the company )?([a-z0-9.-]+\.[a-z]{2,})/i.exec(input)?.[1]?.trim() ||
    '';
  const industry = /Vietnamese industry "([^"]+)"/i.exec(input)?.[1]?.trim() || '';
  const elemIdx = input.indexOf('\nElements:\n');
  const elemLines =
    elemIdx >= 0
      ? input
          .slice(elemIdx + 11)
          .split(/\r?\n/)
          .filter((l) => /^-\s*[A-G]\d+\b/.test(l.trim()))
          .map((l) => {
            const m = /^-\s*([A-G]\d+)\s*\(([^)]+)\)|^-\s*([A-G]\d+)\s*([^:–—\n]{2,60})/.exec(
              l.trim(),
            );
            const id = m?.[1] || m?.[3] || '';
            const title = (m?.[2] || m?.[4] || '').trim();
            return title ? `${id} ${title}` : id;
          })
          .filter(Boolean)
          .slice(0, 6)
      : [];
  const topic = elemLines.join(', ');
  const subject = [companyName, host, industry].filter(Boolean).join(' · ');
  if (subject && topic) {
    return {
      queryLine: `Tìm số liệu công khai mới nhất ${year} về ${subject}: ${topic}.`,
      progressLabel: `${subject} — ${topic}`.slice(0, 140),
    };
  }
  if (topic) {
    return {
      queryLine: `Tìm số liệu thống kê chính thức Việt Nam ${year} (nso.gov.vn, gso.gov.vn, sbv.gov.vn, Bộ Tài chính, Bộ Công Thương): ${topic}.`,
      progressLabel: `Việt Nam ${year}: ${topic}`.slice(0, 140),
    };
  }
  const fallback = progressQueryOf(input);
  return { queryLine: fallback, progressLabel: fallback };
}

function buildOnlineMessages(input: string): {
  messages: NanoChatMessage[];
  progressLabel: string;
} {
  const { queryLine, progressLabel } = extractSearchFocus(input);
  // Put the bulky English rules/schema prefix in the system prompt so NanoGPT's `:online` search query
  // generator reads the focused Vietnamese keywords + company/element list at the very top of the user turn.
  const secIdx = input.indexOf('\nSECTION:');
  if (secIdx > 0) {
    const rulesHead = input.slice(0, secIdx).trim();
    const taskBody = input.slice(secIdx + 1).trim();
    return {
      progressLabel,
      messages: [
        { role: 'system', content: `${NANOGPT_ONLINE_RESEARCH_SYSTEM}\n\n${rulesHead}` },
        { role: 'user', content: `${queryLine}\n\n${taskBody}` },
      ],
    };
  }
  return {
    progressLabel,
    messages: [
      { role: 'system', content: NANOGPT_ONLINE_RESEARCH_SYSTEM },
      { role: 'user', content: `${queryLine}\n\n${input}` },
    ],
  };
}

const PRIVATE_OR_LOCAL_HOST =
  /^(?:localhost|\[.*\]|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|172\.(?:1[6-9]|2\d|3[01])\.)/i;

function collectPublicUrls(body: NanoChatCompletionBody, text: string): string[] {
  const out = new Set<string>();
  const add = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const clean = raw.trim().replace(/[.,;]+$/, '');
    if (!/^https?:\/\//i.test(clean)) return;
    try {
      const u = new URL(clean);
      if (PRIVATE_OR_LOCAL_HOST.test(u.hostname)) return;
      u.hash = '';
      out.add(u.href);
    } catch {
      /* ignore invalid URL */
    }
  };
  const extra = body as unknown as {
    citations?: unknown[];
    choices?: Array<{
      message?: { annotations?: Array<{ url?: unknown; url_citation?: { url?: unknown } }> };
    }>;
  };
  for (const c of extra.citations ?? []) add(c);
  for (const a of extra.choices?.[0]?.message?.annotations ?? []) {
    add(a.url);
    add(a.url_citation?.url);
  }
  for (const u of citedUrls(text)) add(u);
  return [...out];
}

const NANOGPT_RESEARCH_SYSTEM = [
  'You are a precise web research assistant. Follow the requested output format in the user prompt exactly.',
  'When web research is needed, use `web_search` in Vietnamese and English and open primary sources (company annual/financial reports, filings, GSO/stock-exchange pages, official company pages, CafeF/Vietstock/24hmoney filings) with `read_page` instead of relying only on snippets.',
  '`read_page` returns long documents in chunks (and PDFs include a `Key Sections Map` showing which `[page N]` holds the Balance Sheet, Income Statement, Cash Flows, Notes, and Segment Report): ALWAYS inspect that `Key Sections Map` and call `read_page` with `page=<N>` to read the Consolidated Balance Sheet (C6/E1), Consolidated Income Statement & Revenue Breakdown (C5/C6), Cash Flows, and Notes directly! Quote figures accurately with their unit and period, and cite only URLs returned by `web_search` or `read_page` (include `"page": N` or `#page=N` when citing a PDF page).',
  'Strict figure & item hygiene: (1) Every growth/change rate `%` figure MUST include `"span"` (`"yoy"`, `"ytd"`, `"year"`, or `"point"`). (2) Every percentage share `%` figure (market share, segment/region/channel share) MUST include `"of"` naming the denominator with its period (e.g. `"tổng doanh thu thuần năm 2025"`) plus `"period"`. (3) Every `"status": "inferred"` item MUST carry a non-empty `"basis"` array. (4) In synthesis: for `G5` put 5 to 10 numbered rules each on its own `\\n` line (`1. ...\\n2. ...`); for `G7` populate `"figures"` with 3 to 6 exact `{ "label", "value", "unit", "period" }` objects copied verbatim from FINDINGS; for `F4` write `"direction"` in pure Vietnamese (`"<Nhãn tiếng Việt>: <tên ngắn>"`, never English prefixes like `defend:` or `region:`).',
  'When the user prompt asks for JSON, your final message MUST be the single requested JSON object and nothing else (no markdown fences, no commentary before or after).',
].join(' ');

const NANOGPT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'web_search',
      description:
        'Search the public web (Vietnamese or English) and return result titles, URLs, and text excerpts.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query in Vietnamese or English.' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_page',
      description:
        'Read the full published text of a public web page (HTML) or financial report (PDF, marked [page N]). For long PDFs (such as 100+ page annual reports where financial statements sit around pages 80-120), pass `page` to jump directly to `[page N]`, or pass `from` to continue from a character offset.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Full http(s) URL to open.' },
          page: {
            type: 'integer',
            minimum: 1,
            description: 'Optional 1-based PDF page number to jump directly to `[page N]`.',
          },
          from: { type: 'integer', minimum: 0, description: 'Character offset (default 0).' },
          maxChars: {
            type: 'integer',
            minimum: 1000,
            maximum: 32000,
            description: 'Characters to read in this chunk (default 15000, max 32000).',
          },
        },
        required: ['url'],
      },
    },
  },
] as const;

interface NanoToolCall {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
}

interface NanoChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  tool_calls?: NanoToolCall[];
  tool_call_id?: string;
}

interface NanoChatCompletionBody {
  model?: string;
  choices?: Array<{
    finish_reason?: string;
    message?: {
      role?: string;
      content?: unknown;
      tool_calls?: NanoToolCall[];
    };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function objectEndIndex(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractCleanReply(raw: string): string {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    JSON.parse(unfenced);
    return unfenced;
  } catch {
    /* scan for last complete JSON object if any */
  }
  let best: string | undefined;
  for (let at = unfenced.indexOf('{'); at >= 0; ) {
    const end = objectEndIndex(unfenced, at);
    let next = unfenced.indexOf('{', at + 1);
    if (end >= 0) {
      const candidate = unfenced.slice(at, end + 1);
      try {
        JSON.parse(candidate);
        best = candidate;
        next = unfenced.indexOf('{', end + 1);
      } catch {
        /* keep scanning */
      }
    }
    at = next;
  }
  return best ?? trimmed;
}

const PDF_SECTION_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  [
    'Balance Sheet / Bảng CĐKT',
    /bảng cân đối kế toán|tình hình tài chính hợp nhất|consolidated balance sheet|consolidated statement of financial position/i,
  ],
  [
    'Income Statement / KQKD',
    /báo cáo kết quả hoạt động kinh doanh|kết quả hoạt động kinh doanh hợp nhất|consolidated income statement|consolidated statement of profit/i,
  ],
  [
    'Cash Flows / Lưu chuyển tiền tệ',
    /báo cáo lưu chuyển tiền tệ|consolidated cash flow|statement of cash flows/i,
  ],
  [
    'Notes / Thuyết minh BCTC',
    /thuyết minh báo cáo tài chính|bản thuyết minh báo cáo tài chính|notes to the consolidated financial statements|notes to the financial statements/i,
  ],
  [
    'Segments & Revenue / Bộ phận & Doanh thu',
    /báo cáo bộ phận|thông tin bộ phận|segment information|segment reporting|doanh thu bán hàng và cung cấp dịch vụ|revenue from sales of goods/i,
  ],
  [
    'Cash & Deposits / Tiền & Đầu tư tài chính',
    /tiền và các khoản tương đương tiền|đầu tư tài chính ngắn hạn|held-to-maturity investments|cash and cash equivalents/i,
  ],
  [
    'Receivables, Inventory & Debt / Phải thu, Tồn kho & Vay',
    /phải thu ngắn hạn của khách hàng|hàng tồn kho|vay và nợ thuê tài chính|short-term trade receivables|inventories/i,
  ],
  [
    'Shareholders & Staff / Cổ đông & Nhân sự',
    /cơ cấu cổ đông|cổ đông lớn|major shareholders|shareholding structure|số lượng nhân viên|nguồn nhân lực/i,
  ],
];

function buildPdfPageMap(pagesByNum: ReadonlyArray<{ page: number; text: string }>): string {
  if (pagesByNum.length <= 5) return '';
  const hits: string[] = [];
  for (const [label, pattern] of PDF_SECTION_PATTERNS) {
    const matchedPages: number[] = [];
    for (const p of pagesByNum) {
      // Skip table-of-contents lines full of dot leaders ("..... 92") so we point straight to the actual data pages
      const headChunk = p.text.slice(0, 2200);
      if (pattern.test(headChunk) && !/\.{5,}\s*\d{1,3}/.test(headChunk)) {
        matchedPages.push(p.page);
        if (matchedPages.length >= 3) break;
      }
    }
    if (matchedPages.length > 0) {
      hits.push(`${label}: ${matchedPages.map((n) => `[page ${n}]`).join(', ')}`);
    }
  }
  return hits.length > 0
    ? `Key Sections Map (call read_page with page=<N> to jump straight there): ${hits.join(' | ')}`
    : '';
}

/**
 * Agentic tool-calling research client for OpenAI-compatible models on NanoGPT (such as `deepseek/deepseek-v4.1-flash-1214`)
 * that do not use OpenAI's hosted `/responses` `web_search` endpoint. Uses NanoGPT `/api/web` for search and SSRF-guarded
 * HTML + PDF (`[page N]`) reading so every cited URL and page number is genuinely observed.
 */
export function createNanoGptResearchClient(options: ResponsesClientOptions): ResearchClient {
  const chatUrl = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  let webUrl = 'https://nano-gpt.com/api/web';
  try {
    webUrl = `${new URL(options.baseUrl).origin}/api/web`;
  } catch {
    /* keep default */
  }
  const maxRounds = Math.max(1, Math.min(4, options.maxToolCalls ?? 3));
  const searchDepth = options.searchContextSize === 'high' ? 'deep' : 'standard';
  const includeEffort = /:thinking$/i.test(options.model);
  const preferOnline = options.searchMode !== 'tools';

  return {
    async search(o) {
      const doFetch = options.fetchImpl ?? fetch;
      const startedAt = Date.now();
      const deadline = startedAt + o.timeoutMs;
      const totalUsage = { input: 0, output: 0 };
      let resolvedModel = options.model;
      const synthOnly = isSynthesisPrompt(o.input, o.effort);

      // Fast 1-shot path on NanoGPT: synthesis runs directly on the base model; web research runs on
      // `<model>:online` so NanoGPT executes search server-side in 1 fetch (~4–9s, 1 subrequest on Workers)
      // instead of 10+ sequential tool rounds. Explicit `max_completion_tokens` prevents NanoGPT's default
      // 393k-token pre-flight balance reservation ($0.47/call -> $0.008/call).
      if (preferOnline) {
        const useOnline = !synthOnly;
        const prepared = useOnline
          ? buildOnlineMessages(o.input)
          : {
              progressLabel: '',
              messages: [
                { role: 'system' as const, content: NANOGPT_ONLINE_RESEARCH_SYSTEM },
                { role: 'user' as const, content: o.input },
              ],
            };
        if (useOnline) {
          try {
            o.onProgress?.({ kind: 'search', query: prepared.progressLabel });
          } catch {
            /* ignore progress error */
          }
        }
        const left = deadline - Date.now();
        if (left < 1_500) {
          throw new CeoAiError('CEO_AI_TIMEOUT', '');
        }
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), left);
        let onlineUnsupported = false;
        try {
          const targetModel = useOnline ? toNanoGptOnlineModel(options.model) : options.model;
          const res = await doFetch(chatUrl, {
            method: 'POST',
            signal: ctl.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${options.apiKey}`,
            },
            body: JSON.stringify({
              model: targetModel,
              max_completion_tokens: NANOGPT_MAX_COMPLETION_TOKENS,
              messages: prepared.messages,
              ...(includeEffort ? { reasoning_effort: o.effort ?? 'low' } : {}),
            }),
          });
          if (!res.ok) {
            if (useOnline && res.status === 400) {
              onlineUnsupported = true;
            } else {
              throw (
                (await accountRefusal(res)) ??
                new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`)
              );
            }
          } else {
            const body = (await res.json()) as NanoChatCompletionBody;
            totalUsage.input += body.usage?.prompt_tokens ?? 0;
            totalUsage.output += body.usage?.completion_tokens ?? 0;
            if (body.model) resolvedModel = body.model;
            const rawText =
              typeof body.choices?.[0]?.message?.content === 'string'
                ? body.choices[0].message.content.trim()
                : '';
            if (!rawText) {
              throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
            }
            const text = extractCleanReply(rawText);
            const observed = useOnline ? collectPublicUrls(body, rawText) : [];
            logAiUsage(
              useOnline ? 'nanogpt-online' : 'nanogpt-synth',
              resolvedModel,
              totalUsage,
              startedAt,
            );
            return {
              text,
              observedUrls: observed,
              model: resolvedModel,
              usage: totalUsage,
            };
          }
        } catch (error) {
          if (error instanceof CeoAiError) throw error;
          const aborted = (error as Error)?.name === 'AbortError';
          throw new CeoAiError(
            aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE',
            aborted ? '' : 'network',
          );
        } finally {
          clearTimeout(timer);
        }
        if (!onlineUnsupported) {
          throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
        }
      }

      const pdfReader = fetchPages(doFetch);
      const docCache = new Map<
        string,
        { url: string; kind: string; text: string; pageMap?: string } | { error: string }
      >();
      const observedUrls = new Set<string>();

      async function runWebSearch(query: string): Promise<string> {
        const clean = query.trim().slice(0, 400);
        if (!clean) return JSON.stringify({ error: 'query is required' });
        try {
          o.onProgress?.({ kind: 'search', query: clean });
        } catch {
          /* progress callback must never break search */
        }
        const left = Math.min(20_000, deadline - Date.now());
        if (left < 1_000)
          return JSON.stringify({
            error: 'deadline reached; write final answer from existing findings',
          });
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), left);
        try {
          const res = await doFetch(webUrl, {
            method: 'POST',
            signal: ctl.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${options.apiKey}`,
            },
            body: JSON.stringify({
              query: clean,
              depth: searchDepth,
              outputType: 'searchResults',
            }),
          });
          if (!res.ok) {
            return JSON.stringify({ error: `web search HTTP ${res.status}` });
          }
          const body = (await res.json()) as {
            data?: Array<{ title?: unknown; url?: unknown; content?: unknown; snippet?: unknown }>;
          };
          const items = (body.data ?? []).slice(0, 8).map((row) => {
            const url = typeof row.url === 'string' ? row.url.trim() : '';
            if (/^https?:\/\//i.test(url)) {
              observedUrls.add(url);
            }
            let rawSnippet = '';
            if (typeof row.content === 'string') {
              rawSnippet = row.content;
            } else if (typeof row.snippet === 'string') {
              rawSnippet = row.snippet;
            }
            return {
              title: typeof row.title === 'string' ? row.title.slice(0, 200) : '',
              url,
              snippet: rawSnippet.slice(0, 1200),
            };
          });
          return JSON.stringify({ results: items });
        } catch {
          return JSON.stringify({ error: 'web search timed out or failed' });
        } finally {
          clearTimeout(timer);
        }
      }

      async function loadDoc(
        rawUrl: string,
      ): Promise<
        { url: string; kind: string; text: string; pageMap?: string } | { error: string }
      > {
        const cached = docCache.get(rawUrl);
        if (cached) return cached;
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(rawUrl);
        } catch {
          return { error: 'invalid url' };
        }
        if (!/^https?:$/.test(parsedUrl.protocol) || (await findBlockedUrlHost(parsedUrl.href))) {
          return { error: 'blocked url' };
        }
        try {
          o.onProgress?.({ kind: 'read', url: parsedUrl.href });
        } catch {
          /* ignore */
        }
        const buildPdfDoc = async (
          pdf: Exclude<Awaited<ReturnType<typeof pdfReader>>, null>,
        ): Promise<
          { url: string; kind: string; text: string; pageMap?: string } | { error: string }
        > => {
          if (pdf.kind === 'scan') return { error: 'PDF is a scanned image without text layer' };
          const pageTexts: string[] = [];
          const pagesByNum: Array<{ page: number; text: string }> = [];
          const capPages = Math.min(pdf.pages, 300);
          for (let i = 1; i <= capPages; i += 1) {
            const t = (await pdf.read(i)).trim();
            if (t) {
              pageTexts.push(`[page ${i}]\n${t}`);
              pagesByNum.push({ page: i, text: t });
            }
          }
          observedUrls.add(parsedUrl.href);
          const pageMap = buildPdfPageMap(pagesByNum);
          const doc = {
            url: parsedUrl.href,
            kind: `PDF (${pdf.pages} pages)`,
            text: pageTexts.join('\n\n'),
            ...(pageMap ? { pageMap } : {}),
          };
          docCache.set(rawUrl, doc);
          return doc;
        };
        const looksPdf = /\.pdf$/i.test(parsedUrl.pathname);
        if (looksPdf) {
          const pdf = await pdfReader(parsedUrl.href);
          if (!pdf) return { error: 'PDF unreachable' };
          return buildPdfDoc(pdf);
        }
        const pageDeadline = Math.min(deadline, Date.now() + 22_000);
        const got = await fetchPage(parsedUrl.href, {
          fetchImpl: doFetch,
          blockedHost: (u) => findBlockedUrlHost(u),
          deadline: pageDeadline,
        });
        if (got.ok) {
          observedUrls.add(parsedUrl.href);
          observedUrls.add(got.url);
          const parsed = parseHtmlPage(got.url, got.html);
          const text = [parsed.head, parsed.body].filter(Boolean).join('\n\n');
          const doc = text.trim()
            ? { url: got.url, kind: 'HTML', text }
            : { error: 'HTML page has no static text' };
          docCache.set(rawUrl, doc);
          return doc;
        }
        if (got.reason === 'blocked') {
          return { error: 'blocked url' };
        }
        const pdfFallback = await pdfReader(parsedUrl.href);
        if (pdfFallback) {
          return buildPdfDoc(pdfFallback);
        }
        return { error: 'page unreachable' };
      }

      async function runReadPage(args: {
        url?: unknown;
        page?: unknown;
        from?: unknown;
        maxChars?: unknown;
      }): Promise<string> {
        const url = typeof args.url === 'string' ? args.url.trim() : '';
        if (!url) return 'read_page failed: url is required';
        const cleanUrl = url.split('#')[0];
        const size = Math.min(32_000, Math.max(1_000, Math.floor(Number(args.maxChars) || 20_000)));
        const doc = await loadDoc(cleanUrl);
        if ('error' in doc) return `read_page failed: ${doc.error}`;
        const total = doc.text.length;
        let start = Math.max(0, Math.floor(Number(args.from) || 0));
        const jumpPage = Math.floor(Number(args.page) || 0);
        if (jumpPage >= 1) {
          const markerIdx = doc.text.indexOf(`[page ${jumpPage}]\n`);
          if (markerIdx >= 0) {
            start = markerIdx;
          }
        }
        if (start >= total) {
          return `read_page failed: from=${start} is past end of document (${total} chars)`;
        }
        const end = Math.min(total, start + size);
        const tail =
          end < total
            ? `\n\n[More: ${total - end} chars remaining. Call read_page with from=${end} (or page=<N>) to continue.]`
            : '\n\n[End of document.]';
        const mapLine = doc.pageMap ? `\n${doc.pageMap}` : '';
        return `URL: ${doc.url}\nType: ${doc.kind}${mapLine}\nCharacters ${start}-${end} of ${total}\n\n${doc.text.slice(start, end)}${tail}`;
      }

      const messages: NanoChatMessage[] = [
        { role: 'system', content: NANOGPT_RESEARCH_SYSTEM },
        { role: 'user', content: o.input },
      ];

      try {
        for (let round = 0; round <= maxRounds; round += 1) {
          const left = deadline - Date.now();
          if (left < 1_500) {
            throw new CeoAiError('CEO_AI_TIMEOUT', '');
          }
          const finalTurnReserveMs = Math.max(
            2_500,
            Math.min(28_000, Math.floor(o.timeoutMs * 0.3)),
          );
          const allowTools = round < maxRounds && left >= finalTurnReserveMs;
          const forceFirstTool =
            allowTools &&
            round === 0 &&
            o.effort !== 'medium' &&
            !/Use the findings below|Không (?:cần )?tìm thêm|Do not search/i.test(o.input);
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), left);
          let body: NanoChatCompletionBody;
          try {
            const res = await doFetch(chatUrl, {
              method: 'POST',
              signal: ctl.signal,
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${options.apiKey}`,
              },
              body: JSON.stringify({
                model: options.model,
                max_completion_tokens: NANOGPT_MAX_COMPLETION_TOKENS,
                messages: allowTools
                  ? messages
                  : [
                      ...messages,
                      {
                        role: 'user',
                        content:
                          'Now write the final response immediately using only the evidence gathered so far, strictly following the requested output format.',
                      },
                    ],
                ...(allowTools
                  ? { tools: NANOGPT_TOOLS, tool_choice: forceFirstTool ? 'required' : 'auto' }
                  : {}),
                ...(includeEffort ? { reasoning_effort: o.effort ?? 'low' } : {}),
              }),
            });
            if (!res.ok) {
              throw (
                (await accountRefusal(res)) ??
                new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`)
              );
            }
            body = (await res.json()) as NanoChatCompletionBody;
          } finally {
            clearTimeout(timer);
          }

          totalUsage.input += body.usage?.prompt_tokens ?? 0;
          totalUsage.output += body.usage?.completion_tokens ?? 0;
          if (body.model) resolvedModel = body.model;

          const msg = body.choices?.[0]?.message;
          const toolCalls = allowTools ? (msg?.tool_calls ?? []).slice(0, 4) : [];
          if (toolCalls.length > 0) {
            messages.push({
              role: 'assistant',
              content: typeof msg?.content === 'string' ? msg.content : null,
              tool_calls: toolCalls,
            });
            const toolResults = await Promise.all(
              toolCalls.map(async (tc, idx) => {
                const callId = tc.id || `call_${round}_${idx}`;
                const fnName = tc.function?.name ?? '';
                let parsedArgs: Record<string, unknown> = {};
                try {
                  parsedArgs = JSON.parse(tc.function?.arguments || '{}') as Record<
                    string,
                    unknown
                  >;
                } catch {
                  parsedArgs = {};
                }
                let out: string;
                if (fnName === 'web_search') {
                  out = await runWebSearch(String(parsedArgs.query ?? ''));
                } else if (fnName === 'read_page') {
                  out = await runReadPage(parsedArgs);
                } else {
                  out = JSON.stringify({ error: `unknown tool ${fnName}` });
                }
                return {
                  role: 'tool' as const,
                  tool_call_id: callId,
                  content: out,
                };
              }),
            );
            messages.push(...toolResults);
            continue;
          }

          const rawText = typeof msg?.content === 'string' ? msg.content.trim() : '';
          if (!rawText) {
            throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
          }
          const text = extractCleanReply(rawText);
          logAiUsage('nanogpt-research', resolvedModel, totalUsage, startedAt);
          return {
            text,
            observedUrls: [...observedUrls],
            model: resolvedModel,
            usage: totalUsage,
          };
        }
        throw new CeoAiError('CEO_AI_INVALID', 'max tool rounds exceeded');
      } catch (error) {
        if (error instanceof CeoAiError) throw error;
        const aborted = (error as Error)?.name === 'AbortError';
        throw new CeoAiError(
          aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE',
          aborted ? '' : 'network',
        );
      }
    },
  };
}

/**
 * Plain OpenAI-compatible chat completions client for non-search synthesis calls (e.g., DeepSeek V4.1 Flash).
 * Never appends `:online` and never triggers paid search add-ons; sends explicit `max_completion_tokens` on NanoGPT.
 */
export function createDirectChatSynthesisClient(options: {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}): ResearchClient {
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const isNanoGpt = /nano-gpt\.com/i.test(options.baseUrl);
  return {
    async search(o) {
      const doFetch = options.fetchImpl ?? fetch;
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(5_000, o.timeoutMs));
      try {
        const res = await doFetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: options.model,
            messages: [
              { role: 'system', content: NANOGPT_ONLINE_RESEARCH_SYSTEM },
              { role: 'user', content: o.input },
            ],
            temperature: 0.1,
            ...(isNanoGpt ? { max_completion_tokens: NANOGPT_MAX_COMPLETION_TOKENS } : {}),
          }),
        });
        if (!res.ok) {
          throw (
            (await accountRefusal(res)) ??
            new CeoAiError('CEO_AI_UNAVAILABLE', `http ${res.status}`)
          );
        }
        const body = (await res.json()) as NanoChatCompletionBody;
        const rawText =
          typeof body.choices?.[0]?.message?.content === 'string'
            ? body.choices[0].message.content.trim()
            : '';
        if (!rawText) throw new CeoAiError('CEO_AI_INVALID', 'empty reply');
        const text = extractCleanReply(rawText);
        const usage = {
          input: body.usage?.prompt_tokens ?? 0,
          output: body.usage?.completion_tokens ?? 0,
        };
        const resolvedModel = body.model || options.model;
        logAiUsage('ceo-synthesis-chat', resolvedModel, usage, startedAt);
        return { text, observedUrls: [], model: resolvedModel, usage };
      } catch (error) {
        if (error instanceof CeoAiError) throw error;
        const aborted = (error as Error)?.name === 'AbortError';
        throw new CeoAiError(
          aborted ? 'CEO_AI_TIMEOUT' : 'CEO_AI_UNAVAILABLE',
          aborted ? '' : 'network',
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/**
 * Splits web-browsing research from non-search synthesis:
 * - Web browsing (`!isSynthesisPrompt`) goes to `web` (e.g. AIXING Responses API with `web_search`).
 * - Pure synthesis (`isSynthesisPrompt`) goes to `synthesis` (e.g. DeepSeek), falling back to `web` on failure.
 */
export function createSplitResearchClient(options: {
  web: ResearchClient;
  synthesis: ResearchClient;
}): ResearchClient {
  return {
    async search(o) {
      if (!isSynthesisPrompt(o.input, o.effort)) return options.web.search(o);
      try {
        return await options.synthesis.search(o);
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'warn',
            msg: 'research synthesis primary failed, falling back to web client',
            code: error instanceof CeoAiError ? error.code : undefined,
          }),
        );
        return options.web.search(o);
      }
    },
  };
}

/**
 * Resolves the research client from env:
 * - Web browsing: `CEO_OS_RESEARCH_*` > `AIXING_*` > `CEO_OS_*`.
 * - When web browsing uses a different provider from `CEO_OS_*` (e.g. AIXING for web + DeepSeek for core),
 *   web searches run on AIXING (`CEO_OS_RESEARCH_MODEL || 'gpt-6.2-astra'`) while pure synthesis runs on DeepSeek
 *   with automatic fallback to the web client.
 */
export function createResearchClientFromEnv(
  env: Record<string, string | undefined>,
): ResearchClient | undefined {
  if (env.CEO_OS_ADVISOR === 'demo') return undefined;
  const mode = (env.CEO_OS_RESEARCH_MODE ?? '').trim().toLowerCase();
  if (mode === 'free') {
    const baseUrl = env.CEO_OS_BASE_URL || env.AIXING_BASE_URL;
    const apiKey = env.CEO_OS_API_KEY || env.AIXING_API_KEY;
    if (!baseUrl || !apiKey) return undefined;
    return createFreeWebResearchClient({
      baseUrl,
      apiKey,
      model: env.CEO_OS_MODEL || 'deepseek/deepseek-v4.1-flash-1214',
    });
  }
  const hasExplicitResearch = Boolean(env.CEO_OS_RESEARCH_BASE_URL && env.CEO_OS_RESEARCH_API_KEY);
  const hasAixing = Boolean(env.AIXING_BASE_URL && env.AIXING_API_KEY);
  const hasCeoOs = Boolean(env.CEO_OS_BASE_URL && env.CEO_OS_API_KEY);

  let webBaseUrl = env.CEO_OS_BASE_URL;
  let webApiKey = env.CEO_OS_API_KEY;
  if (hasExplicitResearch) {
    webBaseUrl = env.CEO_OS_RESEARCH_BASE_URL;
    webApiKey = env.CEO_OS_RESEARCH_API_KEY;
  } else if (hasAixing) {
    webBaseUrl = env.AIXING_BASE_URL;
    webApiKey = env.AIXING_API_KEY;
  }
  if (!webBaseUrl || !webApiKey) return undefined;

  const isSplit =
    hasCeoOs &&
    (hasExplicitResearch || hasAixing) &&
    webBaseUrl.replace(/\/+$/, '') !== env.CEO_OS_BASE_URL!.replace(/\/+$/, '');

  const webModel =
    env.CEO_OS_RESEARCH_MODEL || (isSplit ? 'gpt-6.2-astra' : env.CEO_OS_MODEL || 'gpt-6.2-astra');

  const context = (env.CEO_OS_RESEARCH_CONTEXT ?? '').trim().toLowerCase();
  const calls = /^\d{1,2}$/.test((env.CEO_OS_RESEARCH_MAX_TOOL_CALLS ?? '').trim())
    ? Number(env.CEO_OS_RESEARCH_MAX_TOOL_CALLS)
    : 0;
  const useNanoGptTools =
    /nano-gpt\.com/i.test(webBaseUrl) && !/^(?:openai\/|gpt-|o[134]-|x-ai\/grok)/i.test(webModel);
  const factory = useNanoGptTools ? createNanoGptResearchClient : createResponsesClient;
  const webClient = factory({
    baseUrl: webBaseUrl,
    apiKey: webApiKey,
    model: webModel,
    ...(env.CEO_OS_RESEARCH_MODE === 'tools' ? { searchMode: 'tools' as const } : {}),
    ...(context === 'low' || context === 'medium' || context === 'high'
      ? { searchContextSize: context }
      : {}),
    ...(calls >= 1 ? { maxToolCalls: calls } : {}),
  });

  if (!isSplit) return webClient;

  const synthesisClient = createDirectChatSynthesisClient({
    baseUrl: env.CEO_OS_BASE_URL!,
    apiKey: env.CEO_OS_API_KEY!,
    model: env.CEO_OS_MODEL || 'deepseek/deepseek-v4.1-flash-1214',
  });
  return createSplitResearchClient({ web: webClient, synthesis: synthesisClient });
}
