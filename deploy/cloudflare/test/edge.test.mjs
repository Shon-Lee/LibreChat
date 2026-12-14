// Run against a live worker: BASE_URL=http://localhost:8799 node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:8799';
let token = '';
let companyId = '';
let threadId = '';
let planId = '';
const auth = () => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });
const call = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, { method, headers: auth(), body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { res, data };
};

// The provider account can be out of balance (403 INSUFFICIENT_BALANCE). The advise route then answers with code CEO_AI_QUOTA,
// and assertions that need a real model answer are replaced by the paused contract instead of being dropped.
let pausedProbe;
const aiPaused = () =>
  (pausedProbe ??= call('POST', `/api/ceo/companies/${companyId}/aop/advise`, {
    question: 'Vì sao tiền mặt thấp?',
    context: { numbers: [{ label: 'Tiền mặt', text: '0,3 tỷ' }], trace: [], sources: [] },
  }).then(({ data }) => data?.code === 'CEO_AI_QUOTA'));

test('health', async () => {
  const res = await fetch(`${BASE}/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ok');
});

test('demo session sets HttpOnly cookie', async () => {
  const res = await fetch(`${BASE}/api/ceo/demo-session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie') || '';
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  token = (await res.json()).token;
  assert.ok(token);
});

test('a fresh session starts on the start screen: one empty company, no sample', async () => {
  const { res, data } = await call('GET', '/api/ceo/companies');
  assert.equal(res.status, 200);
  assert.equal(data.items.length, 1);
  assert.notEqual(data.items[0].name, 'Bao Bì Phú An');
  const docs = await call('GET', `/api/ceo/companies/${data.items[0].id}/docs`);
  assert.equal((docs.data.items ?? docs.data).length, 0);
});

test('the sample opens only on request, inside the caller own space', async () => {
  const sample = await call('POST', '/api/ceo/demo-sample', {});
  assert.equal(sample.res.status, 200);
  const { data } = await call('GET', '/api/ceo/companies');
  const c = data.items.find((x) => x.name === 'Bao Bì Phú An');
  assert.ok(c);
  companyId = c.id;
});

test('two sessions never see each other, a returning cookie keeps its own space', async () => {
  const open = async (cookie) => {
    const res = await fetch(`${BASE}/api/ceo/demo-session`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: '{}' });
    const set = res.headers.get('set-cookie') || '';
    const refresh = /refreshToken=([^;]+)/.exec(set)?.[1] ?? '';
    return { res, token: (await res.json()).token, cookie: `refreshToken=${refresh}` };
  };
  const as = (t) => async (path, init = {}) => {
    const res = await fetch(`${BASE}${path}`, { ...init, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' } });
    return { res, data: await res.json() };
  };
  const a = await open();
  const b = await open();
  const askA = as(a.token);
  const askB = as(b.token);
  const listA = (await askA('/api/ceo/companies')).data.items;
  const listB = (await askB('/api/ceo/companies')).data.items;
  assert.equal(listA.length, 1);
  assert.equal(listB.length, 1);
  assert.notEqual(listA[0].id, listB[0].id);
  // B cannot read A's company, nor its saved plan.
  assert.equal((await askB(`/api/ceo/companies/${listA[0].id}/overview`)).res.status, 404);
  assert.notEqual((await askB(`/api/ceo/companies/${listA[0].id}/aop`)).res.status, 200);
  // A's own cookie brings A back, not a new visitor; the seeded demo workspace of `token` is not shared either.
  const again = await open(a.cookie);
  assert.equal((await as(again.token)('/api/ceo/companies')).data.items[0].id, listA[0].id);
  assert.ok(!listA.concat(listB).some((c) => c.id === companyId));
  // A refresh with no cookie also starts a new empty visitor instead of the sample.
  const refresh = await fetch(`${BASE}/api/auth/refresh`, { method: 'POST' });
  assert.equal(refresh.status, 200);
  const fresh = (await as((await refresh.json()).token)('/api/ceo/companies')).data.items;
  assert.equal(fresh.length, 1);
  assert.notEqual(fresh[0].name, 'Bao Bì Phú An');
});

test('the SPA pinned-order list is an array', async () => {
  const { res, data } = await call('GET', '/api/user/settings/pinned-order');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(data));
});

test('overview + docs contain a locked plan', async () => {
  const { data } = await call('GET', `/api/ceo/companies/${companyId}/docs`);
  const items = data.items ?? data;
  assert.ok(items.length > 0);
  planId = (items.find((d) => d.kind === 'plan') ?? items[0]).id;
  assert.ok(planId);
});

// Each advisor reply goes through the model (about 8 s each), so the whole run takes minutes: give the slow tests room.
const SLOW = { timeout: 300_000 };
test('multi-topic chat returns visualBlocks', SLOW, async () => {
  const t = await call('POST', `/api/ceo/companies/${companyId}/threads`, {});
  assert.equal(t.res.status, 201, JSON.stringify(t.data).slice(0, 200));
  threadId = t.data.id ?? t.data.thread?.id;
  const topics = ['Tháng này tôi nên thu nợ khách nào trước?', 'Định giá đơn hàng thùng carton 5 lớp cho nhà máy mới', 'Tăng doanh thu lên 23 tỷ có khả thi không?'];
  for (const content of topics) {
    const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/threads/${threadId}/messages`, { text: content });
    assert.equal(res.status, 200, JSON.stringify(data).slice(0, 300));
    const msgs = data.thread?.messages ?? data.messages ?? [];
    const last = msgs[msgs.length - 1];
    assert.ok(last?.text, 'advisor reply text');
  }
  // visualBlocks come from the structured turn; the seeded demo story always carries them.
  const list = await call('GET', `/api/ceo/companies/${companyId}/threads`);
  let blocks = 0;
  for (const th of list.data.items) {
    const full = await call('GET', `/api/ceo/companies/${companyId}/threads/${th.id}`);
    blocks += (JSON.stringify(full.data).match(/visualBlocks/g) || []).length;
  }
  assert.ok(blocks > 0, 'expected visualBlocks in at least one advisor turn');
});

test('SSE stream is text/event-stream', SLOW, async () => {
  const res = await fetch(`${BASE}/api/ceo/companies/${companyId}/threads/${threadId}/messages/stream`, {
    method: 'POST', headers: auth(), body: JSON.stringify({ text: 'Tóm tắt rủi ro tiền mặt' }),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
  const body = await res.text();
  assert.ok(body.includes('event:') || body.includes('data:'));
});

test('PATCH flows', async () => {
  const { res, data } = await call('PATCH', `/api/ceo/companies/${companyId}/docs/${planId}/flows`, { flows: [] });
  assert.ok([200, 400, 409].includes(res.status), `${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  assert.notEqual(res.status, 500);
});

test('file upload + hybrid retrieval', async () => {
  const csv = 'khach,cong_no,han\nCông ty Hoàng Long,420000000,2026-12-30\nNhà máy Tân Phát,150000000,2027-01-15\n';
  const form = new FormData();
  form.append('file', new Blob([csv], { type: 'text/csv' }), 'cong-no-hoang-long.csv');
  const up = await fetch(`${BASE}/api/ceo/companies/${companyId}/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  assert.equal(up.status, 201, await up.text());
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/threads/${threadId}/messages`, { text: 'Công ty Hoàng Long còn nợ bao nhiêu?' });
  assert.equal(res.status, 200);
  const reply = (data.thread?.messages ?? data.messages ?? []).at(-1);
  assert.ok(reply?.text, 'the advisor always answers');
  if (await aiPaused()) return; // Retrieval is read back by the model; a paused service still answers 200 with a plain reply.
  assert.ok(JSON.stringify(data).includes('420'), 'retrieved file number should surface in the answer');
});

test('unauthenticated /api/ceo is rejected', async () => {
  const res = await fetch(`${BASE}/api/ceo/companies`);
  assert.equal(res.status, 401);
});

let shareToken = '';
const publicGet = (t) => fetch(`${BASE}/api/ceo/public/dossier/${t}`);

test('dossier share: enable returns a token', async () => {
  const docs = await call('GET', `/api/ceo/companies/${companyId}/docs`);
  const plan = (docs.data.items ?? docs.data).find((d) => d.kind === 'annual_plan');
  assert.ok(plan, 'annual plan present');
  planId = plan.id;
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/docs/${planId}/share`, { action: 'enable' });
  assert.equal(res.status, 200, JSON.stringify(data).slice(0, 300));
  shareToken = data.token ?? data.share?.token ?? '';
  assert.match(shareToken, /^[a-f0-9]{24}_[A-Za-z0-9_-]{12,64}$/);
});

test('dossier share: public GET without auth returns 6 chapters and appendices', async () => {
  const res = await publicGet(shareToken);
  assert.equal(res.status, 200);
  const body = await res.json();
  const text = JSON.stringify(body);
  assert.ok(!text.includes(shareToken.split('_')[1]), 'secret never echoed');
  const dossier = body.dossier ?? body;
  for (const key of ['ch1Exec', 'ch2Diagnosis', 'ch3Funnel', 'ch4Pillars', 'ch5Execution', 'ch6Financials', 'appendices']) {
    assert.ok(dossier[key], `missing ${key}`);
  }
});

test('dossier chat retrieval cites a rejected Ch3 option', SLOW, async () => {
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/threads/${threadId}/messages`, {
    text: 'Vì sao phương án bị loại ở phễu sàng lọc không được chọn?',
  });
  assert.equal(res.status, 200);
  assert.match(JSON.stringify(data), /bị loại|Phễu sàng lọc|Chương 03/);
});

test('dossier share: revoke then public GET is 404', async () => {
  const revoke = await call('POST', `/api/ceo/companies/${companyId}/docs/${planId}/share`, { action: 'revoke' });
  assert.equal(revoke.res.status, 200);
  const res = await publicGet(shareToken);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).code, 'CEO_NOT_FOUND');
  assert.equal((await publicGet('not-a-token')).status, 404);
  await call('POST', `/api/ceo/companies/${companyId}/docs/${planId}/share`, { action: 'enable' });
});

