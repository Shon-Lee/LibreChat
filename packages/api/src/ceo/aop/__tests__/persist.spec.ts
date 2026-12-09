import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import type { CeoMethods, CeoAopBundle, CeoScope } from '@librechat/data-schemas';
import { createCeoHandlers } from '../../handlers';

const USER_ID = '65f000000000000000000001';
const COMPANY_ID = '65f000000000000000000002';

const hostCompany: CeoCompany = {
  id: COMPANY_ID,
  name: 'Công ty Giải pháp Minh Tâm',
  industry: 'services',
  region: 'TP.HCM',
  headcount: 35,
  revenueLastYear: 42_000_000_000,
  cashOnHand: 8_500_000_000,
  monthlyFixedCost: 650_000_000,
  description: 'Triển khai dự án phần mềm theo mốc nghiệm thu',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const row = {
  code: 'TH-01',
  name: 'Thùng carton 3 lớp',
  group: 'Thùng',
  baseVolume: 120000,
  planVolume: 140000,
  netPrice: 8200,
  unitCost: 6100,
};

function mockRes() {
  const res: {
    statusCode: number;
    body: unknown;
    headersSent: boolean;
    status: (code: number) => typeof res;
    json: (payload: unknown) => typeof res;
  } = {
    statusCode: 200,
    body: undefined,
    headersSent: false,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      res.headersSent = true;
      return res;
    },
  };
  return res;
}

type AopBody = {
  company: aop.CompanyT;
  batches: Array<Record<string, unknown>>;
  intakeV2?: aop.IntakeV2SessionState;
  updatedAt?: string;
  code?: string;
};

/** A store that behaves like the real ones: keeps the intake session when a save omits it. */
function memoryStore() {
  const rows = new Map<string, CeoAopBundle>();
  let clock = 0;
  const key = (scope: CeoScope) => `${scope.userId}:${scope.companyId}`;
  const methods = {
    getCeoCompany: async () => hostCompany,
    getCeoAopModel: async (scope: CeoScope) => rows.get(key(scope)) ?? null,
    saveCeoAopModel: async (scope: CeoScope, data: CeoAopBundle) => {
      const intakeV2 = data.intakeV2 ?? rows.get(key(scope))?.intakeV2;
      clock += 1;
      const stored: CeoAopBundle = {
        ...data,
        ...(intakeV2 ? { intakeV2 } : {}),
        updatedAt: new Date(Date.UTC(2026, 11, 9, 8, 0, clock)).toISOString(),
      };
      rows.set(key(scope), stored);
      return stored;
    },
  };
  return { rows, methods };
}

const build = (db: unknown) =>
  createCeoHandlers({
    db: db as CeoMethods,
    advisor: { mode: 'demo' } as never,
    uploadDir: '/tmp',
    logger: { error: jest.fn() },
  });

async function call(
  handlers: ReturnType<typeof build>,
  op: 'aopGet' | 'aopSave' | 'aopIngest',
  body: unknown = {},
  companyId = COMPANY_ID,
) {
  const res = mockRes();
  await handlers(op)(
    { user: { id: USER_ID }, params: { companyId }, body } as never,
    res as never,
    jest.fn(),
  );
  return { status: res.statusCode, body: res.body as AopBody };
}

