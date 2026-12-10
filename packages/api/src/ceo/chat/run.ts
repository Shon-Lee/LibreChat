import { aop, foldVietnamese } from 'librechat-data-provider';
import type { ResearchClient } from '../research/client';
import type { CeoAiClient } from '../ai/types';
import type { Digest, Hit } from './dossier';
import type { CitedReader } from './pages';
import type { ChatInput } from './parse';
import type { Sources } from './check';
import type { Calc } from './calc';
import { canonUrl, ObservedUrls } from '../research/normalize';
import { digestOf, latestFigures, retrieve } from './dossier';
import { enforce, hasDate, ownerFactsIn } from './check';
import { describeProgress } from '../research/progress';
import { dossierPrompt, webPrompt } from './prompts';
import { citedUrls } from '../research/verify';
import { CeoAiError } from '../ai/types';
import { readCited } from './pages';
import { calcFor } from './calc';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

export const DOSSIER_AI_MS = 90_000;
export const WEB_AI_MS = 170_000;

export interface ChatDeps {
  /** Trả lời từ hồ sơ, không công cụ web. Vắng thì chỉ có câu trả lời dựng bằng code. */
  ai?: CeoAiClient;
  /** Cùng bộ tìm web của bộ nghiên cứu. Vắng thì không tìm web. */
  research?: ResearchClient;
  /** Hồ sơ mới nhất của công ty; null khi chưa có. */
  dossier: Pick<aop.Dossier, 'items' | 'openQuestions'> | null;
  /** Đọc chữ trang đã trích để kiểm số; vắng thì số lấy từ web không kiểm được và câu trả lời nói rõ điều đó. */
  readPage?: CitedReader;
  now?: () => Date;
  dossierTimeoutMs?: number;
  webTimeoutMs?: number;
}

export type ChatEmit = (event: aop.AiChatEvent) => void;

/** Câu hỏi cần thông tin mới: không hồ sơ nào theo kịp, đi thẳng ra web. */
const FRESH = /\b(hom nay|thang nay|tuan nay|moi nhat|hien nay|bay gio|gan day|moi day|vua (?:roi|qua)|tin tuc|dang lam gi|hien tai)\b/;
const OWN = /\b(cua toi|cua minh|cong ty toi|cong ty minh|ben toi|ben minh|nha toi|chung toi)\b/;
const MEASURE: ReadonlyArray<readonly [RegExp, aop.ElementId, string, string]> = [
  [/\b(tien mat|tien (?:co|dang co|trong tai khoan)|ton quy)\b/, 'E1', 'Tiền mặt công ty hiện có khoảng bao nhiêu (tỷ đồng)?', 'tỷ đồng'],
  [/\b(doanh thu|doanh so)\b/, 'C6', 'Doanh thu năm vừa rồi của công ty khoảng bao nhiêu (tỷ đồng)?', 'tỷ đồng'],
  [/\b(loi nhuan|lai|lo)\b/, 'C6', 'Lợi nhuận sau thuế năm vừa rồi của công ty khoảng bao nhiêu (tỷ đồng)?', 'tỷ đồng'],
  [/\b(nhan vien|nhan su|nguoi lam)\b/, 'C3', 'Công ty mình hiện có khoảng bao nhiêu người làm việc?', 'người'],
  [/\b(ton kho|hang ton)\b/, 'C8', 'Hàng tồn kho hiện tại của công ty khoảng bao nhiêu (tỷ đồng)?', 'tỷ đồng'],
];

const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** Số của chính công ty mà chủ hỏi nhưng hồ sơ chưa có (và chủ chưa nói): hỏi đúng số đó, không lấy số cả nước hay công ty khác thay. */
function ownGap(question: string, items: readonly aop.DossierItem[], facts: readonly string[], open: readonly aop.OpenQuestion[]): aop.AiChatAsk | undefined {
  const q = fold(question);
  if (!OWN.test(q)) return undefined;
  const measure = MEASURE.find(([re]) => re.test(q));
  if (!measure) return undefined;
  const [, id, ask, unit] = measure;
  const have = items.some((item) => item.elementId === id && item.status !== 'missing' && latestFigures(item).length > 0);
  if (have || facts.some((f) => /\d/.test(f))) return undefined;
  const open1 = open.find((o) => o.elementId === id);
  return open1 ? { question: open1.question, ...(open1.unit ? { unit: open1.unit } : {}) } : { question: ask, unit };
}

