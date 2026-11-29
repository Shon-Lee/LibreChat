import express from 'express';
import request from 'supertest';
import { MemoryStore } from 'express-rate-limit';
import { STRATEGY_LIMITS } from 'librechat-data-provider';
import { createStrategyLimiter } from './limiter';

const store = new MemoryStore();
afterAll(() => store.shutdown());

it('shares one read/write owner bucket and separates owners and tenant partitions', async () => {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: req.header('owner'), tenantId: req.header('tenant') } as Express.User;
    next();
  });
  app.use(createStrategyLimiter(store));
  app.get('/', (_req, res) => {
    res.sendStatus(204);
  });
  app.post('/', (_req, res) => {
    res.sendStatus(204);
  });
  for (let index = 0; index < STRATEGY_LIMITS.ownerRequests; index++) {
    const response = await request(app).get('/').set('owner', 'alice').set('tenant', 'first');
    expect(response.status).toBe(204);
  }
  const blocked = await request(app).post('/').set('owner', 'alice').set('tenant', 'first');
  expect(blocked.status).toBe(429);
  expect(blocked.body).toEqual({ error: { code: 'RATE_LIMITED' } });
  expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  expect((await request(app).get('/').set('owner', 'bob').set('tenant', 'first')).status).toBe(204);
  expect((await request(app).get('/').set('owner', 'alice').set('tenant', 'second')).status).toBe(
    204,
  );
});
