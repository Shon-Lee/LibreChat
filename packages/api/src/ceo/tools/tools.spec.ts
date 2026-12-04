import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createModels, createCeoMethods } from '@librechat/data-schemas';
import type { CeoMethods } from '@librechat/data-schemas';
import {
  isCeoTool,
  CEO_TOOL_NAMES,
  ceoToolDefinitions,
  createCeoNativeTool,
  createCeoToolExecutor,
  buildCeoDeferredToolOptions,
} from './index';
import { buildPlanDraft, buildWeeklyDraft, ceoDefaultRoles } from '../advisor/templates';
import { assignPlanIds, assignWeeklyIds } from '../content';

let mongo: MongoMemoryServer;
let db: CeoMethods;
const userA = '1'.repeat(24);
const userB = '2'.repeat(24);
const now = new Date('2026-12-03T03:00:00.000Z');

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
  await mongo?.stop();
});

async function seedCompanyWithPlan() {
  const company = await db.createCeoCompany(userA, {
    name: 'Bao Bì Phú An',
    industry: 'manufacturing',
    region: 'Bình Dương',
    headcount: 46,
    revenueLastYear: 18_500_000_000,
    cashOnHand: 2_300_000_000,
    monthlyFixedCost: 420_000_000,
    description: 'Xưởng in carton Bình Dương',
    roles: ceoDefaultRoles('manufacturing', 46),
  });
  const scope = { userId: userA, companyId: company.id };
  const draft = buildPlanDraft(company, {
    year: 2027,
    revenueBase: 18_500_000_000,
    revenueSource: 'file',
  });
  const planContent = assignPlanIds(draft);
  const planDoc = await db.createCeoDoc(scope, {
    kind: 'annual_plan',
    title: 'Kế hoạch năm 2027',
    content: planContent,
    mode: 'ai',
  });
  await db.lockCeoDoc(scope, planDoc.id, now);
  const weeklyDoc = await db.createCeoDoc(scope, {
    kind: 'weekly_tasks',
    title: 'Việc tuần 30/11',
    content: assignWeeklyIds(buildWeeklyDraft(planContent), {
      weekOf: '2026-11-30',
      planId: planDoc.id,
    }),
    mode: 'ai',
  });
  const file = await db.createCeoFile(scope, {
    name: 'bao-cao-2026.xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: 6144,
    kind: 'sheet',
    readStatus: 'read',
    summary: '2 bảng, 23 dòng',
    numbers: [{ label: 'Doanh thu 2026', value: 18500, unit: 'triệu', where: 'Dòng 3' }],
    storagePath: '/tmp/fake.xlsx',
  });
  return { company, planDoc, weeklyDoc, file };
}

describe('CEO OS token-optimized deferred & programmatic tools', () => {
  it('registers all 6 tools with defer_loading and code_execution callers enabled', () => {
    const opts = buildCeoDeferredToolOptions();
    for (const name of CEO_TOOL_NAMES) {
      expect(isCeoTool(name)).toBe(true);
      expect(ceoToolDefinitions[name].deferLoading).toBe(true);
      expect(opts[name]).toEqual({
        defer_loading: true,
        allowed_callers: ['direct', 'code_execution'],
      });
    }
    expect(isCeoTool('not_a_tool')).toBe(false);
    expect(createCeoNativeTool('ceo_get_compact_context', { db }, {})).toBeNull();
  });

  it('enforces strict tenant isolation and returns TOON-compressed context, simulations, patches, and weekly ops', async () => {
    const { company, planDoc, weeklyDoc, file } = await seedCompanyWithPlan();
    const exec = createCeoToolExecutor({ db, now: () => now });

    // Cross-user access is strictly rejected with CEO_NOT_FOUND
    const crossUser = await exec(
      'ceo_get_compact_context',
      { companyId: company.id },
      { userId: userB },
    );
    expect(crossUser).toEqual({ ok: false, code: 'CEO_NOT_FOUND' });

    // 1. Compact TOON context + 5-dept summary
    const ctxRes = await exec(
      'ceo_get_compact_context',
      { companyId: company.id },
      { userId: userA },
    );
    expect(ctxRes.ok).toBe(true);
    expect(String(ctxRes.toon)).toContain('#CONG_TY:Bao Bì Phú An');
    expect(String(ctxRes.toon)).toContain('#TONG_HOP:');
    expect(String(ctxRes.toon)).toContain('#5_PHONG(');

    // 2. Sandbox scenario simulation (no DB write)
    const sim = await exec(
      'ceo_simulate_scenario',
      {
        companyId: company.id,
        cashOnHand: 3_000_000_000,
        resolvedOverlapKeys: ['finance|theo doi cong no khach hang'],
      },
      { userId: userA },
    );
    expect(sim).toMatchObject({ ok: true, appliedLeanCount: 1 });
    expect(Array.isArray(sim.departments)).toBe(true);

    // 3. Patching targets on a locked plan auto-forks a draft (Action Gate preserved!)
    const patched = await exec(
      'ceo_patch_plan_targets',
      {
        companyId: company.id,
        targetPatches: [{ targetId: 'sales-1', to: 24 }],
      },
      { userId: userA },
    );
    expect(patched).toMatchObject({
      ok: true,
      version: 2,
      status: 'draft',
      cursorTarget: 'fn-sales',
    });
    const originalLocked = await db.getCeoDoc({ userId: userA, companyId: company.id }, planDoc.id);
    expect(originalLocked?.status).toBe('locked');

    // 4. Toggle lean decision on the forked draft
    const leanRes = await exec(
      'ceo_toggle_lean_decision',
      {
        companyId: company.id,
        toggleOverlapKey: 'finance|theo doi cong no khach hang',
      },
      { userId: userA },
    );
    expect(leanRes).toMatchObject({ ok: true, appliedLeanCount: 1 });

    // 5. Manage weekly tasks via LangChain DynamicStructuredTool wrapper
    const nativeWeekly = createCeoNativeTool(
      'ceo_manage_weekly_tasks',
      { db, now: () => now },
      { userId: userA },
    )!;
    const rawWeeklyOut = await nativeWeekly.call({
      companyId: company.id,
      weeklyDocId: weeklyDoc.id,
      op: 'accept_all',
    });
    const parsedWeekly = JSON.parse(String(rawWeeklyOut));
    expect(parsedWeekly.ok).toBe(true);
    expect(parsedWeekly.progress.suggested).toBe(0);

    // 6. Read uploaded file numbers in compact TOON
    const fileRes = await exec(
      'ceo_read_file_numbers_toon',
      { companyId: company.id, fileId: file.id },
      { userId: userA },
    );
    expect(fileRes).toMatchObject({ ok: true, count: 1 });
    expect(String(fileRes.toon)).toContain('Doanh thu 2026|18500|triệu|Dòng 3');
  });
});
