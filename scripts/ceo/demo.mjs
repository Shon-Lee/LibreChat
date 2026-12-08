#!/usr/bin/env node
// Resets the demo owner to a clean story, built through the running API (npm run ceo:backend):
//   1. "Kế hoạch năm"    plan v1, locked
//   2. "Báo cáo 2026"    the sample workbook revises it to v2, locked; this week's tasks from v2
//   3. "Doanh thu 23 tỷ" a proposed v3 waiting for "Chốt bản này"
// Usage: node scripts/ceo/demo.mjs [--api http://localhost:3380]
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { repoRoot, ceoPorts } from './env.mjs';
import { runSeed } from './seed.mjs';

const SAMPLE = path.join(repoRoot, 'docs/ux-chat-artifact/sample/bao-cao-kinh-doanh-2026.xlsx');

/** Small JSON client for /api/ceo with a bearer token; errors carry the status and code only. */
export async function ceoClient(api, email, password) {
  const login = await fetch(`${api}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) {
    throw new Error(`CEO_DEMO_LOGIN ${login.status}`);
  }
  const { token } = await login.json();
  const call = async (method, route, body) => {
    const isForm = body instanceof FormData;
    const res = await fetch(`${api}/api/ceo${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`CEO_DEMO_REQUEST ${method} ${route.split('/')[3] ?? route} ${res.status} ${data.code ?? ''}`);
    }
    return data;
  };
  return {
    get: (route) => call('GET', route),
    post: (route, body = {}) => call('POST', route, body),
    patch: (route, body) => call('PATCH', route, body),
  };
}

async function say(client, base, threadId, text, fileIds) {
  const result = await client.post(`${base}/threads/${threadId}/messages`, {
    text,
    ...(fileIds ? { fileIds } : {}),
  });
  return result.doc;
}

export async function buildDemoStory({ api, email, password, companyId }) {
  const client = await ceoClient(api, email, password);
  const base = `/companies/${companyId}`;
  const year = new Date().getFullYear() + 1;

  const first = await client.post(`${base}/threads`);
  const v1 = await say(client, base, first.id, `Lập giúp tôi kế hoạch năm ${year} cho 5 mảng.`);
  if (!v1) {
    throw new Error('CEO_DEMO_NO_PLAN');
  }
  await client.post(`${base}/docs/${v1.id}/lock`);
  await say(client, base, first.id, 'Bộ máy có thừa người không?');

  const second = await client.post(`${base}/threads`);
  const form = new FormData();
  form.append(
    'file',
    new Blob([await readFile(SAMPLE)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    path.basename(SAMPLE),
  );
  const file = await client.post(`${base}/files`, form);
  const v2 = await say(
    client,
    base,
    second.id,
    'Đây là báo cáo kinh doanh 2026, cập nhật kế hoạch theo số trong tệp.',
    [file.id],
  );
  if (!v2) {
    throw new Error('CEO_DEMO_NO_REVISION');
  }
  await client.post(`${base}/docs/${v2.id}/lock`);
  await client.patch(`${base}/docs/${v2.id}/blocks`, { blockKey: 'market', locked: true });
  await client.patch(`${base}/docs/${v2.id}/blocks`, { blockKey: 'swot', locked: true });

  // Seed realistic initial KPI actuals across all 5 SBSC layers so Tầng 1..5 look alive on first visit
  const findTarget = (fnKey, index = 0) =>
    v2.content.functions.find((f) => f.key === fnKey)?.targets?.[index];
  const kpiSeeds = [
    [findTarget('sales', 0), 19.4], // Tầng 1: Doanh thu năm
    [findTarget('sales', 1), 2], // Tầng 2: Khách lớn ký hợp đồng cả năm
    [findTarget('marketing', 0), 3], // Tầng 2: Khách mới có đơn đầu tiên
    [findTarget('ops', 0), 94.5], // Tầng 3: Giao hàng đúng hẹn
    [findTarget('ops', 1), 5.1], // Tầng 4: Giảm tỷ lệ giấy phế phẩm & làm lại (6.8% -> 3.2%)
    [findTarget('people', 0), 46], // Tầng 5: Giữ nguyên số người
  ];
  for (const [tg, current] of kpiSeeds) {
    if (tg?.id) {
      await client.patch(`${base}/docs/${v2.id}/targets/${tg.id}`, { current });
    }
  }

  const weekly = await client.post(`${base}/docs/${v2.id}/weekly`);
  const items = weekly.content.items ?? [];
  for (let i = 0; i < Math.min(items.length, 6); i++) {
    const status = i < 3 ? 'done' : 'accepted';
    await client.patch(`${base}/docs/${weekly.id}/items/${items[i].id}`, { status });
  }

  const third = await client.post(`${base}/threads`);
  const v3 = await say(client, base, third.id, 'Tăng doanh thu lên 23 tỷ');
  const plans = await client.get(`${base}/docs?kind=annual_plan`);
  const threads = await client.get(`${base}/threads`);
  return {
    threads: threads.items.length,
    plans: plans.items.map((doc) => `v${doc.version} ${doc.status}`),
    weeklyTasks: weekly.content.items.length,
    proposed: v3 ? `v${v3.version}` : null,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--api');
  const api = index > 0 ? process.argv[index + 1] : `http://localhost:${ceoPorts.server}`;
  try {
    const seed = await runSeed({ reset: true });
    const story = await buildDemoStory({
      api,
      email: seed.email,
      password: process.env.CEO_OS_DEMO_PASSWORD || 'CeoOs!2026',
      companyId: seed.company.id,
    });
    console.log(
      `[ceo:demo] ${story.threads} conversations, plans ${story.plans.join(', ')}, ` +
        `${story.weeklyTasks} tasks this week`,
    );
    process.exit(0);
  } catch (error) {
    const message = error instanceof Error && error.message.startsWith('CEO_') ? error.message : '';
    console.error(`[ceo:demo] failed: ${message || (error?.name ?? 'error')}`);
    process.exit(1);
  }
}
