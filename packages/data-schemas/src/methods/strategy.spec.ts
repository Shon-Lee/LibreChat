import { z } from 'zod';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { strategyDataSchemas, strategyOwnerText } from 'librechat-data-provider';
import type {
  StrategyData,
  StrategyKind,
  StrategyRecord,
  StrategyResult,
  StrategyScope,
} from 'librechat-data-provider';
import type { StrategyMethods } from './strategy';
import { createStrategyModels } from '~/models/strategy';
import { tenantStorage } from '~/config/tenantContext';
import { createStrategyMethods } from './strategy';

// Exercise the new shared source without requiring a Node 24 distribution build on Windows.
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  ...jest.requireActual('../../../data-provider/src/strategy'),
}));

let mongo: MongoMemoryServer;
let db: StrategyMethods;
let a: StrategyScope;
let b: StrategyScope;
const ownerId = 'a'.repeat(24);
const now = new Date('2026-10-27T03:00:00.000Z');
const prose = { text: 'Tập trung khách quen', numbers: [] };
const companyData: StrategyData<'company'> = {
  name: 'Công ty',
  industry: null,
  region: null,
  ownerDescription: 'Có 12 khách',
  ownerSaidAt: now.toISOString(),
  ownerProvenance: { kind: 'owner', quote: 'Có 12 khách', saidAt: now.toISOString() },
  websiteText: '',
  profileSummary: null,
  activeAt: now.toISOString(),
  websiteFetch: 'not_requested',
};
const value = <T>(result: StrategyResult<T>): T => {
  if (!result.ok) {
    throw new Error(result.error.code);
  }
  return result.value;
};
async function save<K extends StrategyKind>(
  kind: K,
  data: StrategyData<K>,
  scope = a,
): Promise<StrategyRecord<K>> {
  return value(await db.saveStrategyRecord(scope, kind, data));
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { autoIndex: false });
  const models = createStrategyModels(mongoose);
  await Promise.all(Object.values(models).map((model) => model.init()));
  db = createStrategyMethods(mongoose);
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  const first = value(await db.createStrategyCompany({ ownerId }, companyData));
  const second = value(await db.createStrategyCompany({ ownerId }, companyData));
  a = { ownerId, companyId: first.id };
  b = { ownerId, companyId: second.id };
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('Strategy repositories on standalone Mongo', () => {
  it('updates advisor profile fields without overwriting website evidence or owner text', async () => {
    await db.saveStrategyRecord(
      a,
      'company',
      { ...companyData, websiteUrl: 'https://example.com', websiteFetch: 'pending' },
      a.companyId,
    );
    const ready = await db.saveStrategyWebsite(a, 'https://example.com', {
      status: 'ready',
      text: 'Website evidence',
      source: {
        url: 'https://example.com',
        title: 'Company',
        accessedAt: now.toISOString(),
        snippet: 'Website evidence',
      },
    });
    const update = jest.spyOn(mongoose.models.StrategyCompany, 'findOneAndUpdate');
    const result = await db.saveStrategyProfile(a, { profileSummary: prose, industry: 'Retail' });
    expect(result.ok).toBe(true);
    const write = update.mock.calls[0][1];
    expect(write).toEqual({ $set: { profileSummary: prose, industry: 'Retail' } });
    if (result.ok) {
      expect(result.value.ownerDescription).toBe(companyData.ownerDescription);
      expect(result.value.websiteText).toBe('Website evidence');
      expect(result.value.websiteSourceId).toBe(ready!.websiteSourceId);
      expect(result.value.websiteFetch).toBe('ready');
    }
    update.mockRestore();
  });
  it('binds once per owner/tenant/conversation and never rebinds after a company switch', async () => {
    const conversationId = '550e8400-e29b-41d4-a716-446655440000';
    expect(await db.bindStrategyConversation(a, conversationId)).toEqual({
      ok: true,
      value: a.companyId,
    });
    expect(await db.bindStrategyConversation(a, conversationId)).toEqual({
      ok: true,
      value: a.companyId,
    });
    expect(await db.bindStrategyConversation(b, conversationId)).toEqual({
      ok: false,
      error: { code: 'COMPANY_CHANGED' },
    });
    expect(await mongoose.models.StrategyBinding.countDocuments({ ownerId, conversationId })).toBe(
      1,
    );
    const [binding] = await db.listStrategyRecords(a, 'binding', { limit: 1 });
    expect(String(binding?.companyId)).toBe(a.companyId);
    expect(
      await db.bindStrategyConversation({ ...a, ownerId: 'f'.repeat(24) }, conversationId),
    ).toEqual({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await db.saveStrategyRecord(b, 'binding', { conversationId })).toEqual({
      ok: false,
      error: { code: 'BINDING_REQUIRED' },
    });
  });

  it('generic saves cannot open/close a round or forge OwnerText quotes', async () => {
    const data: StrategyData<'round'> = {
      weekOf: '2026-10-26',
      closesAt: '2026-11-01T16:59:59.000Z',
      questions: [],
      status: 'draft',
    };
    for (const status of ['open', 'closed'] as const) {
      expect(await db.saveStrategyRecord(a, 'round', { ...data, status })).toEqual({
        ok: false,
        error: { code: 'OWNER_DECISION_REQUIRED' },
      });
    }
    const draft = await save('round', data);
    expect(await db.saveStrategyRecord(a, 'round', { ...data, status: 'open' }, draft.id)).toEqual({
      ok: false,
      error: { code: 'OWNER_DECISION_REQUIRED' },
    });
    const forged = {
      text: 'Owner said this',
      provenance: { kind: 'owner' as const, quote: 'Different text', saidAt: now.toISOString() },
    };
    expect(
      await db.saveStrategyRecord(a, 'notebook', {
        type: 'fact',
        text: forged,
        date: now.toISOString(),
        status: 'active',
      }),
    ).toEqual({ ok: false, error: { code: 'OWNER_QUOTE_MISMATCH' } });
    expect((await db.getStrategyRecord(a, 'round', draft.id))?.status).toBe('draft');
  });

  it('batch validation rejects foreign sources, heads, rounds and owner decision references', async () => {
    const source = await save(
      'source',
      { url: 'https://example.com', title: 'Source', accessedAt: now.toISOString(), snippet: '' },
      b,
    );
    const head = await save('head', { name: 'Lan', role: 'Sales', active: true }, b);
    const round = await save(
      'round',
      {
        weekOf: '2026-10-26',
        status: 'draft',
        closesAt: '2026-11-01T16:59:59.000Z',
        questions: [],
      },
      b,
    );
    for (const input of [
      [{ provenance: { kind: 'web', sourceId: source.id } }],
      [{ provenance: { kind: 'estimate', inputSourceIds: [source.id] } }],
      [{ headId: head.id }],
      [{ roundId: round.id }],
      [{ decisionRef: { kind: 'strategy', id: source.id } }],
    ])
      expect(await db.validateStrategyReferences(a, input)).toBe(false);
    expect(
      await db.validateStrategyReferences({ ...a, ownerId: 'f'.repeat(24) }, [
        { sourceId: source.id },
      ]),
    ).toBe(false);
  });
  it('saves website results in scope without overwriting owner edits and ignores stale URLs', async () => {
    const company = await db.getStrategyCompany(a);
    const {
      id: _id,
      companyId: _companyId,
      ownerId: _ownerId,
      tenantId: _tenantId,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...data
    } = company!;
    value(
      await db.saveStrategyRecord(
        a,
        'company',
        { ...data, websiteUrl: 'https://example.com', websiteFetch: 'pending' },
        a.companyId,
      ),
    );
    expect(
      await db.saveStrategyWebsite({ ...a, ownerId: 'f'.repeat(24) }, 'https://example.com', {
        status: 'failed',
        code: 'DNS',
      }),
    ).toBeNull();
    expect(
      await db.saveStrategyWebsite({ ...a, tenantId: 'foreign' }, 'https://example.com', {
        status: 'failed',
        code: 'DNS',
      }),
    ).toBeNull();
    expect(
      await db.saveStrategyWebsite(a, 'https://old.example', {
        status: 'ready',
        text: 'Old evidence',
        source: {
          url: 'https://old.example',
          title: 'Old',
          accessedAt: now.toISOString(),
          snippet: 'Old',
        },
      }),
    ).toBeNull();
    expect(await db.listStrategyRecords(a, 'source', { limit: 50 })).toHaveLength(0);
    await mongoose.models.StrategyCompany.updateOne(
      { _id: a.companyId, ...a },
      {
        $set: {
          ownerDescription: 'New owner fallback',
          ownerProvenance: strategyOwnerText('New owner fallback', now).provenance,
        },
      },
    );
    const saved = await db.saveStrategyWebsite(a, 'https://example.com', {
      status: 'ready',
      text: 'Website evidence',
      source: {
        url: 'https://example.com/',
        title: 'Company',
        accessedAt: now.toISOString(),
        snippet: 'Website evidence',
      },
    });
    expect(saved).toMatchObject({
      websiteFetch: 'ready',
      websiteText: 'Website evidence',
      ownerDescription: 'New owner fallback',
    });
    expect(await db.listStrategyRecords(a, 'source', { limit: 50 })).toHaveLength(1);
    expect(await db.getStrategyRecord(b, 'source', saved?.websiteSourceId)).toBeNull();
    expect(
      await db.saveStrategyWebsite(a, 'https://example.com', { status: 'failed', code: 'DNS' }),
    ).toBeNull();
    const pending = await db.saveStrategyWebsite(a, 'https://example.com', { status: 'pending' });
    expect(pending).toMatchObject({ websiteFetch: 'pending', websiteText: 'Website evidence' });
    expect(pending?.websiteSourceId).toBe(saved?.websiteSourceId);
    const failed = await db.saveStrategyWebsite(a, 'https://example.com', {
      status: 'failed',
      code: 'TIMEOUT',
    });
    expect(failed).toMatchObject({
      websiteFetch: 'failed',
      websiteFetchCode: 'TIMEOUT',
      websiteText: 'Website evidence',
      ownerDescription: 'New owner fallback',
    });
    expect(failed?.websiteSourceId).toBe(saved?.websiteSourceId);
    expect(
      (await db.saveStrategyWebsite(a, 'https://example.com', { status: 'pending' }))
        ?.websiteFetchCode,
    ).toBeUndefined();
    const replacement = await db.saveStrategyWebsite(a, 'https://example.com', {
      status: 'ready',
      text: 'Fresh evidence',
      source: {
        url: 'https://example.com',
        title: 'Fresh',
        accessedAt: now.toISOString(),
        snippet: 'Fresh',
      },
    });
    expect(replacement?.websiteText).toBe('Fresh evidence');
    expect(replacement?.websiteSourceId).not.toBe(saved?.websiteSourceId);
  });

  it('cleans up the inserted Source when the URL changes between lookup and conditional write (T-6)', async () => {
    value(await db.patchStrategyCompany(a, { websiteUrl: 'https://example.com' }, undefined, now));
    const companyModel = mongoose.models.StrategyCompany;
    const update = companyModel.findOneAndUpdate.bind(companyModel);
    const race = jest.spyOn(companyModel, 'findOneAndUpdate').mockImplementationOnce(
      (...args) =>
        ({
          lean: async () => {
            await companyModel.updateOne(
              { _id: a.companyId },
              { $set: { websiteUrl: 'https://changed.example' } },
            );
            return update(...args).lean();
          },
        }) as never,
    );
    try {
      expect(
        await db.saveStrategyWebsite(a, 'https://example.com', {
          status: 'ready',
          text: 'Stale evidence',
          source: {
            url: 'https://example.com',
            title: 'Stale',
            accessedAt: now.toISOString(),
            snippet: 'Stale',
          },
        }),
      ).toBeNull();
      expect(race).toHaveBeenCalled();
      expect(await db.listStrategyRecords(a, 'source', { limit: 50 })).toEqual([]);
      expect((await db.getStrategyCompany(a))?.websiteSourceId).toBeUndefined();
    } finally {
      race.mockRestore();
    }
  });

  it('preserves a fetch result saved after the owner read and rejects a competing URL edit (S-4/T-6)', async () => {
    value(await db.patchStrategyCompany(a, { websiteUrl: 'https://example.com' }, undefined, now));
    const ownerSnapshot = (await db.getStrategyCompany(a))!;
    const ready = await db.saveStrategyWebsite(a, ownerSnapshot.websiteUrl!, {
      status: 'ready',
      text: 'Just saved',
      source: {
        url: 'https://example.com',
        title: 'Saved',
        accessedAt: now.toISOString(),
        snippet: 'Saved',
      },
    });
    const patched = value(
      await db.patchStrategyCompany(
        a,
        { name: 'Edited', ownerDescription: 'Owner edit' },
        ownerSnapshot.websiteUrl,
        now,
      ),
    );
    expect(patched).toMatchObject({
      name: 'Edited',
      websiteText: 'Just saved',
      websiteFetch: 'ready',
      websiteSourceId: ready?.websiteSourceId,
    });
    value(
      await db.patchStrategyCompany(
        a,
        { websiteUrl: 'https://new.example' },
        ownerSnapshot.websiteUrl,
        now,
      ),
    );
    expect(
      await db.patchStrategyCompany(
        a,
        { websiteUrl: 'https://stale.example' },
        ownerSnapshot.websiteUrl,
        now,
      ),
    ).toMatchObject({ error: { code: 'WEBSITE_CHANGED' } });
    const latest = await db.getStrategyCompany(a);
    expect(latest).toMatchObject({
      websiteUrl: 'https://new.example',
      websiteText: '',
      websiteFetch: 'pending',
    });
    expect(latest?.websiteSourceId).toBeUndefined();
    expect(
      await db.patchStrategyCompany(
        { ...a, ownerId: 'f'.repeat(24) },
        { name: 'Foreign' },
        undefined,
        now,
      ),
    ).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('validates bounded website results before inserting a Source and propagates operational errors', async () => {
    const {
      id: _id,
      companyId: _companyId,
      ownerId: _ownerId,
      tenantId: _tenantId,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...data
    } = (await db.getStrategyCompany(a))!;
    value(
      await db.saveStrategyRecord(
        a,
        'company',
        { ...data, websiteUrl: 'https://example.com', websiteFetch: 'pending' },
        a.companyId,
      ),
    );
    await expect(
      db.saveStrategyWebsite(a, 'https://example.com', {
        status: 'ready',
        text: 'x'.repeat(20001),
        source: {
          url: 'https://example.com',
          title: 'Company',
          accessedAt: now.toISOString(),
          snippet: 'Evidence',
        },
      }),
    ).rejects.toBeInstanceOf(z.ZodError);
    await expect(
      db.saveStrategyWebsite(a, 'https://example.com', {
        status: 'failed',
        code: 'secret error message',
      }),
    ).rejects.toBeInstanceOf(z.ZodError);
    expect(await db.listStrategyRecords(a, 'source', { limit: 50 })).toHaveLength(0);
    jest.spyOn(mongoose.models.StrategyCompany, 'findOneAndUpdate').mockImplementationOnce(() => {
      throw new Error('DB unavailable');
    });
    await expect(
      db.saveStrategyWebsite(a, 'https://example.com', { status: 'failed', code: 'DNS' }),
    ).rejects.toThrow('DB unavailable');
  });

  it('registers all models, bounds storage arrays and starts domain indexes with companyId', () => {
    for (const [name, model] of Object.entries(mongoose.models)) {
      if (name === 'StrategyOwnerState') {
        continue;
      }
      for (const [index] of model.schema.indexes()) {
        if (name === 'StrategyCompany' && Object.keys(index)[0] === 'ownerId') {
          continue;
        }
        if (name === 'StrategyBinding' && 'conversationId' in index && 'tenantId' in index) {
          continue;
        }
        expect(Object.keys(index)[0]).toBe('companyId');
      }
    }
    const invalid = new mongoose.models.StrategyToday({
      ...a,
      date: '2026-10-27',
      items: Array(4).fill({}),
      keyNumbers: [],
    });
    expect(invalid.validateSync()).toBeDefined();
  });

  it('selects the first company, changes only to owned companies and preserves independent data', async () => {
    expect(await db.getStrategySelection({ ownerId })).toBe(a.companyId);
    expect(await db.setStrategySelection(b)).toBe(true);
    expect(await db.getStrategySelection({ ownerId })).toBe(b.companyId);
    expect(await db.setStrategySelection({ ...a, ownerId: 'b'.repeat(24) })).toBe(false);
    expect(await db.getStrategySelection({ ownerId })).toBe(b.companyId);
  });

  it('denies foreign owners and foreign nested resource ids for reads, writes and deletes', async () => {
    const rule = await save('rule', {
      ifText: prose,
      thenText: prose,
      earlySignal: prose,
      watcherName: 'Lan',
      status: 'watching',
    });
    const foreign = { ...a, ownerId: 'b'.repeat(24) };
    expect(await db.getStrategyCompany(foreign)).toBeNull();
    expect(await db.getStrategyRecord(foreign, 'rule', rule.id)).toBeNull();
    expect(await db.getStrategyRecord(b, 'rule', rule.id)).toBeNull();
    expect(await db.listStrategyRecords(foreign, 'rule', { limit: 50 })).toEqual([]);
    expect(
      await db.saveStrategyRecord(
        b,
        'rule',
        {
          ifText: prose,
          thenText: prose,
          earlySignal: prose,
          watcherName: 'Lan',
          status: 'retired',
        },
        rule.id,
      ),
    ).toEqual({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await db.deleteStrategyRecord(b, 'rule', rule.id)).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    expect((await db.getStrategyRecord(a, 'rule', rule.id))?.status).toBe('watching');
  });

  it('separates exact tenant partitions even for the same owner', async () => {
    const tenant = await tenantStorage.run({ tenantId: 'other' }, async () =>
      value(await db.createStrategyCompany({ ownerId, tenantId: 'other' }, companyData)),
    );
    expect(await db.getStrategyCompany({ ownerId, companyId: tenant.id })).toBeNull();
    expect(
      await tenantStorage.run({ tenantId: 'other' }, async () =>
        db.getStrategyCompany({ ...a, tenantId: 'other' }),
      ),
    ).toBeNull();
    expect(await db.listStrategyCompanies({ ownerId }, 100)).toHaveLength(2);
  });

  it('rejects missing provenance, foreign web/estimate references and mismatched company_data before persistence', async () => {
    const source = await save(
      'source',
      {
        url: 'https://example.com',
        title: 'Khảo sát',
        accessedAt: now.toISOString(),
        snippet: 'Có 12 khách',
      },
      b,
    );
    const market = (provenance: object) => ({
      tiers: {
        total: { value: 12, unit: 'khách', year: 2026, note: prose, provenance },
        reachable: null,
        winnable_this_year: null,
      },
      targetCustomers: [],
      lossLog: [],
    });
    for (const provenance of [
      { kind: 'web', sourceId: source.id },
      { kind: 'estimate', method: 'Khảo sát', inputSourceIds: [source.id] },
    ]) {
      expect(
        await db.saveStrategyRecord(
          a,
          'market',
          strategyDataSchemas.market.parse(market(provenance)),
        ),
      ).toEqual({ ok: false, error: { code: 'INVALID_REFERENCE' } });
    }
    await expectZod(
      db.saveStrategyRecord(a, 'market', market({}) as StrategyData<'market'>),
      ['tiers', 'total', 'provenance', 'kind'],
      'invalid_union_discriminator',
    );
    const head = await save('head', { name: 'Lan', role: 'Bán hàng', active: true });
    expect(
      await db.saveStrategyRecord(
        a,
        'market',
        strategyDataSchemas.market.parse(
          market({
            kind: 'company_data',
            headId: head.id,
            speakerName: 'Người khác',
            saidAt: now.toISOString(),
          }),
        ),
      ),
    ).toEqual({ ok: false, error: { code: 'INVALID_REFERENCE' } });
    expect(await db.getStrategyRecord(a, 'market')).toBeNull();
  });

  it('rejects foreign goal, head, round and Today references', async () => {
    const foreignHead = await save('head', { name: 'Lan', role: 'Bán hàng', active: true }, b);
    expect(
      await db.saveStrategyRecord(a, 'round', {
        weekOf: '2026-10-26',
        closesAt: '2026-11-01T16:59:59.999Z',
        status: 'draft',
        questions: [{ headId: foreignHead.id, items: [{ id: 'c'.repeat(24), text: prose }] }],
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_REFERENCE' } });
    expect(await db.proposeStrategyPage(a, { goals: ['d'.repeat(24)] }, now)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_REFERENCE' },
    });
    expect(
      await db.saveStrategyRecord(a, 'summary', {
        roundId: 'd'.repeat(24),
        perGoal: [],
        flags: [],
        ownerDecisions: [],
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_REFERENCE' } });
    expect(
      await db.saveStrategyRecord(a, 'today', {
        date: '2026-10-27',
        keyNumbers: [],
        items: [
          {
            id: 'c'.repeat(24),
            title: prose,
            recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
            actionLabel: 'Xem',
            ref: { kind: 'round', id: 'd'.repeat(24) },
            status: 'open',
          },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_REFERENCE' } });
  });

  it('falls back by business date without selecting a future board', async () => {
    await save('today', { date: '2026-10-25', items: [], keyNumbers: [] });
    await save('today', { date: '2026-10-29', items: [], keyNumbers: [] });
    expect((await db.getStrategyToday(a, '2026-10-27'))?.date).toBe('2026-10-25');
    expect(await db.getStrategyToday(a, '2026-10-24')).toBeNull();
    expect(await db.getStrategyToday(b, '2026-10-27')).toBeNull();
  });

  it('promotes proposals atomically without erasing decided content in other parts', async () => {
    const page = value(await db.proposeStrategyPage(a, { bottleneck: prose }, now));
    value(
      await db.transitionStrategyRecord(
        a,
        'page',
        page.id,
        { kind: 'page_decide', parts: ['bottleneck'] },
        now,
      ),
    );
    value(
      await db.proposeStrategyPage(a, { bottleneck: { text: 'Đề xuất mới', numbers: [] } }, now),
    );
    expect(
      await db.transitionStrategyRecord(
        a,
        'page',
        page.id,
        { kind: 'page_decide', parts: ['bottleneck', 'direction'] },
        now,
      ),
    ).toMatchObject({ ok: false });
    expect((await db.getStrategyRecord(a, 'page'))?.bottleneck.decided?.content).toEqual(prose);
    expect(
      await db.transitionStrategyRecord(
        a,
        'page',
        page.id,
        { kind: 'page_decide', parts: ['bottleneck'] },
        now,
      ),
    ).toEqual({ ok: true, value: true });
    const result = await db.getStrategyRecord(a, 'page');
    expect(result?.bottleneck.proposal).toBeUndefined();
    expect(result?.bottleneck.decided).toEqual({
      content: { text: 'Đề xuất mới', numbers: [] },
      decidedAt: now.toISOString(),
      decidedBy: ownerId,
    });
    expect(
      await db.transitionStrategyRecord(
        a,
        'page',
        page.id,
        { kind: 'page_decide', parts: ['bottleneck'] },
        now,
      ),
    ).toMatchObject({ ok: false, error: { code: 'ALREADY_DECIDED' } });
  });

  it('allows only one competing option decision and hides cross-company transitions', async () => {
    const choice = { summary: prose, cost: prose, gain: prose, risk: prose };
    const options = await save('options', {
      question: prose,
      options: [
        { ...choice, label: 'A' },
        { ...choice, label: 'B' },
      ],
      recommended: 'A',
      status: 'proposed',
    });
    expect(
      await db.transitionStrategyRecord(b, 'options', options.id, { kind: 'option_reject' }, now),
    ).toMatchObject({ error: { code: 'NOT_FOUND' } });
    const results = await Promise.all(
      ['A', 'B'].map((label) =>
        db.transitionStrategyRecord(
          a,
          'options',
          options.id,
          { kind: 'option_decide', label: label as 'A' | 'B' },
          now,
        ),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, error: { code: 'ALREADY_DECIDED' } },
    ]);
  });

  it('enforces unique weeks, one open round and draft-only edits', async () => {
    const first = await save('round', {
      weekOf: '2026-10-26',
      closesAt: '2026-11-01T16:59:59.999Z',
      status: 'draft',
      questions: [],
    });
    const next = await save('round', {
      weekOf: '2026-11-02',
      closesAt: '2026-11-08T16:59:59.999Z',
      status: 'draft',
      questions: [],
    });
    expect(
      await db.saveStrategyRecord(
        a,
        'round',
        strategyDataSchemas.round.parse({
          weekOf: '2026-10-26',
          closesAt: first.closesAt,
          status: 'draft',
          questions: [],
        }),
      ),
    ).toMatchObject({ error: { code: 'ROUND_EXISTS' } });
    expect(
      await db.transitionStrategyRecord(a, 'round', first.id, { kind: 'round_open' }, now),
    ).toMatchObject({ ok: true });
    expect(
      await db.transitionStrategyRecord(a, 'round', next.id, { kind: 'round_open' }, now),
    ).toMatchObject({ error: { code: 'OPEN_ROUND_EXISTS' } });
    expect(
      await db.saveStrategyRecord(
        a,
        'round',
        { weekOf: first.weekOf, closesAt: first.closesAt, status: 'draft', questions: [] },
        first.id,
      ),
    ).toMatchObject({ error: { code: 'ROUND_NOT_DRAFT' } });
    expect(await db.deleteStrategyRecord(a, 'round', first.id)).toMatchObject({
      error: { code: 'ROUND_NOT_DRAFT' },
    });
    expect(
      await db.transitionStrategyRecord(a, 'round', first.id, { kind: 'round_close' }, now),
    ).toMatchObject({ ok: true });
  });

  it('archives the oldest active notes beyond the product cap and retains owner attribution', async () => {
    const entries = Array.from({ length: 200 }, (_, index) => ({
      ...a,
      type: 'owner_claim',
      text: strategyOwnerText(`Khách ${index}`, now),
      date: new Date(now.valueOf() + index),
      status: 'active',
    }));
    await mongoose.models.StrategyNotebook.insertMany(entries);
    const note = await save('notebook', {
      type: 'owner_claim',
      text: strategyOwnerText('Khách 201', now),
      date: new Date(now.valueOf() + 201).toISOString(),
      status: 'active',
    });
    expect(await mongoose.models.StrategyNotebook.countDocuments({ ...a, status: 'active' })).toBe(
      200,
    );
    expect(
      await mongoose.models.StrategyNotebook.countDocuments({ ...a, status: 'archived' }),
    ).toBe(1);
    expect(note.text).toEqual(strategyOwnerText('Khách 201', now));
  });

  it('propagates database failures instead of returning absence', async () => {
    jest.spyOn(mongoose.models.StrategyCompany, 'findOne').mockImplementationOnce(() => {
      throw new Error('sensitive query');
    });
    await expect(db.getStrategyCompany(a)).rejects.toThrow('sensitive query');
  });

  it('preserves decisions when proposals change and refuses advisor approval fields', async () => {
    const page = value(await db.proposeStrategyPage(a, { bottleneck: prose }, now));
    value(
      await db.transitionStrategyRecord(
        a,
        'page',
        page.id,
        { kind: 'page_decide', parts: ['bottleneck'] },
        now,
      ),
    );
    const updated = value(
      await db.proposeStrategyPage(a, { bottleneck: { text: 'Hướng mới', numbers: [] } }, now),
    );
    expect(updated.bottleneck.decided?.content).toEqual(prose);
    expect(updated.bottleneck.proposal?.content).toEqual({ text: 'Hướng mới', numbers: [] });
    await expectZod(
      db.proposeStrategyPage(a, { decidedBy: ownerId } as never, now),
      [],
      'unrecognized_keys',
    );
  });

  it('keeps an approved goal target intact while other draft goals can still be edited', async () => {
    const signed = {
      id: 'c'.repeat(24),
      title: prose,
      metric: 'Khách',
      target: {
        value: 100,
        unit: 'khách',
        provenance: { kind: 'estimate' as const, method: 'Khảo sát' },
      },
      deadline: '2026-12-31',
      ownerName: 'Lan',
      status: 'unknown' as const,
    };
    const draft = { ...signed, id: 'd'.repeat(24) };
    await save('goals', { goals: [signed, draft] });
    const page = value(await db.proposeStrategyPage(a, { goals: [signed.id] }, now));
    value(
      await db.transitionStrategyRecord(
        a,
        'page',
        page.id,
        { kind: 'page_decide', parts: ['goals'] },
        now,
      ),
    );
    const revisedDraft = { ...draft, deadline: '2026-11-30' };
    await save('goals', { goals: [signed, revisedDraft] });

    expect(
      await db.saveStrategyRecord(a, 'goals', {
        goals: [{ ...signed, target: { ...signed.target, value: 120 } }, revisedDraft],
      }),
    ).toMatchObject({ ok: false, error: { code: 'OWNER_DECISION_REQUIRED' } });
    expect((await db.getStrategyRecord(a, 'goals'))?.goals).toEqual([signed, revisedDraft]);
    const updated = await save('goals', {
      goals: [{ ...signed, status: 'on_track', progress: { done: 2, total: 3 } }, revisedDraft],
    });
    expect(updated.goals[0]).toMatchObject({ target: { value: 100 }, status: 'on_track' });
    expect(updated).not.toHaveProperty('goalDecisionRevision');
  });

  it('rejects a stale goal write when the owner approves between validation and persistence', async () => {
    const goal = {
      id: 'c'.repeat(24),
      title: prose,
      metric: 'Khách',
      target: {
        value: 100,
        unit: 'khách',
        provenance: { kind: 'estimate' as const, method: 'Khảo sát' },
      },
      deadline: '2026-12-31',
      ownerName: 'Lan',
      status: 'unknown' as const,
    };
    await save('goals', { goals: [goal] });
    const goalsModel = mongoose.models.StrategyGoals;
    const update = goalsModel.findOneAndUpdate.bind(goalsModel);
    const race = jest.spyOn(goalsModel, 'findOneAndUpdate').mockImplementationOnce(
      (...args) =>
        ({
          lean: async () => {
            const page = value(await db.proposeStrategyPage(a, { goals: [goal.id] }, now));
            value(
              await db.transitionStrategyRecord(
                a,
                'page',
                page.id,
                { kind: 'page_decide', parts: ['goals'] },
                now,
              ),
            );
            return update(...args).lean();
          },
        }) as never,
    );
    try {
      expect(
        await db.saveStrategyRecord(a, 'goals', { goals: [{ ...goal, ownerName: 'Mai' }] }),
      ).toMatchObject({
        ok: false,
        error: { code: 'OWNER_DECISION_REQUIRED' },
      });
      expect((await db.getStrategyRecord(a, 'goals'))?.goals[0].ownerName).toBe('Lan');
    } finally {
      race.mockRestore();
    }
  });

  it('bounds goals atomically, prevents removal of referenced goals and changes Today status once', async () => {
    const goal = {
      id: 'c'.repeat(24),
      title: prose,
      metric: 'Khách',
      target: {
        value: 12,
        unit: 'khách',
        provenance: { kind: 'estimate' as const, method: 'Khảo sát' },
      },
      deadline: '2026-12-31',
      ownerName: 'Lan',
      status: 'unknown' as const,
    };
    await save('goals', { goals: [goal] });
    const board = await save('today', {
      date: '2026-10-27',
      keyNumbers: [],
      items: [
        {
          id: 'd'.repeat(24),
          title: prose,
          recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
          actionLabel: 'Xem',
          ref: { kind: 'goal', id: goal.id },
          status: 'open',
        },
      ],
    });
    expect(await db.saveStrategyRecord(a, 'goals', { goals: [] })).toMatchObject({
      error: { code: 'REFERENCED' },
    });
    await expectZod(
      db.saveStrategyRecord(a, 'goals', { goals: Array(4).fill(goal) }),
      ['goals'],
      'too_big',
    );
    expect(
      await db.transitionStrategyRecord(
        a,
        'today',
        board.id,
        { kind: 'today_status', itemId: board.items[0].id, status: 'done' },
        now,
      ),
    ).toMatchObject({ ok: true });
    expect(
      await db.transitionStrategyRecord(
        a,
        'today',
        board.id,
        { kind: 'today_status', itemId: board.items[0].id, status: 'dismissed' },
        now,
      ),
    ).toMatchObject({ error: { code: 'ITEM_NOT_OPEN' } });
    expect((await db.getStrategyToday(a, '2026-10-27'))?.items[0].status).toBe('done');
  });

  it('enforces company/head product caps and excludes stored token material from DTOs', async () => {
    const heads = Array.from({ length: 50 }, () => ({
      ...a,
      name: 'Lan',
      role: 'Bán hàng',
      active: true,
    }));
    await mongoose.models.StrategyHead.insertMany(heads);
    expect(
      await db.saveStrategyRecord(a, 'head', { name: 'Hà', role: 'Bán hàng', active: true }),
    ).toMatchObject({ error: { code: 'LIMIT_REACHED' } });
    const head = await mongoose.models.StrategyHead.findOne(a);
    await mongoose.models.StrategyHead.updateOne(
      { ...a, _id: head!._id },
      { $set: { tokenHash: 'e'.repeat(64), tokenExpiresAt: now } },
    );
    const dto = await db.getStrategyRecord(a, 'head', String(head!._id));
    expect(dto).not.toHaveProperty('tokenHash');
    expect(dto).not.toHaveProperty('tokenExpiresAt');
    for (let index = 0; index < 18; index++) {
      value(await db.createStrategyCompany({ ownerId }, companyData));
    }
    expect(await db.createStrategyCompany({ ownerId }, companyData)).toMatchObject({
      error: { code: 'LIMIT_REACHED' },
    });
  });
});

async function expectZod(
  promise: Promise<unknown>,
  path: (string | number)[],
  code: string,
): Promise<void> {
  const error: unknown = await promise.catch((failure: unknown) => failure);
  expect(error).toBeInstanceOf(z.ZodError);
  expect((error as z.ZodError).issues).toEqual(
    expect.arrayContaining([expect.objectContaining({ path, code })]),
  );
}

describe('B1 review regressions', () => {
  it('matches goal references within the same Today item (N-4)', async () => {
    const removedId = 'c'.repeat(24);
    const retainedId = 'd'.repeat(24);
    const goal = (id: string): StrategyData<'goals'>['goals'][number] => ({
      id,
      title: prose,
      metric: 'Khách',
      target: { value: 12, unit: 'khách', provenance: { kind: 'estimate', method: 'Khảo sát' } },
      deadline: '2026-12-31',
      ownerName: 'Lan',
      status: 'unknown',
    });
    await save('goals', { goals: [goal(removedId), goal(retainedId)] });
    await mongoose.models.StrategyNotebook.create({
      ...a,
      _id: removedId,
      type: 'fact',
      text: prose,
      date: now,
      status: 'active',
    });
    const item = {
      title: prose,
      recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
      actionLabel: 'Xem',
      status: 'open' as const,
    };
    await save('today', {
      date: '2026-10-27',
      keyNumbers: [],
      items: [
        { ...item, id: 'e'.repeat(24), ref: { kind: 'goal', id: retainedId } },
        { ...item, id: 'f'.repeat(24), ref: { kind: 'notebook', id: removedId } },
      ],
    });
    expect((await db.saveStrategyRecord(a, 'goals', { goals: [goal(retainedId)] })).ok).toBe(true);
  });
  const draft = (weekOf = '2026-10-26'): StrategyData<'round'> => ({
    weekOf,
    closesAt: new Date(Date.parse(`${weekOf}T00:00:00+07:00`) + 6 * 86400000).toISOString(),
    status: 'draft',
    questions: [],
  });
  const market = (provenance: object) =>
    strategyDataSchemas.market.parse({
      tiers: {
        total: { value: 12, unit: 'm2', year: 2026, note: prose, provenance },
        reachable: null,
        winnable_this_year: null,
      },
      targetCustomers: [],
      lossLog: [],
    });

  it('rebuilds dropped round indexes with autoIndex disabled before competing opens (BLK-1/T-2)', async () => {
    const first = await save('round', draft());
    const second = await save('round', draft('2026-11-02'));
    await mongoose.models.StrategyRound.collection.dropIndexes();
    const fresh = createStrategyMethods(mongoose);
    const results = await Promise.all(
      [first, second].map((round) =>
        fresh.transitionStrategyRecord(a, 'round', round.id, { kind: 'round_open' }, now),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, error: { code: 'OPEN_ROUND_EXISTS' } },
    ]);
  });

  it('selects open rounds ahead of drafts, then the latest nonfuture week (BLK-2)', async () => {
    const first = await save('round', draft());
    await db.transitionStrategyRecord(a, 'round', first.id, { kind: 'round_open' }, now);
    await save('round', draft('2026-11-02'));
    expect((await db.getStrategyCurrentRound(a, '2026-10-26'))?.id).toBe(first.id);
    await db.transitionStrategyRecord(a, 'round', first.id, { kind: 'round_close' }, now);
    expect((await db.getStrategyCurrentRound(a, '2026-10-26'))?.id).toBe(first.id);
    expect(await db.getStrategyCurrentRound(a, '2026-10-19')).toBeNull();
    expect(await db.getStrategyCurrentRound(b, '2026-11-02')).toBeNull();
  });

  it('accepts same-company web, estimate and matching answer attribution with equivalent ISO times (T-3/N-5)', async () => {
    const source = await save('source', {
      url: 'https://example.com',
      title: 'Khảo sát',
      accessedAt: now.toISOString(),
      snippet: '',
    });
    for (const provenance of [
      { kind: 'web', sourceId: source.id },
      { kind: 'estimate', method: 'Khảo sát', inputSourceIds: [source.id] },
    ]) {
      expect((await db.saveStrategyRecord(a, 'market', market(provenance))).ok).toBe(true);
    }
    const head = await save('head', { name: 'Lan', role: 'Bán hàng', active: true });
    const questionId = 'e'.repeat(24);
    const round = await save('round', {
      ...draft(),
      questions: [{ headId: head.id, items: [{ id: questionId, text: prose }] }],
    });
    const answer = await save('answer', {
      roundId: round.id,
      headId: head.id,
      answers: [{ questionId, text: 'Có khách' }],
      submittedAt: now.toISOString(),
    });
    const provenance = {
      kind: 'company_data',
      headId: head.id,
      speakerName: 'Lan',
      saidAt: '2026-10-27T03:00:00Z',
    };
    for (const input of [provenance, { ...provenance, answerId: answer.id }]) {
      expect((await db.saveStrategyRecord(a, 'market', market(input))).ok).toBe(true);
    }
    const headReads = jest.spyOn(mongoose.models.StrategyHead, 'find');
    const answerReads = jest.spyOn(mongoose.models.StrategyAnswer, 'find');
    try {
      const base = market(provenance);
      const many = strategyDataSchemas.market.parse({
        ...base,
        tiers: {
          ...base.tiers,
          total: {
            ...base.tiers.total,
            note: {
              text: Array.from({ length: 32 }, (_, index) => `{${index}}`).join(' '),
              numbers: Array.from({ length: 32 }, () => ({ value: 12, unit: 'm2', provenance })),
            },
          },
        },
      });
      expect((await db.saveStrategyRecord(a, 'market', many)).ok).toBe(true);
      expect(headReads).toHaveBeenCalledTimes(1);
      expect(answerReads).toHaveBeenCalledTimes(1);
    } finally {
      headReads.mockRestore();
      answerReads.mockRestore();
    }
    expect(
      await db.saveStrategyRecord(
        a,
        'market',
        market({ ...provenance, saidAt: '2026-10-27T04:00:00Z' }),
      ),
    ).toMatchObject({ error: { code: 'INVALID_REFERENCE' } });
  });

  it('refuses generic page/option approval writes and preserves completed Today items (SF-2)', async () => {
    expect(
      await db.saveStrategyRecord(a, 'page', {
        bottleneck: {},
        direction: {},
        notDoing: {},
        goals: {},
      }),
    ).toMatchObject({ error: { code: 'PROPOSAL_REQUIRED' } });
    const choice = { summary: prose, cost: prose, gain: prose, risk: prose };
    const input: StrategyData<'options'> = {
      question: prose,
      options: [
        { ...choice, label: 'A' },
        { ...choice, label: 'B' },
      ],
      recommended: 'A',
      status: 'proposed',
    };
    const option = await save('options', input);
    expect(
      await db.saveStrategyRecord(a, 'options', {
        ...input,
        status: 'decided',
        decidedLabel: 'A',
        decidedBy: ownerId,
        decidedAt: now.toISOString(),
      }),
    ).toMatchObject({ error: { code: 'OWNER_DECISION_REQUIRED' } });
    await db.transitionStrategyRecord(
      a,
      'options',
      option.id,
      { kind: 'option_decide', label: 'A' },
      now,
    );
    expect(await db.saveStrategyRecord(a, 'options', input, option.id)).toMatchObject({
      error: { code: 'ALREADY_DECIDED' },
    });
    const boardInput: StrategyData<'today'> = {
      date: '2026-10-27',
      keyNumbers: [],
      items: [
        {
          id: 'e'.repeat(24),
          title: prose,
          recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
          actionLabel: 'Xem',
          ref: { kind: 'options', id: option.id },
          status: 'open',
        },
      ],
    };
    const board = await save('today', boardInput);
    await db.transitionStrategyRecord(
      a,
      'today',
      board.id,
      { kind: 'today_status', itemId: board.items[0].id, status: 'done' },
      now,
    );
    expect((await save('today', boardInput)).items[0].status).toBe('done');
    await Promise.all([save('today', boardInput), save('today', boardInput)]);
    expect((await db.getStrategyToday(a, boardInput.date))?.items[0].status).toBe('done');
    const next = await save('today', { ...boardInput, date: '2026-10-28' });
    await Promise.all([
      db.transitionStrategyRecord(
        a,
        'today',
        next.id,
        { kind: 'today_status', itemId: next.items[0].id, status: 'done' },
        now,
      ),
      save('today', { ...boardInput, date: '2026-10-28' }),
    ]);
    expect((await db.getStrategyToday(a, '2026-10-28'))?.items[0].status).toBe('done');
  });

  it('retries concurrent first singleton upserts (N-6)', async () => {
    const results = await Promise.all(
      Array.from({ length: 4 }, () => db.saveStrategyRecord(a, 'goals', { goals: [] })),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await mongoose.models.StrategyGoals.countDocuments(a)).toBe(1);
    const boards = await Promise.all(
      Array.from({ length: 4 }, () =>
        db.saveStrategyRecord(a, 'today', { date: '2026-10-27', items: [], keyNumbers: [] }),
      ),
    );
    expect(boards.every((result) => result.ok)).toBe(true);
    expect(await mongoose.models.StrategyToday.countDocuments(a)).toBe(1);
  });

  it.each([
    { limit: NaN },
    { limit: 0 },
    { limit: 101 },
    { limit: 1, status: '$ne' },
    { limit: 1, type: 'unknown' },
    { limit: 1, verdict: 'unknown' },
  ])('rejects invalid repository list options %j (N-9)', async (options) => {
    await expect(db.listStrategyRecords(a, 'notebook', options)).rejects.toBeInstanceOf(z.ZodError);
  });

  it('counts active heads and prunes competing creates at 49 (SF-7/T-11)', async () => {
    await mongoose.models.StrategyHead.insertMany(
      Array.from({ length: 49 }, () => ({ ...a, name: 'Lan', role: 'Bán hàng', active: true })),
    );
    const first = await mongoose.models.StrategyHead.findOne(a).lean<{
      _id: mongoose.Types.ObjectId;
    } | null>();
    await db.transitionStrategyRecord(
      a,
      'head',
      String(first!._id),
      { kind: 'head_deactivate' },
      now,
    );
    await save('head', { name: 'Hà', role: 'Bán hàng', active: true });
    // Gate both pre-insert counts so both writers observe the same 49 active heads.
    const original = mongoose.models.StrategyHead.countDocuments.bind(mongoose.models.StrategyHead);
    let arrivals = 0;
    let completed = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const count = jest
      .spyOn(mongoose.models.StrategyHead, 'countDocuments')
      .mockImplementation((...args) => {
        const query = original(...args);
        if (arrivals++ < 2) {
          return {
            then: async (resolve: (value: number) => unknown) => {
              const total = await query;
              if (++completed === 2) {
                release();
              }
              await gate;
              return resolve(total);
            },
          } as never;
        }
        return query;
      });
    const originalCreate = mongoose.models.StrategyHead.create.bind(mongoose.models.StrategyHead);
    let inserted = 0;
    let releaseInserts: () => void = () => undefined;
    const insertGate = new Promise<void>((resolve) => {
      releaseInserts = resolve;
    });
    const create = jest
      .spyOn(mongoose.models.StrategyHead, 'create')
      .mockImplementation(async (...args) => {
        const document = await originalCreate(...args);
        if (++inserted === 2) {
          releaseInserts();
        }
        await insertGate;
        return document;
      });
    let results;
    try {
      results = await Promise.all([
        db.saveStrategyRecord(a, 'head', { name: 'Mai', role: 'Bán hàng', active: true }),
        db.saveStrategyRecord(a, 'head', { name: 'Đào', role: 'Bán hàng', active: true }),
      ]);
    } finally {
      count.mockRestore();
      create.mockRestore();
    }
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({
      error: { code: 'LIMIT_REACHED' },
    });
    expect(await mongoose.models.StrategyHead.countDocuments({ ...a, active: true })).toBe(50);
    expect(
      (await db.listStrategyRecords(a, 'head', { limit: 50 })).every((head) => head.active),
    ).toBe(true);
  });

  it('returns NOT_FOUND after a notebook delete loses a race (N-7)', async () => {
    const note = await save('notebook', {
      type: 'fact',
      text: prose,
      date: now.toISOString(),
      status: 'active',
    });
    jest
      .spyOn(mongoose.models.StrategyNotebook, 'deleteOne')
      .mockResolvedValueOnce({ acknowledged: true, deletedCount: 0 });
    expect(await db.deleteStrategyRecord(a, 'notebook', note.id)).toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
  });
});