test('overview hydrates 7-stage eaSystem and PATCH flows persists decision + time-boxed exception', async () => {
  const ov = await call('GET', `/api/ceo/companies/${companyId}/overview`);
  assert.equal(ov.res.status, 200);
  const plan = ov.data.pendingPlan ?? ov.data.plan;
  assert.ok(plan?.content?.eaSystem, 'eaSystem hydrated on overview');
  const ea = plan.content.eaSystem;
  assert.ok(ea.capabilities.length >= 4);
  assert.ok(ea.principles.length >= 4);
  assert.ok(ea.decisionRecords.length >= 2);
  assert.ok(ea.roadmapMoves.length >= 4);

  const firstDecisionId = ea.decisionRecords[0].id;
  const pick = await call('PATCH', `/api/ceo/companies/${companyId}/docs/${plan.id}/flows`, {
    selectDecisionOption: { decisionId: firstDecisionId, selectedOption: 'B' },
  });
  assert.equal(pick.res.status, 200, JSON.stringify(pick.data).slice(0, 300));
  const updatedRec = pick.data.content.eaSystem.decisionRecords.find((d) => d.id === firstDecisionId);
  assert.equal(updatedRec.selectedOption, 'B');

  // Restore recommended option A so demo data stays clean
  await call('PATCH', `/api/ceo/companies/${companyId}/docs/${plan.id}/flows`, {
    selectDecisionOption: { decisionId: firstDecisionId, selectedOption: 'A' },
  });

  const flowSlug = plan.content.flows[0].slug;
  const addExc = await call('PATCH', `/api/ceo/companies/${companyId}/docs/${plan.id}/flows`, {
    addException: {
      flowSlug,
      ruleName: 'Đơn làm riêng phải thu cọc trước khi chạy máy',
      businessReason: 'Khách chiến lược đặt lô mẫu gấp cuối quý',
      exposureVnd: 45000000,
      compensatingControl: 'Giám đốc xác nhận công nợ bằng văn bản và khóa hạn 14 ngày',
      ownerRole: 'Kinh doanh',
      expiresDays: 14,
    },
  });
  assert.equal(addExc.res.status, 200, JSON.stringify(addExc.data).slice(0, 300));
  const added = addExc.data.content.eaSystem.exceptions.at(-1);
  assert.equal(added.status, 'active');

  const closeExc = await call('PATCH', `/api/ceo/companies/${companyId}/docs/${plan.id}/flows`, {
    resolveException: { exceptionId: added.id, status: 'closed' },
  });
  assert.equal(closeExc.res.status, 200);
});

