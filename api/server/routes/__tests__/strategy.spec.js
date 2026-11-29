const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MemoryStore } = require('express-rate-limit');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createModels, createStrategyMethods } = require('@librechat/data-schemas');

let mockDb;
let mockUser;
let mockAuthInfo;
let mockLimiterStore;
const mockWebsite = { start: jest.fn(async () => {}) };
jest.mock('~/models', () => ({
  ...mockDb,
  getUserById: async () => mockUser,
}));
jest.mock('~/server/services/Config', () => ({ getAppConfig: async () => ({}) }));
jest.mock('~/server/middleware', () => ({
  requireJwtAuth: jest.requireActual('~/server/middleware/requireJwtAuth'),
}));
jest.mock('passport', () => ({
  _strategy: () => ({}),
  authenticate: (_strategy, _options, callback) => (_req, _res, _next) =>
    callback(null, mockUser, mockAuthInfo, 401),
}));
jest.mock('@librechat/api', () => ({
  ...jest.requireActual('@librechat/api'),
  limiterCache: () => mockLimiterStore,
  assembleWebsiteService: () => mockWebsite,
}));

const ownerId = 'a'.repeat(24);
const missingId = 'f'.repeat(24);
const now = '2026-10-27T03:00:00.000Z';
let mongo;
let companyId;
let otherCompanyId;
let ruleId;
let headId;
let sourceId;
let noteId;
let optionId;
let roundId;
let boardId;
const take = (result) => {
  if (!result.ok) {
    throw new Error(result.error.code);
  }
  return result.value;
};
const data = {
  name: 'Công ty',
  industry: null,
  region: null,
  ownerDescription: 'Có khách',
  ownerSaidAt: now,
  ownerProvenance: { kind: 'owner', quote: 'Có khách', saidAt: now },
  websiteText: '',
  profileSummary: null,
  activeAt: now,
  websiteFetch: 'not_requested',
};
const prose = { text: 'Khách quen', numbers: [] };
function app() {
  const server = express();
  server.use(express.json());
  server.use('/api/strategy', require('../strategy'));
  return server;
}
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const models = createModels(mongoose);
  await Promise.all(
    Object.entries(models)
      .filter(([name]) => name.startsWith('Strategy'))
      .map(([, model]) => model.init()),
  );
  mockLimiterStore = new MemoryStore();
  mockDb = createStrategyMethods(mongoose);
  app();
  companyId = take(await mockDb.createStrategyCompany({ ownerId }, data)).id;
  otherCompanyId = take(await mockDb.createStrategyCompany({ ownerId }, data)).id;
  ruleId = take(
    await mockDb.saveStrategyRecord({ ownerId, companyId: otherCompanyId }, 'rule', {
      ifText: prose,
      thenText: prose,
      earlySignal: prose,
      watcherName: 'Lan',
      status: 'watching',
    }),
  ).id;
  headId = take(
    await mockDb.saveStrategyRecord({ ownerId, companyId: otherCompanyId }, 'head', {
      name: 'Lan',
      role: 'Bán hàng',
      active: true,
    }),
  ).id;
  const other = { ownerId, companyId: otherCompanyId };
  sourceId = take(
    await mockDb.saveStrategyRecord(other, 'source', {
      url: 'https://example.com',
      title: 'Khảo sát',
      accessedAt: now,
      snippet: '',
    }),
  ).id;
  noteId = take(
    await mockDb.saveStrategyRecord(other, 'notebook', {
      type: 'fact',
      text: prose,
      date: now,
      status: 'active',
    }),
  ).id;
  const choice = { summary: prose, cost: prose, gain: prose, risk: prose };
  optionId = take(
    await mockDb.saveStrategyRecord(other, 'options', {
      question: prose,
      options: [
        { ...choice, label: 'A' },
        { ...choice, label: 'B' },
      ],
      recommended: 'A',
      status: 'proposed',
    }),
  ).id;
  roundId = take(
    await mockDb.saveStrategyRecord(other, 'round', {
      weekOf: '2026-10-26',
      closesAt: '2026-11-01T16:59:59.999Z',
      status: 'draft',
      questions: [],
    }),
  ).id;
  boardId = take(
    await mockDb.saveStrategyRecord(other, 'today', {
      date: '2026-10-27',
      items: [
        {
          id: missingId,
          title: prose,
          recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
          actionLabel: 'Xem',
          ref: { kind: 'options', id: optionId },
          status: 'open',
        },
      ],
      keyNumbers: [],
    }),
  ).id;
});
beforeEach(async () => {
  await mockLimiterStore.resetAll();
  mockUser = { id: ownerId, _id: ownerId, provider: 'local', twoFactorEnabled: true };
  mockAuthInfo = { message: 'Unauthorized' };
});
afterAll(async () => {
  mockLimiterStore?.shutdown();
  jest.restoreAllMocks();
  jest.useRealTimers();
  await mongoose.disconnect();
  await mongo?.stop();
});

