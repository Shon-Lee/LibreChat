import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createCeoMethods } from './ceo';
import { createModels } from '~/models';

let mongoServer: InstanceType<typeof MongoMemoryServer>;
let methods: ReturnType<typeof createCeoMethods>;

const userA = new mongoose.Types.ObjectId().toHexString();
const userB = new mongoose.Types.ObjectId().toHexString();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  Object.assign(mongoose.models, createModels(mongoose));
  await mongoose.models.CeoCompany.syncIndexes();
  methods = createCeoMethods(mongoose);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await mongoose.models.CeoCompany.deleteMany({});
});

describe('createCeoCompany idempotency & unique sparse index (MN-5)', () => {
  it('deduplicates retries and concurrent 11000 races for the same user + idempotencyKey while allowing multiple keyless companies and distinct users', async () => {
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
      methods.createCeoCompany(userA, payload),
      methods.createCeoCompany(userA, { ...payload, name: 'Tên gửi lại bị trễ' }),
      methods.createCeoCompany(userA, payload),
    ]);

    expect(c1.id).toBe(c2.id);
    expect(c1.id).toBe(c3.id);
    expect(c1.name).toBe('Phở Nguyễn Văn Bình');

    // Simulate explicit E11000 duplicate-key race on findOneAndUpdate and verify recovery returns the existing row
    const origFindOneAndUpdate = mongoose.models.CeoCompany.findOneAndUpdate.bind(
      mongoose.models.CeoCompany,
    );
    const spy = jest
      .spyOn(mongoose.models.CeoCompany, 'findOneAndUpdate')
      .mockImplementationOnce((() => ({
        lean: async () => {
          const dupErr = Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
          throw dupErr;
        },
      })) as unknown as typeof origFindOneAndUpdate);

    const recovered = await methods.createCeoCompany(userA, payload);
    expect(recovered.id).toBe(c1.id);
    spy.mockRestore();

    // Sparse index allows multiple companies without idempotencyKey for the same user
    const noKey1 = await methods.createCeoCompany(userA, {
      ...baseFields,
      name: 'Chi nhánh 2',
    });
    const noKey2 = await methods.createCeoCompany(userA, {
      ...baseFields,
      name: 'Chi nhánh 3',
    });
    expect(noKey1.id).not.toBe(noKey2.id);

    // Scoped per user: userB with the same idempotencyKey creates userB's own company
    const otherUserCo = await methods.createCeoCompany(userB, payload);
    expect(otherUserCo.id).not.toBe(c1.id);

    const listA = await methods.listCeoCompanies(userA);
    expect(listA).toHaveLength(3);
  });
});
