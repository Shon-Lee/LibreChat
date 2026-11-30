#!/usr/bin/env node
// One command for the local CEO OS backend: .env -> mongod -> seed -> API on :3380.
// Ctrl-C stops the API server and the mongod this script started.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { ensureCeoEnv, repoRoot } from './env.mjs';
import { startCeoMongo } from './mongo.mjs';

const node = process.env.CEO_OS_NODE || process.execPath;
if (!process.env.CEO_OS_NODE && Number(process.versions.node.split('.')[0]) < 24) {
  console.warn(
    `[ceo:backend] Node ${process.versions.node}; set CEO_OS_NODE to a Node 24 binary if startup fails.`,
  );
}

ensureCeoEnv();

// The API reads client/dist/index.html at startup. When the client has not been built
// (frontend served by Vite instead), write a gitignored placeholder so the API can boot;
// `npm run build:client` replaces it.
const distIndex = path.join(repoRoot, 'client/dist/index.html');
if (!existsSync(distIndex)) {
  mkdirSync(path.dirname(distIndex), { recursive: true });
  writeFileSync(
    distIndex,
    '<!doctype html><html lang="vi"><head><meta charset="utf-8"><base href="/"><title>CEO OS</title></head>' +
      '<body><p>CEO OS API is running. Build the client (npm run build:client) or use the Vite dev server.</p></body></html>\n',
    { flag: 'wx' },
  );
  console.log('[ceo:backend] client/dist is not built; wrote a placeholder index.html');
}

let mongo = null;
try {
  mongo = await startCeoMongo({ stdio: 'ignore' });
} catch (error) {
  console.error(`[ceo:mongo] ${error instanceof Error ? error.message : 'failed to start'}`);
  process.exit(1);
}

const run = (args) =>
  spawn(node, args, {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development' },
  });

const seedCode = await new Promise((resolve) =>
  run([path.join(repoRoot, 'scripts/ceo/seed.mjs')]).on('exit', resolve),
);
if (seedCode !== 0) {
  mongo?.kill();
  process.exit(seedCode ?? 1);
}

// The API is supervised: a crash (or a killed process) restarts it with a short backoff, so the
// web app sees a few seconds of 502 instead of a dead backend. mongod is restarted the same way.
let server = null;
let stopping = false;
let failures = 0;
let startedAt = 0;

const startServer = () => {
  startedAt = Date.now();
  server = run([path.join(repoRoot, 'api/server/index.js')]);
  server.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }
    failures = Date.now() - startedAt > 60_000 ? 1 : failures + 1;
    const delay = Math.min(15_000, 1000 * 2 ** (failures - 1));
    console.error(
      `[ceo:backend] API exited (${signal ?? code}); restarting in ${Math.round(delay / 1000)}s`,
    );
    setTimeout(() => {
      if (!stopping) {
        startServer();
      }
    }, delay);
  });
};

const watchMongo = (child) => {
  child?.on('exit', async (code) => {
    if (stopping) {
      return;
    }
    console.error(`[ceo:mongo] mongod exited (${code}); restarting`);
    try {
      mongo = await startCeoMongo({ stdio: 'ignore' });
      watchMongo(mongo);
    } catch (error) {
      console.error(`[ceo:mongo] ${error instanceof Error ? error.message : 'failed to restart'}`);
    }
  });
};

const stop = () => {
  if (stopping) {
    return;
  }
  stopping = true;
  server?.kill();
  mongo?.kill();
  setTimeout(() => process.exit(0), 500);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
watchMongo(mongo);
startServer();