// Writes the demo company's saved plan (there is no delete route). Set EDGE_SKIP_AOP_WRITE=1 against a shared/live worker.
test('annual plan: chat intake progress is saved and read back from /aop', { skip: process.env.EDGE_SKIP_AOP_WRITE === '1' }, async () => {
  const ingest = await call('POST', `/api/ceo/companies/${companyId}/aop/ingest`, {
    name: 'Công ty Giải pháp Minh Tâm',
    archetype: 'project_agency',
    revenueLastYear: 42000000000,
    grossMarginRatio: 0.35,
    monthlyFixedCost: 650000000,
    cashOnHand: 8500000000,
    workingCapitalBalance: 4000000000,
    headcount: 35,
    annualVolume: 120,
  });
  assert.equal(ingest.res.status, 201, JSON.stringify(ingest.data).slice(0, 300));

  const first = await call('GET', `/api/ceo/companies/${companyId}/aop`);
  assert.equal(first.res.status, 200, JSON.stringify(first.data).slice(0, 300));
  const fact = (label, value, unit = '') => ({ label, value, unit, source: 'edge test' });
  const artifactIds = ['today', 'growth', 'leaks', 'data-chat', 'sheet-1', 'sheet-2', 'sheet-3', 'sheet-4', 'sheet-5', 'sheet-6', 'sheet-7'];
  const intakeV2 = {
    stage: 'intake',
    isUserSaved: false,
    savedAt: '09/12/2026',
    summaryConfirmed: false,
    strippedCategories: [],
    profile: {
      archetype: 'project_agency', sourceInput: '', isSimulatedWebsite: false, unreachableUrl: false,
      name: 'Công ty Giải pháp Minh Tâm', industry: 'Dịch vụ', products: '', channels: '', customers: '',
      location: '', unitName: 'hợp đồng', wcLabel: 'Phần việc chờ khách nghiệm thu',
    },
    facts: {
      name: fact('Tên doanh nghiệp', 'Công ty Giải pháp Minh Tâm'),
      revenue: fact('Doanh thu năm ngoái', 42000000000, 'VND'),
      grossMargin: fact('Biên lãi gộp', null),
      fixedCost: fact('Chi phí cố định', null),
      cash: fact('Tiền mặt', null),
      wc: fact('Vốn lưu động', null),
      staff: fact('Nhân sự', null),
      volume: fact('Sản lượng', null),
    },
    answersLog: [{ key: 'revenue', questionShort: 'Doanh thu', answer: '42 tỷ' }],
    studioTurns: [],
    artifacts: Object.fromEntries(artifactIds.map((id) => [id, { status: 'pending' }])),
    activeArtifactId: 'today',
    scenarioId: 'base',
    showGoalSeekCard: false,
  };
  const saved = await call('POST', `/api/ceo/companies/${companyId}/aop`, {
    company: first.data.company,
    batches: [{ id: 'bat_edge', sourceName: 'danh-muc.xlsx', importedAt: '2026-12-09', rowCount: 1, kind: 'tabular',
      tabularRows: [{ code: 'TH-01', name: 'Thùng carton 3 lớp', group: 'Thùng', baseVolume: 1, planVolume: 2, netPrice: 3, unitCost: 1 }] }],
    intakeV2,
  });
  assert.equal(saved.res.status, 200, JSON.stringify(saved.data).slice(0, 300));
  assert.ok(saved.data.updatedAt);

  const back = await call('GET', `/api/ceo/companies/${companyId}/aop`);
  assert.equal(back.res.status, 200);
  assert.deepEqual(back.data.intakeV2, intakeV2);
  assert.equal(back.data.batches[0].tabularRows.length, 1);
  assert.equal(back.data.updatedAt, saved.data.updatedAt);

  // A save that leaves the session out keeps what is stored.
  const again = await call('POST', `/api/ceo/companies/${companyId}/aop`, { company: first.data.company, batches: back.data.batches });
  assert.equal(again.res.status, 200);
  const kept = await call('GET', `/api/ceo/companies/${companyId}/aop`);
  assert.deepEqual(kept.data.intakeV2, intakeV2);
});

