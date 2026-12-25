/**
 * Worker-safe Web Crypto helpers for HMAC-SHA256 signing/verification.
 *
 * Shared by the webhook delivery pipeline (queue worker signs, clients verify)
 * and the Stripe webhook handler (Stripe signs, we verify). Web Crypto is used
 * so the code runs identically in Cloudflare Workers and Node 18+.
 */

/** ArrayBuffer → lowercase hex string. */
export const toHex = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

/**
 * Decodes an even-length hexadecimal string into a `Uint8Array` without
 * case-folding allocations. Returns `null` if the input is empty, odd-length,
 * or contains non-hex characters.
 */
const fromHex = (hex: string): Uint8Array | null => {
  if (
    typeof hex !== 'string' ||
    hex.length === 0 ||
    hex.length % 2 !== 0 ||
    !/^[0-9a-fA-F]+$/.test(hex)
  ) {
    return null;
  }

  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
};

/**
 * HMAC-SHA256 over `data` with `secret` (raw string key), hex-encoded.
 * This is the canonical signature format for webhook deliveries
 * (`X-ModuApps-Signature: sha256=<hex>`) and Stripe v1 signatures.
 *
 * @throws {RangeError} If `secret` is an empty string.
 */
export const sha256Hex = async (
  secret: string,
  data: string
): Promise<string> => {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new RangeError('secret must be a non-empty string');
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data));

  return toHex(signature);
};

/**
 * Constant-time comparison of two hex strings (case-insensitive).
 * Returns `false` if either input is empty, odd-length, non-hex, or if the
 * decoded byte lengths differ.
 */
export const timingSafeEqualHex = (a: string, b: string): boolean => {
  const left = fromHex(a);
  const right = fromHex(b);
  if (!left || !right || left.byteLength !== right.byteLength) {
    return false;
  }

  // Plain constant-time byte comparison. Web Crypto (`SubtleCrypto`) exposes
  // no `timingSafeEqual` in any runtime (browsers, Node 18+, Cloudflare
  // Workers), and `node:crypto.timingSafeEqual` is Node-only — this package
  // is Workers-first, so the JS loop is the only portable path. The compared
  // lengths are not secret here (both inputs are caller-supplied hex strings).
  let result = 0;
  for (let i = 0; i < left.byteLength; i++) {
    result |= left[i] ^ right[i];
  }
  return result === 0;
};
