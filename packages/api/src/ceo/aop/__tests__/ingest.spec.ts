import * as XLSX from 'xlsx';
import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import type { CeoMethods } from '@librechat/data-schemas';
import {
  applyAopAction,
  applyEightNumbersToCompany,
  buildStarterCompany,
  ingestEightNumbers,
  ingestTabularDelimited,
  ingestWorkbookBuffer,
} from '../ingest';
import { createCeoHandlers } from '../../handlers';

const USER_ID = '65f000000000000000000001';
const COMPANY_ID = '65f000000000000000000002';

const sampleHostCompany: CeoCompany = {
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

describe('Phase 4 + Phase 5 ingestion, persistence & 5-archetype onboarding', () => {
  it.each(aop.ARCHETYPES.map((a) => [a]))(
    'closes the growth bridge to 0 VND and evaluates all 7-sheet nodes for archetype %s',
    (archetype) => {
      const company = buildStarterCompany(archetype);
      for (const scenarioId of ['conservative', 'base', 'stretch'] as const) {
        const res = aop.evaluateCompany(company, { scenarioId });
        expect(Math.abs(res.get('bridge.gap'))).toBeLessThanOrEqual(1);
        expect(res.get('pl.revenue')).toBeGreaterThan(0);
        expect(res.has('cash.minRunwayMonths')).toBe(true);
        expect(res.has('thr.violations')).toBe(true);
      }
      if (archetype === 'service_education' || archetype === 'saas') {
        const base = aop.evaluateCompany(company);
        expect(base.get('cash.upfrontReceipts')).toBeGreaterThan(0);
        expect(base.get('wc.deferredShareOfCash')).toBeGreaterThan(0);
      }
    },
  );

  it('completes 8-number onboarding into a full 7-sheet graph and first insight within the CPU budget for all 5 archetypes', () => {
    /**
     * Catches the onboarding math getting several times slower. It reads this worker's CPU time, not
     * the wall clock, so waiting for a core on a busy machine does not count against it (a 5 s
     * wall-clock budget failed that way). The work takes about 5 CPU-seconds here; the budget leaves
     * room for slower CI cores and shared hyper-threads.
     */
    const start = process.cpuUsage();
    for (const archetype of aop.ARCHETYPES) {
      const template = buildStarterCompany(archetype);
      const outcome = ingestEightNumbers(template, {
        name: `Doanh nghiệp ${archetype}`,
        archetype,
        revenueLastYear: 64_000_000_000,
        grossMarginRatio: 0.34,
        monthlyFixedCost: 850_000_000,
        cashOnHand: 12_000_000_000,
        workingCapitalBalance: 6_000_000_000,
        headcount: 42,
        annualVolume: 15000,
      });
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(outcome.value.company.isDemo).toBe(false);
        expect(outcome.value.firstInsight.headline).toContain('tiền mặt đủ chi thấp nhất');
        expect(outcome.value.firstInsight.nextQuestion.length).toBeGreaterThan(15);
        const openingCash = outcome.value.company.assumptions.find((a) => a.id === 'opening_cash');
        expect(openingCash?.source).toBe('import');
      }
    }
    const used = process.cpuUsage(start);
    expect((used.user + used.system) / 1000).toBeLessThan(15_000);
  });

  it('rejects malformed CSV/TSV without partial mutation and commits valid CSV with headline deltas', () => {
    const base = buildStarterCompany('trade_retail');
    const bad = ingestTabularDelimited(base, 'loi.csv', 'Tên,SL gốc\nÁo sơ mi,abc');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe('CEO_INVALID_TABLE');
    }

    const unrelated = ingestTabularDelimited(
      base,
      'vendors.csv',
      'Vendor,Phone,Number,Input,Output\nWidgets,1,2,10000,5000',
    );
    expect(unrelated.ok).toBe(false);

    const misaPlainTitle = ingestTabularDelimited(
      base,
      'misa-plain.csv',
      [
        'BÁO CÁO TỔNG HỢP BÁN HÀNG MISA',
        'Mã hàng;Tên VTHH;Số lượng;Đơn giá bán;Đơn giá vốn;Nhóm VTHH',
        'SP01;Coat;1.000;65.000;39.000;Cửa hàng',
      ].join('\n'),
    );
    expect(misaPlainTitle.ok).toBe(true);

    const groupAndChannel = ingestTabularDelimited(
      base,
      'retail-channels.csv',
      [
        'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
        'coat,1000,1000,450,1,Clothing,Cửa hàng',
        'pants,1000,1000,400,1,Clothing,Shopee',
        'dress,1000,1000,150,1,Clothing,Lazada',
      ].join('\n'),
    );
    expect(groupAndChannel.ok).toBe(true);
    if (groupAndChannel.ok) {
      const evalGC = aop.evaluateCompany(groupAndChannel.value.company);
      expect(evalGC.get('conc.topChannel')).toBeCloseTo(382_000 / 975_250, 6);
      expect(evalGC.get('thr.t4.ok')).toBe(1);
    }

    const aliasBreach = ingestTabularDelimited(
      base,
      'retail-alias-breach.csv',
      [
        'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
        'coat,1000,1000,450,1,Clothing,Cửa hàng',
        'pants,1000,1000,200,1,Clothing,Shopee',
        'dress,1000,1000,300,1,Clothing,Cửa hàng Shopee',
        'shorts,1000,1000,50,1,Clothing,Lazada',
      ].join('\n'),
    );
    expect(aliasBreach.ok).toBe(true);
    if (aliasBreach.ok) {
      const evalAlias = aop.evaluateCompany(aliasBreach.value.company);
      expect(evalAlias.get('conc.topChannel')).toBeCloseTo(477_500 / 975_250, 6);
      expect(evalAlias.get('thr.t4.ok')).toBe(0);
    }

    const distinctDistributors = ingestTabularDelimited(
      base,
      'retail-distinct-distributors.csv',
      [
        'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
        'coat,1000,1000,450,1,Clothing,Cửa hàng',
        'pants,1000,1000,200,1,Clothing,Đại lý Hàng Việt',
        'dress,1000,1000,300,1,Clothing,Đại lý Việt',
        'shorts,1000,1000,50,1,Clothing,Lazada',
      ].join('\n'),
    );
    expect(distinctDistributors.ok).toBe(true);
    if (distinctDistributors.ok) {
      const evalDist = aop.evaluateCompany(distinctDistributors.value.company);
      expect(evalDist.get('conc.topChannel')).toBeCloseTo(286_500 / 975_250, 6);
      expect(evalDist.get('thr.t4.ok')).toBe(1);
    }

    const csv = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm',
      'Áo khoác chuẩn,12000,15000,650000,390000,Cửa hàng',
      'Quần âu công sở,9000,11500,520000,310000,Cửa hàng',
    ].join('\n');
    const good = ingestTabularDelimited(base, 'danh-muc-2027.csv', csv);
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.value.batch.rowCount).toBe(2);
      expect(good.value.company.items).toHaveLength(2);
      expect(good.value.headlineDelta.length).toBeGreaterThan(0);
      // Own-store-only CSV must produce 0% external channel concentration and pass t4 (<= 40%)
      const evaluated = aop.evaluateCompany(good.value.company);
      expect(evaluated.get('conc.topChannel')).toBe(0);
      expect(evaluated.get('thr.t4.ok')).toBe(1);
    }
  });

  it('ingests native .xlsx workbooks and semicolon MISA exports while rejecting corrupt .xlsx files', () => {
    const base = buildStarterCompany('manufacturing_b2b');
    const badXlsx = ingestWorkbookBuffer(base, 'corrupt.xlsx', Buffer.from('not-a-zip'));
    expect(badXlsx.ok).toBe(false);

    const misaSheetRows = [
      ['BÁO CÁO BÁN HÀNG MISA 2026'],
      ['Mã hàng', 'Tên VTHH', 'ĐVT', 'Số lượng', 'SL kế hoạch', 'Đơn giá bán', 'Đơn giá vốn', 'Nhóm VTHH'],
      ['M01', 'Thùng FMCG 3 lớp', 'Thùng', 1200000, 1450000, 9200, 7100, 'Khách sỉ'],
      ['M02', 'Thùng Kho lạnh chống ẩm', 'Thùng', 450000, 620000, 14500, 10200, 'Kho lạnh'],
      ['Tổng cộng', '', '', 1650000, 2070000, '', '', ''],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(misaSheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'MISA_VTHH');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const okXlsx = ingestWorkbookBuffer(base, 'misa-export.xlsx', xlsxBuf);
    expect(okXlsx.ok).toBe(true);
    if (okXlsx.ok) {
      expect(okXlsx.value.batch.rowCount).toBe(2);
      expect(okXlsx.value.company.items[0].plan.volume).toBe(1450000);
      const evalXlsx = aop.evaluateCompany(okXlsx.value.company);
      expect(evalXlsx.provenance['pl.revenue'].source).toBe('import');
      expect(evalXlsx.provenance['pl.revenue'].batchId).toBe(okXlsx.value.batch.id);
    }
  });

  it('persists ingested batches, CEO driver overrides and signed 6A baseline across REST calls while rejecting rollup overrides', async () => {
    type SavedStore = { company: aop.CompanyT; batches: unknown[] };
    let savedStore = null as SavedStore | null;
    const db = {
      getCeoCompany: async () => sampleHostCompany,
      getCeoAopModel: async () => savedStore,
      saveCeoAopModel: async (_scope: unknown, data: { company: aop.CompanyT; batches: unknown[] }) => {
        savedStore = data;
        return data;
      },
    } as unknown as CeoMethods;

    const handlers = createCeoHandlers({
      db,
      advisor: { mode: 'demo' } as never,
      uploadDir: '/tmp',
      logger: { error: jest.fn() },
    });

    // 1. Initial GET hydrates from host company
    const res1 = mockRes();
    await handlers('aopGet')(
      { user: { id: USER_ID }, params: { companyId: COMPANY_ID } } as never,
      res1 as never,
      jest.fn(),
    );
    expect(res1.statusCode).toBe(200);
    expect((res1.body as { company: aop.CompanyT }).company.archetype).toBe('project_agency');

    // 2. Bad tabular ingest returns 400 and does NOT write to store
    const resBad = mockRes();
    await handlers('aopIngest')(
      {
        user: { id: USER_ID },
        params: { companyId: COMPANY_ID },
        body: { kind: 'tabular', sourceName: 'bad.csv', rawText: 'chi 1 dong' },
      } as never,
      resBad as never,
      jest.fn(),
    );
    expect(resBad.statusCode).toBe(400);
    expect(savedStore).toBeNull();

    // 3. Valid 8-numbers ingest saves Company + DataBatch
    const resIngest = mockRes();
    await handlers('aopIngest')(
      {
        user: { id: USER_ID },
        params: { companyId: COMPANY_ID },
        body: {
          name: 'Nền tảng SaaS Sao Bắc',
          archetype: 'saas',
          revenueLastYear: 48_000_000_000,
          grossMarginRatio: 0.72,
          monthlyFixedCost: 1_200_000_000,
          cashOnHand: 22_000_000_000,
          workingCapitalBalance: 14_000_000_000,
          headcount: 32,
          annualVolume: 950,
        },
      } as never,
      resIngest as never,
      jest.fn(),
    );
    expect(resIngest.statusCode).toBe(201);
    expect(savedStore?.batches).toHaveLength(1);

    // 4. Reject direct override on non-editable rollup node pl.net
    const resNotEditable = mockRes();
    await handlers('aopOverride')(
      {
        user: { id: USER_ID },
        params: { companyId: COMPANY_ID },
        body: { action: 'set_override', nodeId: 'pl.net', value: 15_000_000_000 },
      } as never,
      resNotEditable as never,
      jest.fn(),
    );
    expect(resNotEditable.statusCode).toBe(400);
    expect((resNotEditable.body as { code: string }).code).toBe('CEO_NOT_EDITABLE');

    // 5. Valid driver override + sign_aop persists across subsequent GET
    const resOverride = mockRes();
    await handlers('aopOverride')(
      {
        user: { id: USER_ID },
        params: { companyId: COMPANY_ID },
        body: { action: 'set_override', nodeId: 'opening_cash', value: 30_000_000_000, reason: 'Bổ sung vốn mới' },
      } as never,
      resOverride as never,
      jest.fn(),
    );
    expect(resOverride.statusCode).toBe(200);

    const resSign = mockRes();
    await handlers('aopOverride')(
      {
        user: { id: USER_ID },
        params: { companyId: COMPANY_ID },
        body: { action: 'sign_aop', scenarioId: 'base', signedBy: 'CEO Minh' },
      } as never,
      resSign as never,
      jest.fn(),
    );
    expect(resSign.statusCode).toBe(200);

    // 6. Reload via GET confirms override, batch and signedAopSnapshot survived
    const resReload = mockRes();
    await handlers('aopGet')(
      { user: { id: USER_ID }, params: { companyId: COMPANY_ID } } as never,
      resReload as never,
      jest.fn(),
    );
    const reloaded = resReload.body as { company: aop.CompanyT; batches: unknown[] };
    expect(reloaded.batches).toHaveLength(1);
    expect(reloaded.company.memory.overrides).toHaveLength(1);
    expect(reloaded.company.memory.overrides[0].value).toBe(30_000_000_000);
    expect(reloaded.company.signedAopSnapshot?.signedBy).toBe('CEO Minh');
  });

  it('supports threshold customization per company via applyAopAction and keeps label and reason synchronized', () => {
    const base = buildStarterCompany('service_education');
    const updated = applyAopAction(base, {
      action: 'set_threshold',
      thresholdId: 't4',
      limit: 0.45,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      const t4 = updated.value.company.thresholds.find((t) => t.id === 't4');
      expect(t4?.limit).toBe(0.45);
      expect(t4?.label).toContain('45%');
      expect(t4?.label).not.toContain('75%');
      expect(t4?.reason).toContain('55%');
      expect(t4?.reason).not.toContain('25%');
    }
  });
});

describe('opex budget share', () => {
  it('sets the non-capex budget to the shared share of the yearly fixed cost', () => {
    const template = buildStarterCompany('service_education', 'Minh Tâm');
    const next = applyEightNumbersToCompany(template, {
      name: 'Minh Tâm',
      archetype: 'service_education',
      revenueLastYear: 42_000_000_000,
      grossMarginRatio: 0.3,
      monthlyFixedCost: 650_000_000,
      cashOnHand: 8_500_000_000,
      workingCapitalBalance: 4_000_000_000,
      headcount: 35,
      annualVolume: 1000,
    });
    const opex = next.budget.filter((b) => !b.isCapex).reduce((s, b) => s + b.amount, 0);
    expect(opex / (650_000_000 * 12)).toBeCloseTo(aop.OPEX_BUDGET_SHARE, 3);
  });
});