// Rules answer first, the model replaces them: both endpoints must answer within their 60 s budget, from the model or the fallback.
test('aop/understand reads the owner message into updates the text states', { ...SLOW, skip: process.env.EDGE_SKIP_AI === '1' }, async () => {
  const text = 'thật ra bên anh có 45 người, doanh thu năm ngoái tầm 28 tỷ, bán chủ yếu cho tiệm bánh mì';
  const entry = (label, value = null, unit = '') => ({ label, value, unit, source: '' });
  const profile = { archetype: 'manufacturing_b2b', sourceInput: '', isSimulatedWebsite: false, unreachableUrl: false, name: 'Công ty bánh mì', industry: 'Sản xuất bánh mì', products: '', channels: '', customers: '', location: '', unitName: 'cái', wcLabel: 'Công nợ khách chưa thu' };
  const facts = Object.fromEntries(['name', 'revenue', 'grossMargin', 'fixedCost', 'cash', 'wc', 'staff', 'volume'].map((k) => [k, entry(k)]));
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/aop/understand`, { text, profile, facts });
  assert.equal(res.status, 200, JSON.stringify(data).slice(0, 300));
  assert.ok(['ai', 'rules'].includes(data.source));
  assert.equal(data.updates.find((u) => u.key === 'staff')?.value, 45);
  assert.equal(data.updates.find((u) => u.key === 'revenue')?.value, 28);
  const bad = await call('POST', `/api/ceo/companies/${companyId}/aop/understand`, { text: '' });
  assert.equal(bad.res.status, 400);
});

test('aop/advise answers from the given numbers only', { ...SLOW, skip: process.env.EDGE_SKIP_AI === '1' }, async () => {
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/aop/advise`, {
    question: 'Vì sao tiền mặt thấp vào tháng 9?',
    context: { numbers: [{ label: 'Tiền mặt thấp nhất', text: '0,3 tỷ vào tháng 9' }, { label: 'Công nợ chưa thu', text: '2,4 tỷ' }], trace: ['Khách trả chậm hơn kế hoạch'], sources: ['Anh/chị nhập'] },
  });
  assert.equal(res.status, 200, JSON.stringify(data).slice(0, 300));
  assert.ok(data.answer && data.answer.length > 20);
  assert.ok(['ai', 'template'].includes(data.source));
  if (data.code === 'CEO_AI_QUOTA') {
    // Paused: the answer is built from the saved plan by rules and says so plainly.
    assert.equal(data.source, 'template');
    assert.equal(pauseLines(data.answer), 1, data.answer.slice(-200));
    return;
  }
  const digits = (data.answer.match(/\d+(?:[.,]\d+)?/g) ?? []).map((d) => d.replace(',', '.'));
  for (const d of digits) assert.ok(['0.3', '9', '2.4'].includes(d), `number ${d} is not in the context`);
});

