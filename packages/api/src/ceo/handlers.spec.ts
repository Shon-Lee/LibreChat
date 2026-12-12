import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { aop } from 'librechat-data-provider';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createModels, createCeoMethods } from '@librechat/data-schemas';
import type { CeoMethods } from '@librechat/data-schemas';
import type { RequestHandler } from 'express';
import type { CeoAdvisor } from './advisor/types';
import { createCeoHandlers, ceoUploadErrorHandler } from './handlers';
import { createCompanyKnowledge } from './knowledge/retriever';
import { ceoDefaultRoles } from './advisor/templates';
import { createDemoAdvisor } from './advisor/demo';
import { CeoAdvisorError } from './advisor/types';
import { createLlmAdvisor } from './advisor/llm';

let mongo: MongoMemoryServer;
let db: CeoMethods;
let uploadDir: string;
const userA = 'a'.repeat(24);
const userB = 'b'.repeat(24);
const now = new Date('2026-11-30T03:00:00.000Z');
const logger = { error: jest.fn() };

/** Stands in for multer: the test sends the bytes as the raw body with a name header. */
const fakeUpload: RequestHandler = (req, _res, next) => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    const buffer = Buffer.concat(chunks);
    if (buffer.length) {
      req.file = {
        originalname: String(req.headers['x-file-name']),
        mimetype: 'application/octet-stream',
        size: buffer.length,
        buffer,
      } as Express.Multer.File;
    }
    next();
  });
};

function app(user: string, advisor: CeoAdvisor = createDemoAdvisor(), at: Date = now) {
  const server = express();
  server.use((req, _res, next) => {
    req.user = { id: user } as Express.User;
    next();
  });
  server.post('/companies/:companyId/files', fakeUpload, ceoUploadErrorHandler);
  server.use(express.json());
  const handle = createCeoHandlers({ db, advisor, uploadDir, logger, now: () => at });
  server.get('/status', handle('status'));
  server.get('/companies', handle('companies'));
  server.post('/companies', handle('companyCreate'));
  server.patch('/companies/:companyId', handle('companyPatch'));
  server.get('/companies/:companyId/overview', handle('overview'));
  server.get('/companies/:companyId/threads', handle('threads'));
  server.post('/companies/:companyId/threads', handle('threadCreate'));
  server.get('/companies/:companyId/threads/:threadId', handle('thread'));
  server.post('/companies/:companyId/threads/:threadId/messages', handle('message'));
  server.post('/companies/:companyId/threads/:threadId/messages/stream', handle('messageStream'));
  server.get('/companies/:companyId/docs', handle('docs'));
  server.get('/companies/:companyId/docs/:docId', handle('doc'));
  server.post('/companies/:companyId/docs/:docId/lock', handle('docLock'));
  server.post('/companies/:companyId/docs/:docId/weekly', handle('weekly'));
  server.patch('/companies/:companyId/docs/:docId/lean', handle('leanPatch'));
  server.patch('/companies/:companyId/docs/:docId/actuals', handle('actualsPatch'));
  server.patch('/companies/:companyId/docs/:docId/targets/:targetId', handle('targetPatch'));
  server.patch('/companies/:companyId/docs/:docId/blocks', handle('blocksPatch'));
  server.patch('/companies/:companyId/docs/:docId/flows', handle('flowsPatch'));
  server.post('/companies/:companyId/fast-onboard', handle('fastOnboard'));
  server.post('/companies/:companyId/docs/:docId/items', handle('itemCreate'));
  server.post('/companies/:companyId/docs/:docId/items/accept-all', handle('itemsAcceptAll'));
  server.patch('/companies/:companyId/docs/:docId/items/:itemId', handle('itemPatch'));
  server.post('/companies/:companyId/files', handle('fileUpload'));
  server.get('/companies/:companyId/files/:fileId', handle('file'));
  return server;
}

const companyBody = {
  name: 'Bao Bì Phú An',
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 46,
  revenueLastYear: 18.2e9,
  cashOnHand: 3.1e9,
  monthlyFixedCost: 620e6,
  roles: ceoDefaultRoles('manufacturing', 46),
};

