import path from 'node:path';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createModels, createMethods, tenantStorage } from '@librechat/data-schemas';
import {
  STRATEGY_LIMITS,
  strategyDataSchemas,
  strategyBusinessWeek,
} from 'librechat-data-provider';
import type { StrategyKind, StrategyScope } from 'librechat-data-provider';
import type { StrategyOperation } from '../handlers';
import { checkInAnswers, notes, sources } from './phuAn';
import { createStrategyHandlers } from '../handlers';
import { demoValue, demoTimeline } from './seedDemo';
import { compareSecret } from '../../auth/hashing';
import { runDemoSeed } from './main';

let mongo: MongoMemoryServer;
let seeded: Awaited<ReturnType<typeof runDemoSeed>>;
const now = new Date('2026-10-27T03:00:00.000Z');
const env: NodeJS.ProcessEnv = {
  CEO_OS_DEMO_EMAIL: 'phu.demo@example.com',
  CEO_OS_DEMO_PASSWORD: 'Demo-password-for-tests',
};
const models = createModels(mongoose);
const db = createMethods(mongoose);
const scope = (): StrategyScope => ({ ownerId: seeded.ownerId, companyId: seeded.companyId });
const connect = () => mongoose.connect(env.MONGO_URI!);

it('exits successfully through the built CLI when the demo already exists', async () => {
  const result = await promisify(execFile)(
    process.execPath,
    [path.resolve(__dirname, '../../../../../config/ceo-os/seed-demo.js'), '--if-missing'],
    { env: { ...process.env, ...env }, timeout: 30000 },
  );
  const lines = result.stdout.trim().split('\n');
  expect(JSON.parse(lines[lines.length - 1])).toMatchObject({
    seeded: false,
    companyId: seeded.companyId,
  });
  expect(result.stderr).not.toContain(env.CEO_OS_DEMO_PASSWORD);
}, 60000);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  env.MONGO_URI = mongo.getUri();
  seeded = await runDemoSeed(env, [], now);
}, 120000);
afterAll(async () => {
  mongoose.set('debug', false);
  await mongoose.disconnect();
  await mongo?.stop();
});

it('seeds validated, referenced data, real local credentials and no head tokens', async () => {
  await connect();
  expect(seeded.counts).toMatchObject({
    company: 1,
    source: 17,
    notebook: notes.length,
    claim: 5,
    market: 1,
    goals: 1,
    goalItems: 3,
    page: 1,
    options: 1,
    rule: 8,
    head: 4,
    round: 2,
    answer: 4,
    summary: 1,
    today: 1,
    binding: 0,
  });
  const user = await db.findUser({ email: env.CEO_OS_DEMO_EMAIL }, '+password');
  expect(user).toMatchObject({ provider: 'local', emailVerified: true, role: 'USER' });
  expect(user?.expiresAt).toBeUndefined();
  expect(await compareSecret(env.CEO_OS_DEMO_PASSWORD!, user!.password!)).toBe(true);
  expect(await db.getStrategySelection({ ownerId: seeded.ownerId })).toBe(seeded.companyId);
  const company = await db.getStrategyCompany(scope());
  expect(company).toMatchObject({ name: 'Bao Bì Phú An', websiteFetch: 'not_requested' });
  for (const kind of Object.keys(strategyDataSchemas) as StrategyKind[]) {
    const records = await db.listStrategyRecords(scope(), kind, {
      limit: kind === 'head' ? STRATEGY_LIMITS.heads : 100,
    });
    for (const record of records) {
      const {
        id: _id,
        ownerId: _owner,
        companyId: _company,
        tenantId: _tenant,
        createdAt: _created,
        updatedAt: _updated,
        ...data
      } = record;
      expect(await db.validateStrategyReferences(scope(), data)).toBe(true);
    }
  }
  const storedSources = await db.listStrategyRecords(scope(), 'source', { limit: 100 });
  expect(storedSources.map((source) => source.url).sort()).toEqual(
    sources.map((source) => source.url).sort(),
  );
  const rawHeads = await models.StrategyHead.find(scope())
    .select('+tokenHash +tokenCreatedAt +tokenExpiresAt')
    .lean();
  for (const head of rawHeads) {
    expect(head.tokenHash).toBeUndefined();
    expect(head.tokenCreatedAt).toBeUndefined();
    expect(head.tokenExpiresAt).toBeUndefined();
  }
  const page = await db.getStrategyRecord(scope(), 'page');
  expect(page?.direction.decided?.decidedBy).toBe(seeded.ownerId);
  expect(page?.notDoing.decided).toBeDefined();
  expect(page?.bottleneck.proposal).toBeDefined();
  expect(page?.goals.proposal).toBeDefined();
  expect(page?.goals.decided).toBeUndefined();
  const comparisons = await db.listStrategyRecords(scope(), 'options', { limit: 100 });
  expect(comparisons[0]).toMatchObject({
    recommended: 'A',
    status: 'decided',
    decidedLabel: 'A',
    decidedAt: demoTimeline(now).session(3),
  });
  const notebook = await db.listStrategyRecords(scope(), 'notebook', { limit: 100 });
  expect(new Set(notebook.map((note) => note.type)).size).toBe(6);
  expect(notebook.length).toBeGreaterThanOrEqual(25);
  expect(notebook.length).toBeLessThanOrEqual(40);
  const answers = await db.listStrategyRecords(scope(), 'answer', { limit: 100 });
  const heads = await db.listStrategyRecords(scope(), 'head', { limit: 50 });
  for (const answer of answers) {
    const index = ['chị Ngân', 'anh Tâm', 'chị Diệp', 'anh Lực'].indexOf(
      heads.find((head) => head.id === answer.headId)!.name,
    );
    expect(answer.answers.map((item) => item.text)).toEqual(checkInAnswers[index]);
  }
  await mongoose.disconnect();
});

