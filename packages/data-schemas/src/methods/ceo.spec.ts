import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { aop } from 'librechat-data-provider';
import type { CeoPlanContent, CeoWeeklyContent } from 'librechat-data-provider';
import type { CeoMethods, CeoScope } from './ceo';
import { migrateCeoCompanyIndexes } from '~/migrations/ceoCompanyIndexes';
import { createCeoModels } from '~/models/ceo';
import { createCeoMethods } from './ceo';

// Read the CEO contract from source so the spec does not depend on a fresh distribution build.
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  ...jest.requireActual('../../../data-provider/src/ceo'),
}));

let mongo: MongoMemoryServer;
let db: CeoMethods;
const userA = 'a'.repeat(24);
const userB = 'b'.repeat(24);
const now = new Date('2026-11-30T03:00:00.000Z');

const target = (id: string, title: string) => ({
  id,
  title,
  metric: title,
  unit: 'tỷ đồng',
  from: 18.2,
  to: 21,
  ownerRole: 'giam_doc',
  budget: 0,
  milestones: [{ month: 12, text: 'Cuối năm' }],
  source: 'estimate' as const,
});

const plan = (year: number, headline = `Năm ${year}: doanh thu 21 tỷ`): CeoPlanContent => ({
  year,
  headline,
  notDo: ['Không tuyển thêm người văn phòng'],
  functions: (['sales', 'marketing', 'ops', 'finance', 'people'] as const).map((key) => ({
    key,
    focus: `Trọng tâm ${key}`,
    targets: [target(`${key}-1`, key === 'sales' ? 'Doanh thu bán hàng' : `Đích ${key}`)],
  })),
  roles: [{ key: 'giam_doc', name: 'Giám đốc', headcount: 1, monthlyCost: 40e6 }],
  routines: [],
  leanIdeas: [],
  assumptions: [],
});

const weekly = (planId: string): CeoWeeklyContent => ({
  weekOf: '2026-11-30',
  planId,
  items: [
    {
      id: 'w1',
      function: 'sales',
      title: 'Gọi 10 khách cũ',
      ownerRole: 'kinh_doanh',
      expectedResult: '3 đơn mới',
      hoursLimit: 6,
      moneyLimit: 0,
      status: 'suggested',
      editedByOwner: false,
    },
  ],
});

async function company(userId: string, name = 'Bao Bì Phú An'): Promise<CeoScope> {
  const created = await db.createCeoCompany(userId, {
    name,
    industry: 'manufacturing',
    region: 'Bình Dương',
    headcount: 46,
    revenueLastYear: 18.2e9,
    cashOnHand: 3.1e9,
    monthlyFixedCost: 620e6,
    description: '',
    roles: [],
  });
  return { userId, companyId: created.id };
}

const createPlan = (scope: CeoScope, year = 2027, seriesId?: string) =>
  db.createCeoDoc(scope, {
    kind: 'annual_plan',
    title: `Kế hoạch năm ${year}`,
    content: plan(year),
    mode: 'demo',
    ...(seriesId ? { seriesId } : {}),
  });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { autoIndex: false });
  const models = createCeoModels(mongoose);
  await Promise.all(Object.values(models).map((model) => model.init()));
  await models.CeoCompany.syncIndexes();
  db = createCeoMethods(mongoose);
});

