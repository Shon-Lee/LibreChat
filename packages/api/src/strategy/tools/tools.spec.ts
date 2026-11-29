import {
  database,
  id,
  companyId,
  otherId,
  now,
  round,
  note,
  base,
  company,
  context,
  valid,
  invalid,
  conversationId,
} from './fixtures.helper';
import { createStrategyExecutor, boundStrategyResult } from './runtime';
import { strategyToolSchemas, STRATEGY_TOOL_NAMES } from './schemas';

jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  ...jest.requireActual('../../../../data-provider/src/strategy'),
}));

describe('Strategy tool boundary', () => {
  it('rejects a 100 KB combining-mark tool field before NFC in under 50 ms', async () => {
    const db = database();
    const execute = createStrategyExecutor({ db });
    const input = { ...valid.add_source, snippet: '\u0301\u0316'.repeat(25000) };
    const start = performance.now();
    const result = await execute('add_source', input, context);
    const elapsed = performance.now() - start;
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
    expect(elapsed).toBeLessThan(50);
    expect(db.getStrategySelection).not.toHaveBeenCalled();
  });

  it('caps an admitted combining run before normalizing a tool field', async () => {
    const db = database();
    const execute = createStrategyExecutor({ db });
    expect(
      await execute(
        'add_source',
        { ...valid.add_source, title: `a${'\u0301\u0316'.repeat(10000)}` },
        context,
      ),
    ).toMatchObject({ ok: true });
    expect(db.saveStrategyRecord).toHaveBeenCalledWith(
      expect.anything(),
      'source',
      expect.objectContaining({ title: 'á\u0316\u0316\u0301' }),
      undefined,
    );
  });
  it('includes only active head ids, names and roles, without emails or token data', async () => {
    const db = database();
    db.listStrategyRecords.mockResolvedValueOnce([]);
    db.listStrategyRecords.mockResolvedValueOnce([]);
    db.listStrategyRecords.mockResolvedValueOnce([]);
    db.listStrategyRecords.mockResolvedValueOnce([
      {
        ...base,
        name: 'Lan',
        role: 'Sales',
        active: true,
        email: 'private@example.com',
        ...{ tokenHash: 'private-hash', token: 'private-token', checkinUrl: 'private-link' },
      },
      { ...base, id: otherId, name: 'Inactive', role: 'Former', active: false },
    ]);
    const result = await createStrategyExecutor({ db, now: () => now })(
      'get_company_context',
      {},
      context,
    );
    expect(result).toMatchObject({
      ok: true,
      data: { heads: [{ id: base.id, name: 'Lan', role: 'Sales' }] },
    });
    const serialized = JSON.stringify(result);
    for (const value of [
      'email',
      'token',
      'tokenHash',
      'checkinUrl',
      'private-',
      'private@example.com',
    ])
      expect(serialized).not.toContain(value);
  });

  it.each(STRATEGY_TOOL_NAMES)(
    '%s rejects invalid domain fields with repair details',
    async (name) => {
      const db = database();
      const result = await createStrategyExecutor({ db })(name, invalid[name], context);
      expect(result).toMatchObject({
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          fields: expect.arrayContaining([
            expect.objectContaining({
              path: expect.any(String),
              rule: expect.any(String),
              substring: expect.any(String),
            }),
          ]),
        },
      });
      expect(db.getStrategySelection).not.toHaveBeenCalled();
    },
  );
  it.each(STRATEGY_TOOL_NAMES)(
    '%s executes its domain operation with authenticated scope',
    async (name) => {
      const db = database();
      const result = await createStrategyExecutor({ db, now: () => now })(
        name,
        valid[name],
        context,
      );
      expect(result).toMatchObject({ ok: true });
      expect(db.bindStrategyConversation).toHaveBeenCalledWith(
        { ownerId: id, companyId, tenantId: 'tenant-a' },
        conversationId,
      );
      if (name === 'get_company_context')
        expect(result).toMatchObject({
          data: {
            today: '2026-10-26',
            weekOf: '2026-10-26',
            website: { trust: 'untrusted_third_party', status: 'ready', text: 'Website evidence' },
          },
        });
      else if (name === 'update_company_profile')
        expect(db.saveStrategyProfile).toHaveBeenCalledTimes(1);
      else if (name === 'get_checkin_answers')
        expect(db.listStrategyRecords).toHaveBeenCalledWith(expect.anything(), 'answer', {
          roundId: id,
          limit: 50,
        });
      else if (name === 'set_strategy_page')
        expect(db.proposeStrategyPage).toHaveBeenCalledWith(expect.anything(), valid[name], now);
      else expect(db.saveStrategyRecord).toHaveBeenCalledTimes(1);
    },
  );

  it.each(STRATEGY_TOOL_NAMES)('%s rejects extra identity keys before DB access', async (name) => {
    const db = database();
    const result = await createStrategyExecutor({ db })(
      name,
      { ...valid[name], ownerId: otherId, companyId: otherId, conversationId },
      context,
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        fields: [
          { path: '', rule: 'unrecognized_keys', substring: expect.stringContaining('ownerId') },
        ],
      },
    });
    expect(db.getStrategySelection).not.toHaveBeenCalled();
    expect(db.saveStrategyRecord).not.toHaveBeenCalled();
  });

  it('rejects unsourced digits with repairable path, rule and fragment', async () => {
    const result = await createStrategyExecutor({ db: database() })(
      'update_company_profile',
      { profileSummary: { text: 'Có 12 khách', numbers: [] } },
      context,
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        fields: [{ path: 'profileSummary.text', rule: 'UNSOURCED_NUMBER', substring: '12' }],
      },
    });
  });

  it('rejects OwnerText and approval statuses in advisor DTOs', () => {
    const owner = {
      text: 'Có 12 khách',
      provenance: { kind: 'owner', quote: 'Có 12 khách', saidAt: now.toISOString() },
    };
    expect(
      strategyToolSchemas.update_company_profile.safeParse({ profileSummary: owner }).success,
    ).toBe(false);
    expect(
      strategyToolSchemas.propose_options.safeParse({ ...valid.propose_options, status: 'decided' })
        .success,
    ).toBe(false);
    expect(
      strategyToolSchemas.create_checkin_round.safeParse({ ...round, status: 'open' }).success,
    ).toBe(false);
    expect(
      strategyToolSchemas.set_today.safeParse({
        ...valid.set_today,
        items: [{ ...valid.set_today.items[0], status: 'done' }],
      }).success,
    ).toBe(false);
  });

  it('keeps nested display text advisor-authored while allowing quantities to cite the owner', () => {
    const citation = { kind: 'owner', quote: 'Revenue was 20', saidAt: now.toISOString() };
    const unsupported = { text: citation.quote, provenance: citation };
    const supported = {
      text: 'Revenue was {0}',
      numbers: [{ value: 20, unit: 'USD', provenance: citation }],
    };
    for (const [value, accepted] of [
      [unsupported, false],
      [supported, true],
    ] as const) {
      expect(
        strategyToolSchemas.set_market.safeParse({
          ...valid.set_market,
          evidence: { history: [{ text: value }] },
        }).success,
      ).toBe(accepted);
      expect(
        strategyToolSchemas.propose_options.safeParse({
          ...valid.propose_options,
          options: valid.propose_options.options.map((entry) => ({
            ...entry,
            fit: { tone: 'neutral', text: value },
          })),
        }).success,
      ).toBe(accepted);
      expect(
        strategyToolSchemas.update_if_then.safeParse({
          ruleId: id,
          patch: { statusNote: value },
        }).success,
      ).toBe(accepted);
    }
  });

  it.each(['ownerId', 'tenantId', 'companyId', 'conversationId'])(
    'never takes %s from the model',
    async (key) => {
      const db = database();
      expect(
        await createStrategyExecutor({ db })('get_company_context', { [key]: otherId }, context),
      ).toMatchObject({ ok: false });
      expect(db.bindStrategyConversation).not.toHaveBeenCalled();
    },
  );

  it('stamps owner provenance dates and normalizes NFC', async () => {
    const db = database();
    await createStrategyExecutor({ db, now: () => now })(
      'upsert_claim',
      { ...valid.upsert_claim, quote: 'Có 10 khách' },
      context,
    );
    expect(db.saveStrategyRecord).toHaveBeenCalledWith(
      expect.anything(),
      'claim',
      expect.objectContaining({
        text: {
          text: 'Có 10 khách',
          provenance: { kind: 'owner', quote: 'Có 10 khách', saidAt: now.toISOString() },
        },
      }),
      undefined,
    );
  });

  it('supplies missing owner quantity times from the server clock', async () => {
    const db = database();
    const result = await createStrategyExecutor({ db, now: () => now })(
      'update_company_profile',
      {
        profileSummary: {
          text: 'Có {0} khách',
          numbers: [
            { value: 12, unit: 'khách', provenance: { kind: 'owner', quote: 'Có 12 khách' } },
          ],
        },
      },
      context,
    );
    expect(result.ok).toBe(true);
    expect(db.saveStrategyProfile).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        profileSummary: {
          text: 'Có {0} khách',
          numbers: [
            {
              value: 12,
              unit: 'khách',
              provenance: { kind: 'owner', quote: 'Có 12 khách', saidAt: now.toISOString() },
            },
          ],
        },
      }),
    );
  });

  it('bounds the actual context, omits excess notes, and reports counts', async () => {
    const db = database();
    db.getStrategyCompany.mockResolvedValue({
      ...company,
      websiteText: 'ắ'.repeat(20000),
      ownerDescription: 'ắ'.repeat(8000),
    });
    db.listStrategyRecords.mockImplementation(async (_scope, kind) =>
      kind === 'notebook'
        ? Array.from({ length: 30 }, () => ({
            ...base,
            ...note,
            type: 'fact' as const,
            status: 'active' as const,
            text: { text: 'ắ'.repeat(4000), numbers: [] },
          }))
        : [],
    );
    db.countStrategyRecords.mockImplementation(async (_scope, kind) =>
      kind === 'notebook' ? 200 : 0,
    );
    const result = await createStrategyExecutor({ db, now: () => now })(
      'get_company_context',
      {},
      context,
    );
    expect(result.ok).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(32768);
    expect(result).toMatchObject({
      data: {
        omitted: { notebook: 170, websiteCharacters: 16000 },
        truncation: { notebook: expect.any(Number) },
      },
    });
  });

  it('denies foreign record ids and invalid batch references without writes', async () => {
    const db = database();
    db.getStrategyRecord.mockResolvedValueOnce(null);
    expect(
      await createStrategyExecutor({ db })('update_if_then', valid.update_if_then, context),
    ).toMatchObject({ error: { code: 'NOT_FOUND' } });
    db.validateStrategyReferences.mockResolvedValue(false);
    expect(
      await createStrategyExecutor({ db })(
        'add_notebook_entries',
        { entries: [note, { ...note, provenance: { kind: 'web', sourceId: otherId } }] },
        context,
      ),
    ).toMatchObject({ error: { code: 'INVALID_REFERENCE' } });
    expect(db.saveStrategyRecord).not.toHaveBeenCalled();
  });

  it('propagates COMPANY_CHANGED without writes or rebinding', async () => {
    const db = database();
    db.bindStrategyConversation.mockResolvedValue({
      ok: false,
      error: { code: 'COMPANY_CHANGED' },
    });
    expect(await createStrategyExecutor({ db })('add_source', valid.add_source, context)).toEqual({
      ok: false,
      error: { code: 'COMPANY_CHANGED' },
    });
    expect(db.saveStrategyRecord).not.toHaveBeenCalled();
  });

  it('sanitizes operational errors and denies missing trusted context', async () => {
    const db = database();
    db.getStrategySelection.mockRejectedValue(new Error('secret mongodb://password'));
    const execute = createStrategyExecutor({ db });
    expect(await execute('get_company_context', {}, context)).toEqual({
      ok: false,
      error: { code: 'INTERNAL' },
    });
    expect(await execute('get_company_context', {}, { ...context, user: undefined })).toMatchObject(
      { error: { code: 'UNAUTHENTICATED' } },
    );
    expect(
      await execute('get_company_context', {}, { ...context, conversationId: undefined }),
    ).toMatchObject({ error: { code: 'CONVERSATION_REQUIRED' } });
  });

  it('bounds aggregate input before any DB read', async () => {
    const db = database();
    const entries = Array.from({ length: 20 }, () => ({
      ...note,
      text: { text: 'ắ'.repeat(4000), numbers: [] },
    }));
    expect(
      await createStrategyExecutor({ db })('add_notebook_entries', { entries }, context),
    ).toMatchObject({ error: { fields: [{ rule: 'PAYLOAD_TOO_LARGE' }] } });
    expect(db.getStrategySelection).not.toHaveBeenCalled();
  });

  it.each([32768, 131072])(
    'bounds UTF-8 results to %i bytes including truncation counts',
    (limit) => {
      const result = boundStrategyResult(
        {
          website: 'ắ'.repeat(20000),
          items: Array.from({ length: 100 }, () => ({ text: 'ắ'.repeat(4000) })),
        },
        limit,
      );
      expect(result.ok).toBe(true);
      expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(limit);
      expect(result).toMatchObject({ data: { truncation: { items: expect.any(Number) } } });
    },
  );
});