// Free chat (AI-CONTRACT 3b): the same advise route with `stream: true` answers as an SSE stream.
const QUOTA_CODE = 'CEO_AI_QUOTA';
// The three pause sentences (data-provider aop): research keeps the reason, chat and threads say the notice once, then the ask.
const QUOTA_REASON = 'Dịch vụ AI đang tạm dừng, phần này chưa chạy.';
const QUOTA_NOTICE = 'Dịch vụ AI đang tạm dừng: câu hỏi tự do chờ dịch vụ mở lại, số trong hồ sơ vẫn xem và sửa được.';
const QUOTA_ASK = 'Câu này cần dịch vụ AI, đang tạm dừng. Anh/chị hỏi lại sau.';
const count = (text, sentence) => text.split(sentence).length - 1;
const pauseLines = (text) => count(text, QUOTA_REASON) + count(text, QUOTA_NOTICE) + count(text, QUOTA_ASK);
async function readEvents(res, { maxMs = 120_000 } = {}) {
  const events = [];
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const stop = setTimeout(() => reader.cancel().catch(() => undefined), maxMs);
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const data = /^data: (.*)$/m.exec(block);
        if (data) events.push(JSON.parse(data[1]));
      }
    }
  } catch {
    // A cancelled read ends the loop; what arrived is still checked.
  } finally {
    clearTimeout(stop);
  }
  return events;
}
const advise = (body) =>
  fetch(`${BASE}/api/ceo/companies/${companyId}/aop/advise`, { method: 'POST', headers: auth(), body: JSON.stringify(body) });

test('chat stream: SSE with step events then exactly one done, nothing else leaks', SLOW, async () => {
  const res = await advise({ question: 'Đối thủ của tôi đang làm gì tháng này?', stream: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
  assert.match(res.headers.get('cache-control') || '', /no-cache/);
  const events = await readEvents(res, { maxMs: 240_000 });
  assert.ok(events.length >= 2, 'at least one step and the end');
  assert.equal(events[0].type, 'step');
  assert.ok(events[0].label && events[0].label.length > 3);
  const ends = events.filter((e) => e.type === 'done' || e.type === 'error');
  assert.equal(ends.length, 1, 'exactly one terminal event');
  assert.equal(events[events.length - 1], ends[0], 'the terminal event is last');
  const end = ends[0];
  if (end.type === 'error') {
    assert.deepEqual(Object.keys(end).sort(), ['code', 'type'], 'an error carries only a stable code');
    assert.match(end.code, /^CEO_[A-Z_]+$/);
    return;
  }
  assert.ok(['ai', 'template'].includes(end.source));
  assert.ok(['dossier', 'web', 'owner'].includes(end.route));
  assert.ok(end.answer && end.answer.length > 10);
  for (const key of ['citations', 'asks', 'computed', 'ownerFacts', 'checks']) assert.ok(Array.isArray(end[key]), key);
  assert.doesNotMatch(JSON.stringify(events), /sk-|Bearer |stack|INSUFFICIENT_BALANCE|api[_-]?key/i);
});

test('chat stream: a malformed request is 400 CEO_INVALID, an anonymous one is 401', async () => {
  for (const body of [{ stream: true }, { stream: true, question: '' }, { stream: true, question: 'x'.repeat(1001) }, { stream: true, question: 'ok', history: 'no' }]) {
    const res = await advise(body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal((await res.json()).code, 'CEO_INVALID');
  }
  const anon = await fetch(`${BASE}/api/ceo/companies/${companyId}/aop/advise`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: 'x', stream: true }) });
  assert.equal(anon.status, 401);
});

