/** 24-hex id from Web Crypto: a 4-byte big-endian seconds prefix (sortable) plus 8 random bytes. */
export function newId(now: Date = new Date()): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes.subarray(4));
  new DataView(bytes.buffer).setUint32(0, Math.floor(now.valueOf() / 1000));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const HEX_ID = /^[a-f0-9]{24}$/i;
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && HEX_ID.test(value);
