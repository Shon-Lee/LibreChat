import express from 'express';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { MemoryStore } from 'express-rate-limit';
import {
  createStrategyPublicRouter,
  createStrategyTokenHandler,
  createStrategyPublicLimiter,
  hashStrategyToken,
  strategyPrivateDto,
  strategyPublicBudgets,
  strategyPublicHeaders,
  strategyCheckinShellHeaders,
} from './public';
import { database, base, id, companyId } from './tools/fixtures.helper';
import { createStrategyHandlers } from './handlers';

const token = 'A'.repeat(43);
const path = `/api/strategy/public/checkin/${token}`;
const now = new Date('2026-10-27T00:00:00Z');
const input = { roundId: 'a'.repeat(24), answers: [{ questionId: 'b'.repeat(24), text: 'Done' }] };
const data = {
  headName: 'Lan',
  companyName: 'Company',
  roundId: input.roundId,
  weekOf: '2026-10-26',
  questions: [],
};
const db = {
  getStrategyPublicCheckin: jest.fn(),
  submitStrategyPublicCheckin: jest.fn(),
  setStrategyHeadToken: jest.fn(),
};
const logError = jest.fn();
const jwt = jest.fn((_req, res) => res.status(401).json({ private: true }));
const budgets = strategyPublicBudgets({});
function app(limits = budgets) {
  const server = express();
  server.use(
    '/api/strategy/public',
    createStrategyPublicRouter({
      db,
      budgets: limits,
      now: () => now,
      logError,
      stores: {
        getIp: new MemoryStore(),
        getToken: new MemoryStore(),
        postIp: new MemoryStore(),
        postToken: new MemoryStore(),
      },
    }),
  );
  server.use(express.json({ limit: '3mb' }));
  server.use('/api/strategy', jwt);
  return server;
}
beforeEach(() => {
  jest.clearAllMocks();
  db.getStrategyPublicCheckin.mockResolvedValue(data);
  db.submitStrategyPublicCheckin.mockResolvedValue({
    ok: true,
    value: { receiptId: 'c'.repeat(24), submittedAt: now.toISOString() },
  });
  db.setStrategyHeadToken.mockResolvedValue(true);
});
it('bypasses JWT, applies no-store/referrer headers, cannot fall through to owner data', async () => {
  const server = app();
  const response = await request(server).get(path).set('Authorization', 'Bearer invalid');
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ data });
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.headers['referrer-policy']).toBe('no-referrer');
  expect(jwt).not.toHaveBeenCalled();
  expect((await request(server).get('/api/strategy/public/companies')).status).toBe(404);
  expect(jwt).not.toHaveBeenCalled();
  expect((await request(server).get('/api/strategy/companies')).status).toBe(401);
});
it('production mounts public before global parsing and owner routes', () => {
  const wiring = readFileSync('../../api/server/index.js', 'utf8');
  expect(wiring.indexOf("app.use('/api/strategy/public', routes.strategyPublic)")).toBeLessThan(
    wiring.indexOf("express.json({ limit: '3mb' })"),
  );
  expect(wiring.indexOf("app.use('/api/strategy/public', routes.strategyPublic)")).toBeLessThan(
    wiring.indexOf("app.use('/api/strategy', routes.strategy)"),
  );
});
it.each(['invalid', 'none', 'expired', 'revoked', 'inactive', 'unassigned', 'closed'])(
  'returns uniform unavailable: %s',
  async () => {
    db.getStrategyPublicCheckin.mockResolvedValue(null);
    expect((await request(app()).get(path)).body).toEqual({ error: { code: 'LINK_UNAVAILABLE' } });
  },
);
it.each([
  { ...input, roundId: 'invalid' },
  { ...input, answers: [...input.answers, ...input.answers] },
  { ...input, answers: Array(5).fill(input.answers[0]) },
  { ...input, ownerId: 'injected' },
])('rejects invalid public submission without disclosing details', async (body) => {
  const response = await request(app()).post(path).send(body);
  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { code: 'LINK_UNAVAILABLE' } });
  expect(db.submitStrategyPublicCheckin).not.toHaveBeenCalled();
});
it('uses the 16kb parser before global 3mb, including malformed JSON', async () => {
  expect(
    (
      await request(app())
        .post(path)
        .send({ ...input, extra: 'x'.repeat(17000) })
    ).status,
  ).toBe(413);
  const response = await request(app())
    .post(path)
    .set('Content-Type', 'application/json')
    .send('{broken');
  expect(response.status).toBe(404);
  expect(JSON.stringify(response.body)).not.toContain('broken');
  expect(logError).not.toHaveBeenCalled();
});
it('passes only a SHA256 to persistence, returns receipts and 409 conflicts', async () => {
  const response = await request(app()).post(path).send(input);
  expect(response.status).toBe(200);
  expect(db.submitStrategyPublicCheckin).toHaveBeenCalledWith(hashStrategyToken(token), input, now);
  db.submitStrategyPublicCheckin.mockResolvedValue({
    ok: false,
    error: { code: 'ALREADY_SUBMITTED' },
  });
  expect((await request(app()).post(path).send(input)).status).toBe(409);
});
it.each(['getIp', 'getToken', 'postIp', 'postToken'] as const)(
  'has an independent %s limiter',
  async (bucket) => {
    const server = app({ ...budgets, [bucket]: 1 });
    const send = () =>
      bucket.startsWith('get') ? request(server).get(path) : request(server).post(path).send(input);
    expect((await send()).status).toBe(200);
    const response = await send();
    expect(response.status).toBe(429);
    expect(response.body).toEqual({ error: { code: 'RATE_LIMITED' } });
  },
);
it('token GET buckets differ by token and GET does not consume POST buckets', async () => {
  const server = app({ ...budgets, getToken: 1, postToken: 1 });
  expect((await request(server).get(path)).status).toBe(200);
  expect((await request(server).get(path.replace(token, 'B'.repeat(43)))).status).toBe(200);
  expect((await request(server).post(path).send(input)).status).toBe(200);
});
it('never logs token, URL, database diagnostics or submitted text', async () => {
  db.getStrategyPublicCheckin.mockRejectedValue(new Error(`secret ${path} private@example.com`));
  expect((await request(app()).get(path)).status).toBe(500);
  expect(logError).toHaveBeenCalledWith({ operation: 'publicRead' });
  expect(JSON.stringify(logError.mock.calls)).not.toContain(token);
});
it('strips email, hashes and links from owner DTOs recursively', () => {
  expect(
    strategyPrivateDto({
      heads: {
        items: [
          {
            name: 'Lan',
            email: 'private@example.com',
            tokenHash: hashStrategyToken(token),
            tokenExpiresAt: now,
            checkinUrl: path,
          },
        ],
      },
    }),
  ).toEqual({ heads: { items: [{ name: 'Lan' }] } });
});
it('rotates 32-byte tokens, stores SHA256 and TTL, returns URL once and revokes', async () => {
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    req.user = { id: 'a'.repeat(24) };
    next();
  });
  const handler = createStrategyTokenHandler({
    db,
    now: () => now,
    logError,
    domain: 'example.com',
    budgets,
  });
  server.post(
    '/:companyId/:headId',
    createStrategyPublicLimiter(new MemoryStore(), 10, 'owner', 3600000),
    handler,
  );
  server.delete('/:companyId/:headId', handler);
  const url = `/${'b'.repeat(24)}/${'c'.repeat(24)}`;
  const first = await request(server).post(url).send({});
  const raw = first.body.data.url.split('/').pop();
  expect(Buffer.from(raw, 'base64url')).toHaveLength(32);
  expect(db.setStrategyHeadToken.mock.calls[0][2]).toEqual({
    hash: hashStrategyToken(raw),
    createdAt: now,
    expiresAt: new Date(now.valueOf() + 90 * 86400000),
  });
  expect(first.body.data.url).toBe(`https://example.com/checkin/${raw}`);
  expect((await request(server).post(url).send({})).body.data.url).not.toBe(first.body.data.url);
  for (let i = 0; i < 8; i++) expect((await request(server).post(url).send({})).status).toBe(200);
  expect((await request(server).post(url).send({})).status).toBe(429);
  expect((await request(server).delete(url)).body).toEqual({ data: { revoked: true } });
  const calls = db.setStrategyHeadToken.mock.calls;
  expect(calls[calls.length - 1]?.[2]).toBeNull();
});