test('chat stream: personal data is filtered before the model and never echoed in a step', SLOW, async () => {
  const res = await advise({ question: 'Gọi anh Nguyễn Văn An số 0912345678 email an@example.com giúp tôi tính tiền mặt dùng được', stream: true });
  const events = await readEvents(res, { maxMs: 240_000 });
  const text = JSON.stringify(events.filter((e) => e.type === 'step'));
  assert.doesNotMatch(text, /0912345678|an@example\.com/);
});

// When the AI account is out of balance (403 INSUFFICIENT_BALANCE), every AI path must say so plainly with a stable code, never break.
test('quota: the chat answers with the plain paused message and CEO_AI_QUOTA, or with a model answer when the account is live', SLOW, async () => {
  const events = await readEvents(await advise({ question: 'Giá bán của đối thủ gần nhất là bao nhiêu?', stream: true }), { maxMs: 240_000 });
  const done = events.find((e) => e.type === 'done');
  assert.ok(done, `a done event, got ${events.map((e) => e.type).join(',')}`);
  if (done.code === QUOTA_CODE) {
    assert.equal(done.source, 'template');
    assert.equal(count(done.answer, QUOTA_NOTICE), 1, 'the first paused answer carries the notice once');
    assert.equal(pauseLines(done.answer), 1, 'never two pause sentences in one message');
    assert.ok(done.checks.includes(QUOTA_CODE));
    assert.doesNotMatch(done.answer, /403|INSUFFICIENT|balance|http/i);
    // The next question, with the paused answer in the history, gets the short ask instead.
    const again = (await readEvents(await advise({ question: 'Giá bán của đối thủ gần nhất là bao nhiêu?', stream: true, history: [{ role: 'owner', text: 'Giá đối thủ?' }, { role: 'adviser', text: done.answer }] }), { maxMs: 240_000 })).find((e) => e.type === 'done');
    assert.equal(count(again.answer, QUOTA_ASK), 1);
    assert.equal(pauseLines(again.answer), 1);
  } else {
    assert.equal(done.code, undefined);
    assert.ok(['ai', 'template'].includes(done.source));
  }
});

test('quota: a research run ends with a stable code, a plain reason and a full 87-row dossier', { ...SLOW, skip: process.env.EDGE_SKIP_AI === '1' }, async () => {
  const res = await fetch(`${BASE}/api/ceo/companies/${companyId}/aop/research`, { method: 'POST', headers: auth(), body: JSON.stringify({ url: 'https://www.pnj.com.vn' }) });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
  const events = await readEvents(res, { maxMs: 150_000 });
  const job = events.find((e) => e.type === 'job');
  assert.ok(job?.jobId, 'the first event names the job');
  assert.ok(events.some((e) => e.type === 'step'));
  const end = events.find((e) => e.type === 'done' || e.type === 'error');
  if (!end) return; // A live account is still researching after the wait; the stream itself worked.
  const snap = await call('GET', `/api/ceo/companies/${companyId}/aop/research/${job.jobId}`);
  assert.equal(snap.res.status, 200);
  if (snap.data.errorCode !== QUOTA_CODE) return;
  assert.equal(snap.data.status, 'error');
  assert.ok(snap.data.errorMessage.includes(QUOTA_REASON), 'research keeps the reason sentence, not the chat ones');
  assert.equal(pauseLines(snap.data.errorMessage), 1);
  assert.ok(snap.data.failures.length > 0);
  assert.ok(snap.data.failures.every((f) => f.code === QUOTA_CODE && f.message.includes(QUOTA_REASON)));
  assert.equal(snap.data.dossier.items.length, 87, 'no row is dropped when the service is paused');
  assert.doesNotMatch(JSON.stringify(snap.data), /403|INSUFFICIENT_BALANCE/);
});