/** Bản trả lời dựng bằng code từ hồ sơ khi không có mô hình hay mọi câu của mô hình bị bỏ: nguyên văn tóm tắt có nguồn, kèm mã yếu tố. */
function templateAnswer(hits: readonly Hit[], calc: Calc): string {
  const lines = hits.slice(0, 3).map((h) => `- ${clip(h.item.summary, 420)} (${h.item.elementId})`);
  const computed = calc.computed.map((c) => `- ${c.label}: ${c.text}.`);
  if (!lines.length && !computed.length) return 'Hồ sơ nghiên cứu chưa có điều anh/chị hỏi.';
  return ['Theo hồ sơ nghiên cứu của công ty:', ...lines, ...computed].join('\n');
}

const askLine = (a: aop.AiChatAsk): string => `Để trả lời chắc hơn, tôi cần một số từ anh/chị: ${a.question}`;

/** Mã yếu tố được nhắc trong câu trả lời, mỗi mã một lần. */
const idsIn = (text: string): string[] => [...new Set(text.match(/\b[A-G]\d{1,2}\b/g) ?? [])];

function dossierCitations(digest: Digest, answer: string, hits: readonly Hit[]): aop.AiChatCitation[] {
  const cited = idsIn(answer);
  const ids = cited.length ? cited : hits.slice(0, 2).map((h) => h.item.elementId as string);
  return digest.citations.filter((c) => c.elementId && ids.includes(c.elementId));
}

