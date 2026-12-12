import { getDefaultStore } from 'jotai';
import { MemoryRouter } from 'react-router-dom';
import { aop, request } from 'librechat-data-provider';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CeoCompany } from 'librechat-data-provider';
import {
  THINKING_TEXT,
  WEBSITE_READ_TIMEOUT_MS,
  pageName,
  pagesReadText,
  pagesReadTitle,
  scaleText,
  revenueLead,
  undoAiMerge,
  mergeAiUpdates,
  fetchWithDeadline,
  aiUnderstoodLine,
  reconcileRulesTurn,
  readingStepIndex,
  buildAdviseContext,
} from '../aop/ai';
import { CHAT_FAILED_TEXT, CHAT_OFFLINE_TEXT, chatLiveAtom, chatMemoryAtom } from '../aop/chat';
import { ownerFieldsAfterLine } from '../aop/evidence';
import { CeoChatIntakeStudio } from '../intake';
import { AopGraphProvider } from '../aop';
import { CeoProvider } from '../context';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ logout: jest.fn() }),
}));

jest.mock('~/data-provider', () => ({
  useCeoThreadsQuery: () => ({ data: { items: [] } }),
  useCeoDocsQuery: () => ({ data: { items: [] } }),
}));

/**
 * The rules once took part of a correction for the trade. The reader no longer does that for the
 * lines used here, so a test that needs a misreading turns it on: the line containing `when` gets
 * `industry` as its trade, the way the rules used to read it.
 */
let mockMisread: { when: string; industry: string } | null = null;
jest.mock('librechat-data-provider', () => {
  const actual =
    jest.requireActual<typeof import('librechat-data-provider')>('librechat-data-provider');
  const parse = actual.aop.parseCorrection;
  const parseCorrection: typeof parse = (text, state, options) => {
    const out = parse(text, state, options);
    if (!mockMisread || !text.includes(mockMisread.when)) {
      return out;
    }
    const industry = mockMisread.industry;
    return {
      ...out,
      profile: { ...out.profile, industry },
      reply: `${out.reply} Ngành nghề thành ${industry}.`,
    };
  };
  return { ...actual, aop: { ...actual.aop, parseCorrection } };
});

const COMPOSER = 'Dán website, gửi file, hoặc kể về công ty anh/chị';
const STUDIO_INPUT = 'Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu';

const host: CeoCompany = {
  id: '65f000000000000000000077',
  name: 'Công ty thử',
  industry: 'manufacturing',
  region: 'TP.HCM',
  headcount: 20,
  revenueLastYear: 10_000_000_000,
  cashOnHand: 1_000_000_000,
  monthlyFixedCost: 200_000_000,
  description: '',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const TVP_META: aop.AiWebsiteMeta = {
  model: 'gpt-6.2-astra',
  evidence: [
    { field: 'industry', quote: 'chuyên sản xuất nhân bánh mì và pate' },
    { field: 'customers', quote: 'cung cấp cho hơn 2.000 tiệm bánh mì' },
    { field: 'location', quote: 'Nhà máy tại Bình Dương' },
  ],
  pagesRead: ['https://tvpfood.com/', 'https://tvpfood.com/gioi-thieu'],
  sectorId: 'food_processing',
  products: ['Pate', 'Chà bông'],
  scaleHints: [{ kind: 'staff', value: 130, floor: true, quote: 'đội ngũ 130+ nhân viên' }],
};

function tvpIngest(meta: aop.AiWebsiteMeta | null) {
  const facts = aop.makeEmptyFacts('Công nợ khách chưa thu', 'tấn');
  facts.name = { ...facts.name, value: 'TVP Food', source: 'Từ website công khai' };
  facts.staff = {
    ...facts.staff,
    value: 130,
    source: 'Từ website công khai, trang nêu 130+ (mức tối thiểu)',
  };
  return {
    ok: true,
    profile: {
      archetype: 'manufacturing_b2b',
      sourceInput: 'tvpfood.com',
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: 'TVP Food',
      industry: 'Xưởng nhân bánh mì',
      products: 'Pate, Chà bông',
      channels: 'Bán sỉ cho tiệm bánh mì',
      customers: 'Tiệm bánh mì',
      location: 'Bình Dương',
      unitName: 'tấn',
      wcLabel: 'Công nợ khách chưa thu',
    },
    facts,
    strippedCategories: [],
    ...(meta ? { ai: meta } : {}),
  };
}

type Route = (url: string, body: Record<string, unknown>) => unknown | Promise<unknown>;

/** Routes the provider's server calls; anything unrouted answers 404 like a server without AI. */
function mockServer(routes: Record<string, Route>) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  (global as unknown as { fetch: unknown }).fetch = jest.fn();
  jest.spyOn(request, 'authenticatedFetch').mockImplementation(async (url, init) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ url, body });
    const key = Object.keys(routes).find((k) => url.endsWith(k));
    if (!key || init?.method !== 'POST') {
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    }
    const payload = await routes[key](url, body);
    return {
      ok: true,
      status: 200,
      json: async () => payload,
      text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
    } as Response;
  });
  return calls;
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <CeoProvider
        company={host}
        mode="demo"
        askAdvisor={jest.fn()}
        attachFile={jest.fn()}
        theme="light"
        setTheme={jest.fn()}
        toggleTheme={jest.fn()}
      >
        <AopGraphProvider hostCompany={host}>
          <CeoChatIntakeStudio />
        </AopGraphProvider>
      </CeoProvider>
    </MemoryRouter>,
  );
}

function sendFrontDoor(text: string) {
  const composer = screen.getByLabelText(COMPOSER);
  fireEvent.change(composer, { target: { value: text } });
  fireEvent.keyDown(composer, { key: 'Enter' });
}

function typeInStudio(text: string) {
  const input = screen.getByLabelText(STUDIO_INPUT);
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.closest('form') as HTMLFormElement);
}

