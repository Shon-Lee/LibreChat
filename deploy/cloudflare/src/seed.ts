import { ceoDefaultRoles } from '../vendor/ceo/advisor/templates';
import { createDemoAdvisor } from '../vendor/ceo/advisor/demo';
import type { CeoCompany, CeoDoc } from 'librechat-data-provider';
import { buildHandlers } from './handlers';
import type { CeoOperation } from './handlers';
import { runHandler } from './shim';
import { ingestPlanDossier } from './edge-knowledge';
import { ingestUploadedFile } from './upload';

export const DEMO_COMPANY_NAME = 'Bao Bì Phú An';

const demoCompanyFields = () => ({
  name: DEMO_COMPANY_NAME,
  industry: 'manufacturing' as const,
  region: 'Bình Dương',
  headcount: 214,
  revenueLastYear: 186.4e9,
  cashOnHand: 29e9,
  monthlyFixedCost: 1.65e9,
  description:
    'Sản xuất thùng carton và bao bì giấy cho nhà máy thực phẩm, thủy sản đông lạnh, dược phẩm ở Bình Dương. ' +
    'Bán trực tiếp theo hợp đồng và qua 25 đại lý khu vực, đơn hàng theo mùa, cao điểm từ tháng 8 đến Tết.',
  roles: ceoDefaultRoles('manufacturing', 214),
});

const KNOWLEDGE_CSV = [
  'Hạng mục,Giá trị,Ghi chú',
  'Doanh thu quý 3 (tỷ đồng),5.1,Tăng nhờ đơn thực phẩm theo mùa',
  'Công nợ khách quá hạn trên 60 ngày (tỷ đồng),1.4,Ba nhà máy chiếm 70%',
  'Tỷ lệ giấy phế phẩm (%),6.8,Mục tiêu giảm xuống 3.2%',
  'Giao hàng đúng hẹn (%),91,Chậm chủ yếu do máy cán sóng dừng',
  'Giá giấy kraft tăng (%),4.5,Nhà cung cấp báo từ tháng sau',
].join('\n');

type Json = Record<string, unknown>;

async function call<T>(
  env: Env,
  ctx: ExecutionContext,
  userId: string,
  operation: CeoOperation,
  params: Record<string, string>,
  body?: unknown,
): Promise<T> {
  const { handlers } = buildHandlers(env, createDemoAdvisor());
  const res = await runHandler(
    handlers(operation),
    { params, query: {}, body: body ?? {}, userId, signal: new AbortController().signal },
    ctx,
  );
  if (!res.ok) throw new Error(`CEO_SEED_${operation}_${res.status}`);
  return (await res.json()) as T;
}