async function setup() {
  const owner = app(userA);
  const company = await request(owner).post('/companies').send(companyBody).expect(201);
  const base = `/companies/${company.body.id}`;
  const thread = await request(owner).post(`${base}/threads`).expect(201);
  return { owner, base, companyId: company.body.id as string, threadId: thread.body.id as string };
}

async function draftPlan() {
  const ctx = await setup();
  const sent = await request(ctx.owner)
    .post(`${ctx.base}/threads/${ctx.threadId}/messages`)
    .send({ text: 'Lập kế hoạch năm 2027' })
    .expect(200);
  return { ...ctx, planId: sent.body.doc.id as string, sent };
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { autoIndex: false });
  const models = createModels(mongoose);
  await Promise.all(
    [models.CeoCompany, models.CeoThread, models.CeoDoc, models.CeoFile].map((model) =>
      model.init(),
    ),
  );
  db = createCeoMethods(mongoose);
  uploadDir = await mkdtemp(path.join(os.tmpdir(), 'ceo-uploads-'));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
  await rm(uploadDir, { recursive: true, force: true });
});

describe('CEO OS handlers', () => {
  it('reports the advisor mode and lists only the caller companies', async () => {
    const { companyId } = await setup();
    await request(app(userA)).get('/status').expect(200, { mode: 'demo' });
    const mine = await request(app(userA)).get('/companies').expect(200);
    expect(mine.body.items.map((item: { id: string }) => item.id)).toContain(companyId);
    await request(app(userB)).get('/companies').expect(200, { items: [] });
  });

  it("returns 404 CEO_NOT_FOUND for another user's company and its children", async () => {
    const { planId, base, threadId } = await draftPlan();
    const other = app(userB);
    for (const url of [
      `${base}/overview`,
      `${base}/threads`,
      `${base}/threads/${threadId}`,
      `${base}/docs`,
      `${base}/docs/${planId}`,
    ]) {
      await request(other).get(url).expect(404, { code: 'CEO_NOT_FOUND' });
    }
    await request(other)
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Xin chào' })
      .expect(404, { code: 'CEO_NOT_FOUND' });
    await request(other).post(`${base}/docs/${planId}/lock`).expect(404, { code: 'CEO_NOT_FOUND' });
    await request(other).patch(base).send({ headcount: 1 }).expect(404, { code: 'CEO_NOT_FOUND' });
    const malformed = await request(app(userA)).get('/companies/not-an-id/overview');
    expect(malformed.body).toEqual({ code: 'CEO_NOT_FOUND' });
  });

  it('returns 400 CEO_INVALID for invalid input', async () => {
    const { owner, base, threadId, planId } = await draftPlan();
    await request(owner).post('/companies').send({ name: '' }).expect(400, { code: 'CEO_INVALID' });
    await request(owner).patch(base).send({}).expect(400, { code: 'CEO_INVALID' });
    await request(owner)
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: '   ' })
      .expect(400, { code: 'CEO_INVALID' });
    await request(owner)
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'x'.repeat(4001) })
      .expect(400, { code: 'CEO_INVALID' });
    await request(owner)
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Xem file', fileIds: ['f'.repeat(24)] })
      .expect(400, { code: 'CEO_INVALID' });
    await request(owner)
      .patch(`${base}/docs/${planId}/targets/sales-1`)
      .send({ to: 'nhiều' })
      .expect(400, { code: 'CEO_INVALID' });
    const badKind = await request(owner).get(`${base}/docs?kind=memo`);
    expect(badKind.status).toBe(400);
    expect(badKind.body).toEqual({ code: 'CEO_INVALID' });
  });

  it('runs the advisor, stores both messages and titles the thread', async () => {
    const { owner, base, threadId, planId, sent } = await draftPlan();
    expect(sent.body.doc).toMatchObject({
      kind: 'annual_plan',
      title: 'Kế hoạch năm 2027',
      status: 'draft',
      mode: 'demo',
      threadId,
    });
    expect(sent.body.thread.title).toBe('Lập kế hoạch năm 2027');
    expect(sent.body.thread.messages).toEqual([
      expect.objectContaining({ role: 'owner', text: 'Lập kế hoạch năm 2027' }),
      expect.objectContaining({
        role: 'advisor',
        docId: planId,
        docAction: 'created',
        quickReplies: expect.any(Array),
      }),
    ]);
    const again = await request(owner)
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Tăng doanh thu lên 25 tỷ' })
      .expect(200);
    expect(again.body.doc).toMatchObject({
      version: 2,
      changeNote: expect.stringContaining('25 tỷ'),
    });
    expect(again.body.thread.messages[3]).toMatchObject({ docAction: 'revised' });
    expect(again.body.thread.title).toBe('Lập kế hoạch năm 2027');
    const listed = await request(owner).get(`${base}/threads`).expect(200);
    expect(listed.body.items[0]).toMatchObject({ id: threadId, lastText: expect.any(String) });
    expect(listed.body.items[0]).not.toHaveProperty('messages');
  });

  it('enforces lock rules with 409 codes and builds one weekly doc per week', async () => {
    const { owner, base, planId } = await draftPlan();
    await request(owner)
      .post(`${base}/docs/${planId}/weekly`)
      .expect(409, { code: 'CEO_PLAN_NOT_LOCKED' });
    const locked = await request(owner).post(`${base}/docs/${planId}/lock`).expect(200);
    expect(locked.body).toMatchObject({ status: 'locked', lockedAt: now.toISOString() });
    await request(owner)
      .post(`${base}/docs/${planId}/lock`)
      .expect(409, { code: 'CEO_DOC_LOCKED' });
    await request(owner)
      .patch(`${base}/docs/${planId}/targets/sales-1`)
      .send({ to: 30 })
      .expect(409, { code: 'CEO_DOC_LOCKED' });

    const weekly = await request(owner).post(`${base}/docs/${planId}/weekly`).expect(200);
    expect(weekly.body).toMatchObject({
      kind: 'weekly_tasks',
      title: 'Việc tuần 30/11',
      content: { weekOf: '2026-11-30', planId },
    });
    const repeat = await request(owner).post(`${base}/docs/${planId}/weekly`).expect(200);
    expect(repeat.body.id).toBe(weekly.body.id);

    const overview = await request(owner).get(`${base}/overview`).expect(200);
    expect(overview.body).toMatchObject({
      company: { name: 'Bao Bì Phú An' },
      plan: { id: planId, status: 'locked' },
      pendingPlan: null,
      weekly: { id: weekly.body.id },
    });
  });

  it('edits draft targets and weekly items, and allows status changes on a locked weekly', async () => {
    const { owner, base, planId } = await draftPlan();
    const target = await request(owner)
      .patch(`${base}/docs/${planId}/targets/sales-1`)
      .send({ to: 24 })
      .expect(200);
    const sales = target.body.content.functions.find((fn: { key: string }) => fn.key === 'sales');
    expect(sales.targets[0]).toMatchObject({ to: 24, source: 'owner' });
    await request(owner)
      .patch(`${base}/docs/${planId}/targets/nope`)
      .send({ to: 24 })
      .expect(404, { code: 'CEO_NOT_FOUND' });

    await request(owner).post(`${base}/docs/${planId}/lock`).expect(200);
    const weekly = await request(owner).post(`${base}/docs/${planId}/weekly`).expect(200);
    const weeklyId = weekly.body.id;
    const edited = await request(owner)
      .patch(`${base}/docs/${weeklyId}/items/w1`)
      .send({ title: 'Gọi 15 khách cũ', hoursLimit: 5 })
      .expect(200);
    expect(edited.body.content.items[0]).toMatchObject({
      title: 'Gọi 15 khách cũ',
      hoursLimit: 5,
      editedByOwner: true,
      status: 'suggested',
    });

    await request(owner).post(`${base}/docs/${weeklyId}/lock`).expect(200);
    const done = await request(owner)
      .patch(`${base}/docs/${weeklyId}/items/w1`)
      .send({ status: 'done' })
      .expect(200);
    expect(done.body).toMatchObject({ status: 'locked' });
    expect(done.body.content.items[0]).toMatchObject({ status: 'done', editedByOwner: true });
    await request(owner)
      .patch(`${base}/docs/${weeklyId}/items/w1`)
      .send({ title: 'Khác' })
      .expect(409, { code: 'CEO_DOC_LOCKED' });
  });

  it('searches docs without diacritics', async () => {
    const { owner, base } = await draftPlan();
    const found = await request(owner).get(`${base}/docs`).query({ q: 'ke hoach' }).expect(200);
    expect(found.body.items).toHaveLength(1);
    await request(owner).get(`${base}/docs`).query({ q: 'khong co gi' }).expect(200, { items: [] });
  });

  it('stores uploads under a generated id, reads numbers and feeds them to the advisor', async () => {
    const { owner, base, companyId, threadId } = await setup();
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['Chỉ tiêu', 'Giá trị (tỷ)'],
        ['Doanh thu 2026', 24],
      ]),
      'KQ',
    );
    const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const uploaded = await request(owner)
      .post(`${base}/files`)
      .set('x-file-name', Buffer.from('Báo cáo.xlsx', 'utf8').toString('latin1'))
      .set('content-type', 'application/octet-stream')
      .send(buffer)
      .expect(201);
    expect(uploaded.body).toMatchObject({
      name: 'Báo cáo.xlsx',
      kind: 'sheet',
      readStatus: 'read',
      numbers: [expect.objectContaining({ label: 'Doanh thu 2026', value: 24 })],
    });
    expect(uploaded.body).not.toHaveProperty('storagePath');
    const stored = await readdir(path.join(uploadDir, userA, companyId));
    expect(stored).toEqual([`${uploaded.body.id}.xlsx`]);
    await request(owner).get(`${base}/files/${uploaded.body.id}`).expect(200);
    await request(app(userB)).get(`${base}/files/${uploaded.body.id}`).expect(404);

    const sent = await request(owner)
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Lập kế hoạch năm 2027', fileIds: [uploaded.body.id] })
      .expect(200);
    expect(sent.body.doc.sourceFileIds).toEqual([uploaded.body.id]);
    expect(sent.body.doc.content.functions[0].targets[0]).toMatchObject({
      from: 24,
      source: 'file',
    });

    await request(owner)
      .post(`${base}/files`)
      .set('x-file-name', 'run.exe')
      .set('content-type', 'application/octet-stream')
      .send(Buffer.from('MZ'))
      .expect(400, { code: 'CEO_FILE_TYPE' });
  });

  it('maps advisor failures to 502 with a code and persists nothing', async () => {
    const { base, companyId, threadId } = await setup();
    const failing: CeoAdvisor = {
      mode: 'ai',
      reply: jest.fn(async () => {
        throw new CeoAdvisorError('CEO_ADVISOR_UNAVAILABLE', 'upstream said secret things');
      }),
    };
    const res = await request(app(userA, failing))
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Lập kế hoạch' })
      .expect(502);
    expect(res.body).toEqual({ code: 'CEO_ADVISOR_UNAVAILABLE' });
    const invalid: CeoAdvisor = {
      mode: 'ai',
      reply: jest.fn(async () => {
        throw new CeoAdvisorError('CEO_ADVISOR_INVALID');
      }),
    };
    await request(app(userA, invalid))
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Lập kế hoạch' })
      .expect(502, { code: 'CEO_ADVISOR_INVALID' });
    const thread = await db.getCeoThread({ userId: userA, companyId }, threadId);
    expect(thread?.messages).toEqual([]);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('secret');
  });

  describe('AI service paused (403 INSUFFICIENT_BALANCE)', () => {
    const paused = (): CeoAdvisor =>
      createLlmAdvisor({
        baseUrl: 'https://llm.example.test/v1',
        apiKey: 'k',
        model: 'm',
        systemPrompt: 'luật',
        fetch: (async () =>
          new Response(JSON.stringify({ code: 'INSUFFICIENT_BALANCE' }), { status: 403 })) as unknown as typeof fetch,
      });
    const times = (text: string) => text.split(aop.AI_QUOTA_NOTICE).length - 1;

    it('thread message: the rules answer stays and the pause sentence is added once', async () => {
      const { base, threadId } = await setup();
      const res = await request(app(userA, paused()))
        .post(`${base}/threads/${threadId}/messages`)
        .send({ text: 'Lập kế hoạch năm 2027' })
        .expect(200);
      const advisor = res.body.thread.messages[1];
      expect(res.body.doc).toBeTruthy();
      expect(times(advisor.text)).toBe(1);
      expect(advisor.text.length).toBeGreaterThan(aop.AI_QUOTA_NOTICE.length);
      expect(advisor.text).not.toContain(aop.AI_QUOTA_ASK);
      expect(advisor).not.toHaveProperty('unmatched');
    });

    it('thread message: a question right after a pause line gets the short line only', async () => {
      const { base, threadId } = await setup();
      await request(app(userA, paused()))
        .post(`${base}/threads/${threadId}/messages`)
        .send({ text: 'asdf qwer zxcv' })
        .expect(200);
      const res = await request(app(userA, paused()))
        .post(`${base}/threads/${threadId}/messages`)
        .send({ text: 'zxcv asdf qwer' })
        .expect(200);
      const advisor = res.body.thread.messages[3];
      expect(advisor.role).toBe('advisor');
      expect(advisor.text).toBe(aop.AI_QUOTA_ASK);
      expect(times(advisor.text)).toBe(0);
    });

    it('thread message: when the rules have nothing to say it shows the pause message, never "chưa hiểu"', async () => {
      const { base, threadId } = await setup();
      const res = await request(app(userA, paused()))
        .post(`${base}/threads/${threadId}/messages`)
        .send({ text: 'asdf qwer zxcv' })
        .expect(200);
      const advisor = res.body.thread.messages[1];
      expect(advisor.text).toBe(aop.AI_QUOTA_NOTICE);
      expect(advisor.text).not.toContain('chưa hiểu');
    });

    it('thread message stream: same answer, one pause sentence, no error event', async () => {
      const { base, threadId } = await setup();
      const res = await request(app(userA, paused()))
        .post(`${base}/threads/${threadId}/messages/stream`)
        .send({ text: 'asdf qwer zxcv' })
        .expect(200);
      const events = res.text
        .split('\n\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('data: '))
        .map((line) => JSON.parse(line.slice(6)));
      expect(events.map((e) => e.type)).not.toContain('error');
      const done = events.find((e) => e.type === 'done');
      expect(done.thread.messages[1].text).toBe(aop.AI_QUOTA_NOTICE);
      expect(events.filter((e) => e.type === 'delta').map((e) => e.text).join('')).toContain(aop.AI_QUOTA_NOTICE);
    });
  });

  it('hides unexpected errors behind CEO_INTERNAL', async () => {
    const { base, threadId } = await setup();
    const broken: CeoAdvisor = {
      mode: 'demo',
      reply: jest.fn(async () => {
        throw new Error('mongo password=hunter2');
      }),
    };
    const res = await request(app(userA, broken))
      .post(`${base}/threads/${threadId}/messages`)
      .send({ text: 'Xin chào' })
      .expect(500);
    expect(res.body).toEqual({ code: 'CEO_INTERNAL' });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('hunter2');
  });

  it('streams SSE step, AI co-cursor, delta and done events for live canvas choreography', async () => {
    const { owner, base, threadId } = await draftPlan();
    await request(app(userB))
      .post(`${base}/threads/${threadId}/messages/stream`)
      .send({ text: 'Tăng doanh thu lên 24 tỷ' })
      .expect(404, { code: 'CEO_NOT_FOUND' });

    const res = await request(owner)
      .post(`${base}/threads/${threadId}/messages/stream`)
      .send({ text: 'Tăng doanh thu lên 24 tỷ' })
      .expect(200);
    expect(res.headers['content-type']).toContain('text/event-stream');

    const events = res.text
      .split('\n\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice(6)));

    const types = events.map((e) => e.type);
    expect(types).toContain('step');
    expect(types).toContain('cursor');
    expect(types).toContain('delta');
    expect(types[types.length - 1]).toBe('done');

    const cursorTargets = events.filter((e) => e.type === 'cursor').map((e) => e.target);
    expect(cursorTargets).toEqual(['runway', 'budget', 'fn-sales']);

    const doneEvent = events[events.length - 1];
    expect(doneEvent.cursorLift).toBe(true);
    expect(doneEvent.doc).toMatchObject({ kind: 'annual_plan', version: 2, status: 'draft' });
  });

  it('supports weekly quick-add, accept-all, week switcher carry-over, and Action-Gate leanPatch', async () => {
    const { owner, base, planId } = await draftPlan();

    // 1. Patch leanDecisions on draft plan
    const draftLean = await request(owner)
      .patch(`${base}/docs/${planId}/lean`)
      .send({ toggleOverlapKey: 'finance|theo doi cong no khach hang' })
      .expect(200);
    expect(draftLean.body.content.leanDecisions.resolvedOverlapKeys).toEqual([
      'finance|theo doi cong no khach hang',
    ]);

    // 2. Lock v1, then call leanPatch on the locked plan -> Action Gate forks v2 draft without mutating locked v1!
    await request(owner).post(`${base}/docs/${planId}/lock`).expect(200);
    const forkedLean = await request(owner)
      .patch(`${base}/docs/${planId}/lean`)
      .send({ ideaId: 'no_hire:ke_toan:khong tuyen them ke toan', ideaState: 'applied' })
      .expect(200);
    expect(forkedLean.body).toMatchObject({ status: 'draft', version: 2 });
    const lockedStill = await request(owner).get(`${base}/docs/${planId}`).expect(200);
    expect(lockedStill.body.status).toBe('locked');
    expect(lockedStill.body.content.leanDecisions.ideaStates).toEqual({});

    // 3. Weekly quick-add (+ Thêm việc), patch targetId/function, accept-all, and next-week carry-over
    const wk1 = await request(owner).post(`${base}/docs/${planId}/weekly`).expect(200);
    const wk1Id = wk1.body.id as string;

    const added = await request(owner)
      .post(`${base}/docs/${wk1Id}/items`)
      .send({
        function: 'finance',
        title: 'Gia hạn hạn mức tín dụng 3 tỷ',
        ownerRole: 'giam_doc',
        expectedResult: 'Biên bản hạn mức Q1',
        hoursLimit: 3,
        moneyLimit: 0,
        targetId: 'finance-1',
      })
      .expect(201);
    const lastAdded = added.body.content.items[added.body.content.items.length - 1];
    expect(lastAdded).toMatchObject({
      title: 'Gia hạn hạn mức tín dụng 3 tỷ',
      targetId: 'finance-1',
      status: 'accepted',
      editedByOwner: true,
    });

    const bulkAccepted = await request(owner)
      .post(`${base}/docs/${wk1Id}/items/accept-all`)
      .expect(200);
    expect(
      bulkAccepted.body.content.items.every((i: { status: string }) => i.status === 'accepted'),
    ).toBe(true);

    // Create next week ('2026-12-07') carrying over unfinished items from wk1
    const wk2 = await request(owner)
      .post(`${base}/docs/${planId}/weekly`)
      .send({ weekOf: '2026-12-07', carryOverFromDocId: wk1Id })
      .expect(200);
    expect(wk2.body.content.weekOf).toBe('2026-12-07');
    expect(wk2.body.content.items[0].carryOver).toBe(true);

    const byWeek = await request(owner)
      .get(`${base}/docs`)
      .query({ kind: 'weekly_tasks', weekOf: '2026-12-07' })
      .expect(200);
    expect(byWeek.body.items).toHaveLength(1);
    expect(byWeek.body.items[0].id).toBe(wk2.body.id);
  });

  it('starts a newly created week on upcoming Monday when today is Saturday or Sunday so Friday deadline is never in the past', async () => {
    const satServer = app(userB, createDemoAdvisor(), new Date('2026-12-05T03:00:00.000Z'));
    const co = await request(satServer)
      .post('/companies')
      .send({ name: 'Xưởng mộc Minh Anh', industry: 'manufacturing', revenueLastYear: 10e9 })
      .expect(201);
    const th = await request(satServer)
      .post(`/companies/${co.body.id}/threads`)
      .send({})
      .expect(201);
    const msg = await request(satServer)
      .post(`/companies/${co.body.id}/threads/${th.body.id}/messages`)
      .send({ text: 'Lập kế hoạch năm 2027' })
      .expect(200);
    const pId = msg.body.doc.id as string;
    await request(satServer).post(`/companies/${co.body.id}/docs/${pId}/lock`).expect(200);
    const wk = await request(satServer)
      .post(`/companies/${co.body.id}/docs/${pId}/weekly`)
      .send({})
      .expect(200);
    expect(wk.body.content.weekOf).toBe('2026-12-07');
    expect(wk.body.title).toBe('Việc tuần 07/12');
  });

  it('allows KPI actual check-in (`current`) and monthly `actualsPatch` on a locked plan while keeping definition edits draft-only', async () => {
    const { owner, base, planId } = await draftPlan();
    await request(owner).post(`${base}/docs/${planId}/lock`).expect(200);

    // Definition edit (`to`) on a locked plan is still rejected with 409 CEO_DOC_LOCKED
    await request(owner)
      .patch(`${base}/docs/${planId}/targets/sales-1`)
      .send({ to: 25 })
      .expect(409, { code: 'CEO_DOC_LOCKED' });

    // Actual KPI progress (`current`) on a locked plan succeeds without flipping estimate source
    const kpiRes = await request(owner)
      .patch(`${base}/docs/${planId}/targets/ops-1`)
      .send({ current: 95 })
      .expect(200);
    const opsTarget = kpiRes.body.content.functions
      .find((f: { key: string }) => f.key === 'ops')
      .targets.find((t: { id: string }) => t.id === 'ops-1');
    expect(opsTarget.current).toBe(95);
    expect(opsTarget.source).toBe('estimate');

    // Monthly actuals upsert on locked plan succeeds
    const actRes = await request(owner)
      .patch(`${base}/docs/${planId}/actuals`)
      .send({
        month: 12,
        revenueActual: 1_950_000_000,
        spendActual: 610_000_000,
        note: 'Đạt tiến độ cuối năm',
      })
      .expect(200);
    expect(actRes.body.content.monthlyActuals).toEqual([
      {
        month: 12,
        revenueActual: 1_950_000_000,
        spendActual: 610_000_000,
        note: 'Đạt tiến độ cuối năm',
      },
    ]);
  });

  it('populates fast-onboard thread messages, patches blocks directly on locked plans without split-brain, and keeps current week in overview', async () => {
    const { owner, base, planId } = await draftPlan();
    await request(owner).post(`${base}/docs/${planId}/lock`).expect(200);

    // Create current week ('2026-11-30'), then create an older week ('2026-11-23'); overview.weekly stays on current week
    const curWk = await request(owner).post(`${base}/docs/${planId}/weekly`).send({}).expect(200);
    expect(curWk.body.content.weekOf).toBe('2026-11-30');
    await request(owner)
      .post(`${base}/docs/${planId}/weekly`)
      .send({ weekOf: '2026-11-23' })
      .expect(200);
    const ovBefore = await request(owner).get(`${base}/overview`).expect(200);
    expect(ovBefore.body.weekly.id).toBe(curWk.body.id);

    // Fast-onboard preserves established company name, continues series, and populates owner + advisor messages
    const onboard = await request(owner)
      .post(`${base}/fast-onboard`)
      .send({
        input:
          'Xưởng sản xuất bao bì 45 người, doanh thu năm ngoái khoảng 38 tỷ, đang bị khách lớn ép giá.',
      })
      .expect(201);
    expect(onboard.body.company.name).toBe('Bao Bì Phú An');
    expect(onboard.body.thread.messages).toHaveLength(2);
    expect(onboard.body.thread.messages[0].role).toBe('owner');
    expect(onboard.body.thread.messages[1].role).toBe('advisor');
    expect(onboard.body.thread.messages[1].docId).toBe(onboard.body.doc.id);
    expect(onboard.body.thread.messages[1].insight.grillOptions).toHaveLength(3);

    // Even with a pending draft (onboard.body.doc), patching blocks on locked planId updates planId directly
    const lockedPatch = await request(owner)
      .patch(`${base}/docs/${planId}/blocks`)
      .send({ blockKey: 'options', selectedOptionKey: 'A', locked: true })
      .expect(200);
    expect(lockedPatch.body.id).toBe(planId);
    expect(lockedPatch.body.content.strategyBlocks.options.selectedKey).toBe('A');
    expect(lockedPatch.body.content.strategyBlocks.options.locked).toBe(true);

    const ovAfter = await request(owner).get(`${base}/overview`).expect(200);
    expect(ovAfter.body.plan.id).toBe(planId);
    expect(ovAfter.body.plan.content.strategyBlocks.options.locked).toBe(true);

    // Editing a locked block returns 409 CEO_BLOCK_LOCKED until unlocked
    await request(owner)
      .patch(`${base}/docs/${planId}/blocks`)
      .send({ blockKey: 'options', selectedOptionKey: 'B' })
      .expect(409, { code: 'CEO_BLOCK_LOCKED' });

    // Unlocking omits lockedAt (never BSON null) so subsequent edits succeed cleanly
    const unlocked = await request(owner)
      .patch(`${base}/docs/${planId}/blocks`)
      .send({ blockKey: 'options', locked: false })
      .expect(200);
    expect(unlocked.body.content.strategyBlocks.options.locked).toBe(false);
    expect(unlocked.body.content.strategyBlocks.options.lockedAt).toBeUndefined();

    const editedAfterUnlock = await request(owner)
      .patch(`${base}/docs/${planId}/blocks`)
      .send({ blockKey: 'options', selectedOptionKey: 'B' })
      .expect(200);
    expect(editedAfterUnlock.body.content.strategyBlocks.options.selectedKey).toBe('B');
  });

  it('patches flows: approve a this-week fix, toggle a duty, log an incident, and answer unknown ids with 404 codes', async () => {
    const { owner, base, planId } = await draftPlan();
    const url = `${base}/docs/${planId}/flows`;
    const approved = await request(owner).patch(url).send({ approvePatchId: 'p1w' }).expect(200);
    expect(approved.body.content.flows[0].patches[0].status).toBe('approved');
    const toggled = await request(owner)
      .patch(url)
      .send({ toggleDutyConflictId: 'd1' })
      .expect(200);
    expect(toggled.body.content.dutyConflicts[0].resolved).toBe(true);
    const slug = toggled.body.content.flows[0].slug;
    const logged = await request(owner)
      .patch(url)
      .send({ addIncident: { flowSlug: slug, stepOrder: 1, note: 'Suýt mất tiền' } })
      .expect(200);
    expect(logged.body.content.flows[0].incidents).toHaveLength(1);
    await request(owner).patch(url).send({}).expect(400);
    await request(owner)
      .patch(url)
      .send({ approvePatchId: 'nope' })
      .expect(404, { code: 'CEO_FLOW_PATCH_NOT_FOUND' });
    await request(owner)
      .patch(url)
      .send({ addIncident: { flowSlug: 'nope', stepOrder: 1, note: 'x' } })
      .expect(404, { code: 'CEO_FLOW_NOT_FOUND' });
    await request(app(userB)).patch(url).send({ approvePatchId: 'p1w' }).expect(404);
  });
});

