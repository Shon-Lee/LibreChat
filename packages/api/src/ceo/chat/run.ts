import { aop, foldVietnamese } from 'librechat-data-provider';
import type { ResearchClient } from '../research/client';
import type { CitedReader, TitleReader } from './pages';
import type { CeoAiClient } from '../ai/types';
import type { Digest, Hit } from './dossier';
import type { ChatInput } from './parse';
import type { Sources } from './check';
import type { Calc } from './calc';
import { implicationOf, shortCite, shortName, stripFiller } from './style';
import { closingPrompt, dossierPrompt, webPrompt } from './prompts';
import { canonUrl, ObservedUrls } from '../research/normalize';
import { digestOf, latestFigures, retrieve } from './dossier';
import { enforce, hasDate, ownerFactsIn } from './check';
import { isQuota, pauseLine } from '../ai/quota';
import { citedUrls } from '../research/verify';
import { CeoAiError } from '../ai/types';
import { compareFor } from './compare';
import { createSteps } from './steps';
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
  dossier: (Pick<aop.Dossier, 'items' | 'openQuestions'> & { companyName?: string }) | null;
  /** Đọc chữ trang đã trích để kiểm số; vắng thì số lấy từ web không kiểm được và câu trả lời nói rõ điều đó. */
  readPage?: CitedReader;
  /** Nhan đề `<title>` của trang đang đọc, để dòng "Đang đọc" có tên; vắng thì dùng đoạn cuối đường dẫn. */
  readTitle?: TitleReader;
  now?: () => Date;
  dossierTimeoutMs?: number;
  webTimeoutMs?: number;
}

export type ChatEmit = (event: aop.AiChatEvent) => void;

/** Câu hỏi cần thông tin mới: không hồ sơ nào theo kịp, đi thẳng ra web. */
const FRESH =
  /\b(hom nay|thang nay|tuan nay|moi nhat|hien nay|bay gio|gan day|moi day|vua (?:roi|qua)|tin tuc|dang lam gi|hien tai)\b/;
const OWN = /\b(cua toi|cua minh|cong ty toi|cong ty minh|ben toi|ben minh|nha toi|chung toi)\b/;
const MEASURE: ReadonlyArray<readonly [RegExp, aop.ElementId, string, string]> = [
  [
    /\b(tien mat|tien (?:co|dang co|trong tai khoan)|ton quy)\b/,
    'E1',
    'Tiền mặt công ty hiện có khoảng bao nhiêu (tỷ đồng)?',
    'tỷ đồng',
  ],
  [
    /\b(doanh thu|doanh so)\b/,
    'C6',
    'Doanh thu năm vừa rồi của công ty khoảng bao nhiêu (tỷ đồng)?',
    'tỷ đồng',
  ],
  [
    /\b(loi nhuan|lai|lo)\b/,
    'C6',
    'Lợi nhuận sau thuế năm vừa rồi của công ty khoảng bao nhiêu (tỷ đồng)?',
    'tỷ đồng',
  ],
  [
    /\b(nhan vien|nhan su|nguoi lam)\b/,
    'C3',
    'Công ty mình hiện có khoảng bao nhiêu người làm việc?',
    'người',
  ],
  [
    /\b(ton kho|hang ton)\b/,
    'C8',
    'Hàng tồn kho hiện tại của công ty khoảng bao nhiêu (tỷ đồng)?',
    'tỷ đồng',
  ],
];

const clip = (text: string, n: number): string =>
  text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text;

/** Số của chính công ty mà chủ hỏi nhưng hồ sơ chưa có (và chủ chưa nói): hỏi đúng số đó, không lấy số cả nước hay công ty khác thay. */
function ownGap(
  question: string,
  items: readonly aop.DossierItem[],
  facts: readonly string[],
  open: readonly aop.OpenQuestion[],
): aop.AiChatAsk | undefined {
  const q = fold(question);
  if (!OWN.test(q)) return undefined;
  const measure = MEASURE.find(([re]) => re.test(q));
  if (!measure) return undefined;
  const [, id, ask, unit] = measure;
  const have = items.some(
    (item) => item.elementId === id && item.status !== 'missing' && latestFigures(item).length > 0,
  );
  if (have || facts.some((f) => /\d/.test(f))) return undefined;
  const open1 = open.find((o) => o.elementId === id);
  return open1
    ? { question: open1.question, ...(open1.unit ? { unit: open1.unit } : {}) }
    : { question: ask, unit };
}

