import { z } from 'zod';
import mongoose from 'mongoose';
import { SystemRoles } from 'librechat-data-provider';
import { createModels, createMethods, tenantStorage } from '@librechat/data-schemas';
import type { StrategyScope } from 'librechat-data-provider';
import type { DemoSeedResult } from './seedDemo';
import { hashSecret, compareSecret } from '../../auth/hashing';
import { MOC_LAM_OWNER_NAME, seedMocLam } from './mocLam';
import { seedDemo } from './seedDemo';

/** Production entry: imports built package exports only, with no source loader or CLI prompts. */
export async function runDemoSeed(
  env: NodeJS.ProcessEnv = process.env,
  args: string[] = [],
  now: Date = new Date(),
): Promise<DemoSeedResult> {
  if (args.some((arg) => !['--reset', '--if-missing'].includes(arg)) || args.length > 1)
    throw new Error('DEMO_USAGE');
  const email = z.string().trim().toLowerCase().email().safeParse(env.CEO_OS_DEMO_EMAIL);
  const password = z
    .string()
    .min(Number(env.MIN_PASSWORD_LENGTH) || 8)
    .max(128)
    .refine((value) => value.trim().length > 0)
    .safeParse(env.CEO_OS_DEMO_PASSWORD);
  if (!env.MONGO_URI || !email.success || !password.success) throw new Error('DEMO_CONFIGURATION');
  // Mộc Lam (the mockup's company) unless the operator asks for the older Phú An case.
  const mocLam = env.CEO_OS_DEMO_COMPANY !== 'phu-an';
  const ownerName = mocLam ? MOC_LAM_OWNER_NAME : 'Anh Phú — Bao Bì Phú An';
  const models = createModels(mongoose);
  const db = createMethods(mongoose);
  await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });
  try {
    return await tenantStorage.run({ tenantId: undefined }, async () => {
      let user = await db.findUser({ email: email.data }, '+password');
      if (!user) {
        // registerUser in config/create-user.js uses these same two primitives.
        // This operator command creates a verified USER even if it is the first account.
        await db.createUser(
          {
            email: email.data,
            name: ownerName,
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
      )
        throw new Error('DEMO_LOCAL_CREDENTIALS_MISMATCH');
      if (user.agentTriggerDeletionStartedAt) throw new Error('DEMO_OWNER_DELETING');
      const ownerId = String(user._id);
      const verify = !user.emailVerified || user.expiresAt;
      const rename = mocLam && user.name !== ownerName;
      if (verify || rename) {
        const update = {
          ...(verify ? { emailVerified: true } : {}),
          ...(rename ? { name: ownerName } : {}),
        };
        if (!(await db.updateUser(ownerId, update)))
          throw new Error('DEMO_USER_VERIFICATION_FAILED');
        await db.awaitAuthUserDocEviction(ownerId);
      }
      return (mocLam ? seedMocLam : seedDemo)(
        db,
        { ownerId },
        {
          now,
          reset: args.includes('--reset'),
          ifMissing: args.includes('--if-missing'),
          resetCompany: async (scope: StrategyScope) => {
            // No repository bulk/company delete exists. Keep the parent id and owner state;
            // delete only the explicit Strategy children under this exact owner/company/tenant.
            const company = await db.getStrategyCompany(scope);
            if (!company) throw new Error('DEMO_RESET_COMPANY_MISSING');
            const children = [
              models.StrategySource,
              models.StrategyNotebook,
              models.StrategyClaim,
              models.StrategyMarket,
              models.StrategyGoals,
              models.StrategyPage,
              models.StrategyOptions,
              models.StrategyRule,
              models.StrategyHead,
              models.StrategyRound,
              models.StrategyAnswer,
              models.StrategySummary,
              models.StrategyToday,
              models.StrategyBinding,
              models.StrategyBlock,
            ];
            for (const model of children) {
              await model.deleteMany({
                ownerId: scope.ownerId,
                companyId: scope.companyId,
                tenantId: { $in: [null, ''] },
              });
            }
          },
        },
      );
    });
  } finally {
    await mongoose.disconnect();
  }
}
