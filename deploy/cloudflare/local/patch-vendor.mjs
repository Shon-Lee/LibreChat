#!/usr/bin/env node
// Local dev only. Run after `node sync-vendor.mjs`, before `wrangler dev`.
// vendor/ceo/research/pipeline.ts starts a setInterval at module load (the job-masker sweep). workerd refuses timers
// in global scope, so the Worker would not start. The sweep also runs on every setJobMasker call, so dropping the
// timer from the generated (git-ignored) vendor copy loses nothing. The source in packages/api is not touched.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../vendor/ceo/research/pipeline.ts');
const text = await readFile(file, 'utf8');
const block = /const maskerSweepTimer = setInterval\(\(\) => \{\s*sweepExpiredJobMaskers\(Date\.now\(\)\);\s*\}, 5 \* 60_000\);\s*\(maskerSweepTimer as \{ unref\?: \(\) => void \}\)\.unref\?\.\(\);\s*/;
if (!block.test(text)) {
  console.log('[patch-vendor] no module-level masker timer found, nothing to do');
} else {
  await writeFile(file, text.replace(block, '// (local dev: module-level masker sweep timer removed by local/patch-vendor.mjs)\n'));
  console.log('[patch-vendor] removed the module-level masker sweep timer from vendor/ceo/research/pipeline.ts');
}
