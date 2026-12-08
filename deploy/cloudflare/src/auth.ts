import { newId } from './ids';

const enc = new TextEncoder();
const ACCESS_TTL_S = 60 * 60 * 12;
const REFRESH_TTL_S = 60 * 60 * 24 * 30;

const b64url = (bytes: ArrayBuffer | Uint8Array): string => {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (text: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export interface SessionClaims {
  sub: string;
  typ: 'access' | 'refresh';
  exp: number;
}

/** HMAC secret: the `SESSION_SECRET` secret when set, otherwise a random key generated once into D1. */
export async function sessionKey(env: Env): Promise<CryptoKey> {
  let material = env.SESSION_SECRET?.trim() || '';
  if (!material) {
    const row = await env.DB.prepare('SELECT value FROM secrets WHERE name = ?')
      .bind('session_hmac')
      .first<{ value: string }>();
    material = row?.value ?? '';
    if (!material) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const candidate = b64url(bytes);
      await env.DB.prepare('INSERT OR IGNORE INTO secrets (name, value, created_at) VALUES (?, ?, ?)')
        .bind('session_hmac', candidate, new Date().toISOString())
        .run();
      const stored = await env.DB.prepare('SELECT value FROM secrets WHERE name = ?')
        .bind('session_hmac')
        .first<{ value: string }>();
      material = stored?.value ?? candidate;
    }
  }
  return crypto.subtle.importKey('raw', enc.encode(material), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function signToken(
  key: CryptoKey,
  sub: string,
  typ: SessionClaims['typ'],
): Promise<string> {
  const ttl = typ === 'access' ? ACCESS_TTL_S : REFRESH_TTL_S;
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(
    enc.encode(
      JSON.stringify({
        sub,
        typ,
        jti: newId(),
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + ttl,
      }),
    ),
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(sig)}`;
}

export async function verifyToken(
  key: CryptoKey,
  token: string,
  typ: SessionClaims['typ'],
): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromB64url(parts[2]),
      enc.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as SessionClaims;
    if (claims.typ !== typ || claims.exp * 1000 < Date.now() || !/^[a-f0-9]{24}$/i.test(claims.sub)) {
      return null;
    }
    return claims.sub;
  } catch {
    return null;
  }
}

export const REFRESH_COOKIE = 'refreshToken';

export function refreshCookie(token: string | null): string {
  const base = `${REFRESH_COOKIE}=${token ?? ''}; Path=/; HttpOnly; Secure; SameSite=Lax`;
  return token ? `${base}; Max-Age=${REFRESH_TTL_S}` : `${base}; Max-Age=0`;
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return null;
}

export function bearer(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}
