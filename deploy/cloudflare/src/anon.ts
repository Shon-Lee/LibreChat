import { ceoCompanyInputSchema } from 'librechat-data-provider';
import { buildHandlers } from './handlers';
import { newId } from './ids';

/** New anonymous visitors one IP may create per hour; `ANON_USERS_PER_IP_HOUR` overrides it. */
export const ANON_USERS_PER_IP_HOUR = 30;

/** Name of the empty workspace a new visitor starts in; never the sample company. */
export const STARTER_COMPANY_NAME = 'Công ty của tôi';

const HOUR_MS = 3_600_000;

const limitFor = (env: Env): number => {
  const parsed = Number.parseInt(
    (env as { ANON_USERS_PER_IP_HOUR?: string }).ANON_USERS_PER_IP_HOUR ?? '',
    10,
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : ANON_USERS_PER_IP_HOUR;
};

async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Counts this creation against the caller's IP for the current hour; false once the cap is hit. */
async function takeAnonSlot(env: Env, ip: string): Promise<boolean> {
  const hour = Math.floor(Date.now() / HOUR_MS);
  const bucket = `${await digest(ip || 'unknown')}:${hour}`;
  const row = await env.DB.prepare(
    `INSERT INTO anon_rate (bucket, hour, n) VALUES (?, ?, 1)
     ON CONFLICT(bucket) DO UPDATE SET n = n + 1 RETURNING n`,
  )
    .bind(bucket, hour)
    .first<{ n: number }>();
  // Old hours are dead weight; sweeping inside the write path keeps the table tiny.
  await env.DB.prepare('DELETE FROM anon_rate WHERE hour < ?')
    .bind(hour - 2)
    .run();
  return (row?.n ?? 1) <= limitFor(env);
}

export type AnonResult = { ok: true; userId: string } | { ok: false; error: { code: string } };

/** One new anonymous user holding one empty starter company, so the SPA opens on the start screen. */
export async function createAnonUser(env: Env, ip: string): Promise<AnonResult> {
  if (!(await takeAnonSlot(env, ip))) return { ok: false, error: { code: 'ANON_RATE_LIMITED' } };
  const id = newId();
  await env.DB.prepare('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, `anon-${id}@ceo-os.local`, 'Khách', new Date().toISOString())
    .run();
  const { db } = buildHandlers(env);
  await db.createCeoCompany(
    id,
    ceoCompanyInputSchema.parse({ name: STARTER_COMPANY_NAME, industry: 'services' }),
  );
  return { ok: true, userId: id };
}
