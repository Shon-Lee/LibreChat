import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { mkdtemp } from 'node:fs/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { ceoStrategyDossierSchema } from 'librechat-data-provider';
import { createModels, createCeoMethods } from '@librechat/data-schemas';
import type { CeoMethods } from '@librechat/data-schemas';
import type { CeoFile, CeoCompany, CeoIndustry } from 'librechat-data-provider';
import { buildPlanDraft, ceoDefaultRoles } from './templates';
import { buildStrategyDossier, ensurePlanDossier, newDossierShareSecret } from './dossier';
import { buildCompanyDocs } from '../knowledge/retriever';
import { createCeoHandlers } from '../handlers';
import { createDemoAdvisor } from './demo';
import { assignPlanIds } from '../content';

const stamp = '2026-11-30T03:00:00.000Z';

function company(industry: CeoIndustry, extra: Partial<CeoCompany> = {}): CeoCompany {
  return {
    id: 'c'.repeat(24),
    createdAt: stamp,
    updatedAt: stamp,
    name: 'Bao Bì Phú An',
    industry,
    region: 'Bình Dương',
    headcount: 46,
    revenueLastYear: 18.2e9,
    cashOnHand: 3.1e9,
    monthlyFixedCost: 620e6,
    description: '',
    roles: ceoDefaultRoles(industry, 46),
    ...extra,
  };
}

const file: CeoFile = {
  id: 'f'.repeat(24),
  companyId: 'c'.repeat(24),
  name: 'cong-no-quy-3.csv',
  mime: 'text/csv',
  size: 1024,
  kind: 'sheet',
  readStatus: 'read',
  summary: 'Công nợ phải thu quý 3',
  numbers: [
    { label: 'Nợ quá hạn trên 60 ngày', value: 2.4e9, unit: 'đồng', where: 'Dòng 14, cột D' },
  ],
  uploadedAt: stamp,
};

function planFor(c: CeoCompany) {
  return assignPlanIds(
    buildPlanDraft(c, {
      year: 2027,
      revenueBase: c.revenueLastYear,
      revenueSource: 'owner',
      extraText: '',
    }),
  );
}

function flat(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(flat);
  if (value && typeof value === 'object') return Object.values(value).flatMap(flat);
  return [];
}

