import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createModels, createStrategyMethods } from '@librechat/data-schemas';
import type { StrategyScope, StrategyResult } from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import type { WebsiteService } from './websiteService';
import { createWebsiteService, websiteBudgets } from './websiteService';
import { createStrategyHandlers } from './handlers';

let mongo: MongoMemoryServer;
let db: StrategyMethods;
let scope: StrategyScope;
const ownerId = 'a'.repeat(24);
const now = new Date('2026-10-26T17:30:00.000Z');
const prose = { text: 'Khách quen', numbers: [] };
const logError = jest.fn();
const value = <T>(result: StrategyResult<T>): T => {
  if (!result.ok) {
    throw new Error(result.error.code);
  }
  return result.value;
};
function app(website: WebsiteService = { start: jest.fn(async () => {}) }) {
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    req.user = { id: ownerId } as Express.User;
    next();
  });
  const handle = createStrategyHandlers({ db, now: () => now, logError, website });
  server.get('/companies', handle('companies'));
  server.post('/companies', handle('companyCreate'));
  server.get('/companies/:companyId/heads', handle('heads'));
  server.post('/companies/:companyId/heads', handle('headCreate'));
  server.patch('/companies/:companyId/heads/:headId', handle('headPatch'));
  server.delete('/companies/:companyId/heads/:headId', handle('headDelete'));
  server.post('/companies/:companyId/if-then', handle('ruleCreate'));
  server.patch('/companies/:companyId/if-then/:ruleId', handle('rulePatch'));
  server.delete('/companies/:companyId/if-then/:ruleId', handle('ruleDelete'));
  server.post('/companies/:companyId/options/:optionId/decide', handle('optionDecide'));
  server.post('/companies/:companyId/options', handle('optionCreate'));
  server.post('/companies/:companyId/options/:optionId/reject', handle('optionReject'));
  server.patch('/companies/:companyId/rounds/:roundId', handle('roundPatch'));
  server.post('/companies/:companyId/rounds/:roundId/open', handle('roundOpen'));
  server.post('/companies/:companyId/rounds/:roundId/close', handle('roundClose'));
  server.get('/companies/:companyId/rounds/:roundId/answers', handle('answers'));
  server.patch('/companies/:companyId/today/:boardId/items/:itemId', handle('todayPatch'));
  server.patch('/companies/:companyId', handle('companyPatch'));
  server.post('/companies/:companyId/website/refresh', handle('websiteRefresh'));
  server.post('/companies/:companyId/claims', handle('claimCreate'));
  server.patch('/companies/:companyId/notebook/:entryId', handle('notebookPatch'));
  server.get('/companies/:companyId/today', handle('today'));
  server.get('/companies/:companyId/overview', handle('overview'));
  server.post('/companies/:companyId/rounds', handle('roundCreate'));
  server.post('/companies/:companyId/one-page/decide', handle('pageDecide'));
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
  db = createStrategyMethods(mongoose);
});
beforeEach(async () => {
  logError.mockClear();
  await Promise.all(
    Object.entries(mongoose.models)
      .filter(([name]) => name.startsWith('Strategy'))
      .map(([, model]) => model.deleteMany({})),
  );
  const response = await request(app())
    .post('/companies')
    .send({ ownerDescription: 'Có 12 khách' });
  if (response.status !== 201) {
    throw new Error('Company fixture creation failed');
  }
  scope = { ownerId, companyId: response.body.data.company.id };
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('Strategy handler behavior', () => {
  it('creates pending website fetches and leaves description-only companies not_requested', async () => {
    const website = { start: jest.fn(async () => {}) };
    const created = await request(app(website))
      .post('/companies')
      .send({ websiteUrl: 'https://example.com', ownerDescription: 'Owner fallback' });
    expect(created.status).toBe(201);
    expect(created.body.data.websiteFetch).toBe('pending');
    expect(created.body.data.company).toMatchObject({
      websiteFetch: 'pending',
      ownerDescription: 'Owner fallback',
    });
    expect(website.start).toHaveBeenCalledWith(
      expect.objectContaining({
        id: created.body.data.company.id,
        websiteUrl: 'https://example.com',
        websiteFetch: 'pending',
      }),
    );
    const withoutUrl = await request(app(website))
      .post('/companies')
      .send({ ownerDescription: 'Description only' });
    expect(withoutUrl.body.data.websiteFetch).toBe('not_requested');
    expect(website.start).toHaveBeenCalledTimes(1);
  });

  it('resets changed website fields and starts a fetch only when the URL changes', async () => {
    const website = { start: jest.fn(async () => {}) };
    const changed = await request(app(website))
      .patch(`/companies/${scope.companyId}`)
      .send({ websiteUrl: 'https://example.com' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.websiteFetch).toBe('pending');
    expect(website.start).toHaveBeenCalledTimes(1);
    const same = await request(app(website))
      .patch(`/companies/${scope.companyId}`)
      .send({ websiteUrl: 'https://example.com', ownerDescription: 'New owner fallback' });
    expect(same.status).toBe(200);
    expect(website.start).toHaveBeenCalledTimes(1);
  });

  it('refreshes under owner scope, recovers pending jobs, rejects missing URLs, and validates empty input', async () => {
    const website = { start: jest.fn(async () => {}) };
    const server = app(website);
    const path = `/companies/${scope.companyId}/website/refresh`;
    expect((await request(server).post(path).send({})).body.error.code).toBe('NO_WEBSITE');
    await request(server)
      .patch(`/companies/${scope.companyId}`)
      .send({ websiteUrl: 'https://example.com' });
    expect((await request(server).post(path).send({})).status).toBe(202);
    await db.saveStrategyWebsite(scope, 'https://example.com', { status: 'failed', code: 'DNS' });
    const refreshed = await request(server).post(path).send({});
    expect(refreshed.status).toBe(202);
    expect(refreshed.body.data).toMatchObject({ websiteFetch: 'pending' });
    expect(refreshed.body.data).not.toHaveProperty('websiteText');
    expect(refreshed.body.data.websiteFetchCode).toBeUndefined();
    expect(website.start).toHaveBeenCalledTimes(3);
    expect((await request(server).post(path).send({ status: 'ready' })).status).toBe(400);
    expect((await request(server).post(`${path}?unexpected=true`).send({})).status).toBe(400);
    const foreign = value(
      await db.createStrategyCompany(
        { ownerId: 'f'.repeat(24) },
        {
          name: '',
          industry: null,
          region: null,
          websiteUrl: 'https://foreign.example',
          ownerDescription: '',
          ownerSaidAt: now.toISOString(),
          websiteText: '',
          profileSummary: null,
          activeAt: now.toISOString(),
          websiteFetch: 'pending',
        },
      ),
    );
    expect(
      (await request(server).post(`/companies/${foreign.id}/website/refresh`).send({})).status,
    ).toBe(404);
    expect(website.start).toHaveBeenCalledTimes(3);
  });

  it('preserves company and description through pending to failed and pending to ready', async () => {
    const jobs: Promise<void>[] = [];
    const read = jest.fn(async () => ({
      ok: false as const,
      error: { code: 'SOCIAL_LINK' as const },
    }));
    const service = createWebsiteService({
      db,
      read,
      consume: async () => true,
      budgets: websiteBudgets({}),
      logError,
    });
    const website: WebsiteService = {
      start: (company) => {
        const job = service.start(company);
        jobs.push(job);
        return job;
      },
    };
    const created = await request(app(website))
      .post('/companies')
      .send({ websiteUrl: 'https://facebook.com/example', ownerDescription: 'Owner fallback' });
    expect(created.status).toBe(201);
    const localScope = { ownerId, companyId: created.body.data.company.id };
    await Promise.all(jobs);
    expect(await db.getStrategyCompany(localScope)).toMatchObject({
      websiteFetch: 'failed',
      websiteFetchCode: 'SOCIAL_LINK',
      ownerDescription: 'Owner fallback',
      websiteText: '',
    });
    expect(read).not.toHaveBeenCalled();
    const readyService = createWebsiteService({
      db,
      read: async () => ({
        ok: true,
        value: {
          url: 'https://example.com/',
          title: 'Example',
          text: 'Untrusted evidence',
          accessedAt: now.toISOString(),
        },
      }),
      consume: async () => true,
      budgets: websiteBudgets({}),
      logError,
    });
    const readyJobs: Promise<void>[] = [];
    const readyWebsite: WebsiteService = {
      start: (company) => {
        const job = readyService.start(company);
        readyJobs.push(job);
        return job;
      },
    };
    const patched = await request(app(readyWebsite))
      .patch(`/companies/${localScope.companyId}`)
      .send({ websiteUrl: 'https://example.com' });
    expect(patched.body.data.websiteFetch).toBe('pending');
    await Promise.all(readyJobs);
    const saved = await db.getStrategyCompany(localScope);
    expect(saved).toMatchObject({
      websiteFetch: 'ready',
      websiteText: 'Untrusted evidence',
      ownerDescription: 'Owner fallback',
    });
    expect(saved?.websiteSourceId).toMatch(/^[a-f0-9]{24}$/);
    expect(saved?.websiteFetchCode).toBeUndefined();
    expect(await db.getStrategyRecord(localScope, 'source', saved?.websiteSourceId)).toMatchObject({
      url: 'https://example.com/',
      snippet: 'Untrusted evidence',
    });
  });

  it('rejects unknown operations during registration (N-10)', () => {
    expect(() =>
      createStrategyHandlers({ db, logError, website: { start: jest.fn() } })('notebok' as never),
    ).toThrow('Unknown Strategy operation');
  });

  it('logs a corrupted stored record as a sanitized 500 (SF-1/SF-3/T-8)', async () => {
    await mongoose.models.StrategyClaim.collection.insertOne({
      ...scope,
      text: 'secret invalid record',
    });
    const result = await request(app()).get(`/companies/${scope.companyId}/overview`);
    expect(result.status).toBe(500);
    expect(result.body).toEqual({ error: { code: 'INTERNAL' } });
    expect(logError).toHaveBeenCalledWith({
      operation: 'overview',
      ...scope,
      errorName: 'StrategyInvariantError',
    });
    expect(JSON.stringify(logError.mock.calls)).not.toContain('secret');
  });

  it('treats a server-side ZodError as an internal failure (T-8)', async () => {
    const { z } = jest.requireActual('zod');
    jest
      .spyOn(db, 'getStrategyToday')
      .mockRejectedValueOnce(
        new z.ZodError([{ code: 'custom', path: ['secret'], message: 'secret' }]),
      );
    const result = await request(app()).get(`/companies/${scope.companyId}/today`);
    expect(result.status).toBe(500);
    expect(result.body).toEqual({ error: { code: 'INTERNAL' } });
    expect(logError).toHaveBeenCalledWith({ operation: 'today', ...scope, errorName: 'ZodError' });
  });

  it('keeps the open round and its answers ahead of a newer draft in overview (BLK-2/T-5/T-10)', async () => {
    const head = value(
      await db.saveStrategyRecord(scope, 'head', {
        name: 'Lan',
        role: 'Bán hàng',
        active: true,
        email: 'lan@example.com',
      }),
    );
    const questionId = 'c'.repeat(24);
    const round = value(
      await db.saveStrategyRecord(scope, 'round', {
        weekOf: '2026-10-26',
        closesAt: '2026-11-01T16:59:59.999Z',
        status: 'draft',
        questions: [{ headId: head.id, items: [{ id: questionId, text: prose }] }],
      }),
    );
    await db.transitionStrategyRecord(scope, 'round', round.id, { kind: 'round_open' }, now);
    const answer = value(
      await db.saveStrategyRecord(scope, 'answer', {
        roundId: round.id,
        headId: head.id,
        answers: [{ questionId, text: 'Có khách' }],
        submittedAt: now.toISOString(),
      }),
    );
    await db.saveStrategyRecord(scope, 'summary', {
      roundId: round.id,
      perGoal: [],
      flags: [],
      ownerDecisions: [],
    });
    await db.saveStrategyRecord(scope, 'round', {
      weekOf: '2026-11-02',
      closesAt: '2026-11-08T16:59:59.999Z',
      status: 'draft',
      questions: [],
    });
    await db.saveStrategyRecord(scope, 'today', { date: '2026-10-27', items: [], keyNumbers: [] });
    const result = await request(app()).get(`/companies/${scope.companyId}/overview`);
    expect(result.status).toBe(200);
    expect(result.body.data.round.id).toBe(round.id);
    expect(result.body.data.answers.items.map((entry: { id: string }) => entry.id)).toEqual([
      answer.id,
    ]);
    expect(result.body.data.summary.roundId).toBe(round.id);
    expect(result.body.data.today.date).toBe('2026-10-27');
    for (const name of ['goals', 'heads', 'answers', 'claims', 'options', 'ifThens', 'notebook']) {
      expect(result.body.data[name]).toEqual({ items: expect.any(Array) });
    }
    expect(result.body.data.heads.items[0]).not.toHaveProperty('email');
  });

  it('resets a moved draft deadline and stamps round and rule owner text (SF-4/T-3)', async () => {
    const prefix = `/companies/${scope.companyId}`;
    const head = value(
      await db.saveStrategyRecord(scope, 'head', { name: 'Lan', role: 'Bán hàng', active: true }),
    );
    const created = await request(app())
      .post(`${prefix}/rounds`)
      .send({
        weekOf: '2026-10-26',
        questions: [{ headId: head.id, items: [{ id: 'c'.repeat(24), text: 'Có 12 khách?' }] }],
      });
    expect(created.status).toBe(201);
    expect(created.body.data.questions[0].items[0].text.provenance).toEqual({
      kind: 'owner',
      quote: 'Có 12 khách?',
      saidAt: now.toISOString(),
    });
    const moved = await request(app())
      .patch(`${prefix}/rounds/${created.body.data.id}`)
      .send({ weekOf: '2026-11-02' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.closesAt).toBe('2026-11-08T16:59:59.999Z');
    const invalid = await request(app())
      .patch(`${prefix}/rounds/${created.body.data.id}`)
      .send({ closesAt: '2026-12-01T00:00:00.000Z' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.fields).toContainEqual({
      path: 'closesAt',
      rule: 'INVALID_CLOSE_DATE',
    });
    const rule = await request(app()).post(`${prefix}/if-then`).send({
      ifText: 'Có 12 khách',
      thenText: 'Gọi chủ',
      earlySignal: 'Khách ít',
      watcherName: 'Lan',
    });
    expect(rule.status).toBe(201);
    for (const field of ['ifText', 'thenText', 'earlySignal']) {
      expect(rule.body.data[field].provenance).toEqual({
        kind: 'owner',
        quote: rule.body.data[field].text,
        saidAt: now.toISOString(),
      });
    }
    const patched = await request(app())
      .patch(`${prefix}/if-then/${rule.body.data.id}`)
      .send({ ifText: 'Có 25 khách', thenText: 'Hỏi chủ', earlySignal: 'Khách tăng' });
    expect(patched.status).toBe(200);
    for (const field of ['ifText', 'thenText', 'earlySignal']) {
      expect(patched.body.data[field].provenance).toEqual({
        kind: 'owner',
        quote: patched.body.data[field].text,
        saidAt: now.toISOString(),
      });
    }
  });

  it('supports head patch/delete, email clearing, stable revocation and hidden tokens (N-12/N-13/T-6)', async () => {
    const head = value(
      await db.saveStrategyRecord(scope, 'head', {
        name: 'Lan',
        role: 'Bán hàng',
        active: true,
        email: 'lan@example.com',
      }),
    );
    await mongoose.models.StrategyHead.updateOne(
      { ...scope, _id: head.id },
      { $set: { tokenHash: 'e'.repeat(64), tokenExpiresAt: now, tokenCreatedAt: now } },
    );
    const endpoint = `/companies/${scope.companyId}/heads/${head.id}`;
    const patched = await request(app()).patch(endpoint).send({ email: null, active: false });
    expect(patched.status).toBe(200);
    expect(patched.body.data).not.toHaveProperty('email');
    expect(patched.body.data.active).toBe(false);
    const raw = await mongoose.models.StrategyHead.findById(head.id)
      .select('+revokedAt +tokenHash')
      .lean<{ revokedAt?: Date } | null>();
    expect(raw?.revokedAt).toEqual(now);
    expect(raw).not.toHaveProperty('tokenHash');
    const earlier = new Date(now.valueOf() - 3600000);
    await mongoose.models.StrategyHead.updateOne(
      { ...scope, _id: head.id },
      { $set: { revokedAt: earlier } },
    );
    const again = await request(app()).patch(endpoint).send({ role: 'Quản lý' });
    expect(again.status).toBe(200);
    const deleted = await request(app()).delete(endpoint);
    expect(deleted.body).toEqual({ data: { deleted: true } });
    const after = await mongoose.models.StrategyHead.findById(head.id)
      .select('+revokedAt')
      .lean<{ revokedAt?: Date } | null>();
    expect(after?.revokedAt).toEqual(earlier);
    for (const response of [
      patched,
      again,
      await request(app()).get(`/companies/${scope.companyId}/heads`),
    ]) {
      for (const field of ['tokenHash', 'tokenCreatedAt', 'tokenExpiresAt', 'revokedAt']) {
        expect(JSON.stringify(response.body)).not.toContain(field);
      }
    }
  });

  it('creates a comparison for the signed-in owner without deciding for them', async () => {
    const path = `/companies/${scope.companyId}/options`;
    const draft = {
      question: 'How to distribute?',
      optionA: 'Direct to buyers',
      optionB: 'Find a distributor',
      preferred: 'B',
    };
    for (const invalid of [
      { ...draft, status: 'decided' },
      { ...draft, preferred: 'C' },
      { ...draft, optionB: draft.optionA },
    ]) {
      expect((await request(app()).post(path).send(invalid)).status).toBe(400);
    }
    const missing = 'e'.repeat(24);
    expect((await request(app()).post(`/companies/${missing}/options`).send(draft)).status).toBe(
      404,
    );
    const response = await request(app()).post(path).send(draft);
    expect(response.status).toBe(201);
    const option = response.body.data;
    expect(option).toMatchObject({
      createdVia: 'owner_form',
      status: 'proposed',
      recommended: 'B',
      question: {
        text: draft.question,
        provenance: { kind: 'owner', saidAt: now.toISOString(), quote: draft.question },
      },
      options: [
        { summary: { text: draft.optionA, provenance: { kind: 'owner' } } },
        { summary: { text: draft.optionB, provenance: { kind: 'owner' } } },
      ],
    });
    expect(option.decidedBy).toBeUndefined();
    expect((await db.getStrategyRecord(scope, 'options', option.id))?.createdVia).toBe(
      'owner_form',
    );
    const action = await request(app()).post(`${path}/${option.id}/decide`).send({ label: 'A' });
    expect(action.body.data).toMatchObject({
      status: 'decided',
      decidedLabel: 'A',
      decidedBy: scope.ownerId,
      createdVia: 'owner_form',
    });
    expect(
      (await request(app()).post(`${path}/${option.id}/decide`).send({ label: 'B' })).status,
    ).toBe(409);
  });

  it('maps option, round, Today, reference and product-cap conflicts over HTTP (T-6/SF-8)', async () => {
    const prefix = `/companies/${scope.companyId}`;
    const choice = { summary: prose, cost: prose, gain: prose, risk: prose };
    const makeOption = () =>
      db.saveStrategyRecord(scope, 'options', {
        question: prose,
        options: [
          { ...choice, label: 'A' },
          { ...choice, label: 'B' },
        ],
        recommended: 'A',
        status: 'proposed',
      });
    const option = value(await makeOption());
    const decide = `${prefix}/options/${option.id}/decide`;
    expect((await request(app()).post(decide).send({ label: 'A' })).status).toBe(200);
    const repeat = await request(app()).post(decide).send({ label: 'A' });
    expect(repeat.status).toBe(409);
    expect(repeat.body.error.code).toBe('ALREADY_DECIDED');
    const rejected = value(await makeOption());
    const reject = `${prefix}/options/${rejected.id}/reject`;
    expect((await request(app()).post(reject).send({})).body.data.status).toBe('rejected');
    expect((await request(app()).post(reject).send({})).status).toBe(409);
    const first = await request(app())
      .post(`${prefix}/rounds`)
      .send({ weekOf: '2026-10-26', questions: [] });
    const second = await request(app())
      .post(`${prefix}/rounds`)
      .send({ weekOf: '2026-11-02', questions: [] });
    const open = (id: string) => request(app()).post(`${prefix}/rounds/${id}/open`).send({});
    expect((await open(first.body.data.id)).status).toBe(200);
    const conflict = await open(second.body.data.id);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('OPEN_ROUND_EXISTS');
    expect(
      (await request(app()).post(`${prefix}/rounds/${first.body.data.id}/close`).send({})).body.data
        .status,
    ).toBe('closed');
    expect(
      (await request(app()).post(`${prefix}/rounds/${first.body.data.id}/close`).send({})).status,
    ).toBe(409);
    const expired = await request(app())
      .post(`${prefix}/rounds`)
      .send({ weekOf: '2026-10-19', questions: [] });
    const unavailable = await open(expired.body.data.id);
    expect(unavailable.status).toBe(409);
    expect(unavailable.body.error.code).toBe('ROUND_EXPIRED');
    const rule = value(
      await db.saveStrategyRecord(scope, 'rule', {
        ifText: prose,
        thenText: prose,
        earlySignal: prose,
        watcherName: 'Lan',
        status: 'watching',
      }),
    );
    const board = value(
      await db.saveStrategyRecord(scope, 'today', {
        date: '2026-10-27',
        items: [
          {
            id: 'c'.repeat(24),
            title: prose,
            recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
            actionLabel: 'Xem',
            ref: { kind: 'if_then', id: rule.id },
            status: 'open',
          },
        ],
        keyNumbers: [],
      }),
    );
    const item = `${prefix}/today/${board.id}/items/${board.items[0].id}`;
    expect((await request(app()).patch(item).send({ status: 'done' })).status).toBe(200);
    const done = await request(app()).patch(item).send({ status: 'dismissed' });
    expect(done.status).toBe(409);
    expect(done.body.error.code).toBe('ITEM_NOT_OPEN');
    const referenced = await request(app()).delete(`${prefix}/if-then/${rule.id}`);
    expect(referenced.status).toBe(409);
    expect(referenced.body.error.code).toBe('REFERENCED');
    await mongoose.models.StrategyHead.insertMany(
      Array.from({ length: 50 }, () => ({ ...scope, name: 'Lan', role: 'Bán hàng', active: true })),
    );
    const capped = await request(app())
      .post(`${prefix}/heads`)
      .send({ name: 'Hà', role: 'Bán hàng' });
    expect(capped.status).toBe(409);
    expect(capped.body.error.code).toBe('LIMIT_REACHED');
  });

  it('keeps quote-only notebook provenance and resets changed website state (N-11/N-14/N-16)', async () => {
    const provenance = { kind: 'estimate' as const, method: 'Khảo sát' };
    const note = value(
      await db.saveStrategyRecord(scope, 'notebook', {
        type: 'fact',
        text: prose,
        date: now.toISOString(),
        status: 'active',
        provenance,
      }),
    );
    const quoted = await request(app())
      .patch(`/companies/${scope.companyId}/notebook/${note.id}`)
      .send({ quote: 'Có 12 khách' });
    expect(quoted.status).toBe(200);
    expect(quoted.body.data.provenance).toEqual(provenance);
    expect(quoted.body.data.text).toEqual(prose);
    await mongoose.models.StrategyCompany.updateOne(
      { ...scope, _id: scope.companyId },
      {
        $set: {
          websiteUrl: 'https://old.example.com',
          websiteText: 'old secret text',
          websiteSourceId: 'c'.repeat(24),
          websiteFetch: 'ready',
          websiteFetchCode: 'old',
        },
      },
    );
    const listing = await request(app()).get('/companies');
    expect(listing.body.data.items[0]).not.toHaveProperty('websiteText');
    const changed = await request(app())
      .patch(`/companies/${scope.companyId}`)
      .send({ websiteUrl: 'https://new.example.com' });
    expect(changed.status).toBe(200);
    expect(changed.body.data).not.toHaveProperty('websiteText');
    expect(changed.body.data.websiteFetch).toBe('pending');
    const saved = await db.getStrategyCompany(scope);
    expect(saved?.websiteSourceId).toBeUndefined();
    expect(saved?.websiteFetchCode).toBeUndefined();
  });
  it('assigns company description provenance on create and each owner edit', async () => {
    const before = await db.getStrategyCompany(scope);
    expect(before?.ownerProvenance).toEqual({
      kind: 'owner',
      quote: 'Có 12 khách',
      saidAt: now.toISOString(),
    });
    const response = await request(app())
      .patch(`/companies/${scope.companyId}`)
      .send({ ownerDescription: 'Có 25 khách' });
    expect(response.status).toBe(200);
    expect(response.body.data.ownerProvenance).toEqual({
      kind: 'owner',
      quote: 'Có 25 khách',
      saidAt: now.toISOString(),
    });
  });
  it('stamps owner-edited text using server time, normalizes NFC and rejects forged provenance', async () => {
    const response = await request(app())
      .post(`/companies/${scope.companyId}/claims`)
      .send({ text: 'Có 12 khách', saidAt: '2026-10-26T03:00:00.000Z' });
    expect(response.status).toBe(201);
    expect(response.body.data.text).toEqual({
      text: 'Có 12 khách',
      provenance: { kind: 'owner', quote: 'Có 12 khách', saidAt: now.toISOString() },
    });
    const bad = await request(app())
      .post(`/companies/${scope.companyId}/claims`)
      .send({ text: 'Có 12 khách', saidAt: now.toISOString(), provenance: { kind: 'web' } });
    expect(bad.status).toBe(400);
  });

  it('replaces owner notebook text with server attribution while retaining other fields', async () => {
    const note = value(
      await db.saveStrategyRecord(scope, 'notebook', {
        type: 'fact',
        text: prose,
        date: now.toISOString(),
        status: 'active',
      }),
    );
    const response = await request(app())
      .patch(`/companies/${scope.companyId}/notebook/${note.id}`)
      .send({ text: 'Có 25 khách' });
    expect(response.status).toBe(200);
    expect(response.body.data.text.provenance).toEqual({
      kind: 'owner',
      quote: 'Có 25 khách',
      saidAt: now.toISOString(),
    });
    expect(response.body.data.type).toBe('fact');
    expect(response.body.data.provenance.kind).toBe('owner');
  });

  it('uses the same latest-board fallback in Today and overview and omits private profile fields', async () => {
    await db.saveStrategyRecord(scope, 'today', { date: '2026-10-25', items: [], keyNumbers: [] });
    const today = await request(app()).get(`/companies/${scope.companyId}/today?date=2026-10-27`);
    const overview = await request(app()).get(
      `/companies/${scope.companyId}/overview?date=2026-10-27`,
    );
    expect(today.body.data.date).toBe('2026-10-25');
    expect(overview.body.data.today).toEqual(today.body.data);
    expect(overview.body.data.company.websiteText).toBeUndefined();
    expect(overview.body.data.conversationId).toBeNull();
    expect(overview.body.data.agent.ready).toBe(false);
  });

  it('refuses foreign head ids and relative/impossible dates without persisting a round', async () => {
    const foreign = await request(app())
      .post('/companies')
      .send({ ownerDescription: 'Công ty khác' });
    const head = value(
      await db.saveStrategyRecord({ ownerId, companyId: foreign.body.data.company.id }, 'head', {
        name: 'Lan',
        role: 'Bán hàng',
        active: true,
      }),
    );
    const endpoint = `/companies/${scope.companyId}/rounds`;
    const rejected = await request(app())
      .post(endpoint)
      .send({
        weekOf: '2026-10-26',
        questions: [
          { headId: head.id, items: [{ id: 'c'.repeat(24), text: 'Có bao nhiêu khách?' }] },
        ],
      });
    expect(rejected.status).toBe(422);
    expect(rejected.body).toEqual({ error: { code: 'INVALID_REFERENCE' } });
    expect(
      (await request(app()).get(`/companies/${scope.companyId}/today?date=today`)).status,
    ).toBe(400);
    expect(
      (await request(app()).get(`/companies/${scope.companyId}/today?date=2026-02-29`)).status,
    ).toBe(400);
    expect(await db.listStrategyRecords(scope, 'round', { limit: 50 })).toEqual([]);
  });

  it('promotes only named proposals and keeps a later advisor proposal separate', async () => {
    value(await db.proposeStrategyPage(scope, { bottleneck: prose, direction: prose }, now));
    const response = await request(app())
      .post(`/companies/${scope.companyId}/one-page/decide`)
      .send({ parts: ['bottleneck'] });
    expect(response.status).toBe(200);
    expect(response.body.data.bottleneck.decided.decidedBy).toBe(ownerId);
    expect(response.body.data.direction.decided).toBeUndefined();
    await db.proposeStrategyPage(scope, { bottleneck: { text: 'Hướng mới', numbers: [] } }, now);
    const page = await db.getStrategyRecord(scope, 'page');
    expect(page?.bottleneck.decided?.content).toEqual(prose);
    expect(page?.bottleneck.proposal?.content).toEqual({ text: 'Hướng mới', numbers: [] });
  });

  it('sanitizes database failures, while preserving absence as a successful null', async () => {
    expect((await request(app()).get(`/companies/${scope.companyId}/today`)).body).toEqual({
      data: null,
    });
    jest
      .spyOn(db, 'getStrategyToday')
      .mockRejectedValueOnce(
        Object.assign(new Error('secret credentials and query'), { code: 50 }),
      );
    const failure = await request(app()).get(`/companies/${scope.companyId}/today`);
    expect(failure.status).toBe(500);
    expect(failure.body).toEqual({ error: { code: 'INTERNAL' } });
    expect(logError).toHaveBeenCalledWith({
      operation: 'today',
      ownerId,
      companyId: scope.companyId,
      errorName: 'Error',
      mongoCode: 50,
    });
  });
});