/** Bản trả lời dựng bằng code từ hồ sơ khi không có mô hình hay mọi câu của mô hình bị bỏ: nguyên văn tóm tắt có nguồn, kèm mã yếu tố. */
function templateAnswer(hits: readonly Hit[], calc: Calc): string {
  const lines = hits.slice(0, 3).map((h) => `- ${clip(h.item.summary, 420)} (${h.item.elementId})`);
  const computed = calc.computed.map((c) => `- ${c.label}: ${c.text}.`);
  if (!lines.length && !computed.length) return 'Hồ sơ nghiên cứu chưa có điều anh/chị hỏi.';
  return ['Theo hồ sơ nghiên cứu của công ty:', ...lines, ...computed].join('\n');
}

const askLine = (a: aop.AiChatAsk): string =>
  `Để trả lời chắc hơn, tôi cần một số từ anh/chị: ${a.question}`;

/** Mã yếu tố được nhắc trong câu trả lời, mỗi mã một lần. */
const idsIn = (text: string): string[] => [...new Set(text.match(/\b[A-G]\d{1,2}\b/g) ?? [])];

function dossierCitations(
  digest: Digest,
  answer: string,
  hits: readonly Hit[],
): aop.AiChatCitation[] {
  const cited = idsIn(answer);
  const ids = cited.length ? cited : hits.slice(0, 2).map((h) => h.item.elementId as string);
  return digest.citations.filter((c) => c.elementId && ids.includes(c.elementId));
}