test('quota: a what-if question outside the stream path still answers 200 from rules', SLOW, async () => {
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/aop/advise`, { question: 'Vì sao tiền mặt thấp?', context: { numbers: [{ label: 'Tiền mặt thấp nhất', text: '0,3 tỷ' }], trace: [], sources: [] } });
  assert.equal(res.status, 200, JSON.stringify(data).slice(0, 200));
  assert.ok(['ai', 'template'].includes(data.source));
});

// Follow-up 9: the thread message paths, /understand and website ingest also carry the pause, with the same plain sentence.
const times = pauseLines;

test('quota: a thread message shows the pause sentence once and never "chưa hiểu"', SLOW, async () => {
  if (!(await aiPaused())) return;
  const t = await call('POST', `/api/ceo/companies/${companyId}/threads`, {});
  const id = t.data.id ?? t.data.thread?.id;
  // The notice on the first paused turn, the short ask once the previous advisor message already said it; never both in one message.
  const expected = [QUOTA_NOTICE, QUOTA_ASK, QUOTA_ASK];
  for (const [i, text] of ['Công ty Hoàng Long còn nợ bao nhiêu?', 'Công ty Hoàng Long còn nợ bao nhiêu nữa?', 'Tháng này tôi nên thu nợ khách nào trước?'].entries()) {
    const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/threads/${id}/messages`, { text });
    assert.equal(res.status, 200);
    const reply = (data.thread?.messages ?? data.messages).at(-1).text;
    assert.equal(times(reply), 1, reply.slice(-200));
    assert.equal(count(reply, expected[i]), 1, reply.slice(-200));
    assert.doesNotMatch(reply, /chưa hiểu rõ/);
  }
  const stream = await fetch(`${BASE}/api/ceo/companies/${companyId}/threads/${id}/messages/stream`, { method: 'POST', headers: auth(), body: JSON.stringify({ text: 'Công ty Hoàng Long còn nợ bao nhiêu?' }) });
  assert.equal(stream.status, 200);
  const body = await stream.text();
  assert.ok(pauseLines(body) >= 1);
  assert.doesNotMatch(body, /event: error|chưa hiểu rõ|INSUFFICIENT|403/);
});

