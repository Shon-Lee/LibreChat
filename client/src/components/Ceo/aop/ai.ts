import { aop, request } from 'librechat-data-provider';
import type { CompanyResult, CompanyT } from './companyBridge';
import { FACT_PLAIN_NAME, isGuessedFact } from './evidence';

/**
 * The client half of the AI contract (deploy/cloudflare/AI-CONTRACT.md). Every path is rules first,
 * AI second: the local reading shows at once and the model's reading, when it arrives, only adds
 * what it can quote. Any failure here returns null so the rules result simply stays.
 */

/** The server waits up to ~75 s for the model before falling back to rules; leave room for that. */
export const WEBSITE_READ_TIMEOUT_MS = 90_000;
export const UNDERSTAND_TIMEOUT_MS = 75_000;
export const ADVISE_TIMEOUT_MS = 75_000;

/** The model behind the website reader when it fell back to the rule-based reader. */
export const RULES_MODEL = 'rules';

export type AiEndpoint = 'understand' | 'advise';

export const aiUrl = (companyId: string, endpoint: AiEndpoint): string =>
  `/api/ceo/companies/${encodeURIComponent(companyId)}/aop/${endpoint}`;

/** True where the browser can reach the server; jsdom and old embeds have no fetch. */
export const canReachServer = (): boolean => typeof fetch === 'function';

