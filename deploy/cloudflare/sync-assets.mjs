#!/usr/bin/env node
// Copies the built SPA (../../client/dist) into ./public so `wrangler deploy` never reads a half-built dist.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { statSync } from 'node:fs';
import { cp, mkdir, readdir, rm, writeFile, access } from 'node:fs/promises';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../client/dist');
const pub = path.join(here, 'public');
const MAX_ASSET_BYTES = 25 * 1024 * 1024 - 1024; // Workers Static Assets: 25 MiB per file

await mkdir(pub, { recursive: true });
for (const entry of await readdir(pub)) {
  await rm(path.join(pub, entry), { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
try {
  await access(path.join(dist, 'index.html'));
  await cp(dist, pub, {
    recursive: true,
    // Pre-compressed siblings are redundant at the edge, and Workers assets cap files at 25 MiB.
    filter: (src) =>
      !/\.(br|gz|map)$/.test(src) &&
      (statSync(src).isDirectory() || statSync(src).size <= MAX_ASSET_BYTES),
  });
  console.log('[sync-assets] copied client/dist -> deploy/cloudflare/public');
} catch {
  await writeFile(
    path.join(pub, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>Sổ Điều Hành</title><p>Bản dựng giao diện chưa sẵn sàng.</p>',
  );
  console.log('[sync-assets] client/dist missing; wrote placeholder index.html');
}

// Workers Static Assets serves `/` and static files before the Worker runs (`run_worker_first` only
// covers `/api/*` and `/health`), so static responses get their baseline security headers via `_headers`.
const STATIC_HEADERS = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), geolocation=(), payment=(), microphone=(self)
`;
await writeFile(path.join(pub, '_headers'), STATIC_HEADERS);