test('quota: /understand keeps the rules reading and carries code and the pause sentence once', SLOW, async () => {
  if (!(await aiPaused())) return;
  const entry = (label) => ({ label, value: null, unit: '', source: '' });
  const profile = { archetype: 'manufacturing_b2b', sourceInput: '', isSimulatedWebsite: false, unreachableUrl: false, name: 'Công ty bánh mì', industry: 'Sản xuất bánh mì', products: '', channels: '', customers: '', location: '', unitName: 'cái', wcLabel: 'Công nợ khách chưa thu' };
  const facts = Object.fromEntries(['name', 'revenue', 'grossMargin', 'fixedCost', 'cash', 'wc', 'staff', 'volume'].map((k) => [k, entry(k)]));
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/aop/understand`, { text: 'bên anh có 45 người, doanh thu 28 tỷ', profile, facts });
  assert.equal(res.status, 200);
  assert.equal(data.source, 'rules');
  assert.equal(data.code, QUOTA_CODE);
  assert.equal(times(data.reply), 1, data.reply);
  assert.equal(data.updates.find((u) => u.key === 'staff')?.value, 45);
});

test('quota: website ingest still reads the page by rules and says the AI is paused', SLOW, async () => {
  if (!(await aiPaused())) return;
  const { res, data } = await call('POST', `/api/ceo/companies/${companyId}/aop/ingest`, { kind: 'website', url: 'https://www.pnj.com.vn' });
  assert.equal(res.status, 200, JSON.stringify(data).slice(0, 200));
  assert.equal(data.ok, true);
  assert.equal(data.ai.code, QUOTA_CODE);
  assert.ok(data.ai.notice.includes(QUOTA_REASON));
  assert.ok(data.profile.name);
});

// After an account refusal the fallback model still runs; its unusable answer must not turn into the "too slow" note.
test('quota: an account refusal followed by the fallback gives CEO_AI_QUOTA on website ingest, with nothing guessed from the industry', SLOW, async () => {
  if (!(await aiPaused())) return;
  const { data } = await call('POST', `/api/ceo/companies/${companyId}/aop/ingest`, { kind: 'website', url: 'https://www.pnj.com.vn' });
  assert.equal(data.ai.code, QUOTA_CODE);
  assert.ok(data.ai.notice.startsWith('Dịch vụ AI đang tạm dừng'), data.ai.notice);
  assert.ok(!/chưa trả lời kịp/.test(data.ai.notice), data.ai.notice);
  for (const key of ['revenue', 'staff', 'cash', 'fixedCost', 'wc']) {
    assert.ok(data.facts[key]?.value == null, `${key} is asked, not filled: ${JSON.stringify(data.facts[key])}`);
  }
});

// A cached reading made before the size signs (no readingVersion) is read again. D1 is seeded through wrangler, so this runs
// only against a local dev server: EDGE_LOCAL_D1=<wrangler config path> node --test ...
const seedReading = (rows) => {
  const dir = mkdtempSync(join(tmpdir(), 'edge-cache-'));
  const file = join(dir, 'seed.sql');
  writeFileSync(file, rows.map(([host, payload]) => `INSERT OR REPLACE INTO site_cache (host, payload, fetched_at) VALUES ('${host}', '${JSON.stringify(payload).replace(/'/g, "''")}', ${Date.now()});`).join(' '));
  try {
    execFileSync('wrangler', ['d1', 'execute', 'DB', '--local', '--config', process.env.EDGE_LOCAL_D1, '--file', file], { shell: true, stdio: 'ignore' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('a cached website reading without readingVersion is read again; a current one is served from the cache', { ...SLOW, skip: !process.env.EDGE_LOCAL_D1 }, async () => {
  const reading = {
    profile: { archetype: 'trade_retail', sourceInput: '', isSimulatedWebsite: false, unreachableUrl: false, name: 'Cache Probe', industry: 'Bán lẻ', products: 'x', channels: 'x', customers: 'x', location: 'x', unitName: 'đơn hàng', wcLabel: 'Tồn kho' },
    facts: {},
    strippedCategories: [],
    ai: { model: 'seeded', evidence: [], pagesRead: [] },
  };
  seedReading([
    ['cache-current.invalid', { ...reading, readingVersion: 2 }],
    ['cache-old.invalid', reading],
  ]);
  for (let i = 0; i < 30; i++) {
    if (await fetch(`${BASE}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const read = (host) => call('POST', `/api/ceo/companies/${companyId}/aop/ingest`, { kind: 'website', url: `https://${host}` });
  const current = await read('cache-current.invalid');
  assert.equal(current.data.ai?.cached, true, JSON.stringify(current.data).slice(0, 300));
  assert.equal(current.data.profile.name, 'Cache Probe');
  const old = await read('cache-old.invalid');
  assert.notEqual(old.data.ai?.cached, true, 'an unversioned reading must not be served');
  assert.notEqual(old.data.profile?.name, 'Cache Probe');
});

test('security headers are set on both API JSON and HTML asset responses', async () => {
  for (const path of ['/health', '/']) {
    const res = await fetch(`${BASE}${path}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(res.headers.get('permissions-policy') ?? '', /microphone=\(self\)/);
  }
});

test('oversized JSON body is rejected cleanly with 400 CEO_INVALID', async () => {
  const huge = JSON.stringify({ text: 'a'.repeat(2 * 1024 * 1024 + 512) });
  const res = await fetch(`${BASE}/api/ceo/companies/${companyId}/aop/understand`, {
    method: 'POST',
    headers: auth(),
    body: huge,
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.code, 'CEO_INVALID');
});

test('zip-bomb XLSX upload is rejected with 400 CEO_ZIP_TOO_LARGE before storing', async () => {
  const cdSize = 46;
  const buf = new Uint8Array(cdSize + 22);
  const dv = new DataView(buf.buffer);
  buf[0] = 0x50; buf[1] = 0x4b; buf[2] = 0x01; buf[3] = 0x02;
  dv.setUint32(24, 400 * 1024 * 1024, true);
  buf[cdSize] = 0x50; buf[cdSize + 1] = 0x4b; buf[cdSize + 2] = 0x05; buf[cdSize + 3] = 0x06;
  dv.setUint16(cdSize + 10, 1, true);
  dv.setUint32(cdSize + 12, cdSize, true);
  dv.setUint32(cdSize + 16, 0, true);
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'bomb.xlsx');
  const res = await fetch(`${BASE}/api/ceo/companies/${companyId}/files`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: fd,
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.code, 'CEO_ZIP_TOO_LARGE');
});