function webCitations(answer: string, observed: ObservedUrls): aop.AiChatCitation[] {
  const out: aop.AiChatCitation[] = [];
  for (const url of citedUrls(answer)) {
    if (!observed.has(url)) continue;
    const line =
      answer.split(/\r?\n/).find((l) => l.includes(url.replace(/^https?:\/\//, '').slice(0, 30))) ??
      '';
    const date = /(\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\/\d{4}|\b20\d{2}-\d{2}(?:-\d{2})?)/.exec(
      line.replace(url, ''),
    )?.[1];
    out.push({
      kind: 'web',
      title: new URL(url).hostname.replace(/^www\./, ''),
      url,
      ...(date ? { publishedAt: date } : {}),
    });
  }
  return out;
}

/** Liên kết markdown `[chữ](địa chỉ)` thành địa chỉ trần; trích dẫn bọc ngoặc mà địa chỉ đã nêu ở chỗ khác thì bỏ. */
const plainLinks = (text: string): string =>
  text
    .replace(/\s*\(\[[^\]]*\]\((https?:\/\/[^)\s]+)\)\)/g, (all, url: string) =>
      text.split(url).length > 2 ? '' : all,
    )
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
  const step = (
    label: string,
    phase?: aop.AiChatStep['phase'],
    more: Partial<aop.AiChatStep> = {},
  ): void => emit({ type: 'step', label, ...(phase ? { phase } : {}), ...more });
  const items = deps.dossier?.items ?? [];
  const open = deps.dossier?.openQuestions ?? [];
  const history = input.history.slice(-aop.AI_CHAT_HISTORY_MAX);
  // Dữ kiện chủ đã nói: các câu giữ từ lượt trước, các câu trong lời chủ ở hội thoại gần đây, và câu hỏi này.
  const ownerFacts = ownerFactsIn(input.question);
  const facts = [
    ...new Set([
      ...input.facts,
      ...history.filter((t) => t.role === 'owner').flatMap((t) => ownerFactsIn(t.text)),
      ...ownerFacts,
    ]),
  ].slice(-aop.AI_CHAT_FACTS_MAX);

  step(
    deps.dossier
      ? 'Đang đối chiếu câu hỏi với hồ sơ nghiên cứu'
      : 'Chưa có hồ sơ nghiên cứu của công ty; tôi sẽ tìm trên web',
    'dossier',
  );
  const hits = retrieve(
    items,
    `${input.question} ${history
      .filter((t) => t.role === 'owner')
      .slice(-1)
      .map((t) => t.text)
      .join(' ')}`,
  );
  const digest = digestOf(hits);
  if (hits.length)
    step(
      `Hồ sơ có ${hits.length} yếu tố liên quan: ${hits.map((h) => h.item.elementId).join(', ')}`,
      'dossier',
    );
  const calc = calcFor(input.question, items, facts, open);
  // Đối thủ, giá, thị trường: số của họ đặt cạnh số của chính công ty; thiếu số của công ty thì hỏi.
  const compare = compareFor(input.question, items, open);
  if (compare) {
    calc.computed.push(...compare.computed);
    calc.texts.push(...compare.own);
    for (const a of compare.asks)
      if (!calc.asks.some((x) => x.question === a.question)) calc.asks.push(a);
  }
  if (calc.computed.length || calc.asks.length)
    step(
      calc.computed.length ? 'Đang tính bằng số có nguồn trong hồ sơ' : 'Còn thiếu một số để tính',
      'compute',
    );

  const done = (
    answer: string,
    source: 'ai' | 'template',
    route: aop.AiChatRoute,
    extra: {
      citations?: aop.AiChatCitation[];
      model?: string;
      checks?: string[];
      code?: 'CEO_AI_QUOTA';
    } = {},
  ): void => {
    emit({
      type: 'done',
      answer,
      source,
      route,
      ...(extra.model ? { model: extra.model } : {}),
      ...(extra.code || extra.checks?.includes(aop.AI_QUOTA_CODE)
        ? { code: aop.AI_QUOTA_CODE }
        : {}),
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
    done(
      `Tôi chưa có số này của công ty mình nên chưa trả lời được, và tôi không lấy số của cả nước hay của công ty khác thay vào. ${askLine(gap)}`,
      'template',
      'owner',
      { checks: ['own_scale'] },
    );
    return;
  }

  const maskOut = (s: string): string =>
    input.masker
      ? input.masker.mask(aop.capOutboundMaskText(s))
      : aop.stripPersonalInfo(aop.capOutboundMaskText(s)).cleaned;
  const ownQuestion = OWN.test(fold(input.question));
  const maskedCalcTexts = calc.texts.map(maskOut);
  const maskedDigestCompany = digest.company.map(maskOut);
  const maskedMarket = [...digest.market, ...(compare?.market ?? [])].map(maskOut);
  const maskedStale = digest.stale.map(maskOut);
  const maskedRivals = digest.rivals.map(maskOut);
  const sources = (extra: readonly string[] = []): Sources => ({
    grounded: [
      input.question,
      ...facts,
      ...history.filter((t) => t.role === 'owner').map((t) => t.text),
      ...maskedCalcTexts,
      ...maskedDigestCompany,
      ...extra.map(maskOut),
    ],
    market: maskedMarket,
    stale: maskedStale,
    rivals: maskedRivals,
    ownQuestion,
  });
  const rawCompanyShort = shortName(deps.dossier?.companyName);
  const company = rawCompanyShort ? maskOut(rawCompanyShort) : rawCompanyShort;
  const maskedCalc: Calc = {
    ...calc,
    ...(calc.debt ? { debt: maskOut(calc.debt) } : {}),
    ...(calc.maturity ? { maturity: maskOut(calc.maturity) } : {}),
    computed: calc.computed.map((c) => ({ label: maskOut(c.label), text: maskOut(c.text) })),
    asks: calc.asks.map((a) => ({
      ...a,
      question: maskOut(a.question),
      ...(a.unit ? { unit: maskOut(a.unit) } : {}),
    })),
    texts: maskedCalcTexts,
  };
  const base = {
    question: input.question,
    digest: maskOut(digest.text),
    calc: maskedCalc,
    facts,
    history,
    today: now.toISOString().slice(0, 10),
    company,
    ...(compare ? { compare: compare.lines.map(maskOut) } : {}),
  };
  const fresh = FRESH.test(fold(input.question));
  /** Dòng cuối "Với <công ty>, điều này nghĩa là ..., nên ...": mô hình quên thì xin đúng dòng đó một lần, và số trong dòng phải qua cùng kiểm. */
  const closing = async (
    text: string,
    src: Sources,
    codes: string[],
  ): Promise<string | undefined> => {
    if (!deps.ai) return undefined;
    try {
      const prompt = closingPrompt(base, text);
      const run = await deps.ai.text({
        system: prompt.system,
        user: prompt.user,
        maxTokens: 300,
        timeoutMs: deps.dossierTimeoutMs ?? DOSSIER_AI_MS,
        effort: 'low',
      });
      usage.input += run.usage?.input ?? 0;
      usage.output += run.usage?.output ?? 0;
      usage.calls += 1;
      const line = stripFiller(run.value.trim()).split(/\r?\n/).filter(Boolean).pop() ?? '';
      const checked = enforce(line, src);
      if (checked.text && implicationOf(checked.text)) return checked.text.replace(/^[-*•]\s*/, '');
    } catch (error) {
      if (!(error instanceof CeoAiError)) throw error;
      // Dịch vụ tạm dừng ở dòng cuối: câu trả lời đã có vẫn gửi, kèm mã để màn hình nói một lần.
      if (isQuota(error)) codes.push(aop.AI_QUOTA_CODE);
    }
    codes.push('no_implication');
    return undefined;
  };
  /**
   * Hoàn thiện câu trả lời của mô hình: tiền thì nợ vay ngắn hạn (và khoản đến hạn) đứng cạnh, câu hỏi chưa đủ số thì lời mời trả lời,
   * rồi dòng hệ quả với công ty luôn ở cuối; trích dẫn web rút thành (tên miền, ngày).
   */
  const finish = async (
    text: string,
    route: aop.AiChatRoute,
    model: string | undefined,
    checks: string[],
    citations: aop.AiChatCitation[],
    src: Sources = sources(),
    notes: string[] = [],
  ): Promise<void> => {
    const imp = implicationOf(text);
    const lines = [imp ? imp.body : text, ...notes];
    const have = fold(lines.join('\n'));
    if (calc.cash && calc.debt && !have.includes('vay ngan han')) {
      lines.push(`- Vay ngắn hạn đặt cạnh: ${calc.debt}.`);
      checks.push('debt_beside');
    }
    if (calc.cash && calc.maturity && !/(den han|dao han)/.test(have))
      lines.push(`- ${calc.maturity}.`);
    lines.push(...calc.asks.filter((a) => !text.includes(a.question)).map(askLine));
    const draft = lines.join('\n').trim();
    const tail = imp?.line ?? (await closing(draft, src, checks));
    done(shortCite([draft, ...(tail ? [tail] : [])].join('\n')), 'ai', route, {
      citations,
      checks,
      ...(model ? { model } : {}),
    });
  };
  /**
   * Dịch vụ AI từ chối vì tài khoản: dừng, không gọi lần nào nữa; trả câu dựng từ hồ sơ kèm một câu báo và mã `CEO_AI_QUOTA`
   * (`AI_QUOTA_NOTICE` lần đầu, `AI_QUOTA_ASK` khi lượt trước của quân sư đã báo).
   */
  const paused = (route: aop.AiChatRoute): void => {
    const text = templateAnswer(hits, calc);
    const line = pauseLine(history.filter((t) => t.role === 'adviser').slice(-1)[0]?.text);
    done(
      [text, ...calc.asks.map(askLine), line].join(String.fromCharCode(10)),
      'template',
      route,
      {
        citations: dossierCitations(digest, text, hits),
        checks: [aop.AI_QUOTA_CODE],
        code: aop.AI_QUOTA_CODE,
      },
    );
  };
  const fallback = (route: aop.AiChatRoute, checks: string[] = []): void => {
    const text = templateAnswer(hits, calc);
    const asks = calc.asks.map(askLine);
    done([text, ...asks].join('\n'), 'template', route, {
      citations: dossierCitations(digest, text, hits),
      checks,
    });
  };

  // Lượt 1: hồ sơ, không công cụ web. Bỏ qua khi câu hỏi cần tin mới, hay hồ sơ không có gì liên quan.
  let webQuery: string | null = fresh || !hits.length ? input.question : null;
  if (!webQuery && deps.ai) {
    const prompt = dossierPrompt(base);
    try {
      const run = await deps.ai.text({
        system: prompt.system,
        user: prompt.user,
        maxTokens: 800,
        timeoutMs: deps.dossierTimeoutMs ?? DOSSIER_AI_MS,
        effort: 'medium',
      });
      usage.input += run.usage?.input ?? 0;
      usage.output += run.usage?.output ?? 0;
      usage.calls += 1;
      const raw = run.value.trim();
      const head = /^\s*(TRẢ LỜI|CẦN WEB)\s*:?\s*(.*)$/imu.exec(raw.split(/\r?\n/)[0] ?? '');
      if (head?.[1].toUpperCase() === 'CẦN WEB') {
        webQuery = input.masker
          ? input.masker.mask(head[2] || input.question)
          : aop.stripPersonalInfo(head[2] || input.question).cleaned;
      } else {
        step('Đang kiểm số trong câu trả lời', 'check');
        const body = head ? raw.split(/\r?\n/).slice(1).join('\n').trim() || head[2] : raw;
        const checked = enforce(stripFiller(body), sources());
        if (!checked.text) return fallback('dossier', checked.codes);
        await finish(
          checked.text,
          'dossier',
          run.model,
          checked.codes,
          dossierCitations(digest, checked.text, hits),
        );
        return;
      }
    } catch (error) {
      if (!(error instanceof CeoAiError)) throw error;
      return isQuota(error) ? paused('dossier') : fallback('dossier');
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
  const steps = createSteps((s) => emit({ type: 'step', ...s }), deps.readTitle);
  try {
    const call = await deps.research.search({
      input: webPrompt(
        base,
        input.masker ? input.masker.mask(webQuery) : aop.stripPersonalInfo(webQuery).cleaned,
      ),
      timeoutMs: deps.webTimeoutMs ?? WEB_AI_MS,
      effort: 'low',
      onProgress: steps.push,
    });
    await steps.flush();
    usage.input += call.usage.input;
    usage.output += call.usage.output;
    usage.calls += 1;
    observed.add(call.observedUrls);
    const opened = withoutUnopened(plainLinks(call.text), observed);
    step('Đang kiểm số với trang đã trích', 'check');
    const urls = citedUrls(opened.text).filter((u) => observed.has(u));
    const pages = deps.readPage ? await readCited(deps.readPage, urls) : [];
    const trustWeb = pages.length === 0;
    const src: Sources = {
      ...sources(pages.map((p) => p.text)),
      ...(trustWeb ? { trustWeb: true } : {}),
    };
    const checked = enforce(stripFiller(opened.text), src);
    const codes = [...checked.codes, ...(opened.cut ? ['web_urls'] : [])];
    if (!checked.text) return fallback('web', codes);
    const text = checked.text;
    const notes: string[] = [];
    if (!hasDate(text)) {
      codes.push('latest');
      notes.push('Chưa thấy ngày của nguồn trên web, anh/chị đối chiếu kỳ của số trước khi dùng.');
    }
    if (trustWeb && citedUrls(text).length)
      notes.push('Tôi chưa mở lại được trang để kiểm từng số, anh/chị đối chiếu ở nguồn đã nêu.');
    // Đường dẫn đầy đủ chỉ nằm ở `citations`; trong chữ chỉ còn (tên miền, ngày).
    const citations = [
      ...webCitations(text, observed),
      ...dossierCitations(digest, text, hits).filter((c) =>
        idsIn(text).includes(c.elementId ?? ''),
      ),
    ];
    await finish(text, 'web', call.model, codes, citations, src, notes);
  } catch (error) {
    if (!(error instanceof CeoAiError)) throw error;
    await steps.flush();
    if (isQuota(error)) return paused('dossier');
    step('Chưa tìm được trên web lúc này; tôi trả lời từ hồ sơ', 'search');
    fallback('dossier', ['web_failed']);
  }
}
