import { renderHook } from '@testing-library/react';
import { QueryKeys } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StrategyOverview, StrategyRecord } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import {
  byDate,
  citations,
  decidedRows,
  documentTabs,
  useDocumentRows,
  provenancesIn,
  recordRow,
} from '../pages/DocumentsPage';
import {
  advisorChats,
  buildSuggestions,
  callName,
  chatTitle,
  draftPrompt,
} from '../pages/AssistantPage';
import { decider, feedRows, latestDecisions } from '../pages/SettingsPage';
import { ADVISOR_AGENT, ADVISOR_SPEC } from '../constants';
import { conversationIdFromPath } from '../Advisor';
import { sectionOf } from '../StrategyView';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { name: 'anh Tuấn' } }),
  useDocumentTitle: () => undefined,
}));
const mockAccountFiles = jest.fn();
const mockOverviewByCompany = jest.fn();
jest.mock('~/data-provider', () => ({ useGetFiles: () => mockAccountFiles() }));
jest.mock('~/data-provider/Strategy', () => ({
  useStrategyOverviewQuery: (id: string) => ({ data: mockOverviewByCompany(id) }),
}));
jest.mock('~/Providers', () => ({ useAgentsMapContext: () => ({}) }));
jest.mock('~/components/Nav/Settings', () => ({
  settingsOpenAtom: jest.requireActual('jotai').atom(false),
}));