const scopedRoutes = [
  ['post', '/website/refresh', {}],
  ['patch', '', { name: 'Tên khác' }],
  ['get', '/overview', null],
  ['get', '/notebook', null],
  ['patch', `/notebook/${missingId}`, { text: 'Chủ sửa' }],
  ['delete', `/notebook/${missingId}`, null],
  ['get', `/sources/${missingId}`, null],
  ['get', '/claims', null],
  ['post', '/claims', { text: 'Có 12 khách', saidAt: now }],
  ['get', '/market', null],
  ['get', '/goals', null],
  ['get', '/one-page', null],
  ['post', '/one-page/decide', { parts: ['bottleneck'] }],
  ['get', '/options', null],
  ['post', `/options/${missingId}/decide`, { label: 'A' }],
  ['post', `/options/${missingId}/reject`, {}],
  ['get', '/if-then', null],
  [
    'post',
    '/if-then',
    { ifText: 'Khách ít', thenText: 'Gọi chủ', earlySignal: 'Khách giảm', watcherName: 'Lan' },
  ],
  ['patch', `/if-then/${missingId}`, { status: 'retired' }],
  ['delete', `/if-then/${missingId}`, null],
  ['get', '/heads', null],
  ['post', '/heads', { name: 'Lan', role: 'Bán hàng' }],
  ['patch', `/heads/${missingId}`, { active: false }],
  ['delete', `/heads/${missingId}`, null],
  ['get', '/rounds', null],
  ['post', '/rounds', { weekOf: '2026-10-26', questions: [] }],
  ['patch', `/rounds/${missingId}`, { questions: [] }],
  ['delete', `/rounds/${missingId}`, null],
  ['post', `/rounds/${missingId}/open`, {}],
  ['post', `/rounds/${missingId}/close`, {}],
  ['get', `/rounds/${missingId}/answers`, null],
  ['get', `/rounds/${missingId}/summary`, null],
  ['get', '/today', null],
  ['patch', `/today/${missingId}/items/${missingId}`, { status: 'done' }],
];

