import { base32, decodeBase32, encodeBase32 } from './random';

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';
export type TotpDigits = 6 | 8;

export interface TotpUrlOptions {
  secret: string;
  issuer: string;
  account: string;
  digits?: TotpDigits;
  period?: number;
  algorithm?: TotpAlgorithm;
}

export interface TotpCodeOptions {
  time?: number;
  digits?: TotpDigits;
  period?: number;
  algorithm?: TotpAlgorithm;
}

export interface TotpVerifyOptions extends TotpCodeOptions {
  window?: number;
}

const VALID_ALGORITHMS: ReadonlySet<string> = new Set([
  'SHA-1',
  'SHA-256',
  'SHA-512',
]);

/**
 * Minimum shared-secret length per RFC 4226 §4: keys must be at least 128 bits
 * (16 bytes). Shorter secrets are brute-forceable offline from a single
 * captured code. Secrets from `generateSecret()` are 20 bytes (160 bits).
 */
const MIN_SECRET_BYTES = 16;

function assertOptions(
  digits: TotpDigits,
  period: number,
  algorithm: TotpAlgorithm,
  time?: number,
  window?: number
): void {
  if (digits !== 6 && digits !== 8) {
    throw new RangeError('digits must be 6 or 8');
  }
  if (!Number.isInteger(period) || period < 1) {
    throw new RangeError('period must be a positive integer');
  }
  if (!VALID_ALGORITHMS.has(algorithm)) {
    throw new RangeError('algorithm must be SHA-1, SHA-256, or SHA-512');
  }
  if (time !== undefined && (!Number.isFinite(time) || time < 0)) {
    throw new RangeError('time must be a non-negative finite number');
  }
  if (
    window !== undefined &&
    (!Number.isInteger(window) || window < 0 || window > 100)
  ) {
    throw new RangeError('window must be an integer between 0 and 100');
  }
}

function counterToBytes(counter: number): Uint8Array {
  const bytes = new Uint8Array(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  bytes[0] = (high >>> 24) & 0xff;
  bytes[1] = (high >>> 16) & 0xff;
  bytes[2] = (high >>> 8) & 0xff;
  bytes[3] = high & 0xff;
  bytes[4] = (low >>> 24) & 0xff;
  bytes[5] = (low >>> 16) & 0xff;
  bytes[6] = (low >>> 8) & 0xff;
  bytes[7] = low & 0xff;
  return bytes;
}

async function computeHotp(
  key: CryptoKey,
  counter: number,
  digits: TotpDigits
): Promise<string> {
  const msg = counterToBytes(counter);
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, msg as BufferSource)
  );
  const offset = sig[sig.byteLength - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  const otp = binary % 10 ** digits;
  return otp.toString(10).padStart(digits, '0');
}

function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a 20-byte (160-bit) random TOTP secret encoded as uppercase,
 * unpadded Base32 (32 characters), matching the format authenticator apps expect.
 */
export function generateSecret(): string {
  return base32(20);
}

/**
 * Generates an `otpauth://totp/...` provisioning URI suitable for QR codes.
 *
 * @throws {RangeError} If any option (`secret`, `issuer`, `account`, `digits`, `period`, `algorithm`) is invalid, including a `secret` that decodes to fewer than 16 bytes (128 bits).
 */
export function generateUrl(options: TotpUrlOptions): string {
  const {
    secret,
    issuer,
    account,
    digits = 6,
    period = 30,
    algorithm = 'SHA-1',
  } = options;

  assertOptions(digits, period, algorithm);

  if (typeof issuer !== 'string' || issuer.trim().length === 0) {
    throw new RangeError('issuer must be a non-empty string');
  }
  if (typeof account !== 'string' || account.trim().length === 0) {
    throw new RangeError('account must be a non-empty string');
  }

  const secretBytes = decodeBase32(secret);
  if (secretBytes.byteLength < MIN_SECRET_BYTES) {
    throw new RangeError(
      `secret must decode to at least ${MIN_SECRET_BYTES} bytes (${MIN_SECRET_BYTES * 8} bits) per RFC 4226 §4 — got ${secretBytes.byteLength}`
    );
  }
  const normalizedSecret = encodeBase32(secretBytes);

  const encodedIssuer = encodeURIComponent(issuer);
  const encodedAccount = encodeURIComponent(account);
  const algParam = algorithm.replace('-', '');

  return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${normalizedSecret}&issuer=${encodedIssuer}&algorithm=${algParam}&digits=${digits}&period=${period}`;
}

/**
 * Generates a TOTP code for the given Base32 `secret` per RFC 6238 / RFC 4226.
 *
 * @param {string} secret - Base32-encoded shared secret (case-insensitive; spaces, hyphens, and `=` padding are ignored). Must decode to **at least 16 bytes (128 bits)** per RFC 4226 §4.
 * @param {TotpCodeOptions} [options] - Optional time (seconds), digits (6 | 8), period (seconds), and algorithm.
 * @throws {RangeError} If `secret` is not valid Base32, decodes to fewer than 16 bytes, or options are out of bounds.
 */
export async function generateCode(
  secret: string,
  options: TotpCodeOptions = {}
): Promise<string> {
  const {
    time = Math.floor(Date.now() / 1000),
    digits = 6,
    period = 30,
    algorithm = 'SHA-1',
  } = options;

  assertOptions(digits, period, algorithm, time);

  const keyBytes = decodeBase32(secret);
  if (keyBytes.byteLength < MIN_SECRET_BYTES) {
    throw new RangeError(
      `secret must decode to at least ${MIN_SECRET_BYTES} bytes (${MIN_SECRET_BYTES * 8} bits) per RFC 4226 §4 — got ${keyBytes.byteLength}`
    );
  }

  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign']
  );

  const counter = Math.floor(time / period);
  return computeHotp(key, counter, digits);
}

/**
 * Verifies a TOTP `code` against `secret` across steps `[counter - window, counter + window]`
 * using constant-time comparison. Returns `false` (never throws) on malformed `code`
 * or `secret` (including secrets shorter than 16 bytes per RFC 4226 §4).
 *
 * @param {string} code - User-supplied OTP code.
 * @param {string} secret - Base32-encoded shared secret. Must decode to at least 16 bytes (128 bits).
 * @param {TotpVerifyOptions} [options] - Verification options (`window` defaults to `1`).
 * @throws {RangeError} If configuration options (`digits`, `period`, `algorithm`, `time`, `window`) are invalid.
 */
export async function verify(
  code: string,
  secret: string,
  options: TotpVerifyOptions = {}
): Promise<boolean> {
  const {
    time = Math.floor(Date.now() / 1000),
    window = 1,
    digits = 6,
    period = 30,
    algorithm = 'SHA-1',
  } = options;

  assertOptions(digits, period, algorithm, time, window);

  if (
    typeof code !== 'string' ||
    code.length !== digits ||
    !/^\d+$/.test(code)
  ) {
    return false;
  }

  let keyBytes: Uint8Array;
  try {
    keyBytes = decodeBase32(secret);
  } catch {
    return false;
  }

  if (keyBytes.byteLength < MIN_SECRET_BYTES) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign']
  );

  const baseCounter = Math.floor(time / period);
  let matched = 0;

  for (let offset = -window; offset <= window; offset++) {
    const step = baseCounter + offset;
    if (step < 0) {
      continue;
    }
    const candidate = await computeHotp(key, step, digits);
    if (timingSafeEqualAscii(code, candidate)) {
      matched |= 1;
    }
  }

  return matched === 1;
}