it('populates every Strategy REST read through the production handlers and in-memory Mongo', async () => {
  await connect();
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { user: { id: seeded.ownerId } });
    next();
  });
  const logError = jest.fn();
  const handler = createStrategyHandlers({
    db,
    now: () => now,
    logError,
    website: { start: async () => {} },
  });
  const routes: [string, StrategyOperation][] = [
    ['overview', 'overview'],
    ['notebook', 'notebook'],
    ['claims', 'claims'],
    ['market', 'market'],
    ['goals', 'goals'],
    ['one-page', 'page'],
    ['options', 'options'],
    ['if-then', 'rules'],
    ['heads', 'heads'],
    ['rounds', 'rounds'],
    ['today', 'today'],
    ['rounds/:roundId/answers', 'answers'],
    ['rounds/:roundId/summary', 'summary'],
    ['sources/:sourceId', 'source'],
  ];
  for (const [path, operation] of routes)
    app.get(`/api/strategy/companies/:companyId/${path}`, handler(operation));
  const base = `/api/strategy/companies/${seeded.companyId}`;
  for (const [path] of routes.filter(([path]) => !path.includes(':'))) {
    const response = await request(app).get(`${base}/${path}`);
    expect({ path, status: response.status }).toEqual({ path, status: 200 });
    expect(response.body.data).toBeTruthy();
    if (response.body.data.items) expect(response.body.data.items.length).toBeGreaterThan(0);
  }
  const closed = (
    await db.listStrategyRecords(scope(), 'round', { limit: 100, status: 'closed' })
  )[0];
  expect(closed.questions).toHaveLength(4);
  for (const group of closed.questions) expect(group.items).toHaveLength(4);
  const answers = await request(app).get(`${base}/rounds/${closed.id}/answers`);
  expect(answers.status).toBe(200);
  expect(answers.body.data.items).toHaveLength(4);
  const summary = await request(app).get(`${base}/rounds/${closed.id}/summary`);
  expect(summary.status).toBe(200);
  expect(summary.body.data.perGoal).toHaveLength(3);
  expect(summary.body.data.flags).toHaveLength(3);
  expect(summary.body.data.ownerDecisions).toHaveLength(2);
  const source = (await db.listStrategyRecords(scope(), 'source', { limit: 1 }))[0];
  expect((await request(app).get(`${base}/sources/${source.id}`)).body.data.url).toBe(source.url);
  const board = (await request(app).get(`${base}/today`)).body.data;
  expect(board.date).toBe('2026-10-27');
  expect(board.items).toHaveLength(3);
  expect(
    board.keyNumbers.map((item: { quantity: { value: number } }) => item.quantity.value),
  ).toEqual([2.1, 2.4, 1.52]);
  for (const item of board.items) expect(item.recommendation.cost.provenance).toBeDefined();
  expect((await db.getStrategyCurrentRound(scope(), strategyBusinessWeek(now)))?.status).toBe(
    'draft',
  );
  expect(logError).not.toHaveBeenCalled();
  await mongoose.disconnect();
});