const localize = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${Object.values(values).join('|')}` : key;

const base = { ownerId: 'o', companyId: 'c', createdAt: '', updatedAt: '' };
const said = '2026-10-20T03:00:00.000Z';
const web = (sourceId: string) => ({ kind: 'web', sourceId }) as const;
const narrative = (...provenances: object[]) => ({
  text: provenances.map((_, index) => `{${index}}`).join(' '),
  numbers: provenances.map((provenance) => ({ value: 1, unit: 'tỷ', provenance })),
});

function overview(parts: Record<string, unknown> = {}): StrategyOverview {
  return {
    company: { ...base, id: 'co', name: 'Mộc Lam', industry: 'Nội thất', profileSummary: null },
    today: null,
    goals: { items: [] },
    strategy: null,
    market: null,
    claims: { items: [] },
    options: { items: [] },
    ifThens: { items: [] },
    notebook: { items: [] },
    heads: { items: [] },
    round: null,
    answers: { items: [] },
    summary: null,
    blocks: { items: [] },
    agent: { ready: true },
    ...parts,
  } as unknown as StrategyOverview;
}

describe('rail sections', () => {
  it('files the notebook under documents and keeps every plan page in the plan', () => {
    expect(sectionOf('/strategy/today')).toBe('plan');
    expect(sectionOf('/strategy/money')).toBe('plan');
    expect(sectionOf('/strategy/start')).toBe('plan');
    expect(sectionOf('/strategy/notebook')).toBe('documents');
    expect(sectionOf('/strategy/documents/web')).toBe('documents');
    expect(sectionOf('/strategy/assistant/abc')).toBe('assistant');
    expect(sectionOf('/strategy/settings/users')).toBe('settings');
  });
});

describe('assistant helpers', () => {
  it('reads the conversation a chat frame shows, never the new-chat route', () => {
    expect(conversationIdFromPath('/c/0f1e-2d')).toBe('0f1e-2d');
    expect(conversationIdFromPath('/c/new')).toBeUndefined();
    expect(conversationIdFromPath('/strategy/today')).toBeUndefined();
    expect(conversationIdFromPath(undefined)).toBeUndefined();
  });

  it('calls the owner by the name before a company suffix', () => {
    expect(callName('Anh Phú — Bao Bì Phú An')).toBe('Anh Phú');
    expect(callName('anh Tuấn')).toBe('Anh Tuấn');
    expect(callName('  ')).toBe('');
    expect(callName(undefined)).toBe('');
  });

  it('keeps only Quân sư conversations and names untitled ones', () => {
    const chats = [
      { conversationId: 'a', title: 'Giá An Hòa', spec: ADVISOR_SPEC },
      { conversationId: 'b', title: 'Khác', spec: null },
      { conversationId: 'c', title: 'New Chat', agent_id: ADVISOR_AGENT },
    ] as Parameters<typeof advisorChats>[0];
    expect(advisorChats(chats).map((chat) => chat.conversationId)).toEqual(['a', 'c']);
    expect(chatTitle('New Chat', localize)).toBe('com_ui_new_chat');
    expect(chatTitle(' Giá An Hòa ', localize)).toBe('Giá An Hòa');
  });

  it('asks for a proposal to approve in draft mode only', () => {
    expect(draftPrompt('Mở điểm bán Quận 7', 'ask', localize)).toBe('Mở điểm bán Quận 7');
    expect(draftPrompt('Mở điểm bán Quận 7', 'draft', localize)).toBe(
      'com_ceo_chat_draft_prefix:Mở điểm bán Quận 7',
    );
  });

  it('suggests open items, unchecked claims and open choices in turn, at most five', () => {
    const item = (id: string, status: string) => ({
      id,
      status,
      title: { text: `Việc ${id}`, numbers: [] },
    });
    const claim = (id: string, verdict: string) => ({
      ...base,
      id,
      verdict,
      text: { text: `Lời ${id}`, provenance: { kind: 'owner', saidAt: said, quote: id } },
    });
    const data = overview({
      today: { ...base, id: 't', items: [item('1', 'open'), item('2', 'done'), item('3', 'open')] },
      claims: {
        items: [claim('a', 'unchecked'), claim('b', 'true'), claim('c', 'insufficient')],
      },
      options: {
        items: [
          { ...base, id: 'o1', status: 'proposed', question: { text: 'Hướng nào?', numbers: [] } },
          { ...base, id: 'o2', status: 'decided', question: { text: 'Đã chọn', numbers: [] } },
        ],
      },
    });
    expect(buildSuggestions(data, localize)).toEqual([
      'com_ceo_sug_today:Việc 1',
      'com_ceo_sug_claim:Lời a',
      'com_ceo_sug_options:Hướng nào?',
      'com_ceo_sug_today:Việc 3',
      'com_ceo_sug_claim:Lời c',
    ]);
    expect(buildSuggestions(overview(), localize)).toEqual([
      'com_ceo_sug_generic_1',
      'com_ceo_sug_generic_2',
      'com_ceo_sug_generic_3',
    ]);
  });
});

describe('documents', () => {
  it('finds provenances at any depth and skips other kinds of refs', () => {
    const found = provenancesIn({
      ref: { kind: 'claim', id: 'x' },
      series: [{ kind: 'actual', values: [1] }],
      rows: [{ text: narrative(web('s1'), { kind: 'record', title: 'Sổ báo giá' }) }],
    });
    expect(found.map((provenance) => provenance.kind)).toEqual(['web', 'record']);
  });

  it('lists every cited source once, with the pages and places that cite it', () => {
    const map = citations(
      overview({
        claims: {
          items: [
            {
              ...base,
              id: 'c1',
              evidence: [
                { text: narrative(web('s1')), provenance: web('s1') },
                {
                  text: { text: 'x', numbers: [] },
                  provenance: { kind: 'record', title: 'Sổ sách', outside: false },
                },
              ],
              note: narrative({ kind: 'estimate', method: 'Ước', inputSourceIds: ['s2'] }),
              cheapCheck: { text: 'y', numbers: [] },
            },
          ],
        },
        blocks: {
          items: [
            {
              ...base,
              id: 'b1',
              money: true,
              sources: [{ kind: 'record', title: 'Khảo sát T9/2026', outside: true }],
            },
          ],
        },
      }),
    );
    expect(Array.from(map.get('web:s1')?.pages ?? [])).toEqual([['claims', 2]]);
    expect(Array.from(map.get('web:s2')?.pages ?? [])).toEqual([['claims', 1]]);
    expect(map.get('record:Sổ sách')?.outside).toBe(false);
    const survey = map.get('record:Khảo sát T9/2026');
    expect(survey?.outside).toBe(true);
    expect(Array.from(survey?.pages ?? [])).toEqual([
      ['one-page', 1],
      ['money', 1],
    ]);
  });

  it('files outside papers with outside sources and the company papers under Sổ sách', () => {
    const company = { name: 'Mộc Lam', mark: 'M', tone: 'ceo' };
    const pages = new Map([['market', 2]]);
    const own = recordRow(
      { key: 'record:Sổ sách', kind: 'record', title: 'Sổ sách', outside: false, pages },
      company,
      localize,
    );
    const outside = recordRow(
      { key: 'record:Q3', kind: 'record', title: 'Nguồn ngoài Q3/2026', outside: true, pages },
      company,
      localize,
    );
    expect(own).toMatchObject({ kind: 'book', who: company, uses: [{ page: 'market', count: 2 }] });
    expect(outside).toMatchObject({ kind: 'web', icon: 'globe', who: { icon: 'globe' } });
    /** A record is known only by its title, so it links nowhere. */
    expect(outside.href ?? outside.to).toBeUndefined();
  });

  it('lists decided versions: the one-page strategy, chosen directions, closed rounds, notebook', () => {
    const owner = { name: 'Anh Tuấn', mark: 'AT', tone: 'ceo' };
    const decided = (decidedAt: string) => ({
      decided: { content: [], decidedAt, decidedBy: 'o' },
    });
    const rows = decidedRows(
      overview({
        strategy: {
          ...base,
          id: 'p',
          direction: decided('2026-10-10T00:00:00.000Z'),
          notDoing: decided('2026-10-12T00:00:00.000Z'),
          bottleneck: {},
          goals: {},
        },
        options: {
          items: [
            {
              ...base,
              id: 'o1',
              status: 'decided',
              decidedLabel: 'A',
              decidedAt: '2026-10-09T00:00:00.000Z',
              question: { text: 'Hướng nào?', numbers: [] },
              options: [{ label: 'A', summary: { text: 'Thuê ngoài', numbers: [] } }],
            },
            { ...base, id: 'o2', status: 'proposed', question: { text: 'Chưa', numbers: [] } },
          ],
        },
        notebook: { items: [{ ...base, id: 'n1', updatedAt: '2026-10-20T00:00:00.000Z' }] },
      }),
      [
        {
          ...base,
          id: 'r1',
          status: 'closed',
          weekOf: '2026-10-12',
          closesAt: said,
          questions: [{}],
        },
        { ...base, id: 'r2', status: 'open', weekOf: '2026-10-19', closesAt: said, questions: [] },
      ] as unknown as StrategyRecord<'round'>[],
      owner,
      localize,
    );
    expect(rows.map((row) => row.id)).toEqual(['one-page', 'options-o1', 'round-r1', 'notebook']);
    expect(rows[0]).toMatchObject({ date: '2026-10-12T00:00:00.000Z', to: 'one-page' });
    expect(rows[1].sub).toBe('com_ceo_docs_option_chosen:A|Thuê ngoài');
    expect([...rows].sort(byDate).map((row) => row.id)).toEqual([
      'round-r1',
      'notebook',
      'one-page',
      'options-o1',
    ]);
  });

  it('shows only the selected company records when an owner switches companies', () => {
    const cache = new QueryClient();
    for (const id of ['a', 'b']) {
      cache.setQueryData([QueryKeys.strategyRounds, id, 'all'], { items: [] });
    }
    mockOverviewByCompany.mockImplementation((id: string) =>
      overview({
        blocks: { items: [{ sources: [{ kind: 'record', title: 'ledger-' + id }] }] },
      }),
    );
    mockAccountFiles.mockReturnValue({ data: [{ filename: 'personal-file.csv' }] });
    const { result, rerender } = renderHook(({ id }) => useDocumentRows(id), {
      initialProps: { id: 'a' },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={cache}>{children}</QueryClientProvider>
      ),
    });
    expect(result.current.rows.map((row) => row.name)).toEqual(['ledger-a']);
    rerender({ id: 'b' });
    expect(result.current.rows.map((row) => row.name)).toEqual(['ledger-b']);
    expect(mockAccountFiles).not.toHaveBeenCalled();
    expect(documentTabs.map((tab) => tab.path)).not.toContain('documents/files');
  });
});

describe('settings', () => {
  it('says file upload is off when this deployment switches it off', () => {
    const files = (uploads: boolean) =>
      feedRows(uploads).find((row) => row.label === 'com_ceo_feed_files');
    expect(files(false)).toMatchObject({ state: 'neutral', value: 'com_ceo_set_not_on' });
    expect(files(true)).toMatchObject({ state: 'green', value: 'com_ceo_set_on' });
  });

  it('logs the newest decisions and who signed them', () => {
    const note = (id: string, date: string, extra: object = {}) => ({
      ...base,
      id,
      type: 'decision',
      date,
      text: { text: id, numbers: [] },
      ...extra,
    });
    const data = overview({
      notebook: {
        items: [
          note('cũ', '2026-10-01T00:00:00.000Z', {
            provenance: { kind: 'owner', saidAt: said, quote: 'x' },
          }),
          note('mới', '2026-10-20T00:00:00.000Z', {
            provenance: { kind: 'company_data', headId: 'h', speakerName: 'chị Hà', saidAt: said },
          }),
          { ...note('việc', '2026-10-25T00:00:00.000Z'), type: 'promise' },
          note('ghi', '2026-10-05T00:00:00.000Z'),
        ],
      },
    });
    const log = latestDecisions(data, 2);
    expect(log.map((entry) => entry.id)).toEqual(['mới', 'ghi']);
    expect(decider(log[0], 'Anh Tuấn', localize)).toBe('chị Hà');
    expect(decider(log[1], 'Anh Tuấn', localize)).toBe('com_ceo_docs_by_advisor');
    expect(decider(latestDecisions(data)[2], 'Anh Tuấn', localize)).toBe('Anh Tuấn');
  });
});
