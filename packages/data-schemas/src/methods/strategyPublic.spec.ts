import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { strategyOwnerText } from 'librechat-data-provider';
import { runAsSystem, tenantStorage } from '~/config/tenantContext';
import { createStrategyMethods } from './strategy';
import { createModels } from '~/models';

const ownerId = 'a'.repeat(24);
const questionId = 'b'.repeat(24);
const now = new Date('2026-10-27T03:00:00Z');
const expiresAt = new Date('2027-01-01T00:00:00Z');
const hash = createHash('sha256').update('test-bearer-credential').digest('hex');
let mongo: MongoMemoryServer;
let db: ReturnType<typeof createStrategyMethods>;
let companyId: string;
let headId: string;
let roundId: string;
const scope = () => ({ ownerId, companyId });
const input = () => ({ roundId, answers: [{ questionId, text: 'All well' }] });
const rotate = () =>
  db.setStrategyHeadToken(scope(), headId, { hash, createdAt: now, expiresAt }, now);
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const models = createModels(mongoose);
  await Promise.all(
    Object.entries(models)
      .filter(([name]) => name.startsWith('Strategy'))
      .map(([, model]) => model.init()),
  );
  db = createStrategyMethods(mongoose);
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all(
    Object.entries(mongoose.models)
      .filter(([name]) => name.startsWith('Strategy'))
      .map(([, model]) => model.deleteMany({})),
  );
  companyId = new mongoose.Types.ObjectId().toString();
  await mongoose.models.StrategyCompany.create({
    _id: companyId,
    companyId,
    ownerId,
    name: 'Company',
  });
  const head = await mongoose.models.StrategyHead.create({
    ...scope(),
    name: 'Lan',
    role: 'Sales',
    active: true,
    email: 'private@example.com',
  });
  headId = String(head._id);
  const round = await mongoose.models.StrategyRound.create({
    ...scope(),
    weekOf: '2026-10-26',
    status: 'open',
    closesAt: new Date('2026-11-01T16:59:59Z'),
    questions: [{ headId, items: [{ id: questionId, text: { text: 'Progress?', numbers: [] } }] }],
  });
  roundId = String(round._id);
  await rotate();
});
it('stores only a hash, rotates, revokes, and isolates owner/company scope', async () => {
  expect(await db.getStrategyPublicCheckin(hash, now)).toEqual({
    headName: 'Lan',
    companyName: 'Company',
    roundId,
    weekOf: '2026-10-26',
    questions: [{ id: questionId, text: 'Progress?' }],
  });
  const normal = await mongoose.models.StrategyHead.findById(headId).lean();
  expect(normal).not.toHaveProperty('tokenHash');
  expect(
    await db.setStrategyHeadToken({ ...scope(), ownerId: 'f'.repeat(24) }, headId, null, now),
  ).toBe(false);
  expect(
    await db.setStrategyHeadToken({ ...scope(), companyId: 'f'.repeat(24) }, headId, null, now),
  ).toBe(false);
  await db.setStrategyHeadToken(
    scope(),
    headId,
    { hash: 'd'.repeat(64), createdAt: now, expiresAt },
    now,
  );
  expect(await db.getStrategyPublicCheckin(hash, now)).toBeNull();
  expect(await db.getStrategyPublicCheckin('d'.repeat(64), now)).not.toBeNull();
  await db.setStrategyHeadToken(scope(), headId, null, now);
  expect(await db.getStrategyPublicCheckin('d'.repeat(64), now)).toBeNull();
});
it.each([
  'invalid',
  'missing',
  'expired',
  'revoked',
  'inactive',
  'noCompany',
  'noRound',
  'closed',
  'pastClose',
  'unassigned',
])('returns unavailable on GET and POST: %s', async (branch) => {
  let lookup = hash;
  if (branch === 'invalid') lookup = 'invalid';
  if (branch === 'missing') lookup = 'f'.repeat(64);
  if (branch === 'expired')
    await mongoose.models.StrategyHead.updateOne({ _id: headId }, { tokenExpiresAt: now });
  if (branch === 'revoked')
    await mongoose.models.StrategyHead.updateOne({ _id: headId }, { revokedAt: now });
  if (branch === 'inactive')
    await mongoose.models.StrategyHead.updateOne({ _id: headId }, { active: false });
  if (branch === 'noCompany') await mongoose.models.StrategyCompany.deleteMany({});
  if (branch === 'noRound') await mongoose.models.StrategyRound.deleteMany({});
  if (branch === 'closed')
    await mongoose.models.StrategyRound.updateOne({ _id: roundId }, { status: 'closed' });
  if (branch === 'pastClose')
    await mongoose.models.StrategyRound.updateOne({ _id: roundId }, { closesAt: now });
  if (branch === 'unassigned')
    await mongoose.models.StrategyRound.updateOne({ _id: roundId }, { questions: [] });
  expect(await db.getStrategyPublicCheckin(lookup, now)).toBeNull();
  expect(await db.submitStrategyPublicCheckin(lookup, input(), now)).toEqual({
    ok: false,
    error: { code: 'LINK_UNAVAILABLE' },
  });
});
it('rejects wrong round, stale tabs, duplicate, unassigned and too many answers', async () => {
  const bad = [
    { ...input(), roundId: 'f'.repeat(24) },
    { ...input(), answers: [...input().answers, ...input().answers] },
    { ...input(), answers: [{ questionId: 'f'.repeat(24), text: 'foreign' }] },
    { ...input(), answers: Array(5).fill(input().answers[0]) },
  ];
  for (const value of bad)
    expect(await db.submitStrategyPublicCheckin(hash, value, now)).toEqual({
      ok: false,
      error: { code: 'LINK_UNAVAILABLE' },
    });
  await mongoose.models.StrategyRound.updateOne({ _id: roundId }, { status: 'closed' });
  await mongoose.models.StrategyRound.create({
    ...scope(),
    weekOf: '2026-11-02',
    status: 'open',
    // A stored round always closes within its two-week window (the round schema enforces it).
    closesAt: new Date('2026-11-08T16:59:59Z'),
    questions: [{ headId, items: [{ id: questionId, text: { text: 'Next?', numbers: [] } }] }],
  });
  expect(await db.submitStrategyPublicCheckin(hash, input(), now)).toEqual({
    ok: false,
    error: { code: 'LINK_UNAVAILABLE' },
  });
  expect(await mongoose.models.StrategyAnswer.countDocuments()).toBe(0);
});
it('returns the same receipt for concurrent identical retries; conflicts on different content', async () => {
  const results = await Promise.all([
    db.submitStrategyPublicCheckin(hash, input(), now),
    db.submitStrategyPublicCheckin(hash, input(), now),
  ]);
  expect(results[0].ok).toBe(true);
  expect(results[1]).toEqual(results[0]);
  expect(await mongoose.models.StrategyAnswer.countDocuments()).toBe(1);
  expect(
    await db.submitStrategyPublicCheckin(
      hash,
      { ...input(), answers: [{ questionId, text: 'Changed' }] },
      now,
    ),
  ).toEqual({ ok: false, error: { code: 'ALREADY_SUBMITTED' } });
  expect(await db.listStrategyRecords(scope(), 'answer', { limit: 50, roundId })).toHaveLength(1);
});
it('hides pending submissions from owner/tool lists and counts', async () => {
  await mongoose.models.StrategyAnswer.create({
    ...scope(),
    ...input(),
    headId,
    submittedAt: now,
    publicPending: true,
  });
  expect(await db.listStrategyRecords(scope(), 'answer', { limit: 50, roundId })).toEqual([]);
  expect(await db.countStrategyRecords(scope(), 'answer', { limit: 50, roundId })).toBe(0);
});