it('does zero document writes on a second run, even on a later business day', async () => {
  const writes: string[] = [];
  const mutations = new Set([
    'insertOne',
    'insertMany',
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'deleteOne',
    'deleteMany',
    'bulkWrite',
    'replaceOne',
  ]);
  mongoose.set('debug', (collection, method) => {
    if (mutations.has(method)) writes.push(`${collection}.${method}`);
  });
  try {
    const again = await runDemoSeed(env, [], new Date('2026-11-02T18:00:00Z'));
    expect(again).toEqual({ ...seeded, seeded: false });
    expect(writes).toEqual([]);
  } finally {
    mongoose.set('debug', false);
  }
});

it('resets only the demo company, preserving other owners, same-owner companies and tenants', async () => {
  await connect();
  const companyData = {
    name: 'Công ty khác',
    industry: null,
    region: null,
    ownerDescription: '',
    ownerSaidAt: now.toISOString(),
    websiteText: '',
    profileSummary: null,
    activeAt: now.toISOString(),
    websiteFetch: 'not_requested' as const,
  };
  const protectedScopes: StrategyScope[] = [];
  for (const identity of [{ ownerId: 'f'.repeat(24) }, { ownerId: seeded.ownerId }]) {
    const company = demoValue(await db.createStrategyCompany(identity, companyData));
    const other = { ...identity, companyId: company.id };
    demoValue(
      await db.saveStrategyRecord(other, 'notebook', {
        type: 'fact',
        text: { text: 'Giữ nguyên', numbers: [] },
        date: now.toISOString(),
        status: 'active',
      }),
    );
    protectedScopes.push(other);
  }
  const tenantScope = await tenantStorage.run({ tenantId: 'other-tenant' }, async () => {
    const identity = { ownerId: seeded.ownerId, tenantId: 'other-tenant' };
    const company = demoValue(await db.createStrategyCompany(identity, companyData));
    return { ...identity, companyId: company.id };
  });
  const before = await Promise.all(
    protectedScopes.map((other) => db.listStrategyRecords(other, 'notebook', { limit: 100 })),
  );
  const tenantBefore = await tenantStorage.run({ tenantId: 'other-tenant' }, () =>
    db.getStrategyCompany(tenantScope),
  );
  const userBefore = await db.findUser({ email: env.CEO_OS_DEMO_EMAIL }, '+password');
  await mongoose.disconnect();
  const later = new Date('2026-10-28T18:00:00Z');
  const reset = await runDemoSeed(env, ['--reset'], later);
  expect(reset).toEqual({ ...seeded, seeded: true });
  await connect();
  const after = await Promise.all(
    protectedScopes.map((other) => db.listStrategyRecords(other, 'notebook', { limit: 100 })),
  );
  expect(after).toEqual(before);
  expect(
    await tenantStorage.run({ tenantId: 'other-tenant' }, () => db.getStrategyCompany(tenantScope)),
  ).toEqual(tenantBefore);
  const userAfter = await db.findUser({ email: env.CEO_OS_DEMO_EMAIL }, '+password');
  expect(JSON.parse(JSON.stringify(userAfter))).toEqual(JSON.parse(JSON.stringify(userBefore)));
  expect((await db.getStrategyToday(scope(), '2026-10-29'))?.date).toBe('2026-10-29');
  expect(
    await models.StrategyCompany.countDocuments({
      ownerId: seeded.ownerId,
      tenantId: { $in: [null, ''] },
    }),
  ).toBe(2);
  await mongoose.disconnect();
});

it('rejects missing credentials, unknown flags and credential mismatch without replacing a user', async () => {
  await expect(runDemoSeed({ ...env, CEO_OS_DEMO_PASSWORD: undefined })).rejects.toThrow(
    'DEMO_CONFIGURATION',
  );
  await expect(runDemoSeed({ ...env, CEO_OS_DEMO_EMAIL: undefined })).rejects.toThrow(
    'DEMO_CONFIGURATION',
  );
  await expect(runDemoSeed(env, ['--all'])).rejects.toThrow('DEMO_USAGE');
  await expect(
    runDemoSeed({ ...env, CEO_OS_DEMO_PASSWORD: 'A-different-password' }),
  ).rejects.toThrow('DEMO_LOCAL_CREDENTIALS_MISMATCH');
});