function webCitations(answer: string, observed: ObservedUrls): aop.AiChatCitation[] {
  const out: aop.AiChatCitation[] = [];
  for (const url of citedUrls(answer)) {
    if (!observed.has(url)) continue;
    const line = answer.split(/\r?\n/).find((l) => l.includes(url.replace(/^https?:\/\//, '').slice(0, 30))) ?? '';
    const date = /(\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\/\d{4}|\b20\d{2}-\d{2}(?:-\d{2})?)/.exec(line.replace(url, ''))?.[1];
    out.push({ kind: 'web', title: new URL(url).hostname.replace(/^www\./, ''), url, ...(date ? { publishedAt: date } : {}) });
  }
  return out;
}

/** Liên kết markdown `[chữ](địa chỉ)` thành địa chỉ trần; trích dẫn bọc ngoặc mà địa chỉ đã nêu ở chỗ khác thì bỏ. */
const plainLinks = (text: string): string =>
  text
    .replace(/\s*\(\[[^\]]*\]\((https?:\/\/[^)\s]+)\)\)/g, (all, url: string) => (text.split(url).length > 2 ? '' : all))
    .replace(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g, '$1');

/** Bỏ câu nêu địa chỉ mà mô hình chưa hề mở (không có trong `observed`): nguồn không kiểm được thì không đứng trong câu trả lời. */
function withoutUnopened(answer: string, observed: ObservedUrls): { text: string; cut: number } {
  let cut = 0;
  const kept: string[] = [];
  for (const line of answer.split(/\r?\n/)) {
    const parts = line.split(/(?<=[.!?])\s+/).filter((s) => {
      const bad = citedUrls(s).some((u) => !observed.has(u));
      if (bad) cut += 1;
      return !bad;
    });
    if (parts.length) kept.push(parts.join(' '));
  }
  return { text: kept.join('\n'), cut };
}

interface Usage {
  input: number;
  output: number;
  calls: number;
}

/**
 * Một lượt chat: hồ sơ trước, web sau, số do code tính, mỗi bước phát một dòng tiến độ. Luôn kết thúc bằng đúng một sự kiện `done`
 * (hay `error` khi hỏng ngoài dự tính); mô hình hay web lỗi thì rơi về câu trả lời dựng bằng code từ hồ sơ.
 */
export async function adviseChat(deps: ChatDeps, input: ChatInput, emit: ChatEmit): Promise<void> {
  const now = (deps.now ?? (() => new Date()))();
  const usage: Usage = { input: 0, output: 0, calls: 0 };
  const step = (label: string, phase?: aop.AiChatStep['phase'], more: Partial<aop.AiChatStep> = {}): void => emit({ type: 'step', label, ...(phase ? { phase } : {}), ...more });
  const items = deps.dossier?.items ?? [];
  const open = deps.dossier?.openQuestions ?? [];
  const history = input.history.slice(-aop.AI_CHAT_HISTORY_MAX);
  // Dữ kiện chủ đã nói: các câu giữ từ lượt trước, các câu trong lời chủ ở hội thoại gần đây, và câu hỏi này.
  const ownerFacts = ownerFactsIn(input.question);
  const facts = [...new Set([...input.facts, ...history.filter((t) => t.role === 'owner').flatMap((t) => ownerFactsIn(t.text)), ...ownerFacts])].slice(-aop.AI_CHAT_FACTS_MAX);

  step(deps.dossier ? 'Đang đối chiếu câu hỏi với hồ sơ nghiên cứu' : 'Chưa có hồ sơ nghiên cứu của công ty; tôi sẽ tìm trên web', 'dossier');
  const hits = retrieve(items, `${input.question} ${history.filter((t) => t.role === 'owner').slice(-1).map((t) => t.text).join(' ')}`);
  const digest = digestOf(hits);
  if (hits.length) step(`Hồ sơ có ${hits.length} yếu tố liên quan: ${hits.map((h) => h.item.elementId).join(', ')}`, 'dossier');
  const calc = calcFor(input.question, items, facts, open);
  if (calc.computed.length || calc.asks.length) step(calc.computed.length ? 'Đang tính bằng số có nguồn trong hồ sơ' : 'Còn thiếu một số để tính', 'compute');

  const done = (answer: string, source: 'ai' | 'template', route: aop.AiChatRoute, extra: { citations?: aop.AiChatCitation[]; model?: string; checks?: string[] } = {}): void => {
    emit({
      type: 'done',
      answer,
      source,
      route,
      ...(extra.model ? { model: extra.model } : {}),
      citations: extra.citations ?? [],
      asks: calc.asks,
      computed: calc.computed,
      ownerFacts,
      checks: extra.checks ?? [],
      ...(usage.calls ? { usage } : {}),
    });
  };

  // Số của chính công ty mà hồ sơ chưa có và chủ chưa nói: hỏi, không lấy số khác thay (own_scale).
  const gap = ownGap(input.question, items, facts, open);
  if (gap && !calc.computed.length) {
    if (!calc.asks.some((a) => a.question === gap.question)) calc.asks.push(gap);
    done(`Tôi chưa có số này của công ty mình nên chưa trả lời được, và tôi không lấy số của cả nước hay của công ty khác thay vào. ${askLine(gap)}`, 'template', 'owner', { checks: ['own_scale'] });
    return;
  }

  const ownQuestion = OWN.test(fold(input.question));
  const sources = (extra: readonly string[] = []): Sources => ({
    grounded: [input.question, ...facts, ...history.filter((t) => t.role === 'owner').map((t) => t.text), ...calc.texts, ...digest.company, ...extra],
    market: digest.market,
    stale: digest.stale,
    rivals: digest.rivals,
    ownQuestion,
  });
  const base = { question: input.question, digest: digest.text, calc, facts, history, today: now.toISOString().slice(0, 10) };
  const fresh = FRESH.test(fold(input.question));
  const finish = (text: string, route: aop.AiChatRoute, model: string | undefined, checks: string[], citations: aop.AiChatCitation[]): void => {
    const asks = calc.asks.filter((a) => !text.includes(a.question));
    const answer = [text, ...asks.map(askLine)].join('\n').trim();
    done(answer, 'ai', route, { citations, checks, ...(model ? { model } : {}) });
  };
  const fallback = (route: aop.AiChatRoute, checks: string[] = []): void => {
    const text = templateAnswer(hits, calc);
    const asks = calc.asks.map(askLine);
    done([text, ...asks].join('\n'), 'template', route, { citations: dossierCitations(digest, text, hits), checks });
  };

  // Lượt 1: hồ sơ, không công cụ web. Bỏ qua khi câu hỏi cần tin mới, hay hồ sơ không có gì liên quan.
  let webQuery: string | null = fresh || !hits.length ? input.question : null;
  if (!webQuery && deps.ai) {
    const prompt = dossierPrompt(base);
    try {
      const run = await deps.ai.text({ system: prompt.system, user: prompt.user, maxTokens: 800, timeoutMs: deps.dossierTimeoutMs ?? DOSSIER_AI_MS, effort: 'medium' });
      usage.input += run.usage?.input ?? 0;
      usage.output += run.usage?.output ?? 0;
      usage.calls += 1;
      const raw = run.value.trim();
      const head = /^\s*(TRẢ LỜI|CẦN WEB)\s*:?\s*(.*)$/imu.exec(raw.split(/\r?\n/)[0] ?? '');
      if (head?.[1].toUpperCase() === 'CẦN WEB') {
        webQuery = aop.stripPersonalInfo(head[2] || input.question).cleaned;
      } else {
        step('Đang kiểm số trong câu trả lời', 'check');
        const body = head ? raw.split(/\r?\n/).slice(1).join('\n').trim() || head[2] : raw;
        const checked = enforce(body, sources());
        if (!checked.text) return fallback('dossier', checked.codes);
        finish(checked.text, 'dossier', run.model, checked.codes, dossierCitations(digest, checked.text, hits));
        return;
      }
    } catch (error) {
      if (!(error instanceof CeoAiError)) throw error;
      return fallback('dossier');
    }
  } else if (!webQuery) {
    return fallback('dossier');
  }

  // Lượt 2: web, qua cùng bộ tìm của bộ nghiên cứu; mỗi lần tìm hay mở trang là một dòng tiến độ.
  if (!deps.research) {
    step('Chưa bật tìm web nên tôi chỉ trả lời từ hồ sơ', 'search');
    return fallback('dossier');
  }
  const observed = new ObservedUrls(hits.flatMap((h) => (h.item.sources ?? []).map((s) => s.url)));
  try {
    const call = await deps.research.search({
      input: webPrompt(base, aop.stripPersonalInfo(webQuery).cleaned),
      timeoutMs: deps.webTimeoutMs ?? WEB_AI_MS,
      effort: 'low',
      onProgress: (p) => {
        const d = describeProgress(p);
        if (d) emit({ type: 'step', label: d.label, ...(d.phase === 'search' || d.phase === 'read' ? { phase: d.phase } : {}), ...(d.query ? { query: d.query } : {}), ...(d.source ? { source: d.source } : {}) });
      },
    });
    usage.input += call.usage.input;
    usage.output += call.usage.output;
    usage.calls += 1;
    observed.add(call.observedUrls);
    const opened = withoutUnopened(plainLinks(call.text), observed);
    step('Đang kiểm số với trang đã trích', 'check');
    const urls = citedUrls(opened.text).filter((u) => observed.has(u));
    const pages = deps.readPage ? await readCited(deps.readPage, urls) : [];
    for (const p of pages) step(describeProgress({ kind: 'read', url: p.url })?.label ?? 'Đang đọc trang', 'read');
    const trustWeb = pages.length === 0;
    const checked = enforce(opened.text, { ...sources(pages.map((p) => p.text)), ...(trustWeb ? { trustWeb: true } : {}) });
    const codes = [...checked.codes, ...(opened.cut ? ['web_urls'] : [])];
    if (!checked.text) return fallback('web', codes);
    let text = checked.text;
    if (!hasDate(text)) {
      codes.push('latest');
      text = `${text}\nChưa thấy ngày của nguồn trên web, anh/chị đối chiếu kỳ của số trước khi dùng.`;
    }
    if (trustWeb && citedUrls(text).length) text = `${text}\nTôi chưa mở lại được trang để kiểm từng số, anh/chị xem ở đường dẫn trên.`;
    finish(text, 'web', call.model, codes, [...webCitations(text, observed), ...dossierCitations(digest, text, hits).filter((c) => idsIn(text).includes(c.elementId ?? ''))]);
  } catch (error) {
    if (!(error instanceof CeoAiError)) throw error;
    step('Chưa tìm được trên web lúc này; tôi trả lời từ hồ sơ', 'search');
    fallback('dossier', ['web_failed']);
  }
}