describe('buildStrategyDossier', () => {
  const cases: [string, CeoCompany][] = [
    ['manufacturing', company('manufacturing')],
    ['retail_fnb', company('retail_fnb', { name: 'Chuỗi Cà Phê Gió' })],
    ['services', company('services', { name: 'Tư Vấn An Bình' })],
    ['custom sector', company('services', { customIndustry: 'Vận tải container' })],
    [
      'owner gave no money',
      company('manufacturing', {
        revenueLastYear: 0,
        cashOnHand: 0,
        monthlyFixedCost: 0,
        headcount: 0,
        roles: [],
      }),
    ],
  ];

  it.each(cases)('is schema valid, honest and consistent for %s', (_name, c) => {
    const plan = planFor(c);
    const dossier = buildStrategyDossier({
      company: c,
      plan,
      files: [file],
      docVersion: 2,
      nowIso: stamp,
    });
    expect(ceoStrategyDossierSchema.safeParse(dossier).success).toBe(true);

    const text = flat(dossier).join('\n');
    expect(text).not.toContain('Chưa tính');
    expect(text).not.toMatch(/\b(SBSC|APQC|COSO|SOX|ERM|KRI|RAROC|RCSA|TOWS|TAM|SAM|SOM)\b/);
    expect(text).not.toContain('—');
    expect(text).not.toMatch(/undefined|NaN|Infinity/);

    const {
      ch1Exec,
      ch2Diagnosis,
      ch3Funnel,
      ch4Pillars,
      ch5Execution,
      ch6Financials,
      appendices,
    } = dossier;
    expect(ch1Exec.pillars.map((p) => p.tag)).toEqual([
      'Mũi nhọn 01',
      'Mũi nhọn 02',
      'Mũi nhọn 03',
    ]);
    expect(ch1Exec.headlineKpis).toHaveLength(4);
    expect(ch1Exec.decisionFrame.redLinesSummary).toHaveLength(3);
    expect(ch2Diagnosis.competitors[0].isSelf).toBe(true);
    expect(ch2Diagnosis.competitors).toHaveLength(4);
    expect(ch2Diagnosis.leakageRoots).toHaveLength(3);
    expect(ch2Diagnosis.realityMatrix.combinedMoves).toHaveLength(4);
    expect(ch2Diagnosis.customerSegments.reduce((s, x) => s + x.revenueSharePct, 0)).toBe(100);

    expect(ch3Funnel.screeningCriteria).toHaveLength(5);
    expect(ch3Funnel.options.map((o) => o.code)).toEqual([
      'PA 1',
      'PA 2',
      'PA 3',
      'PA 4',
      'PA 5',
      'PA 6',
    ]);
    expect(ch3Funnel.options.filter((o) => o.decision === 'selected')).toHaveLength(3);
    expect(ch3Funnel.options.filter((o) => o.decision === 'eliminated')).toHaveLength(3);
    expect(ch3Funnel.eliminatedTraps).toHaveLength(3);
    for (const option of ch3Funnel.options) {
      expect(option.doubleStormRunwayLabel).toMatch(
        /^(Còn .+ tháng tiền mặt|Thủng đáy sau \d+ ngày)$/,
      );
    }

    for (const item of ch4Pillars.items) {
      expect(item.ownerRole).not.toMatch(/^[a-z0-9]+(_[a-z0-9]+)+$/);
    }
    expect(ch5Execution.stages.map((s) => s.stage)).toEqual(['Chặng 1', 'Chặng 2', 'Chặng 3']);
    expect(ch5Execution.stages.map((s) => s.window)).toEqual([
      'Tuần 1-6',
      'Tháng 2-6',
      'Tháng 7-12',
    ]);
    expect(ch5Execution.budgetTable).toHaveLength(5);
    expect(ch5Execution.incentiveShifts).toHaveLength(3);
    expect(ch5Execution.workloadTable).toHaveLength(plan.roles.length);
    expect(ch5Execution.workloadTable[0].hoursLabel).toMatch(/^\d[\d.,]* giờ \/ \d[\d.,]* giờ$/);

    const wf = ch6Financials.waterfall;
    expect(wf.map((w) => w.kind)).toEqual(['base', 'plus', 'plus', 'plus', 'minus', 'total']);
    const sum = wf.slice(0, -1).reduce((s, w) => s + w.amountVnd, 0);
    expect(sum).toBe(wf[wf.length - 1].amountVnd);
    expect(ch6Financials.riskMatrix).toHaveLength(5);

    expect(appendices.appendixASensitivity).toHaveLength(9);
    expect(appendices.appendixBUnitEconomics).toHaveLength(8);
    const lineage = appendices.appendixCSourceLineage;
    expect(lineage.length).toBeGreaterThanOrEqual(8);
    expect(lineage.length).toBeLessThanOrEqual(10);
    expect(lineage[0].sourceDocument).toBe('cong-no-quy-3.csv');
    expect(lineage[0].confidenceTier).toBe('Sổ sách gốc');
    const rank = { 'Sổ sách gốc': 0, 'Chủ DN xác nhận': 1, 'Ước tính chuẩn ngành': 2 } as const;
    const ranks = lineage.map((l) => rank[l.confidenceTier]);
    expect([...ranks].sort()).toEqual(ranks);
    const endCash = appendices.appendixASensitivity.find(
      (r) => r.metric === 'Tiền mặt cuối tháng 12',
    );
    expect(endCash?.base).toBe(wf[wf.length - 1].amountLabel);
  });

  it('respects the owner sector label and the three sectors differ', () => {
    const custom = company('services', { customIndustry: 'Vận tải container' });
    const dossier = buildStrategyDossier({ company: custom, plan: planFor(custom) });
    expect(flat(dossier).join('\n')).toContain('Vận tải container');
    const titles = (c: CeoCompany) =>
      buildStrategyDossier({ company: c, plan: planFor(c) })
        .ch1Exec.pillars.map((p) => p.title)
        .join('|');
    expect(
      new Set([
        titles(company('manufacturing')),
        titles(company('retail_fnb')),
        titles(company('services')),
      ]).size,
    ).toBe(3);
  });

  it('hydrates a plan without a dossier and keeps one that has it', () => {
    const c = company('manufacturing');
    const plan = planFor(c);
    const hydrated = ensurePlanDossier({ company: c, plan, files: [] });
    expect(hydrated.dossier).toBeDefined();
    expect(hydrated.dossierShareSecret).toBeUndefined();
    expect(ensurePlanDossier({ company: c, plan: hydrated }).dossier).toBe(hydrated.dossier);
  });

  it('generates a 16 character URL-safe secret', () => {
    expect(newDossierShareSecret()).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it('indexes 7 vault documents and surfaces rejected Chapter 3 options', () => {
    const c = company('manufacturing');
    const docs = buildCompanyDocs({ company: c, files: [file], plan: planFor(c) });
    const dossierDocs = docs.filter((d) => d.id.startsWith('dossier:'));
    expect(dossierDocs.map((d) => d.id)).toEqual([
      'dossier:ch1',
      'dossier:ch2',
      'dossier:ch3',
      'dossier:ch4',
      'dossier:ch5',
      'dossier:ch6',
      'dossier:appendices',
    ]);
    expect(dossierDocs[2].title).toBe(
      'Hồ sơ Chiến lược · Chương 03 · Phễu sàng lọc & Phương án bị loại',
    );
    expect(dossierDocs[6].title).toBe('Hồ sơ Chiến lược · Phụ lục A-B-C');
    const dossier = buildStrategyDossier({ company: c, plan: planFor(c), files: [file] });
    const rejected = dossier.ch3Funnel.options.find((o) => o.decision === 'eliminated');
    expect(dossierDocs[2].text).toContain(rejected?.title);
    expect(dossierDocs[2].text).toContain('bị loại');
  });
});

describe('dossier share lifecycle', () => {
  let mongo: MongoMemoryServer;
  let db: CeoMethods;
  const user = 'a'.repeat(24);
  const logger = { error: jest.fn() };
  const at = new Date('2026-11-30T03:00:00.000Z');

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri(), { autoIndex: false });
    const models = createModels(mongoose);
    await Promise.all(
      [models.CeoCompany, models.CeoThread, models.CeoDoc, models.CeoFile].map((m) => m.init()),
    );
    db = createCeoMethods(mongoose);
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  async function boot() {
    const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'ceo-dossier-'));
    const handle = createCeoHandlers({
      db,
      advisor: createDemoAdvisor(),
      uploadDir,
      logger,
      now: () => at,
    });
    const owner = express();
    owner.use((req, _res, next) => {
      req.user = { id: user } as Express.User;
      next();
    });
    owner.use(express.json());
    owner.post('/companies', handle('companyCreate'));
    owner.post('/companies/:companyId/threads', handle('threadCreate'));
    owner.post('/companies/:companyId/threads/:threadId/messages', handle('message'));
    owner.get('/companies/:companyId/overview', handle('overview'));
    owner.post('/companies/:companyId/docs/:docId/lock', handle('docLock'));
    owner.post('/companies/:companyId/docs/:docId/share', handle('docShare'));
    const anon = express();
    anon.get('/public/dossier/:token', handle('publicDossier'));
    return { owner, anon };
  }

  it('enable, public read, rotate, revoke', async () => {
    const { owner, anon } = await boot();
    const made = await request(owner)
      .post('/companies')
      .send({
        name: 'Bao Bì Phú An',
        industry: 'manufacturing',
        region: 'Bình Dương',
        headcount: 46,
        revenueLastYear: 18.2e9,
        cashOnHand: 3.1e9,
        monthlyFixedCost: 620e6,
        roles: ceoDefaultRoles('manufacturing', 46),
      })
      .expect(201);
    const base = `/companies/${made.body.id}`;
    const thread = await request(owner).post(`${base}/threads`).expect(201);
    const sent = await request(owner)
      .post(`${base}/threads/${thread.body.id}/messages`)
      .send({ text: 'Lập kế hoạch năm 2027' })
      .expect(200);
    const docId = sent.body.doc.id as string;
    expect(sent.body.doc.content.dossier).toBeDefined();
    expect(sent.body.doc.content.dossierShareSecret).toMatch(/^[A-Za-z0-9_-]{16}$/);

    const shareUrl = `${base}/docs/${docId}/share`;
    const first = await request(owner).post(shareUrl).send({ action: 'enable' }).expect(200);
    expect(first.body.enabled).toBe(true);
    expect(first.body.sharePath).toBe(`/dossier/${first.body.token}`);
    expect(first.body.token).toMatch(new RegExp(`^${docId}_[A-Za-z0-9_-]{16}$`));
    const again = await request(owner).post(shareUrl).send({}).expect(200);
    expect(again.body.token).toBe(first.body.token);

    const open = await request(anon).get(`/public/dossier/${first.body.token}`).expect(200);
    expect(ceoStrategyDossierSchema.safeParse(open.body.dossier).success).toBe(true);
    expect(open.body.company.name).toBe('Bao Bì Phú An');
    const wire = JSON.stringify(open.body);
    const fullToken = String(first.body.token);
    const secretPart = fullToken.slice(docId.length + 1);
    expect(secretPart).toHaveLength(16);
    expect(wire).not.toContain(user);
    expect(wire).not.toContain('dossierShareSecret');
    expect(wire).not.toContain(fullToken);
    expect(wire).not.toContain(secretPart);
    expect(wire).not.toContain('storagePath');

    await request(owner).post(`${base}/docs/${docId}/lock`).expect(200);
    const rotated = await request(owner).post(shareUrl).send({ action: 'rotate' }).expect(200);
    expect(rotated.body.token).not.toBe(first.body.token);
    await request(anon)
      .get(`/public/dossier/${first.body.token}`)
      .expect(404, { code: 'CEO_NOT_FOUND' });
    await request(anon).get(`/public/dossier/${rotated.body.token}`).expect(200);

    const peek = await request(owner).post(shareUrl).send({ action: 'get' }).expect(200);
    expect(peek.body.token).toBe(rotated.body.token);

    const revoked = await request(owner).post(shareUrl).send({ action: 'revoke' }).expect(200);
    expect(revoked.body).toMatchObject({ enabled: false, token: null, sharePath: null });
    await request(anon)
      .get(`/public/dossier/${rotated.body.token}`)
      .expect(404, { code: 'CEO_NOT_FOUND' });

    const overview = await request(owner).get(`${base}/overview`).expect(200);
    expect(overview.body.plan.content.dossierShareSecret).toBeUndefined();
    expect(overview.body.plan.content.dossier).toBeDefined();
  });

  it('answers every malformed or wrong token with the same 404', async () => {
    const { anon } = await boot();
    for (const token of [
      'x',
      'a'.repeat(24),
      `${'a'.repeat(24)}_short`,
      `${'a'.repeat(24)}_${'b'.repeat(16)}`,
      `${'0'.repeat(24)}_${'b'.repeat(16)}`,
    ]) {
      const res = await request(anon).get(`/public/dossier/${token}`);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ code: 'CEO_NOT_FOUND' });
    }
  });
});
