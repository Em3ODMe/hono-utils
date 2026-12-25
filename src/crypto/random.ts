const MAX_RANDOM_BYTES = 65_536;

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const BASE64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i++) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(i)] = i;
}

const BASE32_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE32_ALPHABET.length; i++) {
  BASE32_LOOKUP[BASE32_ALPHABET.charCodeAt(i)] = i;
}

/**
 * Generates `length` cryptographically secure random bytes.
 *
 * @throws {RangeError} If `length` is not an integer in `[1, 65536]`.
 */
function getRandomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length < 1 || length > MAX_RANDOM_BYTES) {
    throw new RangeError(
      `length must be a positive integer between 1 and ${MAX_RANDOM_BYTES}`
    );
  }
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Encodes a `Uint8Array` into a lowercase hexadecimal string.
 */
export function encodeHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Decodes an even-length hexadecimal string into a `Uint8Array`.
 *
 * @throws {RangeError} If `hex` has an odd length or contains non-hex characters.
 */
export function decodeHex(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) {
    throw new RangeError('hex string must have an even length');
  }
  if (hex.length > 0 && !/^[0-9a-fA-F]+$/.test(hex)) {
    throw new RangeError('hex string contains invalid characters');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Encodes a `Uint8Array` into a standard Base64 string (RFC 4648 §4, padded).
 */
export function encodeBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  let i = 0;

  while (i + 2 < len) {
    const triple = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      BASE64_ALPHABET[(triple >> 18) & 0x3f] +
      BASE64_ALPHABET[(triple >> 12) & 0x3f] +
      BASE64_ALPHABET[(triple >> 6) & 0x3f] +
      BASE64_ALPHABET[triple & 0x3f];
    i += 3;
  }

  const remaining = len - i;
  if (remaining === 1) {
    const n = bytes[i];
    out +=
      BASE64_ALPHABET[(n >> 2) & 0x3f] +
      BASE64_ALPHABET[(n << 4) & 0x3f] +
      '==';
  } else if (remaining === 2) {
    const n = (bytes[i] << 8) | bytes[i + 1];
    out +=
      BASE64_ALPHABET[(n >> 10) & 0x3f] +
      BASE64_ALPHABET[(n >> 4) & 0x3f] +
      BASE64_ALPHABET[(n << 2) & 0x3f] +
      '=';
  }

  return out;
}

/**
 * Decodes a standard Base64 string (RFC 4648 §4, padded or unpadded) into a `Uint8Array`.
 *
 * **Canonicality note:** intentionally lenient about the canonical form —
 * trailing padding bits may be non-zero (non-canonical input decodes silently).
 * This is harmless for this package's uses (JWT/TOTP/PKCE), where decoded bytes
 * are never compared by identity. Whitespace is **not** tolerated: strictness
 * on the alphabet is a feature, not a bug.
 *
 * @throws {RangeError} If `input` contains invalid Base64 characters or length.
 */
export function decodeBase64(input: string): Uint8Array {
  if (typeof input !== 'string') {
    throw new RangeError('base64 input must be a string');
  }
  const stripped = input.replace(/=+$/, '');
  if (input.length - stripped.length > 2 || stripped.length % 4 === 1) {
    throw new RangeError('invalid base64 length');
  }

  const byteLen = Math.floor((stripped.length * 3) / 4);
  const out = new Uint8Array(byteLen);
  let buffer = 0;
  let bits = 0;
  let outIndex = 0;

  for (let i = 0; i < stripped.length; i++) {
    const code = stripped.charCodeAt(i);
    const val = code < 128 ? BASE64_LOOKUP[code] : -1;
    if (val === -1) {
      throw new RangeError('invalid base64 character');
    }
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[outIndex++] = (buffer >> bits) & 0xff;
    }
  }

  return out;
}

/**
 * Encodes a `Uint8Array` into an unpadded Base64url string (RFC 4648 §5).
 */
export function encodeBase64Url(bytes: Uint8Array): string {
  return encodeBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Decodes a Base64url string (RFC 4648 §5, padding-tolerant) into a `Uint8Array`.
 *
 * @throws {RangeError} If `input` contains invalid Base64url characters or length.
 */
export function decodeBase64Url(input: string): Uint8Array {
  if (typeof input !== 'string') {
    throw new RangeError('base64url input must be a string');
  }
  if (!/^[A-Za-z0-9\-_]*={0,2}$/.test(input)) {
    throw new RangeError('invalid base64url character');
  }
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  return decodeBase64(base64);
}

/**
 * Encodes a `Uint8Array` into an uppercase, unpadded Base32 string (RFC 4648 §6).
 */
export function encodeBase32(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;

  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32_ALPHABET[(buffer >> bits) & 0x1f];
    }
  }

  if (bits > 0) {
    out += BASE32_ALPHABET[(buffer << (5 - bits)) & 0x1f];
  }

  return out;
}

/**
 * Decodes a Base32 string (RFC 4648 §6) into a `Uint8Array`.
 * Normalizes input by trimming, uppercasing, stripping spaces/hyphens, and
 * ignoring `=` padding.
 *
 * **Canonicality note:** lenient about the canonical form — trailing padding
 * bits may be non-zero (non-canonical input decodes silently). Harmless for
 * this package's uses: TOTP feeds the decoded bytes straight into HMAC, so the
 * padding-bit ambiguity never affects comparisons.
 *
 * @throws {RangeError} If `input` contains characters outside the Base32 alphabet.
 */
export function decodeBase32(input: string): Uint8Array {
  if (typeof input !== 'string') {
    throw new RangeError('base32 input must be a string');
  }

  const normalized = input
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .replace(/=+$/, '');

  const rem = normalized.length % 8;
  if (rem === 1 || rem === 3 || rem === 6) {
    throw new RangeError('invalid base32 length');
  }

  const byteLen = Math.floor((normalized.length * 5) / 8);
  const out = new Uint8Array(byteLen);
  let buffer = 0;
  let bits = 0;
  let outIndex = 0;

  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    const val = code < 128 ? BASE32_LOOKUP[code] : -1;
    if (val === -1) {
      throw new RangeError('invalid base32 character');
    }
    buffer = (buffer << 5) | val;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[outIndex++] = (buffer >> bits) & 0xff;
    }
  }

  return out;
}

/**
 * Generates `length` random bytes and returns them as a lowercase hexadecimal string.
 *
 * @param {number} length - Number of random bytes to generate (positive integer).
 * @throws {RangeError} If `length` is not a positive integer.
 */
export function hex(length: number): string {
  return encodeHex(getRandomBytes(length));
}

/**
 * Generates `length` random bytes and returns them as a standard Base64 string.
 *
 * @param {number} length - Number of random bytes to generate (positive integer).
 * @throws {RangeError} If `length` is not a positive integer.
 */
export function base64(length: number): string {
  return encodeBase64(getRandomBytes(length));
}

/**
 * Generates `length` random bytes and returns them as an unpadded Base64url string (RFC 4648 §5).
 *
 * @param {number} length - Number of random bytes to generate (positive integer).
 * @throws {RangeError} If `length` is not a positive integer.
 */
export function base64url(length: number): string {
  return encodeBase64Url(getRandomBytes(length));
}

/**
 * Generates `length` random bytes and returns them as an uppercase, unpadded Base32 string (RFC 4648 §6).
 *
 * @param {number} length - Number of random bytes to generate (positive integer).
 * @throws {RangeError} If `length` is not a positive integer.
 */
export function base32(length: number): string {
  return encodeBase32(getRandomBytes(length));
}