async function seedStory(env: Env, ctx: ExecutionContext, userId: string): Promise<void> {
  const { db } = buildHandlers(env);
  let company: CeoCompany | null = await db.findCeoCompanyByName(userId, DEMO_COMPANY_NAME);
  if (!company) company = await db.createCeoCompany(userId, demoCompanyFields());
  const companyId = company.id;
  const base = { companyId };
  const year = new Date().getFullYear() + 1;
  const say = async (threadId: string, text: string, fileIds?: string[]) =>
    (
      await call<{ doc?: CeoDoc }>(
        env,
        ctx,
        userId,
        'message',
        { ...base, threadId },
        {
          text,
          ...(fileIds ? { fileIds } : {}),
        },
      )
    ).doc;

  const bytes = new TextEncoder().encode(KNOWLEDGE_CSV);
  const file = await db.createCeoFile(
    { userId, companyId },
    {
      name: 'so-lieu-kinh-doanh-demo.csv',
      mime: 'text/csv',
      size: bytes.length,
      kind: 'sheet',
      readStatus: 'read',
      summary: '1 bảng, 6 dòng',
      numbers: [
        { label: 'Công nợ khách quá hạn trên 60 ngày', value: 1.4e9, unit: 'đồng', where: 'Dòng 3' },
        { label: 'Tỷ lệ giấy phế phẩm', value: 6.8, unit: '%', where: 'Dòng 4' },
        { label: 'Giao hàng đúng hẹn', value: 91, unit: '%', where: 'Dòng 5' },
      ],
      storagePath: '',
    },
  );
  await ingestUploadedFile(env, { userId, companyId }, file, bytes);

  const first = await call<{ id: string }>(env, ctx, userId, 'threadCreate', base);
  const v1 = await say(first.id, `Lập giúp tôi kế hoạch năm ${year} cho 5 mảng.`, [file.id]);
  if (!v1 || v1.kind !== 'annual_plan') throw new Error('CEO_SEED_NO_PLAN');
  const locked = await call<CeoDoc>(env, ctx, userId, 'docLock', { ...base, docId: v1.id });
  await ingestPlanDossier(env, { userId, companyId }, locked);
  await say(first.id, 'Bộ máy có thừa người không?');

  if (locked.kind === 'annual_plan') {
    for (const fn of locked.content.functions) {
      const target = fn.targets[0];
      if (target?.id && typeof target.from === 'number') {
        const current = Math.round((target.from + (target.to - target.from) * 0.4) * 100) / 100;
        await call<Json>(
          env,
          ctx,
          userId,
          'targetPatch',
          { ...base, docId: locked.id, targetId: target.id },
          { current },
        );
      }
    }
  }
  const weekly = await call<Extract<CeoDoc, { kind: 'weekly_tasks' }>>(
    env,
    ctx,
    userId,
    'weekly',
    { ...base, docId: locked.id },
    {},
  );
  const items = weekly.content.items ?? [];
  for (let i = 0; i < Math.min(items.length, 6); i++) {
    await call<Json>(
      env,
      ctx,
      userId,
      'itemPatch',
      { ...base, docId: weekly.id, itemId: items[i].id },
      { status: i < 3 ? 'done' : 'accepted' },
    );
  }
  const third = await call<{ id: string }>(env, ctx, userId, 'threadCreate', base);
  await say(third.id, 'Tăng doanh thu lên 23 tỷ');
}

/**
 * Idempotent, race-safe demo seed: the first caller claims `demo_seed` in D1 and builds the Frappe v16
 * story (plan, lock, weekly tasks, threads); concurrent callers wait for it to finish.
 */
export async function ensureDemoWorkspace(
  env: Env,
  ctx: ExecutionContext,
  userId: string,
): Promise<void> {
  const key = `demo_seed_v3:${userId}`;
  const done = () =>
    env.DB.prepare('SELECT value FROM secrets WHERE name = ?')
      .bind(`${key}:done`)
      .first<{ value: string }>();
  if (await done()) return;
  const claim = await env.DB.prepare(
    'INSERT OR IGNORE INTO secrets (name, value, created_at) VALUES (?, ?, ?)',
  )
    .bind(key, 'running', new Date().toISOString())
    .run();
  if (claim.meta.changes === 0) {
    const started = await env.DB.prepare('SELECT created_at FROM secrets WHERE name = ?')
      .bind(key)
      .first<{ created_at: string }>();
    const stale = started && Date.now() - new Date(started.created_at).valueOf() > 120_000;
    if (!stale) {
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 500));
        if (await done()) return;
      }
      return;
    }
    await env.DB.prepare('UPDATE secrets SET created_at = ? WHERE name = ?')
      .bind(new Date().toISOString(), key)
      .run();
  }
  try {
    const { db } = buildHandlers(env);
    const existing = await db.findCeoCompanyByName(userId, DEMO_COMPANY_NAME);
    if (existing) await db.clearCeoCompanyContent({ userId, companyId: existing.id });
    await seedStory(env, ctx, userId);
    await env.DB.prepare(
      'INSERT OR REPLACE INTO secrets (name, value, created_at) VALUES (?, ?, ?)',
    )
      .bind(`${key}:done`, 'ok', new Date().toISOString())
      .run();
  } catch (error) {
    await env.DB.prepare('DELETE FROM secrets WHERE name = ?').bind(key).run();
    throw error;
  }
}
