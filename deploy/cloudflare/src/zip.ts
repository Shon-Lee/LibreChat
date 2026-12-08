const MAX_ENTRIES = 5000;
const MAX_UNCOMPRESSED = 300 * 1024 * 1024;

/** Rejects zip bombs by reading the central directory sizes only (no decompression). */
export async function assertSafeZipSize(buffer: Uint8Array, _opts?: { name?: string }): Promise<void> {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('CEO_ZIP_INVALID');
  const entries = view.getUint16(eocd + 10, true);
  if (entries > MAX_ENTRIES) throw new Error('CEO_ZIP_TOO_MANY_ENTRIES');
  let offset = view.getUint32(eocd + 16, true);
  let total = 0;
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > buffer.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('CEO_ZIP_INVALID');
    }
    total += view.getUint32(offset + 24, true);
    if (total > MAX_UNCOMPRESSED) throw new Error('CEO_ZIP_TOO_LARGE');
    offset +=
      46 +
      view.getUint16(offset + 28, true) +
      view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true);
  }
}