/** A server-sent event stream as the chat route writes it, keepalive line included. */
function sse(...events: aop.AiChatEvent[]): string {
  const blocks = events.map(
    (e) => `event: ${e.type}
data: ${JSON.stringify(e)}

`,
  );
  return `: keepalive

${blocks.join('')}`;
}

/** A finished chat answer with nothing beyond its text unless the test adds it. */
function chatDone(answer: string, extra: Partial<aop.AiChatDone> = {}): aop.AiChatEvent {
  return {
    type: 'done',
    answer,
    source: 'ai',
    route: 'dossier',
    citations: [],
    asks: [],
    computed: [],
    ownerFacts: [],
    checks: [],
    ...extra,
  };
}

/** A promise the test resolves by hand, to hold a model answer back until the rules have shown. */
function deferred<T>() {
  let resolve: (v: T) => void = () => undefined;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

afterEach(() => {
  mockMisread = null;
  jest.restoreAllMocks();
  jest.useRealTimers();
  delete (global as unknown as { fetch?: unknown }).fetch;
  window.localStorage.clear();
  getDefaultStore().set(chatMemoryAtom, {});
  getDefaultStore().set(chatLiveAtom, {});
});

describe('AI update merge (rules first, AI later, undo)', () => {
  const base = () => {
    const facts = aop.makeEmptyFacts();
    facts.staff = { ...facts.staff, value: 40, source: 'Anh/chị sửa' };
    facts.revenue = { ...facts.revenue, value: 20, source: aop.INDUSTRY_ESTIMATE_SOURCE };
    const profile = { ...tvpIngest(null).profile, customers: 'Đại lý' } as aop.IntakeCompanyProfile;
    return { profile, facts, ownerProfileFields: [] as aop.OwnerProfileField[] };
  };

  it('changes only what the model reads differently, and says it in one line', () => {
    const merged = mergeAiUpdates(base(), {
      intent: 'story',
      updates: [
        { key: 'staff', value: 45, quote: '45 người' },
        { key: 'revenue', value: 28, quote: '28 tỷ' },
        { key: 'customers', value: 'tiệm bánh mì', quote: 'tiệm bánh mì' },
      ],
    });
    expect(merged.facts.staff.value).toBe(45);
    expect(merged.facts.revenue).toMatchObject({ value: 28, source: aop.AI_UNDERSTAND_SOURCE });
    expect(merged.profile.customers).toBe('tiệm bánh mì');
    expect(merged.ownerProfileFields).toContain('customers');
    expect(aiUnderstoodLine(merged.phrases)).toBe(
      'Đã hiểu thêm: 45 người, doanh thu năm trước 28 tỷ và khách chính là tiệm bánh mì.',
    );
  });

  it('says nothing when the model agrees with the rules', () => {
    const merged = mergeAiUpdates(base(), {
      intent: 'answer',
      updates: [
        { key: 'staff', value: 40, quote: '40 người' },
        { key: 'customers', value: 'đại lý', quote: 'đại lý' },
      ],
    });
    expect(merged.phrases).toEqual([]);
    expect(aiUnderstoodLine(merged.phrases)).toBe('');
  });

  it('a correction is labelled as the owner fixing it; 450 triệu reads in triệu', () => {
    const merged = mergeAiUpdates(base(), {
      intent: 'correction',
      updates: [{ key: 'cash', value: 0.45, quote: '450 triệu' }],
    });
    expect(merged.facts.cash.source).toBe(aop.CORRECTION_SOURCE);
    expect(merged.phrases).toEqual(['tiền mặt đang có 450 triệu']);
  });

  it('undo restores what the model changed but keeps a field the owner changed since', () => {
    const start = base();
    const merged = mergeAiUpdates(start, {
      intent: 'story',
      updates: [
        { key: 'staff', value: 45, quote: '45 người' },
        { key: 'customers', value: 'tiệm bánh mì', quote: 'tiệm bánh mì' },
      ],
    });
    const later = {
      ...merged,
      facts: {
        ...merged.facts,
        staff: { ...merged.facts.staff, value: 50, source: 'Anh/chị nhập' },
      },
    };
    const back = undoAiMerge(later, merged);
    expect(back.profile.customers).toBe('Đại lý');
    expect(back.facts.staff.value).toBe(50);
    expect(back.ownerProfileFields).not.toContain('customers');
    expect(back.restored).toBe(1);
  });
});

describe('a typed line read by the rules, then by the model', () => {
  const SENTENCE =
    'Sửa lại: xưởng 45 người, năm rồi bán được tầm hai mươi tám tỷ, khách chính là các nhà máy ô tô';
  const MISREAD = 'Bán được tầm hai mươi tám tỷ, khách chính là các nhà máy ô tô';
  /** What the rules made of the line when they took its middle for the trade, owner fields included. */
  const misreadByRules = (pre: ReturnType<typeof before>) => {
    const out = aop.parseCorrection(SENTENCE, pre);
    const profile = { ...out.profile, industry: MISREAD };
    return {
      profile,
      facts: out.facts,
      ownerProfileFields: ownerFieldsAfterLine(pre.profile, profile, pre.ownerProfileFields),
    };
  };
  const before = () => {
    const facts = aop.makeEmptyFacts('Công nợ khách chưa thu', 'chi tiết');
    facts.name = { ...facts.name, value: 'Cơ khí Minh Hùng', source: 'Anh/chị kể' };
    facts.staff = { ...facts.staff, value: 30, source: 'Anh/chị kể' };
    facts.revenue = { ...facts.revenue, value: 9, source: aop.INDUSTRY_ESTIMATE_SOURCE };
    const profile = {
      ...tvpIngest(null).profile,
      name: 'Cơ khí Minh Hùng',
      industry: 'Cơ khí',
      products: 'Gia công chi tiết máy',
      customers: '',
      location: 'Hải Phòng',
    } as aop.IntakeCompanyProfile;
    return { profile, facts, ownerProfileFields: [] as aop.OwnerProfileField[] };
  };
  const READ: Pick<aop.AiUnderstandResponse, 'intent' | 'updates'> = {
    intent: 'correction',
    updates: [
      { key: 'staff', value: 45, quote: 'xưởng 45 người' },
      { key: 'revenue', value: 28, quote: 'hai mươi tám tỷ' },
      { key: 'customers', value: 'các nhà máy ô tô', quote: 'các nhà máy ô tô' },
    ],
  };

  it('puts back what only the rules read and names only what really changed', () => {
    const pre = before();
    const rules = misreadByRules(pre);
    expect(rules.ownerProfileFields).toEqual(['industry', 'customers']);
    const reading = reconcileRulesTurn({ pre, rules, latest: rules, understood: READ });
    expect(reading).not.toBeNull();
    const { state, line, merge } = reading as NonNullable<typeof reading>;
    expect(state.profile.industry).toBe('Cơ khí');
    expect(state.profile.customers?.toLowerCase()).toBe('các nhà máy ô tô');
    expect(state.facts.staff.value).toBe(45);
    expect(state.facts.revenue).toMatchObject({ value: 28, source: aop.CORRECTION_SOURCE });
    // The customers both read stay the owner's word; the trade goes back to the story's guess.
    expect(state.ownerProfileFields).toEqual(['customers']);
    expect(line).toBe(
      'Đã hiểu: 45 người, doanh thu năm trước 28 tỷ và khách chính là các nhà máy ô tô.',
    );

    // One undo goes back to before the line, not to what the rules left.
    const back = undoAiMerge(state, merge);
    expect(back.profile).toEqual(pre.profile);
    expect(back.facts.staff.value).toBe(30);
    expect(back.facts.revenue).toEqual(pre.facts.revenue);
    expect(back.ownerProfileFields).toEqual([]);
  });

  it('returns nothing when the model reads the line the way the rules did', () => {
    const pre = before();
    const rules = {
      ...aop.parseCorrection('Sửa lại: xưởng 45 người', pre),
      ownerProfileFields: [],
    };
    expect(rules.facts.staff.value).toBe(45);
    const reading = reconcileRulesTurn({
      pre,
      rules,
      latest: rules,
      understood: {
        intent: 'correction',
        updates: [{ key: 'staff', value: 45, quote: '45 người' }],
      },
    });
    expect(reading).toBeNull();
  });

  it('keeps a field the owner changed again after the line', () => {
    const pre = before();
    const rules = misreadByRules(pre);
    const latest = {
      ...rules,
      profile: { ...rules.profile, industry: 'Gia công cơ khí chính xác' },
    };
    // The model reads another figure, so the line still changes something.
    const understood = {
      ...READ,
      updates: READ.updates.map((u) =>
        u.key === 'revenue' ? { ...u, value: 30, quote: 'ba mươi tỷ' } : u,
      ),
    };
    const reading = reconcileRulesTurn({ pre, rules, latest, understood });
    expect(reading?.state.facts.revenue.value).toBe(30);
    expect(reading?.state.profile.industry).toBe('Gia công cơ khí chính xác');
  });

  it('marks every profile field a typed line changed as the owner word', () => {
    const pre = before();
    const after = { ...pre.profile, customers: 'Các nhà máy ô tô', location: 'Hải Phòng' };
    expect(ownerFieldsAfterLine(pre.profile, after, ['name'])).toEqual(['name', 'customers']);
  });
});

describe('advise context and website helpers', () => {
  it('sends the engine numbers formatted exactly as the screen shows them', () => {
    const company = aop.buildPreset('phu-an');
    const result = aop.evaluateCompany(company, { scenarioId: 'base' });
    const facts = aop.makeEmptyFacts();
    facts.revenue = { ...facts.revenue, value: 186.4, source: 'Anh/chị nhập' };
    const ctx = buildAdviseContext(company, result, facts, ['Lãi ròng âm vì chi phí cao.']);
    expect(ctx.numbers).toContainEqual({
      label: 'Lãi ròng năm kế hoạch',
      text: aop.fmtMoney(result.get('pl.net')),
    });
    expect(ctx.numbers).toContainEqual({ label: 'Doanh thu năm trước', text: '186,4 tỷ' });
    expect(ctx.sources).toContain('Doanh thu năm trước: Anh/chị nhập');
    expect(ctx.trace).toContain('Lãi ròng âm vì chi phí cao.');
    expect(aop.AiAdviseRequestSchema.safeParse({ question: 'Vì sao?', context: ctx }).success).toBe(
      true,
    );
  });

  it('a staff floor reads as a floor and pages read by their role', () => {
    expect(scaleText({ kind: 'staff', value: 130, floor: true, quote: '130+' })).toBe(
      'trang nêu hơn 130 người',
    );
    expect(pageName('https://tvpfood.com/')).toBe('trang chủ');
    expect(pageName('https://tvpfood.com/gioi-thieu')).toBe('trang giới thiệu');
    expect(pageName('https://tvpfood.com/san-pham/pate')).toBe('trang sản phẩm');
    expect(pageName('https://tvpfood.com/collections/')).toBe('trang sản phẩm');
    expect(pageName('https://tvpfood.com/xyz-123')).toBe('một trang khác');
    const read = {
      ...TVP_META,
      pagesRead: [
        'https://tvpfood.com/',
        'https://tvpfood.com/gioi-thieu',
        'https://tvpfood.com/collections/',
        'https://tvpfood.com/collections/pate',
        'https://tvpfood.com/xyz-123',
      ],
    };
    // Pages are named by kind; the raw path is never in the sentence, only in the tooltip.
    expect(pagesReadText(read)).toBe('trang chủ, trang giới thiệu, trang sản phẩm, một trang khác');
    expect(pagesReadText(read)).not.toContain('/');
    expect(pagesReadTitle(read)).toContain('/collections/');
    expect(readingStepIndex(0)).toBe(0);
    expect(readingStepIndex(15)).toBe(2);
  });

  it('frames the first money question by what was read, without a figure from the site', () => {
    const { profile, facts } = tvpIngest(TVP_META);
    const lead = revenueLead(
      profile as aop.IntakeCompanyProfile,
      { ...facts, revenue: { ...facts.revenue, value: 85, source: aop.INDUSTRY_ESTIMATE_SOURCE } },
      TVP_META,
    );
    expect(lead).toBe(
      'Xưởng nhân bánh mì cỡ hơn 130 người thường có doanh thu năm quanh 85 tỷ theo mức ngành, đang dùng tạm. Trang web không nêu số tiền nào, anh/chị cho biết doanh thu năm trước khoảng bao nhiêu?',
    );
  });

  it('gives up on a website read after 90 seconds', async () => {
    jest.useFakeTimers();
    (global as unknown as { fetch: unknown }).fetch = jest.fn();
    jest.spyOn(request, 'authenticatedFetch').mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const pending = fetchWithDeadline('/x', { method: 'POST' }, WEBSITE_READ_TIMEOUT_MS);
    const settled = jest.fn();
    pending.catch(settled);
    await act(async () => {
      jest.advanceTimersByTime(WEBSITE_READ_TIMEOUT_MS - 1);
    });
    expect(settled).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(settled).toHaveBeenCalled();
  });
});

describe('the client with the model behind it', () => {
  jest.setTimeout(60000);

  it('shows which page is being read, then each field with its quote from the page', async () => {
    const ingest = deferred<unknown>();
    mockServer({ '/aop/ingest': () => ingest.promise });
    renderApp();
    sendFrontDoor('tvpfood.com');

    expect(
      await screen.findByText(/Đang đọc trang chủ tvpfood\.com/, { selector: '.ci-reading-now' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đang đọc/ })).toBeDisabled();

    await act(async () => {
      ingest.resolve(tvpIngest(TVP_META));
    });
    const understood = await screen.findByRole('region', { name: /^App đang hiểu về TVP Food/ });
    expect(understood).toHaveTextContent('trang nêu hơn 130 người');
    expect(understood).toHaveTextContent('từ website (AI đọc)');
    expect(understood).toHaveTextContent('Đã đọc trang chủ, trang giới thiệu của tvpfood.com');
    expect(understood).not.toHaveTextContent('đoán từ website');

    const customers = understood.querySelector('[data-item="customers"]') as HTMLElement;
    expect(within(customers).getByText('Căn cứ trên trang')).toBeInTheDocument();
    expect(customers).toHaveTextContent('cung cấp cho hơn 2.000 tiệm bánh mì');
    const staff = understood.querySelector('[data-item="staff"]') as HTMLElement;
    expect(staff).toHaveTextContent('đội ngũ 130+ nhân viên');

    // The first money question is framed by what the site said; no money came from the site.
    expect(
      screen.getByText(/^Xưởng nhân bánh mì cỡ hơn 130 người thường có doanh thu năm quanh/),
    ).toBeInTheDocument();
  });

  it('says plainly when the quick reader was used instead of the model', async () => {
    mockServer({ '/aop/ingest': () => tvpIngest({ ...TVP_META, model: 'rules' }) });
    renderApp();
    sendFrontDoor('tvpfood.com');
    const understood = await screen.findByRole('region', { name: /^App đang hiểu về TVP Food/ });
    expect(understood).toHaveTextContent('bộ đọc nhanh');
    expect(understood).toHaveTextContent('đoán từ website');
    expect(understood).not.toHaveTextContent('AI đọc');
  });

  /** A read that states no staff or revenue figure, as the rules reader leaves them. */
  const unsized = (meta: aop.AiWebsiteMeta) => {
    const read = tvpIngest(meta);
    return { ...read, facts: { ...read.facts, staff: aop.makeEmptyFacts().staff } };
  };
  const RULES_META: aop.AiWebsiteMeta = {
    model: 'rules',
    evidence: [],
    pagesRead: ['https://tvpfood.com/'],
  };

  it('does not guess the size of a listed company from the industry: staff and revenue stay unknown', async () => {
    mockServer({
      '/aop/ingest': () => unsized({ ...RULES_META, size: { listed: true, quote: 'Mã chứng khoán: VBM' } }),
    });
    renderApp();
    sendFrontDoor('tvpfood.com');
    const understood = await screen.findByRole('region', { name: /^App đang hiểu về TVP Food/ });
    expect(understood.querySelector('[data-item="staff"]')).toHaveTextContent('Chưa có');
    expect(understood.querySelector('[data-item="revenue"]')).toHaveTextContent('Chưa có');
  });

  it('does not guess the size of a site that states a count of stores', async () => {
    mockServer({
      '/aop/ingest': () =>
        unsized({
          ...RULES_META,
          scaleHints: [{ kind: 'stores', value: 400, floor: false, quote: 'hệ thống 400 cửa hàng' }],
        }),
    });
    renderApp();
    sendFrontDoor('tvpfood.com');
    const understood = await screen.findByRole('region', { name: /^App đang hiểu về TVP Food/ });
    expect(understood.querySelector('[data-item="staff"]')).toHaveTextContent('Chưa có');
    expect(understood.querySelector('[data-item="revenue"]')).toHaveTextContent('Chưa có');
  });

  it('still guesses the size of a small shop page by industry, marked as a guess', async () => {
    mockServer({ '/aop/ingest': () => unsized(RULES_META) });
    renderApp();
    sendFrontDoor('tvpfood.com');
    const understood = await screen.findByRole('region', { name: /^App đang hiểu về TVP Food/ });
    expect(understood.querySelector('[data-item="staff"]')).toHaveTextContent(/khoảng \d/);
    expect(understood.querySelector('[data-item="revenue"]')).toHaveTextContent(/khoảng \d/);
  });

  it('falls back to the description form when the read fails or times out', async () => {
    mockServer({
      '/aop/ingest': () => {
        throw new Error('aborted');
      },
    });
    renderApp();
    sendFrontDoor('tvpfood.com');
    expect(await screen.findByText(/Mục đang hỏi|Lưu mô tả/)).toBeInTheDocument();
    expect(screen.queryByText(/Đang đọc trang chủ/)).not.toBeInTheDocument();
  });

  /** Story first, its own model call settling with nothing new; returns the next understand call. */
  async function storyThenNextUnderstand() {
    const understand = deferred<unknown>();
    const calls = mockServer({ '/aop/understand': () => understand.promise });
    renderApp();
    sendFrontDoor('Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.');
    await screen.findByLabelText(STUDIO_INPUT);
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/aop/understand'))).toBe(true));
    await act(async () => {
      understand.resolve({ intent: 'story', updates: [], source: 'ai' });
    });
    const next = deferred<unknown>();
    mockServer({ '/aop/understand': () => next.promise });
    return next;
  }

  const CORRECTION =
    'Sửa lại: xưởng 45 người, năm rồi bán được tầm hai mươi tám tỷ, khách chính là các nhà máy ô tô';

  it('replaces what the rules misread with the model reading, in the same bubble, with one undo', async () => {
    const second = await storyThenNextUnderstand();
    mockMisread = {
      when: 'năm rồi bán được',
      industry: 'Bán được tầm hai mươi tám tỷ, khách chính là các nhà máy ô tô',
    };
    typeInStudio(CORRECTION);
    // The rules answer at once, and misread the middle of the line as the industry.
    const rulesReply = await screen.findByText(/Bán được tầm hai mươi tám tỷ/, {
      selector: '.ci-turn-card',
    });
    const advisorTurns = () => document.querySelectorAll('.ci-msg-advisor').length;
    const turnsBefore = advisorTurns();

    await act(async () => {
      second.resolve({
        intent: 'correction',
        updates: [
          { key: 'staff', value: 45, quote: 'xưởng 45 người' },
          { key: 'revenue', value: 28, quote: 'hai mươi tám tỷ' },
          { key: 'customers', value: 'các nhà máy ô tô', quote: 'các nhà máy ô tô' },
        ],
        source: 'ai',
      });
    });
    expect(
      await screen.findByText(
        'Đã hiểu: 45 người, doanh thu năm trước 28 tỷ và khách chính là các nhà máy ô tô.',
      ),
    ).toBeInTheDocument();
    // The rules' bubble itself now carries the model's line.
    expect(rulesReply).toHaveTextContent(/^Đã hiểu: 45 người/);
    expect(screen.queryByText(/Bán được tầm hai mươi tám tỷ/)).toBeNull();
    expect(screen.queryByText(/^Đã hiểu thêm/)).toBeNull();
    expect(advisorTurns()).toBe(turnsBefore);
    const industry = document.querySelector('[data-item="industry"]') as HTMLElement;
    expect(industry).toHaveTextContent('Cơ khí');
    expect(industry).toHaveTextContent('đoán từ lời anh/chị kể');
    expect(industry).not.toHaveTextContent('Bán được');

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác phần hiểu thêm này' }));
    expect(await screen.findByText(/^Đã hoàn tác, giữ như trước/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hoàn tác phần hiểu thêm này' })).toBeNull();
    expect(screen.queryByText(/^Đã hiểu: /)).toBeNull();
  });

  it('when the model reads the line the way the rules did, the rules reply stays alone', async () => {
    const second = await storyThenNextUnderstand();
    typeInStudio('Sửa lại: xưởng 45 người');
    const reply = await screen.findByText(/Đã đổi số nhân sự (từ .+ )?thành 45 người/);
    await act(async () => {
      second.resolve({
        intent: 'correction',
        updates: [{ key: 'staff', value: 45, quote: 'xưởng 45 người' }],
        source: 'ai',
      });
    });
    expect(reply).toBeInTheDocument();
    expect(screen.queryByText(/^Đã hiểu/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hoàn tác phần hiểu thêm này' })).toBeNull();
  });

  it('when the model is not there, the rules reading stays as it is', async () => {
    const second = await storyThenNextUnderstand();
    typeInStudio(CORRECTION);
    const reply = await screen.findByText(/Đã đổi số nhân sự (từ .+ )?thành 45 người/);
    await act(async () => {
      second.resolve({
        intent: 'correction',
        updates: [{ key: 'staff', value: 50, quote: '50 người' }],
        source: 'rules',
      });
    });
    expect(reply).toBeInTheDocument();
    expect(screen.queryByText(/^Đã hiểu/)).toBeNull();
  });

  /** tvpfood.com read by the model, then the studio; every profile field shows the website chip. */
  async function websiteThenStudio(routes: Record<string, Route> = {}) {
    mockServer({ '/aop/ingest': () => tvpIngest(TVP_META), ...routes });
    renderApp();
    sendFrontDoor('tvpfood.com');
    await screen.findByLabelText(STUDIO_INPUT);
    const chip = (item: string) =>
      document.querySelector(`[data-item="${item}"] .ci-pill`) as HTMLElement;
    expect(chip('customers')).toHaveTextContent('từ website (AI đọc)');
    return chip;
  }

  it('a field the owner corrects in the chat says anh/chị nói, not the website', async () => {
    const chip = await websiteThenStudio();
    typeInStudio('Sửa lại: khách chính là các nhà máy ô tô');
    await screen.findByText(/thành Các nhà máy ô tô/);
    expect(chip('customers')).toHaveTextContent('anh/chị nói');
    // Only fields still holding what the website said keep its chip.
    expect(chip('location')).toHaveTextContent('từ website (AI đọc)');
    const customers = document.querySelector('[data-item="customers"]') as HTMLElement;
    expect(customers).not.toHaveTextContent('Căn cứ trên trang');
  });

  it('the owner chip stays when the model reads the correction the way the rules did', async () => {
    const understood = deferred<unknown>();
    const chip = await websiteThenStudio({ '/aop/understand': () => understood.promise });
    typeInStudio('Sửa lại: khách chính là các nhà máy ô tô');
    await screen.findByText(/thành Các nhà máy ô tô/);
    await act(async () => {
      understood.resolve({
        intent: 'correction',
        updates: [{ key: 'customers', value: 'các nhà máy ô tô', quote: 'các nhà máy ô tô' }],
        source: 'ai',
      });
    });
    expect(chip('customers')).toHaveTextContent('anh/chị nói');
    expect(chip('location')).toHaveTextContent('từ website (AI đọc)');
  });

  it('shows the template answer to a why question at once and replaces it with the model answer', async () => {
    const advise = deferred<unknown>();
    const calls = mockServer({ '/aop/advise': () => advise.promise });
    renderApp();
    sendFrontDoor('Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.');
    await screen.findByLabelText(STUDIO_INPUT);

    typeInStudio('Khấu hao và lãi vay lấy từ đâu ra?');
    expect(await screen.findByText(/gồm khấu hao tài sản hiện có/)).toBeInTheDocument();
    const sent = calls.find((c) => c.url.endsWith('/aop/advise'));
    expect(sent?.body.question).toBe('Khấu hao và lãi vay lấy từ đâu ra?');
    expect(sent?.body.stream).toBe(true);
    expect(aop.AiChatRequestSchema.safeParse(sent?.body).success).toBe(true);

    await act(async () => {
      advise.resolve(
        sse(
          chatDone(
            'Khấu hao lấy theo tài sản đang có; lãi vay theo dư nợ. Nên xem tiếp bảng dòng tiền.',
          ),
        ),
      );
    });
    expect(await screen.findByText(/lãi vay theo dư nợ/)).toBeInTheDocument();
    expect(screen.queryByText(/gồm khấu hao tài sản hiện có/)).not.toBeInTheDocument();
  });

  it('a question the rules cannot answer waits with a short thinking turn, then the model answers', async () => {
    const advise = deferred<unknown>();
    mockServer({ '/aop/advise': () => advise.promise });
    renderApp();
    sendFrontDoor('Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.');
    await screen.findByLabelText(STUDIO_INPUT);

    typeInStudio('Có nên mua thêm một máy cắt laser không?');
    expect(await screen.findByText(THINKING_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/Tôi chưa hiểu câu hỏi này/)).not.toBeInTheDocument();

    await act(async () => {
      advise.resolve(sse(chatDone('Chưa nên, tiền đủ chi còn mỏng. Nên xem tiếp bảng dòng tiền.')));
    });
    expect(await screen.findByText(/Chưa nên, tiền đủ chi còn mỏng/)).toBeInTheDocument();
    expect(screen.queryByText(THINKING_TEXT)).not.toBeInTheDocument();
  });

  it('when the model is not there the template answer comes back instead of the thinking turn', async () => {
    mockServer({});
    renderApp();
    sendFrontDoor('Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.');
    await screen.findByLabelText(STUDIO_INPUT);
    typeInStudio('Thời tiết Hà Nội cuối tuần thế nào?');
    expect(await screen.findByText(/Tôi chưa hiểu câu hỏi này/)).toBeInTheDocument();
    expect(screen.queryByText(THINKING_TEXT)).not.toBeInTheDocument();
  });

  const LASER = 'Có nên mua thêm một máy cắt laser không?';

  it('answers from the dossier with the element it cites, the sums code did and its steps folded', async () => {
    const sent: Array<Record<string, unknown>> = [];
    await websiteThenStudio({
      '/aop/advise': (_url, body) => {
        sent.push(body);
        return sse(
          { type: 'step', label: 'Đang xem hồ sơ: B5', phase: 'dossier' },
          { type: 'step', label: 'Đang tính thị phần', phase: 'compute' },
          chatDone('Thị phần ước 4%, đủ chỗ để mở thêm một dòng máy.', {
            citations: [{ kind: 'dossier', elementId: 'B5', title: 'Thị phần' }],
            computed: [{ label: 'Thị phần', text: '120 tỷ / 3.000 tỷ = 4%' }],
          }),
        );
      },
    });
    typeInStudio(LASER);
    expect(await screen.findByText(/Thị phần ước 4%/)).toBeInTheDocument();
    expect(sent[0]).toMatchObject({ question: LASER, stream: true, host: 'tvpfood.com' });
    expect(aop.AiChatRequestSchema.safeParse(sent[0]).success).toBe(true);

    const computed = screen.getByRole('list', { name: 'Phép tính' });
    expect(computed).toHaveTextContent('Thị phần: 120 tỷ / 3.000 tỷ = 4%');

    const toggle = screen.getByRole('button', { name: 'Đã xem 1 nguồn' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Đang tính thị phần')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const steps = within(
      document.getElementById(toggle.getAttribute('aria-controls') ?? '') as HTMLElement,
    );
    expect(steps.getByText('Đang tính thị phần')).toBeInTheDocument();
    // The plan above the tools tags its figures "Tính" too, so the step's own tag is read in place.
    expect(steps.getByText('Tính')).toBeInTheDocument();

    // The document pane scrolls; the shell around it must not move.
    const sheet = document.createElement('style');
    sheet.textContent = '#ci-artifact-stage { overflow-y: auto; }';
    document.head.appendChild(sheet);
    const panes: Element[] = [];
    const scrolled = jest.fn();
    const { scrollIntoView, scrollTo } = Element.prototype;
    Element.prototype.scrollIntoView = scrolled;
    Element.prototype.scrollTo = jest.fn(function (this: Element) {
      panes.push(this);
    }) as Element['scrollTo'];
    fireEvent.click(screen.getByRole('button', { name: 'Mở B5 Thị phần trong tài liệu' }));
    await waitFor(() =>
      expect(document.querySelector('[data-active-artifact]')).toHaveAttribute(
        'data-active-artifact',
        'sheet-5',
      ),
    );
    await waitFor(() => expect(panes).toHaveLength(1));
    expect(panes[0]).toBe(document.querySelector('#ci-artifact-stage'));
    expect(scrolled).not.toHaveBeenCalled();
    const line = document.querySelector('#ci-artifact-stage details[data-element="B5"]');
    expect(line).toHaveProperty('open', true);
    Element.prototype.scrollIntoView = scrollIntoView;
    Element.prototype.scrollTo = scrollTo;
    sheet.remove();
  });

  it('answers from the web with the page it read, opened in a new tab', async () => {
    await websiteThenStudio({
      '/aop/advise': () =>
        sse(
          { type: 'step', label: 'Đang tìm: giá ống HDPE', phase: 'search', query: 'giá ống HDPE' },
          {
            type: 'step',
            label: 'Đang đọc: Catalogue HDPE (tienphongnam.vn, 2 trang)',
            phase: 'read',
            source: { title: 'Catalogue HDPE', host: 'tienphongnam.vn' },
          },
          chatDone('Giá ống HDPE của Tiền Phong tăng khoảng một phần mười so với năm trước.', {
            route: 'web',
            citations: [
              {
                kind: 'web',
                title: 'Bảng giá ống HDPE',
                url: 'https://www.tienphongnam.vn/bang-gia',
                publishedAt: '03/2026',
              },
              {
                kind: 'web',
                title: 'Bảng giá ống HDPE',
                url: 'https://www.tienphongnam.vn/bang-gia',
                publishedAt: '03/2026',
              },
            ],
          }),
        ),
    });
    typeInStudio(LASER);
    await screen.findByText(/Giá ống HDPE của Tiền Phong/);
    const link = screen.getByRole('link', {
      name: /^Bảng giá ống HDPE, tienphongnam\.vn · 03\/2026/,
    });
    expect(link).toHaveAttribute('href', 'https://www.tienphongnam.vn/bang-gia');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveTextContent(/^Bảng giá ống HDPEtienphongnam\.vn · 03\/2026$/);
    expect(screen.getAllByRole('link', { name: /tienphongnam\.vn/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Đã xem 2 nguồn' }));
    expect(screen.getByText('Đang đọc: Catalogue HDPE (tienphongnam.vn, 2 trang)')).toBeVisible();
  });

  it('asks the owner for the number it lacks, then asks the same question again with the answer', async () => {
    const ASK = 'Biên lợi nhuận gộp năm rồi của công ty là bao nhiêu?';
    const OWNER_TEXT = `Tôi chưa có số này của công ty mình nên chưa trả lời được. Để trả lời chắc hơn, tôi cần một số từ anh/chị: ${ASK}`;
    const sent: Array<Record<string, unknown>> = [];
    await websiteThenStudio({
      '/aop/advise': (_url, body) => {
        sent.push(body);
        if (sent.length === 1) {
          return sse(
            chatDone(OWNER_TEXT, {
              route: 'owner',
              source: 'template',
              asks: [{ question: ASK, unit: '%' }],
              checks: ['own_scale'],
            }),
          );
        }
        if (sent.length === 2) {
          return sse(
            chatDone('Với biên gộp 18%, máy mới hoàn vốn trong khoảng hai năm.', {
              route: 'owner',
              ownerFacts: ['Biên lợi nhuận gộp năm rồi 18%'],
            }),
          );
        }
        return sse(chatDone('Chưa nên tăng giá lúc này.'));
      },
    });
    typeInStudio(LASER);
    const input = await screen.findByLabelText(ASK);
    expect(input.closest('form')).toHaveTextContent('%');

    fireEvent.change(input, { target: { value: '18' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(await screen.findByText(/Với biên gộp 18%/)).toBeInTheDocument();
    expect(screen.getByText(`Đã gửi số cho câu: ${ASK}`)).toBeInTheDocument();
    expect(screen.queryByLabelText(ASK)).toBeNull();

    expect(sent[1].question).toBe(LASER);
    const history = sent[1].history as aop.AiChatTurn[];
    expect(history[history.length - 1]).toEqual({ role: 'owner', text: '18 %' });
    expect(history).toContainEqual({ role: 'adviser', text: OWNER_TEXT });
    expect(aop.AiChatRequestSchema.safeParse(sent[1]).success).toBe(true);

    typeInStudio('Vậy có nên tăng giá không?');
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2].facts).toEqual(['Biên lợi nhuận gộp năm rồi 18%']);
  });

  it('says plainly when the chat could not answer, for its own code and any other', async () => {
    let code = 'CEO_CHAT_FAILED';
    mockServer({ '/aop/advise': () => sse({ type: 'error', code }) });
    renderApp();
    sendFrontDoor('Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.');
    await screen.findByLabelText(STUDIO_INPUT);

    typeInStudio(LASER);
    expect(await screen.findByText(CHAT_FAILED_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(THINKING_TEXT)).toBeNull();
    expect(screen.queryByText(/Tôi chưa hiểu câu hỏi này/)).toBeNull();

    code = 'CEO_SOMETHING_NEW';
    typeInStudio('Có nên thuê thêm một kế toán không?');
    await waitFor(() => expect(screen.getAllByText(CHAT_FAILED_TEXT)).toHaveLength(2));
  });

  const MINH_HUNG = 'Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.';

  it('a what-if goes to the adviser whole, and none of its numbers change the plan', async () => {
    const WHAT_IF = 'Nếu tôi mở thêm 10 xưởng, mỗi xưởng khoảng 15 tỷ, thì tiền có đủ không?';
    const sent: Array<Record<string, unknown>> = [];
    mockServer({
      '/aop/advise': (_url, body) => {
        sent.push(body);
        return sse(chatDone('Chưa đủ: 10 xưởng cần khoảng 150 tỷ, gấp nhiều lần tiền đang có.'));
      },
    });
    renderApp();
    sendFrontDoor(MINH_HUNG);
    await screen.findByLabelText(STUDIO_INPUT);

    typeInStudio(WHAT_IF);
    expect(await screen.findByText(/Chưa đủ: 10 xưởng cần khoảng 150 tỷ/)).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0].question).toBe(WHAT_IF);
    expect(sent[0].facts).toBeUndefined();
    expect(screen.queryByText(/10 xưởng;|; 10 xưởng|Đã đổi|Đã ghi/)).toBeNull();
  });

  it('a what-if with no adviser to reach says so and changes nothing', async () => {
    mockServer({});
    renderApp();
    sendFrontDoor(MINH_HUNG);
    await screen.findByLabelText(STUDIO_INPUT);
    typeInStudio('Nếu tăng giá bán 5% thì doanh thu năm nay được bao nhiêu?');
    expect(await screen.findByText(CHAT_OFFLINE_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/chênh giá bán sang \+5/)).toBeNull();
  });

  it('keeps what the owner asserts as a correction and sends what they ask with that fact', async () => {
    const sent: Array<Record<string, unknown>> = [];
    mockServer({
      '/aop/advise': (_url, body) => {
        sent.push(body);
        return sse(chatDone('Mở thêm 1 xưởng thì cần thêm người và vốn lưu động.'));
      },
    });
    renderApp();
    sendFrontDoor(MINH_HUNG);
    await screen.findByLabelText(STUDIO_INPUT);

    typeInStudio('Xưởng có 2 cơ sở, nếu mở thêm 1 cơ sở nữa thì sao?');
    expect(await screen.findByText(/Mở thêm 1 xưởng thì cần thêm người/)).toBeInTheDocument();
    expect(screen.getAllByText(/2 cơ sở/).length).toBeGreaterThan(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].question).toBe('nếu mở thêm 1 cơ sở nữa thì sao?');
    expect(sent[0].facts).toEqual(['Xưởng có 2 cơ sở']);
    expect(aop.AiChatRequestSchema.safeParse(sent[0]).success).toBe(true);
  });
});

describe('the paused AI service in the chat', () => {
  jest.setTimeout(60000);

  const MINH_HUNG = 'Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy. Xưởng khoảng 30 người.';
  const PAUSED = {
    intent: 'correction',
    updates: [],
    source: 'rules',
    code: aop.AI_QUOTA_CODE,
    notice: aop.AI_QUOTA_REASON,
  };
  const notices = () => screen.queryAllByText(aop.AI_QUOTA_NOTICE).length;
  const asks = () => screen.queryAllByText(aop.AI_QUOTA_ASK).length;

  it('answers the first question with the notice, the next ones with the short line, never both', async () => {
    mockServer({ '/aop/advise': () => sse({ type: 'error', code: aop.AI_QUOTA_CODE }) });
    renderApp();
    sendFrontDoor(MINH_HUNG);
    await screen.findByLabelText(STUDIO_INPUT);
    typeInStudio('Có nên mua thêm một máy cắt laser không?');
    expect(await screen.findByText(aop.AI_QUOTA_NOTICE)).toBeInTheDocument();
    expect(asks()).toBe(0);
    expect(screen.queryByText(CHAT_FAILED_TEXT)).toBeNull();
    expect(screen.queryByText(THINKING_TEXT)).toBeNull();

    typeInStudio('Có nên thuê thêm một kế toán không?');
    await waitFor(() => expect(asks()).toBe(1));
    typeInStudio('Có nên mở thêm xưởng thứ hai không?');
    await waitFor(() => expect(asks()).toBe(2));
    expect(notices()).toBe(1);
    expect(screen.queryByText(aop.AI_QUOTA_REASON)).toBeNull();
    const advisor = [...document.querySelectorAll('.ci-msg-advisor')].map(
      (m) => m.textContent ?? '',
    );
    expect(
      advisor.some((t) => t.includes(aop.AI_QUOTA_NOTICE) && t.includes(aop.AI_QUOTA_ASK)),
    ).toBe(false);
  });

  it('says the pause once over typed lines, keeps the rule reading, and again after a call goes through', async () => {
    let reply: unknown = PAUSED;
    const calls = mockServer({ '/aop/understand': () => reply });
    const understands = () => calls.filter((c) => c.url.endsWith('/aop/understand')).length;
    renderApp();
    sendFrontDoor(MINH_HUNG);
    await screen.findByLabelText(STUDIO_INPUT);
    await waitFor(() => expect(notices()).toBe(1));

    typeInStudio('Sửa lại: xưởng 45 người');
    expect(
      await screen.findByText(/Đã đổi số nhân sự (từ .+ )?thành 45 người/),
    ).toBeInTheDocument();
    await waitFor(() => expect(understands()).toBe(2));
    await act(async () => undefined);
    expect(notices()).toBe(1);
    const staff = document.querySelector('[data-item="staff"]') as HTMLElement;
    expect(staff).toHaveTextContent('45');

    reply = { intent: 'correction', updates: [], source: 'ai' };
    typeInStudio('Sửa lại: xưởng 50 người');
    await waitFor(() => expect(understands()).toBe(3));
    await act(async () => undefined);

    reply = PAUSED;
    typeInStudio('Sửa lại: xưởng 55 người');
    await waitFor(() => expect(notices()).toBe(2));
  });

  it('a website read by rules during the pause says so once and keeps the rule result', async () => {
    mockServer({
      '/aop/ingest': () =>
        tvpIngest({
          model: 'rules',
          evidence: [],
          pagesRead: ['https://tvpfood.com/'],
          code: aop.AI_QUOTA_CODE,
          notice: aop.AI_QUOTA_REASON,
        }),
      '/aop/understand': () => PAUSED,
    });
    renderApp();
    sendFrontDoor('tvpfood.com');
    const understood = await screen.findByRole('region', { name: /^App đang hiểu về TVP Food/ });
    expect(understood).toHaveTextContent('bộ đọc nhanh vì dịch vụ AI đang tạm dừng');
    expect(screen.queryByText(/mô hình chưa trả lời kịp/)).toBeNull();
    expect(notices()).toBe(1);

    typeInStudio('Sửa lại: xưởng 45 người');
    expect(
      await screen.findByText(/Đã đổi số nhân sự (từ .+ )?thành 45 người/),
    ).toBeInTheDocument();
    await act(async () => undefined);
    expect(notices()).toBe(1);
  });
});
