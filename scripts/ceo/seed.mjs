#!/usr/bin/env node
// Idempotent owner + company for CEO OS. Needs `npm run build:api` first.
//   node scripts/ceo/seed.mjs            demo owner, created if missing
//   node scripts/ceo/seed.mjs --reset    also empties the company (threads, docs, files, uploads)
// CEO_OS_DEMO_EMAIL / CEO_OS_DEMO_PASSWORD pick another owner (the e2e run uses its own).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { repoRoot } from './env.mjs';

export async function runSeed({ env: overrides = {}, reset = false } = {}) {
  const require = createRequire(path.join(repoRoot, 'api', 'package.json'));
  require('dotenv').config({ path: path.join(repoRoot, '.env'), quiet: true });
  const env = { ...process.env, ...overrides };
  const { runCeoSeed } = require('@librechat/api');
  const result = await runCeoSeed(env, {
    reset,
    uploadDir: env.CEO_OS_UPLOAD_DIR || path.join(repoRoot, 'uploads/ceo'),
  });
  const cleared = result.cleared
    ? `, cleared ${result.cleared.threads} threads, ${result.cleared.docs} docs, ${result.cleared.files} files`
    : '';
  console.log(
    `[ceo:seed] owner ${result.email} (${result.createdUser ? 'created' : 'exists'}), ` +
      `company "${result.company.name}" (${result.createdCompany ? 'created' : 'exists'})${cleared}`,
  );
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runSeed({ reset: process.argv.includes('--reset') });
    process.exit(0);
  } catch (error) {
    // Seed errors are coded (CEO_SEED_*) or driver errors; print the name/code only.
    const code = error && typeof error === 'object' && 'code' in error ? ` ${error.code}` : '';
    const message = error instanceof Error && error.message.startsWith('CEO_') ? error.message : '';
    console.error(`[ceo:seed] failed: ${message || (error?.name ?? 'error')}${code}`);
    process.exit(1);
  }
}
