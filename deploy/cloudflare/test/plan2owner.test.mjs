// The owner's plan2 answers round trip through the worker and D1. No model is called.
// Run against a live worker: BASE_URL=http://localhost:8799 node --test test/plan2owner.test.mjs
// Needs the built data-provider (npm run build:data-provider at the repository root).
import test from 'node:test';
import assert from 'node:assert/strict';
import { aop } from 'librechat-data-provider';

const BASE = process.env.BASE_URL || 'http://localhost:8799';
let token = '';
let aopUrl = '';
let company;

const plan2Owner = {
  switches: {
    stock: 'much',
    payment: ['later', 'prepaid'],
    limit: 'machine',
    revenue: 'contract',
    season: true,
    inputPrice: false,
  },
  target: 145,
  loan: { balance: 5, yearly: 1 },
  payouts: [{ month: 6, amount: 2 }],
  leads: { 1: 'Trần Văn Hùng', 2: 'Chị Lan' },
  cardAnswers: { 'card-waste': 2.5, 'card-collect': 'Chưa biết' },
  numbers: { directCost: 68, receivableDays: 45 },
  threshold: 4,
  fromRange: { revenue: { low: 100, high: 150 }, cash: { low: 10, high: null } },
};

const call = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};

const save = async (intakeV2) => {
  const saved = await call('POST', aopUrl, {
    company,
    batches: [],
    ...(intakeV2 ? { intakeV2 } : {}),
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
};

const stored = async () => {
  const loaded = await call('GET', aopUrl);
  assert.equal(loaded.status, 200);
  return loaded.data.intakeV2;
};

test.before(async () => {
  const session = await call('POST', '/api/ceo/demo-session', {});
  assert.equal(session.status, 200);
  token = session.data.token;
  const companies = await call('GET', '/api/ceo/companies');
  aopUrl = `/api/ceo/companies/${companies.data.items[0].id}/aop`;
  company = (await call('GET', aopUrl)).data.company;
});

test('every plan2 answer is read back as it was saved', async () => {
  assert.deepEqual(
    Object.keys(plan2Owner).sort(),
    Object.keys(aop.plan2.Plan2SavedSchema.shape).sort(),
    'a new saved field needs a value in this test',
  );
  await save({ ...aop.createInitialIntakeV2State(company), plan2Owner });
  const intake = await stored();
  for (const [field, value] of Object.entries(plan2Owner)) {
    assert.deepEqual(intake.plan2Owner[field], value, field);
  }
});

test('a save without the session keeps the answers', async () => {
  await save();
  assert.deepEqual((await stored()).plan2Owner, plan2Owner);
});

test('a save of the loaded session keeps the answers', async () => {
  await save(await stored());
  assert.deepEqual((await stored()).plan2Owner, plan2Owner);
});

// The session is stored whole, so a client has to send plan2Owner back with it. A fresh session
// (start over, switch sample) leaves it out on purpose: the old company's answers must not follow.
test('a fresh session drops the answers', async () => {
  await save(aop.createInitialIntakeV2State(company));
  assert.equal((await stored()).plan2Owner, undefined);
});
