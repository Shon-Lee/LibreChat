// Run against a live worker: BASE_URL=http://localhost:8799 node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';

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
  const digits = (data.answer.match(/\d+(?:[.,]\d+)?/g) ?? []).map((d) => d.replace(',', '.'));
  for (const d of digits) assert.ok(['0.3', '9', '2.4'].includes(d), `number ${d} is not in the context`);
});