describe('Strategy owner router with real JWT middleware', () => {
  it('protects website refresh with JWT, strict input, owner scope and stable conflicts (T-7)', async () => {
    const server = app();
    const endpoint = `/api/strategy/companies/${companyId}/website/refresh`;
    const user = mockUser;
    mockUser = false;
    expect((await request(server).post(endpoint).send({})).status).toBe(401);
    mockUser = user;
    for (const path of [endpoint.replace(companyId, 'invalid'), `${endpoint}?extra=true`]) {
      expect((await request(server).post(path).send({})).status).toBe(400);
    }
    expect((await request(server).post(endpoint).send({ status: 'ready' })).status).toBe(400);
    expect((await request(server).post(endpoint).send({})).body).toEqual({
      error: { code: 'NO_WEBSITE' },
    });
    mockUser = { ...user, id: missingId, _id: missingId };
    expect((await request(server).post(endpoint).send({})).status).toBe(404);
    mockUser = user;
    take(
      await mockDb.patchStrategyCompany(
        { ownerId, companyId },
        { websiteUrl: 'https://example.com' },
        undefined,
        new Date(now),
      ),
    );
    const response = await request(server).post(endpoint).send({});
    expect(response.status).toBe(202);
    expect(response.body.data).not.toHaveProperty('websiteText');
    expect(mockWebsite.start).toHaveBeenCalled();
    // The router reads its methods from the mocked `~/models` object (a copy of mockDb taken
    // when the mock was built), so the conflict has to be staged there.
    const save = jest.spyOn(require('~/models'), 'saveStrategyWebsite').mockResolvedValueOnce(null);
    try {
      const changed = await request(server).post(endpoint).send({});
      expect(changed.status).toBe(409);
      expect(changed.body).toEqual({ error: { code: 'WEBSITE_CHANGED' } });
    } finally {
      save.mockRestore();
    }
  });

  it('applies the shared owner request limiter to website refresh (T-7)', async () => {
    const server = app();
    const endpoint = `/api/strategy/companies/${missingId}/website/refresh`;
    for (let attempt = 0; attempt < 120; attempt++) {
      expect((await request(server).post(endpoint).send({})).status).toBe(404);
    }
    const limited = await request(server).post(endpoint).send({});
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: { code: 'RATE_LIMITED' } });
  });
  it('isolates same-owner lists and overview across companies (T-1)', async () => {
    const other = { ownerId, companyId: otherCompanyId };
    await mockDb.saveStrategyRecord(other, 'claim', {
      text: { text: 'Có khách', provenance: { kind: 'owner', quote: 'Có khách', saidAt: now } },
      saidAt: now,
      verdict: 'unchecked',
      evidence: [],
      cheapCheck: prose,
      note: prose,
    });
    for (const suffix of ['if-then', 'claims', 'notebook', 'heads', 'rounds']) {
      const own = await request(app()).get(`/api/strategy/companies/${companyId}/${suffix}`);
      const populated = await request(app()).get(
        `/api/strategy/companies/${otherCompanyId}/${suffix}`,
      );
      expect(own.status).toBe(200);
      expect(own.body.data).toEqual({ items: [] });
      expect(populated.status).toBe(200);
      expect(populated.body.data.items.length).toBeGreaterThan(0);
      expect(populated.body.data.items.every((item) => item.companyId === otherCompanyId)).toBe(
        true,
      );
    }
    const overview = await request(app()).get(`/api/strategy/companies/${companyId}/overview`);
    expect(overview.status).toBe(200);
    for (const name of ['claims', 'options', 'ifThens', 'notebook', 'heads', 'answers', 'goals']) {
      expect(overview.body.data[name]).toEqual({ items: [] });
    }
    expect(overview.body.data.round).toBeNull();
    expect(overview.body.data.summary).toBeNull();
  });

  it.each([
    'notebook',
    'claims',
    'options',
    'if-then',
    'heads',
    'rounds',
    'goals',
    'answers',
    'companies',
  ])('returns {items} and honors limit for %s (BLK-3/T-5)', async (name) => {
    const scope = { ownerId, companyId: otherCompanyId };
    const models = {
      notebook: 'StrategyNotebook',
      claims: 'StrategyClaim',
      options: 'StrategyOptions',
      'if-then': 'StrategyRule',
      heads: 'StrategyHead',
      rounds: 'StrategyRound',
    };
    if (models[name]) {
      const model = mongoose.models[models[name]];
      const {
        _id: _id,
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        ...copy
      } = await model.findOne(scope).lean();
      if (name === 'rounds') {
        copy.weekOf = '2026-11-02';
        copy.closesAt = '2026-11-08T16:59:59.999Z';
      }
      await model.create(copy);
    }
    if (name === 'goals') {
      await mongoose.models.StrategyGoals.create({
        ...scope,
        goals: ['c', 'd'].map((letter) => ({
          id: letter.repeat(24),
          title: prose,
          metric: 'Doanh thu Q4',
          target: { value: 12, unit: 'm2', provenance: { kind: 'estimate', method: 'Khảo sát' } },
          deadline: '2026-12-31',
          ownerName: 'Lan',
          status: 'unknown',
        })),
      });
    }
    if (name === 'answers') {
      const heads = await mockDb.listStrategyRecords(scope, 'head', { limit: 2 });
      const questions = heads.map((head) => ({
        headId: head.id,
        items: [{ id: new mongoose.Types.ObjectId().toHexString(), text: prose }],
      }));
      await mongoose.models.StrategyRound.updateOne(
        { ...scope, _id: roundId },
        { $set: { questions } },
      );
      for (const group of questions) {
        take(
          await mockDb.saveStrategyRecord(scope, 'answer', {
            roundId,
            headId: group.headId,
            answers: [{ questionId: group.items[0].id, text: 'Có khách' }],
            submittedAt: now,
          }),
        );
      }
    }
    const endpoint =
      name === 'companies'
        ? '/api/strategy/companies'
        : `/api/strategy/companies/${otherCompanyId}/${name === 'answers' ? `rounds/${roundId}/answers` : name}`;
    const result = await request(app()).get(`${endpoint}?limit=1`);
    expect(result.status).toBe(200);
    expect(result.body.data).toEqual({ items: expect.any(Array) });
    expect(result.body.data.items).toHaveLength(1);
    expect((await request(app()).get(endpoint)).body.data.items.length).toBeGreaterThanOrEqual(2);
    expect((await request(app()).get(`${endpoint}?limit=0`)).status).toBe(400);
    expect((await request(app()).get(`${endpoint}?limit=101`)).status).toBe(400);
    if (name === 'heads') {
      expect((await request(app()).get(`${endpoint}?limit=51`)).status).toBe(400);
    }
  });

  it('keeps tenant partitions isolated through real JWT middleware (T-9)', async () => {
    mockUser = { ...mockUser, tenantId: 'tenant-one' };
    expect((await request(app()).get(`/api/strategy/companies/${companyId}/overview`)).status).toBe(
      404,
    );
    const created = await request(app())
      .post('/api/strategy/companies')
      .send({ ownerDescription: 'Tenant one' });
    expect(created.status).toBe(201);
    const tenantCompany = created.body.data.company.id;
    expect(
      (await request(app()).put('/api/strategy/active-company').send({ companyId: tenantCompany }))
        .status,
    ).toBe(200);
    const head = await request(app())
      .post(`/api/strategy/companies/${tenantCompany}/heads`)
      .send({ name: 'Lan', role: 'Bán hàng' });
    expect(head.status).toBe(201);
    for (const tenantId of ['tenant-two', undefined]) {
      mockUser = { ...mockUser, tenantId };
      expect(
        (await request(app()).get(`/api/strategy/companies/${tenantCompany}/overview`)).status,
      ).toBe(404);
      expect(
        (await request(app()).get(`/api/strategy/companies/${tenantCompany}/heads`)).status,
      ).toBe(404);
      expect(
        (
          await request(app())
            .put('/api/strategy/active-company')
            .send({ companyId: tenantCompany })
        ).status,
      ).toBe(404);
      const listing = await request(app()).get('/api/strategy/companies');
      expect(listing.status).toBe(200);
      expect(listing.body.data.items.some((company) => company.id === tenantCompany)).toBe(false);
    }
    mockUser = { ...mockUser, tenantId: 'tenant-one' };
    expect(
      (
        await request(app()).get(`/api/strategy/companies/${tenantCompany}/heads`)
      ).body.data.items.map((item) => item.id),
    ).toEqual([head.body.data.id]);
  });

  it('rejects Mongo operators, nested query operators and prototype keys (T-7)', async () => {
    expect(
      (
        await request(app())
          .put('/api/strategy/active-company')
          .send({ companyId: { $gt: '' } })
      ).status,
    ).toBe(400);
    expect(
      (await request(app()).get(`/api/strategy/companies/${companyId}/notebook?status[$ne]=x`))
        .status,
    ).toBe(400);
    const result = await request(app())
      .post('/api/strategy/companies')
      .type('json')
      .send('{"ownerDescription":"Công ty","__proto__":{"polluted":true}}');
    expect(result.status).toBe(400);
    expect({}.polluted).toBeUndefined();
  });

  it.each([
    { method: 'post', suffix: '/companies', body: { ownerDescription: 'Công ty' }, allowed: [] },
    { method: 'patch', suffix: `/companies/${missingId}`, body: { name: 'Công ty' }, allowed: [] },
    {
      method: 'patch',
      suffix: `/companies/${missingId}/notebook/${missingId}`,
      body: { text: 'Sửa' },
      allowed: ['status'],
    },
    {
      method: 'post',
      suffix: `/companies/${missingId}/claims`,
      body: { text: 'Có khách', saidAt: now },
      allowed: [],
    },
    {
      method: 'post',
      suffix: `/companies/${missingId}/if-then`,
      body: {
        ifText: 'Ít khách',
        thenText: 'Gọi chủ',
        earlySignal: 'Khách giảm',
        watcherName: 'Lan',
      },
      allowed: [],
    },
    {
      method: 'patch',
      suffix: `/companies/${missingId}/if-then/${missingId}`,
      body: { ifText: 'Ít khách' },
      allowed: ['status'],
    },
    {
      method: 'post',
      suffix: `/companies/${missingId}/heads`,
      body: { name: 'Lan', role: 'Bán hàng' },
      allowed: [],
    },
    {
      method: 'patch',
      suffix: `/companies/${missingId}/heads/${missingId}`,
      body: { name: 'Lan' },
      allowed: ['active'],
    },
    {
      method: 'post',
      suffix: `/companies/${missingId}/rounds`,
      body: { weekOf: '2026-10-26', questions: [] },
      allowed: [],
    },
    {
      method: 'patch',
      suffix: `/companies/${missingId}/rounds/${missingId}`,
      body: { weekOf: '2026-10-26' },
      allowed: [],
    },
    {
      method: 'patch',
      suffix: `/companies/${missingId}/today/${missingId}/items/${missingId}`,
      body: { status: 'done' },
      allowed: ['status'],
    },
  ])(
    'rejects mass assignment on $method $suffix (T-7)',
    async ({ method, suffix, body, allowed }) => {
      for (const [key, value] of Object.entries({
        createdAt: now,
        status: 'active',
        active: true,
        companyId,
        ownerId,
        __proto__: null,
      })) {
        if (allowed.includes(key)) {
          continue;
        }
        const result = await request(app())
          [method](`/api/strategy${suffix}`)
          .send({ ...body, [key]: value });
        expect({ key, status: result.status }).toEqual({ key, status: 400 });
      }
      const prototype = await request(app())
        [method](`/api/strategy${suffix}`)
        .type('json')
        .send(JSON.stringify({ ...body, ['__proto__']: { polluted: true } }));
      expect(prototype.status).toBe(400);
    },
  );

  it('does not consume owner buckets for unauthenticated calls and returns the real 429 envelope (T-12/T-13)', async () => {
    const server = app();
    const authenticated = mockUser;
    mockUser = false;
    for (let index = 0; index < 3; index++) {
      expect((await request(server).get('/api/strategy/companies')).status).toBe(401);
    }
    expect(await mockLimiterStore.get(JSON.stringify(['', ownerId]))).toBeUndefined();
    mockUser = authenticated;
    for (let index = 0; index < 120; index++) {
      expect((await request(server).get('/api/strategy/companies')).status).toBe(200);
    }
    const blocked = await request(server).get('/api/strategy/companies');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: { code: 'RATE_LIMITED' } });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });
  it.each(scopedRoutes)(
    'returns identical missing/foreign 404 for %s %s',
    async (method, suffix, body) => {
      mockUser = { ...mockUser, id: 'b'.repeat(24), _id: 'b'.repeat(24) };
      const server = app();
      const foreign = await request(server)
        [method](`/api/strategy/companies/${companyId}${suffix}`)
        .send(body);
      const missing = await request(server)
        [method](`/api/strategy/companies/${missingId}${suffix}`)
        .send(body);
      expect(foreign.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(foreign.body).toEqual({ error: { code: 'NOT_FOUND' } });
      expect(missing.body).toEqual(foreign.body);
    },
  );

  it('denies foreign nested ids even when both companies have the same owner', async () => {
    const server = app();
    for (const [method, suffix, body] of [
      ['get', `/sources/${sourceId}`, null],
      ['patch', `/notebook/${noteId}`, { text: 'Chủ sửa' }],
      ['delete', `/notebook/${noteId}`, null],
      ['post', `/options/${optionId}/decide`, { label: 'A' }],
      ['post', `/options/${optionId}/reject`, {}],
      ['patch', `/if-then/${ruleId}`, { status: 'retired' }],
      ['delete', `/if-then/${ruleId}`, null],
      ['patch', `/heads/${headId}`, { active: false }],
      ['delete', `/heads/${headId}`, null],
      ['patch', `/rounds/${roundId}`, { questions: [] }],
      ['delete', `/rounds/${roundId}`, null],
      ['post', `/rounds/${roundId}/open`, {}],
      ['post', `/rounds/${roundId}/close`, {}],
      ['get', `/rounds/${roundId}/answers`, null],
      ['get', `/rounds/${roundId}/summary`, null],
      ['patch', `/today/${boardId}/items/${missingId}`, { status: 'done' }],
    ]) {
      const result = await request(server)
        [method](`/api/strategy/companies/${companyId}${suffix}`)
        .send(body);
      expect(result.status).toBe(404);
      expect(result.body).toEqual({ error: { code: 'NOT_FOUND' } });
    }
    expect(
      (await mockDb.getStrategyRecord({ ownerId, companyId: otherCompanyId }, 'rule', ruleId))
        .status,
    ).toBe('watching');
  });

  it('scopes company listing and active-company changes to the authenticated owner', async () => {
    mockUser = { ...mockUser, id: 'c'.repeat(24), _id: 'c'.repeat(24) };
    expect((await request(app()).get('/api/strategy/companies')).body).toEqual({
      data: { items: [] },
    });
    expect(
      (await request(app()).put('/api/strategy/active-company').send({ companyId })).status,
    ).toBe(404);
    expect((await request(app()).get('/api/strategy/active-company')).body).toEqual({
      data: { companyId: null },
    });
    expect(
      (
        await request(app())
          .post('/api/strategy/companies')
          .send({ ownerId, ownerDescription: 'Công ty' })
      ).status,
    ).toBe(400);
  });

  it('preserves real JWT rejection and account-deletion response bodies', async () => {
    mockUser = false;
    expect((await request(app()).get('/api/strategy/companies')).body).toEqual({
      message: 'Unauthorized',
    });
    mockAuthInfo = {
      message: 'Account deletion in progress',
      code: 'ACCOUNT_DELETION_IN_PROGRESS',
    };
    const result = await request(app()).get('/api/strategy/companies');
    expect(result.status).toBe(401);
    expect(result.body).toEqual(mockAuthInfo);
  });

  it('preserves the real two-factor enrollment body and setup token', async () => {
    const previous = process.env.ENFORCE_TWO_FACTOR_AUTHENTICATION;
    process.env.ENFORCE_TWO_FACTOR_AUTHENTICATION = 'true';
    mockUser.twoFactorEnabled = false;
    try {
      const result = await request(app()).get('/api/strategy/companies');
      expect(result.status).toBe(403);
      expect(result.body.code).toBe('TWO_FACTOR_ENROLLMENT_REQUIRED');
      expect(typeof result.body.tempToken).toBe('string');
      expect(result.body.error).toBeUndefined();
    } finally {
      if (previous === undefined) {
        delete process.env.ENFORCE_TWO_FACTOR_AUTHENTICATION;
      } else {
        process.env.ENFORCE_TWO_FACTOR_AUTHENTICATION = previous;
      }
    }
  });

  it('rejects unknown query/body fields, oversized text and invalid absolute dates', async () => {
    const server = app();
    expect((await request(server).get('/api/strategy/companies?limit=101')).status).toBe(400);
    expect((await request(server).get('/api/strategy/companies?unexpected=true')).status).toBe(400);
    expect(
      (
        await request(server)
          .post(`/api/strategy/companies/${companyId}/claims`)
          .send({ text: 'a'.repeat(4001), saidAt: now })
      ).status,
    ).toBe(400);
    expect(
      (await request(server).get(`/api/strategy/companies/${companyId}/today?date=today`)).status,
    ).toBe(400);
  });
});
