#!/usr/bin/env node
// Starts a local mongod for CEO OS: <repo>/.ceo-data/db on 127.0.0.1:27018.
import os from 'node:os';
import path from 'node:path';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { repoRoot, ceoPorts } from './env.mjs';

const versionOf = (name) => (name.match(/(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number);

/** Sorts newest version first. */
function byNewest(a, b) {
  const [x, y] = [versionOf(a), versionOf(b)];
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) {
      return (y[i] ?? 0) - (x[i] ?? 0);
    }
  }
  return 0;
}

export async function findMongod() {
  if (process.env.MONGOD_BINARY && existsSync(process.env.MONGOD_BINARY)) {
    return process.env.MONGOD_BINARY;
  }
  const cache = path.join(os.homedir(), '.cache', 'mongodb-binaries');
  if (existsSync(cache)) {
    const found = readdirSync(cache)
      .filter((name) => name.startsWith('mongod-') && !name.endsWith('.md5'))
      .filter((name) => process.platform !== 'win32' || name.endsWith('.exe'))
      .sort(byNewest);
    if (found.length) {
      return path.join(cache, found[0]);
    }
  }
  const { MongoBinary } = await import('mongodb-memory-server-core');
  return MongoBinary.getPath();
}

export function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host });
    socket.once('connect', () => {
      socket.end();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

export async function waitForPort(port, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await isPortOpen(port)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`mongod did not accept connections on ${port} within ${timeoutMs} ms`);
}

/** Returns the mongod child process, or null when something already listens on the port. */
export async function startCeoMongo({ stdio = 'inherit' } = {}) {
  if (await isPortOpen(ceoPorts.mongo)) {
    console.log(`[ceo:mongo] port ${ceoPorts.mongo} already accepts connections; reusing it.`);
    return null;
  }
  const dbPath = path.join(repoRoot, '.ceo-data', 'db');
  mkdirSync(dbPath, { recursive: true });
  const binary = await findMongod();
  console.log(
    `[ceo:mongo] ${path.basename(binary)} on 127.0.0.1:${ceoPorts.mongo}, data in .ceo-data/db`,
  );
  const child = spawn(
    binary,
    ['--dbpath', dbPath, '--port', String(ceoPorts.mongo), '--bind_ip', '127.0.0.1', '--quiet'],
    { stdio },
  );
  const exited = new Promise((_, reject) =>
    child.once('exit', (code) => reject(new Error(`mongod exited early (code ${code})`))),
  );
  await Promise.race([waitForPort(ceoPorts.mongo), exited]);
  console.log('[ceo:mongo] ready');
  return child;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const child = await startCeoMongo();
    if (child) {
      const stop = () => child.kill();
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      child.on('exit', (code) => process.exit(code ?? 0));
    }
  } catch (error) {
    console.error(`[ceo:mongo] ${error instanceof Error ? error.message : 'failed to start'}`);
    process.exit(1);
  }
}