it('renders stored owner question text without exposing provenance or failing on database dates', async () => {
  await mongoose.models.StrategyRound.updateOne(
    { _id: roundId },
    {
      questions: [
        { headId, items: [{ id: questionId, text: strategyOwnerText('Owner question', now) }] },
      ],
    },
  );
  expect((await db.getStrategyPublicCheckin(hash, now))?.questions).toEqual([
    { id: questionId, text: 'Owner question' },
  ]);
});
it('resolves public links across tenant contexts but keeps all subsequent reads/writes in the head partition', async () => {
  await runAsSystem(async () => {
    for (const name of ['StrategyCompany', 'StrategyHead', 'StrategyRound']) {
      await mongoose.models[name].updateMany({ companyId }, { $set: { tenantId: 'issuer' } });
    }
  });
  await tenantStorage.run({ tenantId: 'different-viewer' }, async () => {
    expect((await db.getStrategyPublicCheckin(hash, now))?.headName).toBe('Lan');
    expect((await db.submitStrategyPublicCheckin(hash, input(), now)).ok).toBe(true);
  });
  const answer = await runAsSystem(async () =>
    mongoose.models.StrategyAnswer.findOne({ companyId }).lean<{ tenantId?: string }>(),
  );
  expect(answer?.tenantId).toBe('issuer');
});