beforeEach(async () => {
  const models = createCeoModels(mongoose);
  await Promise.all(Object.values(models).map((model) => model.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('CEO OS methods', () => {
  it('isolates companies, threads, docs and files by owner', async () => {
    const a = await company(userA);
    const b = await company(userB, 'Công ty khác');
    const doc = await createPlan(a);
    const thread = await db.createCeoThread(a);
    const file = await db.createCeoFile(a, {
      name: 'so-lieu.xlsx',
      mime: 'application/vnd.ms-excel',
      size: 10,
      kind: 'sheet',
      readStatus: 'read',
      summary: '1 bảng, 2 dòng',
      numbers: [],
      storagePath: '/tmp/x.xlsx',
    });
    const stolen = { userId: userB, companyId: a.companyId };

    expect(await db.listCeoCompanies(userB)).toEqual([
      expect.objectContaining({ id: b.companyId }),
    ]);
    expect(await db.getCeoCompany(stolen)).toBeNull();
    expect(await db.updateCeoCompany(stolen, { headcount: 1 })).toBeNull();
    expect(await db.getCeoDoc(stolen, doc.id)).toBeNull();
    expect(await db.getCeoDoc({ ...b }, doc.id)).toBeNull();
    expect(await db.listCeoDocs(stolen)).toEqual([]);
    expect(await db.getCeoThread(stolen, thread.id)).toBeNull();
    expect(await db.listCeoThreads(stolen)).toEqual([]);
    expect(await db.getCeoFile(stolen, file.id)).toBeNull();
    expect(await db.getCeoFiles(stolen, [file.id])).toEqual([]);
    expect(await db.lockCeoDoc(stolen, doc.id, now)).toEqual({
      ok: false,
      error: { code: 'CEO_NOT_FOUND' },
    });
    expect(file).not.toHaveProperty('storagePath');
    expect(await db.getCeoCompany({ userId: userA, companyId: 'not-an-id' })).toBeNull();
  });

  it('locks a draft once and retires the rest of its series', async () => {
    const a = await company(userA);
    const first = await createPlan(a);
    const second = await createPlan(a, 2027, first.seriesId);
    expect(second).toMatchObject({ version: 2, seriesId: first.seriesId, status: 'draft' });
    expect(await db.getCeoDoc(a, first.id)).toMatchObject({ status: 'old' });

    const locked = await db.lockCeoDoc(a, second.id, now);
    expect(locked).toMatchObject({
      ok: true,
      value: { status: 'locked', lockedAt: now.toISOString() },
    });
    expect(await db.lockCeoDoc(a, second.id, now)).toEqual({
      ok: false,
      error: { code: 'CEO_DOC_LOCKED' },
    });
    expect(await db.lockCeoDoc(a, first.id, now)).toEqual({
      ok: false,
      error: { code: 'CEO_DOC_OLD' },
    });

    const third = await createPlan(a, 2027, first.seriesId);
    expect(await db.getCeoPlanState(a)).toMatchObject({
      plan: { id: second.id, status: 'locked' },
      pendingPlan: { id: third.id, version: 3 },
    });
    await db.lockCeoDoc(a, third.id, new Date(now.valueOf() + 1000));
    expect(await db.getCeoDoc(a, second.id)).toMatchObject({ status: 'old' });
    expect(await db.getCeoPlanState(a)).toMatchObject({
      plan: { id: third.id },
      pendingPlan: null,
    });
  });

  it('keeps weekly docs per plan and week and saves content with a concurrency check', async () => {
    const a = await company(userA);
    const doc = await createPlan(a);
    const created = await db.createCeoDoc(a, {
      kind: 'weekly_tasks',
      title: 'Việc tuần 30/11',
      content: weekly(doc.id),
      mode: 'demo',
    });
    expect(await db.findCeoWeekly(a, doc.id, '2026-11-30')).toMatchObject({ id: created.id });
    expect(await db.getLatestCeoWeekly(a)).toMatchObject({ id: created.id });

    const content = weekly(doc.id);
    content.items[0].status = 'done';
    const saved = await db.saveCeoDocContent(a, created.id, content, {
      statuses: ['draft'],
      updatedAt: created.updatedAt,
    });
    expect(saved).toMatchObject({ ok: true });
    expect(
      await db.saveCeoDocContent(a, created.id, content, {
        statuses: ['draft'],
        updatedAt: created.updatedAt,
      }),
    ).toEqual({ ok: false, error: { code: 'CEO_CONFLICT' } });
  });

  it('searches docs without diacritics and treats the query literally', async () => {
    const a = await company(userA);
    await createPlan(a, 2027);
    await db.createCeoDoc(a, {
      kind: 'annual_plan',
      title: 'Kế hoạch năm 2028',
      content: plan(2028, 'Năm 2028: mở xưởng Đồng Nai'),
      mode: 'demo',
    });

    expect(await db.listCeoDocs(a, { q: 'ke hoach' })).toHaveLength(2);
    expect(await db.listCeoDocs(a, { q: 'dong nai' })).toEqual([
      expect.objectContaining({ title: 'Kế hoạch năm 2028' }),
    ]);
    expect(await db.listCeoDocs(a, { q: 'DOANH THU BÁN' })).toHaveLength(2);
    expect(await db.listCeoDocs(a, { q: '.*' })).toEqual([]);
    expect(await db.listCeoDocs(a, { kind: 'weekly_tasks' })).toEqual([]);
    expect(await db.listCeoDocs(a, { status: 'draft' })).toHaveLength(2);
  });

  it('finds a doc by the name of a file it cites, only within the owner scope', async () => {
    const a = await company(userA);
    const b = await company(userB, 'Công ty khác');
    const fileData = {
      mime: 'application/vnd.ms-excel',
      size: 10,
      kind: 'sheet' as const,
      readStatus: 'read' as const,
      summary: '1 bảng',
      numbers: [],
      storagePath: '/tmp/x.xlsx',
    };
    const own = await db.createCeoFile(a, { ...fileData, name: 'Báo-cáo_kinh-doanh-2026.xlsx' });
    const foreign = await db.createCeoFile(b, { ...fileData, name: 'bi-mat-doi-thu.xlsx' });
    const doc = await db.createCeoDoc(a, {
      kind: 'annual_plan',
      title: 'Kế hoạch năm 2027',
      content: plan(2027),
      sourceFileIds: [own.id, foreign.id],
      mode: 'demo',
    });

    expect(await db.listCeoDocs(a, { q: 'bao cao kinh doanh' })).toEqual([
      expect.objectContaining({ id: doc.id }),
    ]);
    expect(await db.listCeoDocs(a, { q: 'bi mat doi thu' })).toEqual([]);

    const saved = await db.saveCeoDocContent(a, doc.id, plan(2027, 'Đổi trọng tâm'), {
      statuses: ['draft'],
      updatedAt: doc.updatedAt,
    });
    expect(saved).toMatchObject({ ok: true });
    expect(await db.listCeoDocs(a, { q: 'bao cao kinh doanh' })).toHaveLength(1);

    expect(await db.listCeoFiles(a, { q: 'bao cao kinh doanh' })).toEqual([
      expect.objectContaining({ id: own.id, name: 'Báo-cáo_kinh-doanh-2026.xlsx' }),
    ]);
    expect(await db.listCeoFiles(a, { q: 'bi mat' })).toEqual([]);
    expect(await db.listCeoFiles(a)).toHaveLength(1);
    expect(await db.listCeoFiles(b)).toEqual([expect.objectContaining({ id: foreign.id })]);
  });

  it('caps thread history and sets the title once', async () => {
    const a = await company(userA);
    const thread = await db.createCeoThread(a);
    const message = (id: string, text: string) => ({
      id,
      role: 'owner' as const,
      text,
      fileIds: [],
      createdAt: now.toISOString(),
    });
    const updated = await db.appendCeoMessages(
      a,
      thread.id,
      [message('m1', 'Xin chào')],
      'Xin chào',
    );
    expect(updated).toMatchObject({ title: 'Xin chào', messages: [{ id: 'm1' }] });
    expect(await db.listCeoThreads(a)).toEqual([
      expect.objectContaining({ id: thread.id, title: 'Xin chào', lastText: 'Xin chào' }),
    ]);
    expect(
      await db.appendCeoMessages({ userId: userB, companyId: a.companyId }, thread.id, [
        message('m2', 'x'),
      ]),
    ).toBeNull();
  });

  it('clears one company content and leaves the company and other owners untouched', async () => {
    const a = await company(userA);
    const other = await company(userA, 'Công ty khác');
    const b = await company(userB);
    for (const scope of [a, other, b]) {
      await createPlan(scope);
      await db.createCeoThread(scope);
      await db.createCeoFile(scope, {
        name: 'so-lieu.xlsx',
        mime: 'application/vnd.ms-excel',
        size: 10,
        kind: 'sheet',
        readStatus: 'read',
        summary: '1 bảng, 2 dòng',
        numbers: [],
        storagePath: '/tmp/x.xlsx',
      });
    }

    expect(await db.clearCeoCompanyContent({ userId: userB, companyId: a.companyId })).toEqual({
      threads: 0,
      docs: 0,
      files: 0,
    });
    expect(await db.clearCeoCompanyContent(a)).toEqual({ threads: 1, docs: 1, files: 1 });
    expect(await db.listCeoDocs(a)).toEqual([]);
    expect(await db.listCeoThreads(a)).toEqual([]);
    expect(await db.getCeoCompany(a)).not.toBeNull();
    for (const scope of [other, b]) {
      expect(await db.listCeoDocs(scope)).toHaveLength(1);
      expect(await db.listCeoThreads(scope)).toHaveLength(1);
    }
    expect(await db.clearCeoCompanyContent({ userId: 'x', companyId: a.companyId })).toEqual({
      threads: 0,
      docs: 0,
      files: 0,
    });
  });

  describe('annual plan model', () => {
    const row = {
      code: 'TH-01',
      name: 'Thùng carton 3 lớp',
      group: 'Thùng',
      baseVolume: 120000,
      planVolume: 140000,
      netPrice: 8200,
      unitCost: 6100,
    };

    it('keeps the intake session, sheet lines and a store timestamp across reads', async () => {
      const a = await company(userA);
      const model = aop.buildPreset('phu-an');
      const intakeV2 = {
        ...aop.createInitialIntakeV2State(model),
        stage: 'intake' as const,
      };
      const batch = {
        id: 'bat_1',
        sourceName: 'danh-muc.xlsx',
        importedAt: '2026-12-09T08:00:00.000Z',
        rowCount: 1,
        kind: 'tabular' as const,
        tabularRows: [row],
      };
      expect(await db.getCeoAopModel?.(a)).toBeNull();

      const saved = await db.saveCeoAopModel?.(a, { company: model, batches: [batch], intakeV2 });
      expect(saved?.updatedAt).toEqual(expect.any(String));

      const loaded = await db.getCeoAopModel?.(a);
      expect(loaded?.intakeV2).toEqual(intakeV2);
      expect(loaded?.batches).toEqual([batch]);
      expect(loaded?.company.id).toBe(model.id);
      expect(loaded?.updatedAt).toBe(saved?.updatedAt);
    });

    it("reads back the owner's plan2 answers, the skipped and empty ones included", async () => {
      const a = await company(userA);
      const model = aop.buildPreset('phu-an');
      const plan2Owner = {
        switches: { stock: 'much' as const, payment: ['later' as const], season: false },
        target: null,
        loan: { balance: 0, yearly: 0 },
        payouts: [],
        leads: { 2: 'Chị Lan' },
        cardAnswers: { 'card-waste': '3 đồng', 'card-retain': 10 },
        numbers: { waste: 3 },
        threshold: 4,
      };
      const intakeV2 = { ...aop.createInitialIntakeV2State(model), plan2Owner };
      await db.saveCeoAopModel?.(a, { company: model, batches: [], intakeV2 });
      expect((await db.getCeoAopModel?.(a))?.intakeV2?.plan2Owner).toEqual(plan2Owner);
    });

    it('keeps the stored intake session when a later save leaves it out', async () => {
      const a = await company(userA);
      const model = aop.buildPreset('phu-an');
      const intakeV2 = aop.createInitialIntakeV2State(model);
      await db.saveCeoAopModel?.(a, { company: model, batches: [], intakeV2 });
      const next = await db.saveCeoAopModel?.(a, { company: model, batches: [] });
      expect(next?.updatedAt).toEqual(expect.any(String));
      expect((await db.getCeoAopModel?.(a))?.intakeV2).toEqual(intakeV2);
    });

    it('drops sheet lines that are too many rather than cutting them short, and rejects a bad session', async () => {
      const a = await company(userA);
      const model = aop.buildPreset('phu-an');
      const rows = Array.from({ length: 5001 }, (_, i) => ({ ...row, code: `R${i}` }));
      const saved = await db.saveCeoAopModel?.(a, {
        company: model,
        batches: [
          {
            id: 'bat_big',
            sourceName: 'lon.xlsx',
            importedAt: '2026-12-09',
            rowCount: 5001,
            kind: 'tabular',
            tabularRows: rows,
          },
        ],
      });
      expect(saved?.batches[0]).not.toHaveProperty('tabularRows');
      await expect(
        db.saveCeoAopModel?.(a, {
          company: model,
          batches: [],
          intakeV2: { stage: 'nowhere' } as never,
        }),
      ).rejects.toBeDefined();
    });

    it('scopes the model by owner and removes it with the company content', async () => {
      const a = await company(userA);
      const model = aop.buildPreset('phu-an');
      await db.saveCeoAopModel?.(a, { company: model, batches: [] });
      expect(await db.getCeoAopModel?.({ userId: userB, companyId: a.companyId })).toBeNull();
      await db.clearCeoCompanyContent(a);
      expect(await db.getCeoAopModel?.(a)).toBeNull();
    });
  });

  it('rejects invalid doc content with an invariant error', async () => {
    const a = await company(userA);
    const broken = { ...plan(2027), functions: [] };
    await expect(
      db.createCeoDoc(a, { kind: 'annual_plan', title: 'X', content: broken, mode: 'demo' }),
    ).rejects.toMatchObject({ code: 'CEO_INVALID_CONTENT' });
  });

  it('deduplicates concurrent creates and 11000 races for the same user + idempotencyKey while allowing multiple keyless companies (M5, MN-5)', async () => {
    const models = createCeoModels(mongoose);
    const baseFields = {
      name: 'Phở Nguyễn Văn Bình',
      industry: 'retail_fnb' as const,
      region: 'Hà Nội',
      headcount: 12,
      revenueLastYear: 5_000_000_000,
      cashOnHand: 800_000_000,
      monthlyFixedCost: 120_000_000,
      description: 'Quán phở gia truyền',
      roles: [],
    };
    const payload = {
      ...baseFields,
      idempotencyKey: 'cos-idem-tab-retry-001',
    };

    const [c1, c2, c3] = await Promise.all([
      db.createCeoCompany(userA, payload),
      db.createCeoCompany(userA, { ...payload, name: 'Tên gửi lại bị trễ' }),
      db.createCeoCompany(userA, payload),
    ]);

    expect(c1.id).toBe(c2.id);
    expect(c1.id).toBe(c3.id);
    expect(
      await models.CeoCompany.countDocuments({ user: new mongoose.Types.ObjectId(userA) }),
    ).toBe(1);

    const origFindOneAndUpdate = models.CeoCompany.findOneAndUpdate.bind(models.CeoCompany);
    const spy = jest
      .spyOn(models.CeoCompany, 'findOneAndUpdate')
      .mockImplementationOnce((() => ({
        lean: async () => {
          const dupErr = Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
          throw dupErr;
        },
      })) as unknown as typeof origFindOneAndUpdate);

    const recovered = await db.createCeoCompany(userA, payload);
    expect(recovered.id).toBe(c1.id);
    spy.mockRestore();

    const noKey1 = await db.createCeoCompany(userA, { ...baseFields, name: 'Chi nhánh 2' });
    const noKey2 = await db.createCeoCompany(userA, { ...baseFields, name: 'Chi nhánh 3' });
    expect(noKey1.id).not.toBe(noKey2.id);

    const otherUserCo = await db.createCeoCompany(userB, payload);
    expect(otherUserCo.id).not.toBe(c1.id);

    expect(await db.listCeoCompanies(userA)).toHaveLength(3);
  });

  it('migrates a legacy sparse user_1_idempotencyKey_1 index to partialFilterExpression on startup (m5)', async () => {
    const collection = mongoose.connection.db!.collection('ceocompanies');
    await collection.dropIndex('user_1_idempotencyKey_1').catch(() => undefined);
    await collection.createIndex(
      { user: 1, idempotencyKey: 1 },
      { name: 'user_1_idempotencyKey_1', unique: true, sparse: true },
    );

    const baseFields = {
      name: 'Công ty không khóa 1',
      industry: 'services' as const,
      region: 'TP.HCM',
      headcount: 5,
      revenueLastYear: 1_000_000_000,
      cashOnHand: 200_000_000,
      monthlyFixedCost: 40_000_000,
      description: '',
      roles: [],
    };

    await db.createCeoCompany(userA, baseFields);
    // Legacy compound sparse index falsely blocks a second keyless company for the same user
    await expect(
      db.createCeoCompany(userA, { ...baseFields, name: 'Công ty không khóa 2' }),
    ).rejects.toMatchObject({ code: 11000 });

    const firstRun = await migrateCeoCompanyIndexes(mongoose.connection);
    expect(firstRun).toEqual({ droppedLegacySparse: true, ensuredPartial: true });

    const secondRun = await migrateCeoCompanyIndexes(mongoose.connection);
    expect(secondRun).toEqual({ droppedLegacySparse: false, ensuredPartial: true });

    const second = await db.createCeoCompany(userA, { ...baseFields, name: 'Công ty không khóa 2' });
    expect(second.name).toBe('Công ty không khóa 2');
    expect(await db.listCeoCompanies(userA)).toHaveLength(2);
  });
});
