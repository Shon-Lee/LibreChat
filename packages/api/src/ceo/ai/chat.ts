import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from './types';
import { isQuota, withPause } from './quota';
import { CeoAiError } from './types';

export const UNDERSTAND_AI_TIMEOUT_MS = 60_000;

type Facts = Record<aop.FactKey, aop.FactEntry>;

export const UNDERSTAND_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'updates', 'question'],
  properties: {
    intent: { type: 'string', enum: [...aop.AI_INTENTS] },
    updates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'value', 'quote'],
        properties: {
          key: {
            type: 'string',
            enum: [...aop.AI_FACT_KEYS, ...aop.AI_PROFILE_KEYS.filter((k) => k !== 'name')],
          },
          value: { type: ['number', 'string'] },
          quote: { type: 'string' },
        },
      },
    },
    question: { type: ['string', 'null'] },
  },
};

const SYSTEM = `You read one message typed by the owner of a small Vietnamese business into the chat of a planning app, and say what it means.
intent: "answer" (it answers the question the app just asked), "correction" (it fixes something already recorded: "thật ra...", "sửa lại..."), "story" (it tells more about the company), "question" (it asks why, where from, how it is computed, or what to do), "other".
updates: the facts the message states. key is one of:
- revenue (last year's revenue, in billions of dong), cash (cash on hand, billions), wc (receivables or stock, billions), fixedCost (fixed cost per MONTH, billions), grossMargin (percent, 0 to 100), staff (head count, integer), volume (last year's output in the unit of the current volume field);
- name, industry, products, channels, customers, location (a city or province in plain Vietnamese text, never a count: "2 cơ sở", "3 chi nhánh", "4 cửa hàng" or "2 xưởng" is the size of the business and goes into channels as that same text, for example channels "Bán tại 2 cơ sở"), sectorId (only when the message clearly says the trade; one of: ${aop.SECTOR_IDS.join(', ')}).
Money value is in BILLIONS of dong: "28 tỷ" is 28, "1,5 tỷ" is 1.5, "450 triệu" is 0.45, "tám chục người" staff is 80. Percent as a plain number: "40%" is 40.
Monthly sales: "mỗi tháng bán khoảng 300 triệu" is yearly revenue 3.6 (the monthly figure times 12); the quote must be the sentence with the monthly figure. Staff counts also come as role nouns: "15 giáo viên", "6 đầu bếp", "12 thợ", "8 kỹ sư", "3 tư vấn viên" are staff 15, 6, 12, 8, 3.
Each update needs "quote": the exact words from the message that state it (copied character for character). Only include what the message really says; never infer a number that is not written; if the app just asked about one field and the message is a bare number, that number answers that field.
For intent "question", updates is [] and "question" is the question made clear in one sentence. Otherwise question is null.
Reply with one JSON object only.`;

const label = (k: aop.FactKey): string => aop.SHORT_FACT_NAMES[k];

function currentState(profile: aop.IntakeCompanyProfile, facts: Facts): string {
  const f = (Object.keys(facts) as aop.FactKey[])
    .map(
      (k) =>
        `${k} (${facts[k].label}, unit ${facts[k].unit || 'text'}): ${facts[k].value ?? 'not known'}`,
    )
    .join('\n');
  return [
    `Company: ${profile.name}`,
    `industry: ${profile.industry}; products: ${profile.products}; channels: ${profile.channels}; customers: ${profile.customers}; location: ${profile.location}`,
    f,
  ].join('\n');
}

const fmtValue = (k: aop.AiUpdateKey, v: number | string): string => {
  if (typeof v === 'string') return v;
  if (k === 'staff') return `${v} người`;
  if (k === 'grossMargin') return `${String(v).replace('.', ',')}%`;
  return aop.fmtBillions(v);
};

/** One plain sentence that says what was recorded, from the validated updates only. */
export function replyFor(updates: aop.AiUpdate[]): string {
  if (!updates.length) return '';
  const parts = updates.map((u) => {
    const name = (aop.AI_FACT_KEYS as readonly string[]).includes(u.key)
      ? label(u.key as aop.FactKey)
      : (OWNER_LABEL[u.key] ?? u.key);
    return `${name} ${fmtValue(u.key, u.value)}`;
  });
  return `Đã ghi ${parts.join(', ')}.`;
}
const OWNER_LABEL: Record<string, string> = {
  industry: 'ngành',
  products: 'sản phẩm',
  channels: 'kênh bán',
  customers: 'nhóm khách',
  location: 'khu vực',
  sectorId: 'nhóm ngành',
};

const QUESTION_WORDS =
  /(\?|vì sao|tại sao|làm sao|thế nào|bao nhiêu|có nên|nên làm|là gì|từ đâu|ở đâu)/iu;

/** Rule-based reading, used when the model is unavailable: the same code the client runs locally. */
export function understandByRules(
  text: string,
  profile: aop.IntakeCompanyProfile,
  facts: Facts,
  lastKey?: aop.FactKey,
): aop.AiUnderstandResponse {
  const updates: aop.AiUpdate[] = [];
  let intent: aop.AiIntent = 'other';
  if (lastKey && lastKey !== 'name') {
    const v = aop.parseFactAnswer(lastKey, text, profile);
    if (v !== null) {
      updates.push({ key: lastKey, value: v, quote: text.trim().slice(0, 200) });
      intent = 'answer';
    }
  }
  if (!updates.length) {
    const fixed = aop.parseCorrection(text, { profile, facts });
    for (const k of Object.keys(facts) as aop.FactKey[]) {
      if (fixed.facts[k].value !== facts[k].value && fixed.facts[k].value !== null) {
        updates.push({
          key: k,
          value: fixed.facts[k].value as number | string,
          quote: text.trim().slice(0, 200),
        });
      }
    }
    for (const k of ['industry', 'products', 'channels', 'customers', 'location'] as const) {
      if (fixed.profile[k] !== profile[k] && fixed.profile[k]) {
        updates.push({ key: k, value: fixed.profile[k], quote: text.trim().slice(0, 200) });
      }
    }
    if (updates.length) intent = 'correction';
  }
  if (!updates.length && QUESTION_WORDS.test(text)) {
    return {
      intent: 'question',
      updates: [],
      question: text.trim().slice(0, 400),
      source: 'rules',
    };
  }
  return { intent, updates, reply: replyFor(updates), source: 'rules' };
}

