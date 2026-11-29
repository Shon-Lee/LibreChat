#!/usr/bin/env node
// Idempotent demo owner + company for CEO OS. Needs `npm run build:api` first.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { repoRoot } from './env.mjs';

export async function runSeed() {
  const require = createRequire(path.join(repoRoot, 'api', 'package.json'));
  require('dotenv').config({ path: path.join(repoRoot, '.env'), quiet: true });
  const { runCeoSeed } = require('@librechat/api');
  const result = await runCeoSeed(process.env);
  console.log(
    `[ceo:seed] owner ${result.email} (${result.createdUser ? 'created' : 'exists'}), ` +
      `company "${result.company.name}" (${result.createdCompany ? 'created' : 'exists'})`,
  );
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runSeed();
    process.exit(0);
  } catch (error) {
    // Seed errors are coded (CEO_SEED_*) or driver errors; print the name/code only.
    const code = error && typeof error === 'object' && 'code' in error ? ` ${error.code}` : '';
    const message = error instanceof Error && error.message.startsWith('CEO_') ? error.message : '';
    console.error(`[ceo:seed] failed: ${message || (error?.name ?? 'error')}${code}`);
    process.exit(1);
  }
}
