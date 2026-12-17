import { z } from 'zod';
import path from 'node:path';
import mongoose from 'mongoose';
import { rm } from 'node:fs/promises';
import { SystemRoles } from 'librechat-data-provider';
import { createModels, createMethods, tenantStorage } from '@librechat/data-schemas';
import type { CeoClearResult } from '@librechat/data-schemas';
import type { CeoCompany } from 'librechat-data-provider';
import { hashSecret, compareSecret } from '../auth/hashing';
import { ceoDefaultRoles } from './advisor/templates';

export const CEO_DEMO_EMAIL = 'demo@ceo-os.local';
export const CEO_DEMO_PASSWORD = 'CeoOs!2026';
export const CEO_DEMO_COMPANY_NAME = 'Bao Bì Phú An';

export interface CeoSeedResult {
  email: string;
  userId: string;
  company: CeoCompany;
  createdUser: boolean;
  createdCompany: boolean;
  /** Set when `reset` cleared an existing company. */
  cleared?: CeoClearResult;
}

export interface CeoSeedOptions {
  /** Empty an existing company (threads, docs, files and their uploads) and restore its profile. */
  reset?: boolean;
  /** Upload root of the running server; required with `reset` so stored files go too. */
  uploadDir?: string;
}

const HEX_ID = /^[a-f0-9]{24}$/i;

const demoCompanyFields = () => ({
  name: CEO_DEMO_COMPANY_NAME,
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

/**
 * Idempotent: one verified local owner (`CEO_OS_DEMO_EMAIL`, default the demo owner) and one
 * company (no plan is pre-generated). With `reset`, an existing company is emptied first.
 */
export async function runCeoSeed(
  env: NodeJS.ProcessEnv = process.env,
  options: CeoSeedOptions = {},
): Promise<CeoSeedResult> {
  if (options.reset && !options.uploadDir) {
    throw new Error('CEO_SEED_CONFIGURATION');
  }
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .safeParse(env.CEO_OS_DEMO_EMAIL || CEO_DEMO_EMAIL);
  const rawPassword = env.CEO_OS_DEMO_PASSWORD?.trim();
  if (env.NODE_ENV === 'production' && !rawPassword) {
    throw new Error('CEO_SEED_CONFIGURATION');
  }
  const password = z
    .string()
    .min(8)
    .max(128)
    .safeParse(rawPassword || CEO_DEMO_PASSWORD);
  if (!env.MONGO_URI || !email.success || !password.success) {
    throw new Error('CEO_SEED_CONFIGURATION');
  }
  createModels(mongoose);
  const db = createMethods(mongoose);
  await mongoose.connect(env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 2,
    autoIndex: false,
  });
  try {
    return await tenantStorage.run({ tenantId: undefined }, async () => {
      let user = await db.findUser({ email: email.data }, '+password');
      const createdUser = !user;
      if (!user) {
        // Same primitives as registerUser in config/create-user.js; a verified USER.
        await db.createUser(
          {
            email: email.data,
            name: 'Anh Phú',
            username: '',
            password: await hashSecret(password.data),
            provider: 'local',
            role: SystemRoles.USER,
            emailVerified: true,
          },
          undefined,
          true,
        );
        user = await db.findUser({ email: email.data }, '+password');
      }
      if (
        !user ||
        user.provider !== 'local' ||
        !user.password ||
        !(await compareSecret(password.data, user.password))
      ) {
        throw new Error('CEO_SEED_CREDENTIALS_MISMATCH');
      }
      const userId = String(user._id);
      if (!user.emailVerified) {
        await db.updateUser(userId, { emailVerified: true });
        await db.awaitAuthUserDocEviction(userId);
      }
      const existing = await db.findCeoCompanyByName(userId, CEO_DEMO_COMPANY_NAME);
      if (existing && options.reset && options.uploadDir && HEX_ID.test(existing.id)) {
        const scope = { userId, companyId: existing.id };
        const [cleared, company] = await Promise.all([
          db.clearCeoCompanyContent(scope),
          db.updateCeoCompany(scope, demoCompanyFields()),
          rm(path.join(path.resolve(options.uploadDir), userId, existing.id), {
            recursive: true,
            force: true,
          }),
        ]);
        return {
          email: email.data,
          userId,
          company: company ?? existing,
          createdUser,
          createdCompany: false,
          cleared,
        };
      }
      if (existing) {
        return { email: email.data, userId, company: existing, createdUser, createdCompany: false };
      }
      const company = await db.createCeoCompany(userId, demoCompanyFields());
      return { email: email.data, userId, company, createdUser, createdCompany: true };
    });
  } finally {
    await mongoose.disconnect();
  }
}