/** A count of premises the model put under "location" is recorded as the channel text instead: it is a size, not a place. */
function premisesNotLocation(
  updates: aop.AiUpdate[],
  profile: aop.IntakeCompanyProfile,
): aop.AiUpdate[] {
  return updates.flatMap((u): aop.AiUpdate[] => {
    if (u.key !== 'location' || typeof u.value !== 'string' || !aop.isSiteCount(u.value))
      return [u];
    const sites = aop.readSiteCounts(u.value);
    const told = updates.find((o) => o.key === 'channels' && typeof o.value === 'string');
    if (!sites || told) return [];
    return [{ key: 'channels', value: aop.withSites(profile.channels, sites), quote: u.quote }];
  });
}

/** `code` is set when the AI service refused the account: the rules answer stands and `reply` carries the pause sentence once. */
export type UnderstandOutcome = aop.AiUnderstandResponse & { code?: 'CEO_AI_QUOTA' };

export async function understandMessage(
  ai: CeoAiClient | undefined,
  req: aop.AiUnderstandRequest,
  timeoutMs: number = UNDERSTAND_AI_TIMEOUT_MS,
  directory?: aop.PiiDirectory,
): Promise<UnderstandOutcome> {
  const rules = () =>
    understandByRules(req.text, req.profile, req.facts, req.lastQuestion?.factKey);
  if (!ai) return rules();
  try {
    const masker = aop.createPiiMasker(directory);
    const maskedProfile: aop.IntakeCompanyProfile = {
      ...req.profile,
      sourceInput: masker.mask(req.profile.sourceInput),
      ...(req.profile.story !== undefined ? { story: masker.mask(req.profile.story) } : {}),
      name: masker.mask(req.profile.name),
      industry: masker.mask(req.profile.industry),
      products: masker.mask(req.profile.products),
      channels: masker.mask(req.profile.channels),
      customers: masker.mask(req.profile.customers),
      location: masker.mask(req.profile.location),
    };
    const maskedFacts = Object.fromEntries(
      (Object.keys(req.facts) as aop.FactKey[]).map((k) => {
        const entry = req.facts[k];
        return [
          k,
          {
            ...entry,
            label: masker.mask(entry.label),
            value: typeof entry.value === 'string' ? masker.mask(entry.value) : entry.value,
          },
        ];
      }),
    ) as Facts;
    const maskedLastQuestion = req.lastQuestion
      ? { ...req.lastQuestion, text: masker.mask(req.lastQuestion.text) }
      : undefined;
    const cleaned = masker.mask(req.text);
    aop.logScrub('ceo_understand', masker);
    const run = await ai.json({
      system: SYSTEM,
      user: [
        'CURRENT RECORD:',
        currentState(maskedProfile, maskedFacts),
        maskedLastQuestion
          ? `\nThe app just asked${maskedLastQuestion.factKey ? ` about ${maskedLastQuestion.factKey}` : ''}: ${maskedLastQuestion.text}`
          : '',
        `\nOWNER MESSAGE:\n${cleaned}`,
      ].join('\n'),
      schema: UNDERSTAND_SCHEMA,
      maxTokens: 700,
      timeoutMs,
      effort: 'low',
    });
    const grounded = aop.groundUnderstanding(run.value, cleaned);
    const g = grounded && {
      ...grounded,
      updates: premisesNotLocation(grounded.updates, req.profile),
    };
    // A fallback model answered after the account was refused: whatever the rules say carries the pause.
    const paused = (r: UnderstandOutcome): UnderstandOutcome =>
      run.afterRefusal
        ? {
            ...r,
            reply: withPause(r.reply ?? '', false, aop.AI_QUOTA_NOTICE),
            code: aop.AI_QUOTA_CODE,
          }
        : r;
    if (!g) return paused(rules());
    const restoredUpdates: aop.AiUpdate[] = g.updates.map((u) => ({
      ...u,
      value: typeof u.value === 'string' ? masker.restore(u.value) : u.value,
      quote: masker.restore(u.quote),
    }));
    if (g.intent === 'question') {
      const restoredQuestion = g.question
        ? masker.restore(g.question)
        : req.text.trim().slice(0, 400);
      return {
        intent: 'question',
        updates: [],
        question: restoredQuestion,
        source: 'ai',
        model: run.model,
      };
    }
    if (!restoredUpdates.length && g.intent !== 'other') {
      // The model named a change but none of it survived the checks: the rules get the final word.
      const fallback = rules();
      if (fallback.updates.length) return paused(fallback);
    }
    // The fallback model understood nothing after the refusal: the pause is the honest answer, not a blank one.
    if (!restoredUpdates.length) return paused(rules());
    return {
      intent: g.intent,
      updates: restoredUpdates,
      reply: replyFor(restoredUpdates),
      source: 'ai',
      model: run.model,
    };
  } catch (error) {
    if (!(error instanceof CeoAiError)) throw error;
    if (isQuota(error)) {
      const byRules = rules();
      return { ...byRules, reply: withPause(byRules.reply ?? '', false, aop.AI_QUOTA_NOTICE), code: aop.AI_QUOTA_CODE };
    }
    return rules();
  }
}
