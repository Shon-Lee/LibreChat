#!/usr/bin/env node
// Creates the root .env for the local CEO OS backend when it does not exist yet.
// Secrets are random per machine and never printed.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ceoPorts = { mongo: 27018, server: 3380, client: 3390 };

const hex = (bytes) => randomBytes(bytes).toString('hex');

function setKey(text, key, value) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^#?\\s*${key}=.*$`, 'm');
  return pattern.test(text)
    ? text.replace(pattern, () => line)
    : `${text.replace(/\s*$/, '\n')}${line}\n`;
}

export function ensureCeoEnv({ quiet = false } = {}) {
  const target = path.join(repoRoot, '.env');
  if (existsSync(target)) {
    if (!quiet) {
      console.log('[ceo:env] .env already exists; left unchanged.');
    }
    return { created: false, path: target };
  }
  const example = path.join(repoRoot, '.env.example');
  let text = existsSync(example) ? readFileSync(example, 'utf8').replace(/\r\n/g, '\n') : '';
  const values = {
    MONGO_URI: `mongodb://127.0.0.1:${ceoPorts.mongo}/CeoOS`,
    HOST: 'localhost',
    PORT: String(ceoPorts.server),
    DOMAIN_CLIENT: `http://localhost:${ceoPorts.client}`,
    DOMAIN_SERVER: `http://localhost:${ceoPorts.server}`,
    ALLOW_REGISTRATION: 'false',
    ALLOW_EMAIL_LOGIN: 'true',
    SEARCH: 'false',
    CONFIG_PATH: path.join(repoRoot, 'config/ceo-os/librechat.local.yaml').replace(/\\/g, '/'),
    CREDS_KEY: hex(32),
    CREDS_IV: hex(16),
    JWT_SECRET: hex(32),
    JWT_REFRESH_SECRET: hex(32),
  };
  for (const [key, value] of Object.entries(values)) {
    text = setKey(text, key, value);
  }
  writeFileSync(target, text, { flag: 'wx', mode: 0o600 });
  if (!quiet) {
    console.log('[ceo:env] wrote .env (Mongo 27018, API 3380, random secrets; gitignored).');
  }
  return { created: true, path: target };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureCeoEnv();
}