describe('CEO OS handlers: lead names typed in plan2', () => {
  it('never sends a lead name to the model or the knowledge search', async () => {
    const { base, companyId, threadId } = await setup();
    const preset = { ...aop.buildPreset('phu-an'), id: companyId };
    await db.saveCeoAopModel?.(
      { userId: userA, companyId },
      {
        company: preset,
        batches: [],
        intakeV2: {
          ...aop.createInitialIntakeV2State(preset),
          plan2Owner: { leads: { 1: 'Trần Văn Hùng', 2: 'Chị Lan' } },
        },
      },
    );
    const sent: string[] = [];
    const searched: string[] = [];
    const knowledge = createCompanyKnowledge({
      weknora: {
        search: async (query: string) => {
          searched.push(query);
          return [];
        },
      } as never,
    });
    const advisor = createLlmAdvisor({
      baseUrl: 'https://llm.example.test/v1',
      apiKey: 'k',
      model: 'm',
      systemPrompt: 'luật',
      knowledge: (input) =>
        knowledge.contextFor({ ...input, plan: input.pendingPlan ?? input.plan }),
      fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
        sent.push(String(init?.body ?? ''));
        return new Response(
          JSON.stringify({
            choices: [
              { message: { content: JSON.stringify({ text: 'Đã ghi.', action: 'none' }) } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    for (const text of [
      'Tuần này giao Hùng làm bảng giá, giao Lan chốt đại lý.',
      'Trần Văn Hùng ký tên.',
    ]) {
      await request(app(userA, advisor))
        .post(`${base}/threads/${threadId}/messages`)
        .send({ text })
        .expect(200);
    }

    expect(sent.length).toBeGreaterThan(0);
    expect(searched.length).toBeGreaterThan(0);
    const outbound = [...sent, ...searched].join('\n');
    expect(outbound).not.toContain('Trần Văn Hùng');
    expect(outbound).not.toContain('giao Hùng');
    expect(outbound).not.toContain('giao Lan');
    expect(outbound).toContain('Tuần này');
  });
});