describe('annual plan and chat intake persistence', () => {
  const company = aop.buildPreset('phu-an');
  const intake: aop.IntakeV2SessionState = {
    ...aop.createInitialIntakeV2State(company),
    stage: 'intake',
    isUserSaved: false,
  };

  it('stores the intake session and reads it back through GET /aop', async () => {
    const { methods } = memoryStore();
    const handlers = build(methods);
    const saved = await call(handlers, 'aopSave', {
      company,
      batches: [
        {
          id: 'bat_1',
          sourceName: 'danh-muc.xlsx',
          importedAt: '2026-12-09T08:00:00.000Z',
          rowCount: 1,
          kind: 'tabular',
          tabularRows: [row],
        },
      ],
      intakeV2: intake,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.intakeV2).toEqual(intake);
    expect(saved.body.updatedAt).toEqual(expect.any(String));

    const loaded = await call(handlers, 'aopGet');
    expect(loaded.status).toBe(200);
    expect(loaded.body.intakeV2).toEqual(intake);
    expect(loaded.body.batches).toEqual(saved.body.batches);
    expect(loaded.body.batches[0]?.tabularRows).toEqual([row]);
    expect(loaded.body.updatedAt).toBe(saved.body.updatedAt);
    expect(loaded.body.company.id).toBe(company.id);
  });

  it('keeps the stored intake session through a data import that does not carry it', async () => {
    const { methods } = memoryStore();
    const handlers = build(methods);
    await call(handlers, 'aopSave', { company, batches: [], intakeV2: intake });
    const ingested = await call(handlers, 'aopIngest', {
      name: 'Công ty Giải pháp Minh Tâm',
      archetype: 'project_agency',
      revenueLastYear: 42_000_000_000,
      grossMarginRatio: 0.35,
      monthlyFixedCost: 650_000_000,
      cashOnHand: 8_500_000_000,
      workingCapitalBalance: 4_000_000_000,
      headcount: 35,
      annualVolume: 120,
    });
    expect(ingested.status).toBe(201);
    const loaded = await call(handlers, 'aopGet');
    expect(loaded.body.intakeV2).toEqual(intake);
    expect(loaded.body.batches.length).toBeGreaterThan(0);
  });

  it('refuses an intake session of the wrong shape and writes nothing', async () => {
    const { methods, rows } = memoryStore();
    const handlers = build(methods);
    const bad = await call(handlers, 'aopSave', {
      company,
      batches: [],
      intakeV2: { stage: 'nowhere' },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('CEO_INVALID_INTAKE');
    expect(rows.size).toBe(0);
  });

  it('drops malformed import records and keeps only whole, finite sheet lines', async () => {
    const { methods, rows } = memoryStore();
    const handlers = build(methods);
    const tooMany = Array.from({ length: 5001 }, (_, i) => ({ ...row, code: `R${i}` }));
    const batch = (id: string, tabularRows: unknown) => ({
      id,
      sourceName: `${id}.xlsx`,
      importedAt: '2026-12-09',
      rowCount: 1,
      kind: 'tabular',
      tabularRows,
    });
    const saved = await call(handlers, 'aopSave', {
      company,
      batches: [
        batch('ok', [row]),
        batch('big', tooMany),
        batch('nan', [{ ...row, netPrice: 'abc' }]),
        { id: 'broken', kind: 'tabular' },
        'not-a-batch',
      ],
    });
    expect(saved.status).toBe(200);
    const stored = rows.get(`${USER_ID}:${COMPANY_ID}`)?.batches ?? [];
    expect(stored.map((b) => b.id)).toEqual(['ok', 'big', 'nan']);
    expect(stored[0]?.tabularRows).toEqual([row]);
    expect(stored[1]).not.toHaveProperty('tabularRows');
    expect(stored[2]).not.toHaveProperty('tabularRows');
  });

  it('keeps the session in a bounded in-memory store when the database has no plan store', async () => {
    const handlers = build({ getCeoCompany: async () => hostCompany });
    await call(handlers, 'aopSave', { company, batches: [], intakeV2: intake });
    const loaded = await call(handlers, 'aopGet');
    expect(loaded.body.intakeV2).toEqual(intake);

    for (let i = 0; i < 100; i += 1) {
      await call(handlers, 'aopSave', { company, batches: [] }, `65f0000000000000000${String(i + 10).padStart(5, '0')}`);
    }
    const evicted = await call(handlers, 'aopGet');
    expect(evicted.body.intakeV2).toBeUndefined();
  });
});