it('enforces public HTML privacy after generic shell headers', async () => {
  const server = express();
  server.use('/checkin', strategyPublicHeaders);
  server.get('/checkin/:token', (req, res) => {
    res.set('Cache-Control', 'public, max-age=3600');
    strategyCheckinShellHeaders(req, res, () => {});
    res.send('shell');
  });
  const response = await request(server).get(`/checkin/${token}`);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.headers['referrer-policy']).toBe('no-referrer');
});

it('owner heads, create/patch and overview responses contain no bearer fields or email', async () => {
  const ownerDb = database();
  const head = Object.assign(
    { ...base, name: 'Lan', role: 'Sales', active: true },
    { email: 'private@example.com', tokenHash: hashStrategyToken(token), token, checkinUrl: path },
  );
  ownerDb.listStrategyRecords.mockResolvedValue([head]);
  ownerDb.getStrategyRecord.mockResolvedValue({
    ...base,
    name: 'Lan',
    role: 'Sales',
    active: true,
    email: 'private@example.com',
  });
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    req.user = { id };
    next();
  });
  const handlers = createStrategyHandlers({
    db: ownerDb,
    logError,
    now: () => now,
    website: { start: async () => {} },
  });
  server.get('/companies/:companyId/heads', handlers('heads'));
  server.get('/companies/:companyId/overview', handlers('overview'));
  server.post('/companies/:companyId/heads', handlers('headCreate'));
  server.patch('/companies/:companyId/heads/:headId', handlers('headPatch'));
  for (const response of [
    await request(server).get(`/companies/${companyId}/heads`),
    await request(server).get(`/companies/${companyId}/overview`),
    await request(server)
      .post(`/companies/${companyId}/heads`)
      .send({ name: 'Lan', role: 'Sales', email: 'private@example.com' }),
    await request(server).patch(`/companies/${companyId}/heads/${id}`).send({ name: 'Updated' }),
  ]) {
    expect(response.status).toBeLessThan(300);
    expect(JSON.stringify(response.body)).not.toMatch(/private@example|tokenHash|checkinUrl/);
    expect(JSON.stringify(response.body)).not.toContain(token);
  }
});

it('keeps limiter-store outages operational and never logs bearer diagnostics', async () => {
  class FailingStore extends MemoryStore {
    async increment(): Promise<never> {
      throw new Error(path);
    }
  }
  const server = express();
  server.use(
    '/api/strategy/public',
    createStrategyPublicRouter({
      db,
      now: () => now,
      logError,
      budgets,
      stores: { getIp: new FailingStore() },
    }),
  );
  const response = await request(server).get(path);
  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: { code: 'INTERNAL' } });
  expect(logError).toHaveBeenCalledWith({ operation: 'publicMiddleware' });
  expect(JSON.stringify(logError.mock.calls)).not.toContain(token);
});
