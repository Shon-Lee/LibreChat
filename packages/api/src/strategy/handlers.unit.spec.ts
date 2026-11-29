import express from 'express';
import request from 'supertest';
import { database, company, companyId, id } from './tools/fixtures.helper';
import { createStrategyHandlers } from './handlers';

it('requires the website service before accepting owner requests (N-10)', () => {
  const db = database();
  // @ts-expect-error Untyped production callers must fail at startup too.
  expect(() => createStrategyHandlers({ db, logError: jest.fn() })).toThrow(
    'Strategy website service is required',
  );
});

it('omits website text from create, PATCH and refresh without stripping service evidence (N-9)', async () => {
  const db = database();
  const record = { ...company, websiteUrl: 'https://example.com', websiteText: 'private evidence' };
  db.getStrategyCompany.mockResolvedValue(record);
  db.createStrategyCompany.mockResolvedValue({ ok: true, value: record });
  db.patchStrategyCompany.mockResolvedValue({ ok: true, value: record });
  db.saveStrategyWebsite.mockResolvedValue(record);
  const website = { start: jest.fn(async () => {}) };
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    req.user = { id };
    next();
  });
  const handle = createStrategyHandlers({ db, website, logError: jest.fn() });
  server.post('/companies', handle('companyCreate'));
  server.patch('/companies/:companyId', handle('companyPatch'));
  server.post('/companies/:companyId/website/refresh', handle('websiteRefresh'));
  const responses = [
    await request(server).post('/companies').send({ websiteUrl: record.websiteUrl }),
    await request(server).patch(`/companies/${companyId}`).send({ name: 'Edited' }),
    await request(server).post(`/companies/${companyId}/website/refresh`).send({}),
  ];
  for (const response of responses) {
    expect(response.status).toBeLessThan(300);
    expect(JSON.stringify(response.body)).not.toContain('websiteText');
    expect(JSON.stringify(response.body)).not.toContain('private evidence');
  }
  expect(website.start).toHaveBeenCalledWith(record);
  expect(db.saveStrategyRecord).not.toHaveBeenCalled();
});
