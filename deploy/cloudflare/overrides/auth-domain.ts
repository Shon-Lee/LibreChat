/** Edge SSRF guard: true when the host is a private/loopback literal. Workers cannot reach private ranges and cannot resolve DNS here. */
export async function resolveHostnameSSRF(hostname: string): Promise<boolean> {
  const host = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (/^(10|127)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '0.0.0.0') return true;
  if (host.includes(':')) return /^(::1?|f[cd][0-9a-f]{2}:|fe80:)/.test(host);
  return false;
}