/** A fetch that gives up after `timeoutMs`; the abort surfaces as a rejected promise. */
export async function fetchWithDeadline(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await request.authenticatedFetch(url, {
      ...init,
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export const SEED_UNAVAILABLE_CODE = 'ceo_seed_unavailable';
export const SEED_UNAVAILABLE_INTAKE_NOTICE =
  'Máy chủ chưa sẵn sàng để hỏi dịch vụ AI an toàn, nên tạm dùng gợi ý có sẵn. Anh/chị thử lại sau ít phút.';

export interface PostAiOptions {
  onSeedUnavailable?: () => void;
}

/** Posts JSON and returns the parsed body, or null on timeout, network error or a non-2xx reply. */
export async function postAi<T>(
  url: string,
  body: unknown,
  timeoutMs: number,
  options?: PostAiOptions,
): Promise<T | null> {
  if (!canReachServer()) {
    return null;
  }
  try {
    const res = await fetchWithDeadline(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      },
      timeoutMs,
    );
    if (!res.ok) {
      if (res.status === 503) {
        const errBody = (await res.json().catch(() => null)) as { code?: unknown } | null;
        if (errBody?.code === SEED_UNAVAILABLE_CODE) {
          options?.onSeedUnavailable?.();
        }
      }
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Response checks: the client never trusts a shape it did not check
// ---------------------------------------------------------------------------

const UPDATE_KEYS = new Set<string>([...aop.AI_FACT_KEYS, ...aop.AI_PROFILE_KEYS]);

export function readUnderstanding(raw: unknown): aop.AiUnderstandResponse | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const r = raw as Partial<aop.AiUnderstandResponse>;
  if (!Array.isArray(r.updates)) {
    return null;
  }
  const intent = (aop.AI_INTENTS as readonly string[]).includes(String(r.intent))
    ? (r.intent as aop.AiIntent)
    : 'other';
  const updates = r.updates.filter(
    (u): u is aop.AiUpdate =>
      u != null &&
      typeof u === 'object' &&
      UPDATE_KEYS.has(String(u.key)) &&
      typeof u.quote === 'string' &&
      u.quote.trim() !== '' &&
      (typeof u.value === 'number' ? Number.isFinite(u.value) : typeof u.value === 'string'),
  );
  return {
    intent,
    updates,
    source: r.source === 'ai' ? 'ai' : 'rules',
    ...(typeof r.question === 'string' ? { question: r.question } : {}),
    ...(typeof r.model === 'string' ? { model: r.model } : {}),
    ...pauseOf(r),
  };
}

/** `code` and `notice` of a reply the paused AI service cut short; nothing for any other reply. */
function pauseOf(r: { code?: unknown; notice?: unknown }): {
  code?: 'CEO_AI_QUOTA';
  notice?: string;
} {
  if (r.code !== aop.AI_QUOTA_CODE) {
    return {};
  }
  return {
    code: aop.AI_QUOTA_CODE,
    ...(typeof r.notice === 'string' && r.notice.trim() !== '' ? { notice: r.notice } : {}),
  };
}

export function readAdvice(raw: unknown): aop.AiAdviseResponse | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const r = raw as Partial<aop.AiAdviseResponse>;
  if (typeof r.answer !== 'string' || !r.answer.trim()) {
    return null;
  }
  return {
    answer: r.answer.trim(),
    source: r.source === 'ai' ? 'ai' : 'template',
    ...(typeof r.model === 'string' ? { model: r.model } : {}),
  };
}

export function readWebsiteMeta(raw: unknown): aop.AiWebsiteMeta | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const r = raw as Partial<aop.AiWebsiteMeta>;
  if (typeof r.model !== 'string' || !Array.isArray(r.evidence) || !Array.isArray(r.pagesRead)) {
    return null;
  }
  return {
    model: r.model,
    evidence: r.evidence.filter(
      (e): e is aop.AiEvidence =>
        e != null && typeof e.field === 'string' && typeof e.quote === 'string' && e.quote !== '',
    ),
    pagesRead: r.pagesRead.filter((p): p is string => typeof p === 'string'),
    ...(r.sectorId !== undefined ? { sectorId: r.sectorId } : {}),
    ...(Array.isArray(r.products)
      ? { products: r.products.filter((p) => typeof p === 'string') }
      : {}),
    ...(Array.isArray(r.scaleHints)
      ? {
          scaleHints: r.scaleHints.filter(
            (h): h is aop.AiScaleHint =>
              h != null && typeof h.value === 'number' && typeof h.kind === 'string',
          ),
        }
      : {}),
    ...(r.size && typeof r.size === 'object'
      ? {
          size: {
            ...(r.size.listed === true ? { listed: true } : {}),
            ...(r.size.group === true ? { group: true } : {}),
            ...(typeof r.size.quote === 'string' ? { quote: r.size.quote } : {}),
          },
        }
      : {}),
    ...(r.cached === true ? { cached: true } : {}),
    ...pauseOf(r),
  };
}

// ---------------------------------------------------------------------------
// Merging what the model understood from a typed line
// ---------------------------------------------------------------------------

export interface AiState {
  profile: aop.IntakeCompanyProfile;
  facts: Record<aop.FactKey, aop.FactEntry>;
  ownerProfileFields?: aop.OwnerProfileField[];
}

type ProfileText = 'name' | 'industry' | 'products' | 'channels' | 'customers' | 'location';

const PROFILE_TEXT: readonly ProfileText[] = [
  'name',
  'industry',
  'products',
  'channels',
  'customers',
  'location',
];
const NUMBER_FACTS: readonly aop.FactKey[] = [
  'revenue',
  'grossMargin',
  'fixedCost',
  'cash',
  'wc',
  'staff',
  'volume',
];

/** What one AI reading changed, kept so it can be taken back while nothing else touched it. */
export interface AiMerge {
  profile: aop.IntakeCompanyProfile;
  facts: Record<aop.FactKey, aop.FactEntry>;
  ownerProfileFields: aop.OwnerProfileField[];
  /** Short phrases: "45 người", "doanh thu năm trước 28 tỷ", "khách chính là tiệm bánh mì". */
  phrases: string[];
  before: {
    profile: Partial<aop.IntakeCompanyProfile>;
    facts: Partial<Record<aop.FactKey, aop.FactEntry>>;
  };
  after: {
    profile: Partial<aop.IntakeCompanyProfile>;
    facts: Partial<Record<aop.FactKey, aop.FactEntry>>;
  };
  ownerFieldsBefore: aop.OwnerProfileField[];
}

/** Money facts are kept in tỷ đồng: 28 → "28 tỷ", 0.45 → "450 triệu". */
export function moneyText(billions: number): string {
  if (Math.abs(billions) >= 1 || billions === 0) {
    return `${aop.fmtNumber(billions, Number.isInteger(billions) ? 0 : 1)} tỷ`;
  }
  return `${aop.fmtNumber(billions * 1000, 0)} triệu`;
}

function factPhrase(key: aop.FactKey, entry: aop.FactEntry, value: number): string {
  switch (key) {
    case 'staff':
      return `${aop.fmtNumber(value, 0)} người`;
    case 'grossMargin':
      return `${FACT_PLAIN_NAME.grossMargin} ${aop.fmtNumber(value, Number.isInteger(value) ? 0 : 1)}%`;
    case 'volume':
      return `${FACT_PLAIN_NAME.volume} ${aop.fmtNumber(value, 0)} ${entry.unit}`.trim();
    case 'wc':
      return `${entry.label.toLowerCase()} ${moneyText(value)}`;
    default:
      return `${FACT_PLAIN_NAME[key]} ${moneyText(value)}`;
  }
}

const PROFILE_PHRASE: Record<ProfileText, (v: string) => string> = {
  name: (v) => `tên công ty là ${v}`,
  industry: (v) => `ngành ${v}`,
  products: (v) => `sản phẩm ${v}`,
  channels: (v) => `bán qua ${v}`,
  customers: (v) => `khách chính là ${v}`,
  location: (v) => `địa bàn ${v}`,
};

const sameText = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase('vi') === b.trim().toLocaleLowerCase('vi');

const sameNumber = (a: number | string | null, b: number): boolean =>
  typeof a === 'number' && Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6);

/**
 * Applies the AI's quoted updates on top of the state the rules already produced. A field is only
 * touched when the AI reads something different (or the rules left an estimate there); when both
 * agree nothing changes and `phrases` is empty, so the chat says nothing extra.
 */
export function mergeAiUpdates(
  state: AiState,
  understood: Pick<aop.AiUnderstandResponse, 'intent' | 'updates'>,
): AiMerge {
  const profile: aop.IntakeCompanyProfile = { ...state.profile };
  const facts: Record<aop.FactKey, aop.FactEntry> = { ...state.facts };
  const ownerFieldsBefore = state.ownerProfileFields ?? [];
  const owner = new Set<aop.OwnerProfileField>(ownerFieldsBefore);
  const phrases: string[] = [];
  const before: AiMerge['before'] = { profile: {}, facts: {} };
  const after: AiMerge['after'] = { profile: {}, facts: {} };
  const source =
    understood.intent === 'correction' ? aop.CORRECTION_SOURCE : aop.AI_UNDERSTAND_SOURCE;
  const hasIndustry = understood.updates.some((u) => u.key === 'industry');

  const setProfile = (field: keyof aop.IntakeCompanyProfile, value: string) => {
    if (!(field in before.profile)) {
      (before.profile as Record<string, unknown>)[field] = state.profile[field];
    }
    (profile as unknown as Record<string, unknown>)[field] = value;
    (after.profile as Record<string, unknown>)[field] = value;
  };

  for (const upd of understood.updates) {
    const key = upd.key;
    if (key === 'sectorId') {
      const sector =
        typeof upd.value === 'string' ? aop.SECTORS[upd.value as aop.SectorId] : undefined;
      if (!sector || hasIndustry || aop.sectorForProfile(profile).id === sector.id) {
        continue;
      }
      setProfile('archetype', sector.archetype);
      setProfile('industry', sector.industry);
      setProfile('unitName', sector.unitName);
      setProfile('wcLabel', sector.wcLabel);
      owner.add('industry');
      phrases.push(PROFILE_PHRASE.industry(sector.industry.toLowerCase()));
      continue;
    }
    if ((PROFILE_TEXT as readonly string[]).includes(key)) {
      const field = key as ProfileText;
      const value = String(upd.value).trim();
      if (!value || sameText(String(profile[field] ?? ''), value)) {
        continue;
      }
      setProfile(field, value);
      owner.add(field);
      if (field === 'name') {
        before.facts.name = before.facts.name ?? state.facts.name;
        facts.name = { ...facts.name, value, source };
        after.facts.name = facts.name;
      }
      phrases.push(PROFILE_PHRASE[field](value));
      continue;
    }
    if (!(NUMBER_FACTS as readonly string[]).includes(key) || typeof upd.value !== 'number') {
      continue;
    }
    const fk = key as aop.FactKey;
    const prev = facts[fk];
    if (sameNumber(prev.value, upd.value) && !isGuessedFact(prev)) {
      continue;
    }
    before.facts[fk] = before.facts[fk] ?? state.facts[fk];
    facts[fk] = { ...prev, value: upd.value, source };
    after.facts[fk] = facts[fk];
    phrases.push(factPhrase(fk, prev, upd.value));
  }

  return {
    profile,
    facts,
    ownerProfileFields: Array.from(owner),
    phrases,
    before,
    after,
    ownerFieldsBefore,
  };
}

/** "Đã hiểu thêm: 45 người, doanh thu năm trước 28 tỷ và khách chính là tiệm bánh mì." */
export function aiUnderstoodLine(phrases: readonly string[]): string {
  if (phrases.length === 0) {
    return '';
  }
  return `Đã hiểu thêm: ${joinPhrases(phrases)}.`;
}

/** "a", "a và b", "a, b và c". */
function joinPhrases(phrases: readonly string[]): string {
  return phrases.length === 1
    ? phrases[0]
    : `${phrases.slice(0, -1).join(', ')} và ${phrases[phrases.length - 1]}`;
}

/**
 * Takes an AI reading back. A field the owner changed again since then keeps the newer value;
 * only fields still holding exactly what the AI wrote return to what they were before.
 */
export function undoAiMerge(state: AiState, merge: AiMerge): AiState & { restored: number } {
  const profile: aop.IntakeCompanyProfile = { ...state.profile };
  const facts: Record<aop.FactKey, aop.FactEntry> = { ...state.facts };
  let restored = 0;
  for (const [field, value] of Object.entries(merge.after.profile)) {
    const f = field as keyof aop.IntakeCompanyProfile;
    if (profile[f] === value) {
      (profile as unknown as Record<string, unknown>)[f] = merge.before.profile[f];
      restored += 1;
    }
  }
  for (const [key, entry] of Object.entries(merge.after.facts)) {
    const fk = key as aop.FactKey;
    const now = facts[fk];
    const prev = merge.before.facts[fk];
    if (prev && entry && now.value === entry.value && now.source === entry.source) {
      facts[fk] = prev;
      restored += 1;
    }
  }
  const added = new Set(
    merge.ownerProfileFields.filter((f) => !merge.ownerFieldsBefore.includes(f)),
  );
  const ownerProfileFields = (state.ownerProfileFields ?? []).filter((f) => !added.has(f));
  return { profile, facts, ownerProfileFields, restored };
}

/** Profile fields a typed line can move; the last three follow the industry. */
const TURN_PROFILE_FIELDS: ReadonlyArray<keyof aop.IntakeCompanyProfile> = [
  ...PROFILE_TEXT,
  'archetype',
  'unitName',
  'wcLabel',
];
const TURN_FACTS: readonly aop.FactKey[] = ['name', ...NUMBER_FACTS];

const sameProfileValue = (a: unknown, b: unknown): boolean =>
  typeof a === 'string' && typeof b === 'string' ? sameText(a, b) : a === b;

const sameFactValue = (a: aop.FactEntry | undefined, b: aop.FactEntry | undefined): boolean =>
  a?.value === b?.value ||
  (typeof a?.value === 'number' && typeof b?.value === 'number' && sameNumber(a.value, b.value));

const isOwnerField = (field: string): field is aop.OwnerProfileField =>
  (aop.OWNER_PROFILE_FIELDS as readonly string[]).includes(field);

/** What one typed line did once the model has read it: the state to keep and how to take it back. */
export interface TurnReading {
  state: Required<AiState>;
  /** Before = the state before the line, after = what the line now leaves; for the one undo. */
  merge: AiMerge;
  /** The line that replaces the rules' reply. */
  line: string;
}

/**
 * The rules' reading of a typed line is provisional: when the model reads the same line, every
 * field the rules changed that the model does not confirm with the same value goes back to what it
 * was before the line, and the model's quoted updates apply. A field changed again since the line
 * keeps the newer value. Returns null when the model and the rules agree, so nothing is said.
 */
export function reconcileRulesTurn(input: {
  pre: AiState;
  rules: AiState;
  latest: AiState;
  understood: Pick<aop.AiUnderstandResponse, 'intent' | 'updates'>;
}): TurnReading | null {
  const { pre, rules, latest, understood } = input;
  const target = mergeAiUpdates(pre, understood);
  const preOwner = pre.ownerProfileFields ?? [];
  const profile: aop.IntakeCompanyProfile = { ...latest.profile };
  const facts: Record<aop.FactKey, aop.FactEntry> = { ...latest.facts };
  const owner = new Set<aop.OwnerProfileField>(latest.ownerProfileFields ?? []);
  let changed = false;

  for (const field of TURN_PROFILE_FIELDS) {
    const ruled = rules.profile[field];
    const wanted = target.profile[field];
    if (latest.profile[field] !== ruled || sameProfileValue(wanted, ruled)) {
      continue;
    }
    (profile as unknown as Record<string, unknown>)[field] = wanted;
    changed = true;
    if (isOwnerField(field)) {
      if (target.ownerProfileFields.includes(field)) {
        owner.add(field);
      } else if (!preOwner.includes(field)) {
        owner.delete(field);
      }
    }
  }
  for (const key of TURN_FACTS) {
    const ruled = rules.facts[key];
    const now = latest.facts[key];
    const wanted = target.facts[key];
    if (
      !sameFactValue(now, ruled) ||
      now?.source !== ruled?.source ||
      sameFactValue(wanted, ruled)
    ) {
      continue;
    }
    // An estimate that moved with another field is derived, not something the line said.
    if (ruled && wanted && isGuessedFact(ruled) && isGuessedFact(wanted)) {
      continue;
    }
    facts[key] = wanted;
    changed = true;
  }
  if (!changed) {
    return null;
  }

  // What the line really changed, measured from before the line, in the order the model read it.
  const order = (key: string): number => {
    const i = understood.updates.findIndex((u) => u.key === key);
    return i < 0 ? understood.updates.length : i;
  };
  const before: AiMerge['before'] = { profile: {}, facts: {} };
  const after: AiMerge['after'] = { profile: {}, facts: {} };
  const ranked: Array<{ rank: number; text: string }> = [];
  for (const field of TURN_PROFILE_FIELDS) {
    if (profile[field] === pre.profile[field]) {
      continue;
    }
    (before.profile as Record<string, unknown>)[field] = pre.profile[field];
    (after.profile as Record<string, unknown>)[field] = profile[field];
    if ((PROFILE_TEXT as readonly string[]).includes(field)) {
      const kept = String(profile[field] ?? '').trim();
      const read = String(target.profile[field] ?? '').trim();
      // Name it the way the model wrote it when the two only differ in case.
      const text = read && sameText(read, kept) ? read : kept;
      if (text && !sameText(text, String(pre.profile[field] ?? ''))) {
        ranked.push({ rank: order(field), text: PROFILE_PHRASE[field as ProfileText](text) });
      }
    }
  }
  for (const key of TURN_FACTS) {
    if (
      sameFactValue(facts[key], pre.facts[key]) &&
      facts[key]?.source === pre.facts[key]?.source
    ) {
      continue;
    }
    before.facts[key] = pre.facts[key];
    after.facts[key] = facts[key];
    const value = facts[key]?.value;
    if (key !== 'name' && typeof value === 'number' && !sameFactValue(facts[key], pre.facts[key])) {
      ranked.push({ rank: order(key), text: factPhrase(key, pre.facts[key], value) });
    }
  }
  const phrases = ranked.sort((a, b) => a.rank - b.rank).map((p) => p.text);
  const ownerProfileFields = Array.from(owner);
  return {
    state: { profile, facts, ownerProfileFields },
    merge: {
      profile,
      facts,
      ownerProfileFields,
      phrases,
      before,
      after,
      ownerFieldsBefore: preOwner,
    },
    line: phrases.length
      ? `Đã hiểu: ${joinPhrases(phrases)}.`
      : 'Đọc kỹ lại thì câu này không đổi thông tin nào, nên giữ như trước.',
  };
}

// ---------------------------------------------------------------------------
// Advice: the engine's numbers exactly as the screen shows them
// ---------------------------------------------------------------------------

const RESULT_NUMBERS: ReadonlyArray<{ id: string; label: string; kind: 'money' | 'months' }> = [
  { id: 'pl.revenue', label: 'Doanh thu năm kế hoạch', kind: 'money' },
  { id: 'pl.gross', label: 'Lãi gộp năm kế hoạch', kind: 'money' },
  { id: 'pl.opex', label: 'Chi phí vận hành năm kế hoạch', kind: 'money' },
  { id: 'pl.net', label: 'Lãi ròng năm kế hoạch', kind: 'money' },
  { id: 'cash.netAnnual', label: 'Dòng tiền ròng cả năm', kind: 'money' },
  { id: 'cash.end', label: 'Tiền cuối năm', kind: 'money' },
  { id: 'cash.minRunwayMonths', label: 'Tiền đủ chi thấp nhất', kind: 'months' },
];

const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** A fact as the studio shows it: "28 tỷ", "40%", "130 người". */
export function factText(key: aop.FactKey, entry: aop.FactEntry): string | null {
  if (typeof entry.value !== 'number') {
    return null;
  }
  if (key === 'staff' || key === 'volume') {
    return `${aop.fmtNumber(entry.value, 0)} ${entry.unit}`.trim();
  }
  if (key === 'grossMargin') {
    return `${aop.fmtNumber(entry.value, Number.isInteger(entry.value) ? 0 : 1)}%`;
  }
  return `${moneyText(entry.value)}${entry.unit.endsWith('/tháng') ? '/tháng' : ''}`;
}

/** Splits an answer into sentence-sized trace lines the server can check numbers against. */
export function traceLines(text: string): string[] {
  return text
    .split(/(?<=[.;])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => clip(s, 400));
}

export function buildAdviseContext(
  company: CompanyT,
  result: CompanyResult,
  facts: Record<aop.FactKey, aop.FactEntry>,
  extraTrace: readonly string[] = [],
): aop.AiAdviseContext {
  const numbers: aop.AiAdviseNumber[] = [];
  for (const n of RESULT_NUMBERS) {
    if (!result.has(n.id)) {
      continue;
    }
    const v = result.get(n.id);
    numbers.push({
      label: n.label,
      text: n.kind === 'money' ? aop.fmtMoney(v) : aop.fmtMonths(v),
    });
  }
  const sources: string[] = [];
  for (const key of aop.QUESTION_ORDER) {
    const entry = facts[key];
    if (!entry || entry.value === null || entry.value === '') {
      continue;
    }
    const shown = key === 'name' ? String(entry.value) : factText(key, entry);
    if (shown) {
      numbers.push({ label: clip(entry.label, 120), text: clip(shown, 80) });
    }
    if (entry.source) {
      sources.push(clip(`${entry.label}: ${entry.source}`, 200));
    }
  }
  const trace = [...aop.explain(result), ...extraTrace.flatMap(traceLines)].slice(0, 40);
  return { numbers: numbers.slice(0, 60), trace, sources: sources.slice(0, 40) };
}

/** Short turn shown while the model thinks about a question the rules could not answer. */
export const THINKING_TEXT =
  'Đang suy nghĩ về câu hỏi này trên bộ số của công ty, thường mất nửa phút.';

// ---------------------------------------------------------------------------
// Website reading: progress while waiting, evidence after
// ---------------------------------------------------------------------------

export interface WebsiteRead {
  url: string;
  host: string;
  meta: aop.AiWebsiteMeta;
}

/**
 * The reading steps in the order the server works through them (home page, then up to two about or
 * product pages, then the model). The call is one request, so the step shown follows elapsed time.
 */
export function readingSteps(host: string): Array<{ at: number; text: string }> {
  return [
    { at: 0, text: `Đang đọc trang chủ ${host}` },
    { at: 6, text: `Đang tìm trang giới thiệu của ${host}` },
    { at: 14, text: 'Đang đọc trang sản phẩm' },
    {
      at: 24,
      text: 'Đang hiểu ngành, sản phẩm, khách hàng và kênh bán từ chữ trên các trang',
    },
    {
      at: 60,
      text: 'Trang đọc lâu hơn thường lệ. Chờ thêm chút; quá 90 giây sẽ dùng bộ đọc nhanh',
    },
  ];
}

export function readingStepIndex(elapsedSec: number): number {
  const steps = readingSteps('');
  let idx = 0;
  steps.forEach((s, i) => {
    if (elapsedSec >= s.at) {
      idx = i;
    }
  });
  return idx;
}

/** "trang chủ", "trang giới thiệu", "trang sản phẩm" or the page's own path. */
const pagePath = (url: string): string => {
  try {
    return new URL(url).pathname || '/';
  } catch {
    return url.replace(/^https?:\/\/[^/]+/i, '') || '/';
  }
};

const PAGE_KINDS: ReadonlyArray<{ name: string; test: RegExp }> = [
  { name: 'trang giới thiệu', test: /gioi-thieu|about|ve-chung-toi|introduction|cong-ty/ },
  {
    name: 'trang sản phẩm',
    test: /san-pham|product|collection|catalog|category|danh-muc|shop|cua-hang|menu|dich-vu|service/,
  },
  { name: 'trang liên hệ', test: /lien-he|contact/ },
  { name: 'trang tin tức', test: /tin-tuc|news|blog|bai-viet/ },
];

/** A page by its kind ("trang chủ", "trang sản phẩm"), or null when the path does not say. */
function pageKind(url: string): string | null {
  let lower = pagePath(url).toLowerCase();
  try {
    lower = decodeURIComponent(lower);
  } catch {
    /* keep the raw path */
  }
  if (lower === '/' || lower === '' || /^\/(index|home|trang-chu)(\.\w+)?\/?$/.test(lower)) {
    return 'trang chủ';
  }
  return PAGE_KINDS.find((k) => k.test.test(lower))?.name ?? null;
}

/** A page named by kind for the owner; a page of no known kind is "một trang khác", never its path. */
export function pageName(url: string): string {
  return pageKind(url) ?? 'một trang khác';
}

/** "trang chủ, trang giới thiệu, trang sản phẩm", with pages of no known kind counted at the end. */
export function pagesReadText(meta: aop.AiWebsiteMeta): string {
  const kinds = meta.pagesRead.map(pageKind);
  const named = Array.from(new Set(kinds.filter((k): k is string => k !== null)));
  const others = kinds.filter((k) => k === null).length;
  if (others === 1) {
    named.push('một trang khác');
  } else if (others > 1) {
    named.push(`${others} trang khác`);
  }
  return named.join(', ');
}

/** The raw paths read, for a tooltip only. */
export const pagesReadTitle = (meta: aop.AiWebsiteMeta): string =>
  meta.pagesRead.map(pagePath).join(', ');

/** True when the model answered (not the rule-based fallback reader). */
export const readByModel = (meta: aop.AiWebsiteMeta | null | undefined): boolean =>
  meta != null && meta.model !== RULES_MODEL;

/** Why the quick reader read the site: the paused AI service, or a model that did not answer in time. */
export const quickReadWhy = (meta: aop.AiWebsiteMeta | null | undefined): string =>
  meta?.code === aop.AI_QUOTA_CODE ? 'dịch vụ AI đang tạm dừng' : 'mô hình chưa trả lời kịp';

const SCALE_WORD: Record<aop.AiScaleHint['kind'], string> = {
  staff: 'người',
  branches: 'chi nhánh',
  factories: 'nhà máy',
  stores: 'cửa hàng',
  years: 'năm hoạt động',
};

/** "trang nêu hơn 130 người" for a floor ("130+"), "trang nêu 3 nhà máy" for an exact figure. */
export function scaleText(hint: aop.AiScaleHint): string {
  const n = aop.fmtNumber(hint.value, 0);
  return `trang nêu ${hint.floor ? 'hơn ' : ''}${n} ${SCALE_WORD[hint.kind]}`;
}

export const staffHint = (meta: aop.AiWebsiteMeta | null | undefined): aop.AiScaleHint | null =>
  meta?.scaleHints?.find((h) => h.kind === 'staff') ?? null;

/** The quotes the page gave for a field, distinct, at most two. */
export function quotesFor(meta: aop.AiWebsiteMeta, fields: readonly string[]): string[] {
  const quotes = meta.evidence.filter((e) => fields.includes(e.field)).map((e) => e.quote.trim());
  return Array.from(new Set(quotes)).slice(0, 2);
}

/** The evidence fields that back each line of "App đang hiểu". */
export const EVIDENCE_FIELDS = {
  industry: ['industry', 'sectorId', 'archetype'],
  products: ['products'],
  customers: ['customers'],
  channels: ['channels'],
  location: ['location'],
  staff: ['staff', 'branches', 'factories', 'stores', 'years'],
} as const;

/**
 * The first money question after a website read, framed by what was read: "Xưởng nhân bánh mì cỡ
 * hơn 130 người thường có doanh thu năm quanh 85 tỷ theo mức ngành ...". Null when revenue is
 * already given or there is nothing read to frame it with.
 */
export function revenueLead(
  profile: aop.IntakeCompanyProfile,
  facts: Record<aop.FactKey, aop.FactEntry>,
  meta: aop.AiWebsiteMeta,
): string | null {
  const revenue = facts.revenue;
  if (!isGuessedFact(revenue)) {
    return null;
  }
  const industry = profile.industry.trim();
  if (!industry) {
    return null;
  }
  const hint = staffHint(meta);
  const staff = facts.staff;
  let size = '';
  if (hint) {
    size = ` cỡ ${hint.floor ? 'hơn ' : ''}${aop.fmtNumber(hint.value, 0)} người`;
  } else if (typeof staff.value === 'number' && staff.value > 0 && !isGuessedFact(staff)) {
    size = ` cỡ ${aop.fmtNumber(staff.value, 0)} người`;
  }
  const subject = `${industry.charAt(0).toLocaleUpperCase('vi')}${industry.slice(1)}${size}`;
  const estimate =
    typeof revenue.value === 'number' && revenue.value > 0
      ? ` thường có doanh thu năm quanh ${moneyText(Number(revenue.value.toPrecision(2)))} theo mức ngành, đang dùng tạm`
      : '';
  return `${subject}${estimate}. Trang web không nêu số tiền nào, anh/chị cho biết doanh thu năm trước khoảng bao nhiêu?`;
}
