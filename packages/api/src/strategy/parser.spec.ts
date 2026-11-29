import express from 'express';
import request from 'supertest';
import { createStrategyOwnerParser } from './parser';

it('rejects a 3 MB pathological owner body before the global parser in well under a second', async () => {
  const app = express();
  let elapsed = Infinity;
  app.use((_req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      elapsed = performance.now() - start;
    });
    next();
  });
  const handler = jest.fn((_req, res) => {
    res.sendStatus(204);
  });
  app.use('/api/strategy', createStrategyOwnerParser());
  app.use(express.json({ limit: '3mb' }));
  app.post('/api/strategy/companies', handler);
  // Warm Express and the HTTP client before measuring the request.
  await request(app).post('/api/strategy/companies').send({ ownerDescription: 'warmup' });
  handler.mockClear();
  // Measure server handling through response completion, excluding client UTF-8 encoding/socket setup.
  elapsed = Infinity;
  const body = Buffer.from(JSON.stringify({ ownerDescription: '\u0301\u0316'.repeat(786420) }));
  const response = await request(app)
    .post('/api/strategy/companies')
    .set('Content-Type', 'application/json')
    .send(body);
  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: { code: 'INVALID_INPUT' } });
  expect(handler).not.toHaveBeenCalled();
  // The guard is linear: about 50 ms on an idle machine, three times that on a loaded shared
  // runner. A super-linear mark scan or NFC pass on this body takes seconds, so 500 ms still
  // separates the two without flaking on load.
  expect(elapsed).toBeLessThan(500);
});

it('leaves a public 16 kb parser in front and accepts small owner bodies', async () => {
  const app = express();
  app.use('/api/strategy/public', express.json({ limit: '16kb' }));
  app.post('/api/strategy/public/checkin/token', (_req, res) => {
    res.sendStatus(204);
  });
  app.use('/api/strategy', createStrategyOwnerParser());
  app.use(express.json({ limit: '3mb' }));
  app.post('/api/strategy/companies', (_req, res) => {
    res.sendStatus(204);
  });
  const body = { ownerDescription: 'x'.repeat(20000) };
  expect((await request(app).post('/api/strategy/public/checkin/token').send(body)).status).toBe(
    413,
  );
  expect((await request(app).post('/api/strategy/companies').send(body)).status).toBe(204);
  const invalid = await request(app)
    .post('/api/strategy/companies')
    .set('Content-Type', 'application/json')
    .send('{secret');
  expect(invalid.status).toBe(400);
  expect(JSON.stringify(invalid.body)).not.toContain('secret');
});
