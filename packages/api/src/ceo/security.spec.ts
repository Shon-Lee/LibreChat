import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { aop } from 'librechat-data-provider';
import { mkdtemp, rm } from 'node:fs/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createModels, createCeoMethods } from '@librechat/data-schemas';
import type { CeoMethods } from '@librechat/data-schemas';
import type { RequestHandler } from 'express';
import { createCeoHandlers, ceoUploadErrorHandler } from './handlers';
import { createDemoAdvisor } from './advisor/demo';
import { runCeoSeed } from './seed';

describe('CEO OS security audit regressions', () => {
  describe('runCeoSeed production credential guard', () => {
    it('throws CEO_SEED_CONFIGURATION in production when CEO_OS_DEMO_PASSWORD is missing or blank', async () => {
      await expect(
        runCeoSeed({
          NODE_ENV: 'production',
          MONGO_URI: 'mongodb://127.0.0.1:27017/unused',
        }),
      ).rejects.toThrow('CEO_SEED_CONFIGURATION');

      await expect(
        runCeoSeed({
          NODE_ENV: 'production',
          MONGO_URI: 'mongodb://127.0.0.1:27017/unused',
          CEO_OS_DEMO_PASSWORD: '   ',
        }),
      ).rejects.toThrow('CEO_SEED_CONFIGURATION');
    });
  });

  describe('cross-user IDOR isolation across company, thread, doc, file and AOP endpoints', () => {
    let mongo: MongoMemoryServer;
    let db: CeoMethods;
    let uploadDir: string;
    const userA = 'a'.repeat(24);
    const userB = 'b'.repeat(24);
    const logger = { error: jest.fn() };

    const fakeUpload: RequestHandler = (req, _res, next) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const buffer = Buffer.concat(chunks);
        if (buffer.length) {
          req.file = {
            originalname: String(req.headers['x-file-name'] || 'book.csv'),
            mimetype: 'text/csv',
            size: buffer.length,
            buffer,
          } as Express.Multer.File;
        }
        next();
      });
    };

    function buildApp(userId: string) {
      const server = express();
      server.use((req, _res, next) => {
        req.user = { id: userId } as Express.User;
        next();
      });
      server.post('/companies/:companyId/files', fakeUpload, ceoUploadErrorHandler);
      server.use(express.json());
      const handle = createCeoHandlers({
        db,
        advisor: createDemoAdvisor(),
        uploadDir,
        logger,
      });
      server.get('/companies', handle('companies'));
      server.post('/companies', handle('companyCreate'));
      server.patch('/companies/:companyId', handle('companyPatch'));
      server.get('/companies/:companyId/overview', handle('overview'));
      server.get('/companies/:companyId/threads', handle('threads'));
      server.post('/companies/:companyId/threads', handle('threadCreate'));
      server.get('/companies/:companyId/threads/:threadId', handle('thread'));
      server.post('/companies/:companyId/threads/:threadId/messages', handle('message'));
      server.get('/companies/:companyId/docs', handle('docs'));
      server.get('/companies/:companyId/docs/:docId', handle('doc'));
      server.post('/companies/:companyId/docs/:docId/lock', handle('docLock'));
      server.post('/companies/:companyId/files', handle('fileUpload'));
      server.get('/companies/:companyId/files', handle('files'));
      server.get('/companies/:companyId/files/:fileId', handle('file'));
      server.get('/companies/:companyId/aop', handle('aopGet'));
      server.post('/companies/:companyId/aop', handle('aopSave'));
      server.post('/companies/:companyId/aop/override', handle('aopOverride'));
      return server;
    }

    beforeAll(async () => {
      mongo = await MongoMemoryServer.create();
      await mongoose.connect(mongo.getUri());
      createModels(mongoose);
      db = createCeoMethods(mongoose);
      uploadDir = await mkdtemp(path.join(os.tmpdir(), 'ceo-sec-'));
    }, 60_000);

    afterAll(async () => {
      await mongoose.disconnect();
      await mongo.stop();
      await rm(uploadDir, { recursive: true, force: true });
    });

    it('blocks user B from reading or mutating any resource owned by user A', async () => {
      const appA = buildApp(userA);
      const appB = buildApp(userB);

      // User A creates company, thread, plan doc, uploaded file, and saves AOP model
      const createComp = await request(appA)
        .post('/companies')
        .send({
          name: 'Công ty Bí mật của A',
          industry: 'manufacturing',
          region: 'Bình Dương',
          headcount: 50,
          revenueLastYear: 40_000_000_000,
          cashOnHand: 6_000_000_000,
          monthlyFixedCost: 600_000_000,
        })
        .expect(201);
      const companyId = createComp.body.id as string;

      const createThread = await request(appA)
        .post(`/companies/${companyId}/threads`)
        .send({ title: 'Kế hoạch nội bộ A' })
        .expect(201);
      const threadId = createThread.body.id as string;

      const msgRes = await request(appA)
        .post(`/companies/${companyId}/threads/${threadId}/messages`)
        .send({ text: 'Lập giúp tôi kế hoạch năm 2027.' })
        .expect(200);
      const docId = msgRes.body.doc?.id as string;
      expect(docId).toBeTruthy();

      const uploadRes = await request(appA)
        .post(`/companies/${companyId}/files`)
        .set('x-file-name', 'so-noi-bo.csv')
        .send(Buffer.from('Hang muc,Gia tri\nDoanh thu,40000000000\n', 'utf8'))
        .expect(201);
      const fileId = uploadRes.body.id as string;

      const preset = aop.buildPreset('phu-an');
      await request(appA)
        .post(`/companies/${companyId}/aop`)
        .send({ company: { ...preset, id: companyId, name: 'Công ty Bí mật của A' }, batches: [] })
        .expect(200);

      // User B listing sees zero companies
      const listB = await request(appB).get('/companies').expect(200);
      expect(listB.body.items).toEqual([]);

      // User B cannot read or patch company or overview
      await request(appB)
        .patch(`/companies/${companyId}`)
        .send({ name: 'Bị B chiếm quyền' })
        .expect(404);
      await request(appB).get(`/companies/${companyId}/overview`).expect(404);

      // User B cannot read or create threads/messages
      await request(appB).get(`/companies/${companyId}/threads`).expect(404);
      await request(appB)
        .post(`/companies/${companyId}/threads`)
        .send({ title: 'Injected' })
        .expect(404);
      await request(appB).get(`/companies/${companyId}/threads/${threadId}`).expect(404);
      await request(appB)
        .post(`/companies/${companyId}/threads/${threadId}/messages`)
        .send({ text: 'Đọc dữ liệu A' })
        .expect(404);

      // User B cannot read or lock docs
      await request(appB).get(`/companies/${companyId}/docs`).expect(404);
      await request(appB).get(`/companies/${companyId}/docs/${docId}`).expect(404);
      await request(appB).post(`/companies/${companyId}/docs/${docId}/lock`).expect(404);

      // User B cannot list, read, or upload files into A's company
      await request(appB).get(`/companies/${companyId}/files`).expect(404);
      await request(appB).get(`/companies/${companyId}/files/${fileId}`).expect(404);
      await request(appB)
        .post(`/companies/${companyId}/files`)
        .set('x-file-name', 'evil.csv')
        .send(Buffer.from('a,b\n1,2\n', 'utf8'))
        .expect(404);

      // User B cannot read, overwrite, or override A's AOP model
      await request(appB).get(`/companies/${companyId}/aop`).expect(404);
      await request(appB)
        .post(`/companies/${companyId}/aop`)
        .send({ company: { ...preset, id: companyId, name: 'Tampered' }, batches: [] })
        .expect(404);
      await request(appB)
        .post(`/companies/${companyId}/aop/override`)
        .send({ action: 'set_override', nodeId: 'price_delta', value: 0.25 })
        .expect(404);

      // Verify A's company and AOP model remain completely intact
      const verifyA = await request(appA).get('/companies').expect(200);
      expect(verifyA.body.items[0].name).toBe('Công ty Bí mật của A');
      const verifyAopA = await request(appA).get(`/companies/${companyId}/aop`).expect(200);
      expect(verifyAopA.body.company.name).toBe('Công ty Bí mật của A');
      expect(verifyAopA.body.company.memory.overrides).toEqual([]);
    });
  });
});
