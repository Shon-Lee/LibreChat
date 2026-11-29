import { strategyDataSchemas } from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import type { StrategyToolContext } from './runtime';
import { STRATEGY_AGENT_ID } from './names';

export const id = 'a'.repeat(24);
export const companyId = 'b'.repeat(24);
export const otherId = 'c'.repeat(24);
export const conversationId = '550e8400-e29b-41d4-a716-446655440000';
export const now = new Date('2026-10-25T18:30:00.000Z');
export const prose = { text: 'Tập trung khách quen', numbers: [] };
export const quantity = {
  value: 10,
  unit: 'khách',
  provenance: { kind: 'estimate', method: 'ước tính' },
};
export const rule = { ifText: prose, thenText: prose, earlySignal: prose, watcherName: 'Lan' };
export const note = { type: 'fact', text: prose, date: now.toISOString() };
export const round = {
  weekOf: '2026-10-26',
  closesAt: '2026-11-01T16:59:59.000Z',
  questions: [{ headId: id, items: [{ id, text: prose }] }],
};
export const base = {
  id,
  ownerId: id,
  companyId,
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
};
export const company = {
  ...base,
  id: companyId,
  name: 'Company',
  industry: null,
  region: null,
  ownerDescription: '',
  ownerSaidAt: now.toISOString(),
  websiteText: 'Website evidence',
  profileSummary: null,
  activeAt: now.toISOString(),
  websiteFetch: 'ready' as const,
};
export const context: StrategyToolContext = {
  user: { id, tenantId: 'tenant-a' },
  agentId: STRATEGY_AGENT_ID,
  capabilities: ['tools', 'deferred_tools'],
  conversationId,
};
export const valid = {
  get_company_context: {},
  update_company_profile: { profileSummary: prose },
  add_notebook_entries: { entries: [note] },
  update_notebook_entry: { entryId: id, patch: { text: prose } },
  add_source: {
    url: 'https://example.com',
    title: 'Source',
    accessedAt: now.toISOString(),
    snippet: 'Evidence',
  },
  upsert_claim: {
    quote: 'Có 10 khách',
    verdict: 'unchecked',
    evidence: [],
    cheapCheck: prose,
    note: prose,
  },
  set_market: {
    tiers: { total: null, reachable: null, winnable_this_year: null },
    targetCustomers: [],
    lossLog: [],
  },
  set_goals: {
    goals: [
      {
        id,
        title: prose,
        metric: 'khách',
        target: quantity,
        deadline: '2026-12-31',
        ownerName: 'Lan',
        status: 'unknown',
      },
    ],
  },
  set_strategy_page: { direction: prose },
  propose_options: {
    question: prose,
    options: ['A', 'B'].map((label) => ({
      label,
      summary: prose,
      cost: prose,
      gain: prose,
      risk: prose,
    })),
    recommended: 'A',
  },
  add_if_then: rule,
  update_if_then: { ruleId: id, patch: { status: 'triggered' } },
  create_checkin_round: round,
  get_checkin_answers: { roundId: id },
  save_checkin_summary: { roundId: id, perGoal: [], flags: [], ownerDecisions: [] },
  set_today: {
    date: '2026-10-26',
    items: [
      {
        id,
        title: prose,
        recommendation: { who: 'Lan', deadline: '2026-10-27', cost: null, note: prose },
        actionLabel: 'Xem',
        ref: { kind: 'claim', id },
      },
    ],
    keyNumbers: [],
  },
};
export const invalid = {
  get_company_context: { limit: 1 },
  update_company_profile: { profileSummary: { text: '12 khách', numbers: [] } },
  add_notebook_entries: { entries: Array.from({ length: 21 }, () => note) },
  update_notebook_entry: { entryId: id, patch: {} },
  add_source: { ...valid.add_source, url: 'file:///private' },
  upsert_claim: { ...valid.upsert_claim, quote: '' },
  set_market: { ...valid.set_market, tiers: { ...valid.set_market.tiers, total: { value: 12 } } },
  set_goals: { goals: Array.from({ length: 4 }, () => valid.set_goals.goals[0]) },
  set_strategy_page: {},
  propose_options: { ...valid.propose_options, recommended: 'C' },
  add_if_then: { ...rule, watcherName: '' },
  update_if_then: { ruleId: id, patch: {} },
  create_checkin_round: { ...round, weekOf: '2026-10-27' },
  get_checkin_answers: { roundId: id, limit: 101 },
  save_checkin_summary: { ...valid.save_checkin_summary, ownerDecisions: [prose, prose, prose] },
  set_today: { ...valid.set_today, date: 'tomorrow' },
};

export function database(): jest.Mocked<StrategyMethods> {
  return {
    saveStrategyProfile: jest
      .fn()
      .mockImplementation(async (_scope, data) => ({ ok: true, value: { ...company, ...data } })),
    getStrategySelection: jest.fn().mockResolvedValue(companyId),
    getStrategyCompany: jest.fn().mockResolvedValue(company),
    bindStrategyConversation: jest.fn().mockResolvedValue({ ok: true, value: companyId }),
    validateStrategyReferences: jest.fn().mockResolvedValue(true),
    getStrategyRecord: jest.fn().mockImplementation(async (_scope, kind) => {
      if (kind === 'notebook') return { ...base, ...note, status: 'active' };
      if (kind === 'rule') return { ...base, ...rule, status: 'watching' };
      if (kind === 'round') return { ...base, ...round, status: 'draft' };
      return null;
    }),
    listStrategyRecords: jest.fn().mockResolvedValue([]),
    countStrategyRecords: jest.fn().mockResolvedValue(0),
    getStrategyCurrentRound: jest.fn().mockResolvedValue(null),
    getStrategyToday: jest.fn().mockResolvedValue(null),
    saveStrategyRecord: jest.fn().mockImplementation(async (_scope, kind, data) => ({
      ok: true,
      value: {
        ...base,
        ...strategyDataSchemas[kind as keyof typeof strategyDataSchemas].parse(data),
      },
    })),
    proposeStrategyPage: jest.fn().mockResolvedValue({
      ok: true,
      value: {
        ...base,
        direction: { proposal: { content: prose, proposedAt: now.toISOString() } },
      },
    }),
    listStrategyCompanies: jest.fn(),
    createStrategyCompany: jest.fn(),
    setStrategySelection: jest.fn(),
    deleteStrategyRecord: jest.fn(),
    transitionStrategyRecord: jest.fn(),
    saveStrategyWebsite: jest.fn(),
    patchStrategyCompany: jest.fn(),
    setStrategyHeadToken: jest.fn(),
    getStrategyPublicCheckin: jest.fn(),
    submitStrategyPublicCheckin: jest.fn(),
  };
}
