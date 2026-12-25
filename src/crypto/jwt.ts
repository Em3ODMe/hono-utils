import { decodeBase64Url, encodeBase64Url } from './random';

export type JwtAlgorithm = 'HS256' | 'RS256' | 'ES256';
export type AsymmetricJwtAlgorithm = 'RS256' | 'ES256';

export type KeyUsage =
  | 'encrypt'
  | 'decrypt'
  | 'sign'
  | 'verify'
  | 'deriveKey'
  | 'deriveBits'
  | 'wrapKey'
  | 'unwrapKey';

export interface JwtJwk extends JsonWebKey {
  kid?: string;
}

export interface JwtSignOptions {
  alg: JwtAlgorithm;
  secret?: string;
  key?: CryptoKey | JwtJwk;
  kid?: string;
  header?: Record<string, unknown>;
}

export interface JwtVerifyOptions {
  alg: JwtAlgorithm;
  secret?: string;
  key?: CryptoKey | JwtJwk;
  clockTolerance?: number;
  /**
   * Expected `iss` claim (RFC 7519 §4.1.1): a single issuer or a list of
   * accepted issuers. When provided, tokens whose `iss` is missing or not in
   * the list are rejected (`null`).
   */
  issuer?: string | string[];
  /**
   * Expected `aud` claim (RFC 7519 §4.1.3): a single audience or a list of
   * accepted audiences. When provided, the token's `aud` (string or array)
   * must contain at least one accepted audience, otherwise the token is
   * rejected (`null`).
   */
  audience?: string | string[];
}

export interface JwtVerifyWithJwksOptions {
  jwks: { keys: JwtJwk[] };
  algs?: AsymmetricJwtAlgorithm[];
  clockTolerance?: number;
  /**
   * Expected `iss` claim (RFC 7519 §4.1.1): a single issuer. Validated after a
   * candidate key has verified the signature; a mismatch returns `null`
   * immediately (remaining keys are not tried).
   */
  issuer?: string;
  /**
   * Expected `aud` claim (RFC 7519 §4.1.3): a single audience or a list of
   * accepted audiences. Validated after a candidate key has verified the
   * signature; a mismatch returns `null` immediately (remaining keys are not
   * tried).
   */
  audience?: string | string[];
}

export interface JwksKeyInput {
  jwk: JwtJwk;
  kid?: string;
  use?: 'sig';
}

const VALID_ALGS: ReadonlySet<string> = new Set(['HS256', 'RS256', 'ES256']);
const VALID_ASYMMETRIC_ALGS: ReadonlySet<string> = new Set(['RS256', 'ES256']);

/**
 * Minimum HS256 secret strength (bytes) enforced by `sign`. Shorter secrets
 * are brute-forceable offline from a single captured token. `verify` is
 * intentionally lenient so tokens signed before this limit was introduced
 * still verify during the migration window.
 */
const MIN_HS256_SECRET_BYTES = 32;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Synchronous SHA-256 over a `Uint8Array`, used so `buildJWKS` can compute
 * RFC 7638 thumbprints synchronously.
 */
function sha256Sync(data: Uint8Array): Uint8Array {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = data.byteLength * 8;
  const paddedLen = Math.ceil((data.byteLength + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.byteLength] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15];
      const s0 =
        ((w15 >>> 7) | (w15 << 25)) ^
        ((w15 >>> 18) | (w15 << 14)) ^
        (w15 >>> 3);
      const w2 = w[i - 2];
      const s1 =
        ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 =
        ((e >>> 6) | (e << 26)) ^
        ((e >>> 11) | (e << 21)) ^
        ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 =
        ((a >>> 2) | (a << 30)) ^
        ((a >>> 13) | (a << 19)) ^
        ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCryptoKey(value: unknown): value is CryptoKey {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'algorithm' in value &&
    'usages' in value
  );
}

function encodeJsonBase64Url(obj: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return encodeBase64Url(bytes);
}

function decodeJsonBase64Url(segment: string): Record<string, unknown> | null {
  try {
    const bytes = decodeBase64Url(segment);
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const parsed: unknown = JSON.parse(json);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  // Plain constant-time byte comparison. Web Crypto (`SubtleCrypto`) exposes no
  // `timingSafeEqual` in any runtime (browsers, Node 18+, Cloudflare Workers),
  // and `node:crypto.timingSafeEqual` is Node-only — this package is
  // Workers-first, so the JS loop is the only portable path. The compared
  // lengths are not secret here (HMAC digests have a fixed byte length).
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function assertCryptoKeyMatchesAlg(
  key: CryptoKey,
  alg: AsymmetricJwtAlgorithm,
  expectedType: 'private' | 'public'
): void {
  if (key.type !== expectedType) {
    throw new RangeError(
      `expected a ${expectedType} CryptoKey for ${alg} (got ${key.type})`
    );
  }
  const keyAlg = key.algorithm as {
    name?: string;
    hash?: { name?: string };
    namedCurve?: string;
  };

  if (alg === 'RS256') {
    if (
      keyAlg.name !== 'RSASSA-PKCS1-v1_5' ||
      (keyAlg.hash?.name && keyAlg.hash.name !== 'SHA-256')
    ) {
      throw new RangeError(
        `key algorithm mismatch: expected RSASSA-PKCS1-v1_5 SHA-256 for RS256 (got ${keyAlg.name})`
      );
    }
  } else if (alg === 'ES256') {
    if (keyAlg.name !== 'ECDSA' || keyAlg.namedCurve !== 'P-256') {
      throw new RangeError(
        `key algorithm mismatch: expected ECDSA P-256 for ES256 (got ${keyAlg.name})`
      );
    }
  }
}

function assertJwkMatchesAlg(
  jwk: JsonWebKey,
  alg: AsymmetricJwtAlgorithm,
  requirePrivate: boolean
): void {
  if (!isPlainObject(jwk)) {
    throw new RangeError('JWK must be an object');
  }
  if (alg === 'RS256') {
    if (
      jwk.kty !== 'RSA' ||
      typeof jwk.n !== 'string' ||
      jwk.n.length === 0 ||
      typeof jwk.e !== 'string' ||
      jwk.e.length === 0 ||
      (jwk.alg !== undefined && jwk.alg !== 'RS256')
    ) {
      throw new RangeError('JWK does not match RS256 (expected RSA key)');
    }
  } else if (alg === 'ES256') {
    if (
      jwk.kty !== 'EC' ||
      jwk.crv !== 'P-256' ||
      typeof jwk.x !== 'string' ||
      jwk.x.length === 0 ||
      typeof jwk.y !== 'string' ||
      jwk.y.length === 0 ||
      (jwk.alg !== undefined && jwk.alg !== 'ES256')
    ) {
      throw new RangeError('JWK does not match ES256 (expected EC P-256 key)');
    }
  }

  if (requirePrivate && (typeof jwk.d !== 'string' || jwk.d.length === 0)) {
    throw new RangeError(`JWK must include private parameter 'd' for signing`);
  }
}

async function resolveAsymmetricKey(
  keyInput: CryptoKey | JwtJwk,
  alg: AsymmetricJwtAlgorithm,
  mode: 'sign' | 'verify'
): Promise<CryptoKey> {
  if (isCryptoKey(keyInput)) {
    assertCryptoKeyMatchesAlg(
      keyInput,
      alg,
      mode === 'sign' ? 'private' : 'public'
    );
    return keyInput;
  }

  assertJwkMatchesAlg(keyInput, alg, mode === 'sign');
  return importJWK(keyInput, [mode]);
}

function canonicalJwkString(jwk: JsonWebKey): string {
  if (!isPlainObject(jwk) || typeof jwk.kty !== 'string') {
    throw new RangeError('JWK must be an object with a kty property');
  }

  if (jwk.kty === 'RSA') {
    if (
      typeof jwk.e !== 'string' ||
      jwk.e.length === 0 ||
      typeof jwk.n !== 'string' ||
      jwk.n.length === 0
    ) {
      throw new RangeError('RSA JWK requires non-empty e and n parameters');
    }
    return JSON.stringify({ e: jwk.e, kty: 'RSA', n: jwk.n });
  }

  if (jwk.kty === 'EC') {
    if (
      typeof jwk.crv !== 'string' ||
      jwk.crv.length === 0 ||
      typeof jwk.x !== 'string' ||
      jwk.x.length === 0 ||
      typeof jwk.y !== 'string' ||
      jwk.y.length === 0
    ) {
      throw new RangeError(
        'EC JWK requires non-empty crv, x, and y parameters'
      );
    }
    return JSON.stringify({
      crv: jwk.crv,
      kty: 'EC',
      x: jwk.x,
      y: jwk.y,
    });
  }

  if (jwk.kty === 'oct') {
    if (typeof jwk.k !== 'string' || jwk.k.length === 0) {
      throw new RangeError('oct JWK requires a non-empty k parameter');
    }
    return JSON.stringify({ k: jwk.k, kty: 'oct' });
  }

  throw new RangeError(`unsupported JWK kty: ${jwk.kty}`);
}

function inferJwkAlg(jwk: JsonWebKey): JwtAlgorithm {
  if (jwk.alg === 'RS256' || jwk.alg === 'ES256' || jwk.alg === 'HS256') {
    return jwk.alg;
  }
  if (jwk.kty === 'RSA') {
    return 'RS256';
  }
  if (jwk.kty === 'EC' && jwk.crv === 'P-256') {
    return 'ES256';
  }
  if (jwk.kty === 'oct') {
    return 'HS256';
  }
  throw new RangeError('unable to infer JWT algorithm from JWK');
}

/**
 * Validates `exp` and `nbf` (RFC 7519 §4.1.4 / §4.1.5) with an optional
 * `clockTolerance` (seconds).
 *
 * `iat` (issued-at, RFC 7519 §4.1.6) is intentionally **not** validated: it is
 * an informational claim, and rejecting future `iat` values on clock skew is
 * a false-rejection hazard. Freshness enforcement (including any iat window)
 * belongs to the DPoP / nonce layer, not this library.
 */
function validateTimeClaims(
  payload: Record<string, unknown>,
  clockTolerance: number
): boolean {
  const now = Math.floor(Date.now() / 1000);

  for (const claim of ['exp', 'nbf'] as const) {
    if (claim in payload && payload[claim] !== undefined) {
      const value = payload[claim];
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        return false;
      }
    }
  }

  if (typeof payload.exp === 'number' && now - clockTolerance >= payload.exp) {
    return false;
  }

  if (typeof payload.nbf === 'number' && now + clockTolerance < payload.nbf) {
    return false;
  }

  return true;
}

/**
 * Validates the `iss` claim against the expected issuer(s), when configured.
 * The claim must be a non-empty string matching one of the accepted issuers.
 */
function validateIssuer(
  payload: Record<string, unknown>,
  issuer?: string | string[]
): boolean {
  if (issuer === undefined) {
    return true;
  }
  const claim = payload.iss;
  if (typeof claim !== 'string' || claim.length === 0) {
    return false;
  }
  return typeof issuer === 'string' ? claim === issuer : issuer.includes(claim);
}

/**
 * Validates the `aud` claim against the expected audience(s), when configured.
 * The claim may be a string or an array of strings; at least one of its
 * entries must match one of the accepted audiences.
 */
function validateAudience(
  payload: Record<string, unknown>,
  audience?: string | string[]
): boolean {
  if (audience === undefined) {
    return true;
  }
  const expected = typeof audience === 'string' ? [audience] : audience;
  const claim = payload.aud;
  if (typeof claim === 'string') {
    return expected.includes(claim);
  }
  if (
    Array.isArray(claim) &&
    claim.every((entry) => typeof entry === 'string')
  ) {
    return claim.some((entry) => expected.includes(entry));
  }
  return false;
}

/**
 * Validates the shape of a caller-supplied `issuer`/`audience` option.
 * Throws `RangeError` on invalid values (caller error — never returns `null`).
 */
function assertClaimOption(
  name: 'issuer' | 'audience',
  value: unknown,
  allowArray: boolean
): void {
  if (value === undefined) {
    return;
  }
  const valid =
    (typeof value === 'string' && value.length > 0) ||
    (allowArray &&
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((entry) => typeof entry === 'string' && entry.length > 0));
  if (!valid) {
    throw new RangeError(
      allowArray
        ? `${name} must be a non-empty string or a non-empty array of non-empty strings`
        : `${name} must be a non-empty string`
    );
  }
}

/**
 * Signs a JWT `payload` using compact JWS serialization (`header.payload.signature`).
 *
 * > [!WARNING]
 * > For `HS256`, `secret` must be **at least 32 bytes** (a 256-bit key) — shorter
 * > secrets are brute-forceable offline from a single captured token. Use a
 * > `Random.hex(32)`-style generated secret, never a user password.
 * >
 * > `verify` deliberately stays lenient (any non-empty secret) so tokens signed
 * > before this limit still verify during the migration window.
 *
 * @throws {RangeError} If `alg` is unsupported, `payload` is not an object, the
 * key/secret does not match `alg`, or an `HS256` secret is shorter than 32 bytes.
 */
export async function sign(
  payload: Record<string, unknown>,
  options: JwtSignOptions
): Promise<string> {
  if (!isPlainObject(payload)) {
    throw new RangeError('payload must be a plain object');
  }
  if (!options || !VALID_ALGS.has(options.alg)) {
    throw new RangeError('alg must be HS256, RS256, or ES256');
  }

  const { alg, secret, key, kid, header } = options;

  const finalHeader: Record<string, unknown> = {
    typ: 'JWT',
    ...(isPlainObject(header) ? header : {}),
    ...(kid !== undefined ? { kid } : {}),
    alg,
  };

  const signingInput = `${encodeJsonBase64Url(finalHeader)}.${encodeJsonBase64Url(payload)}`;
  const signingBytes = new TextEncoder().encode(signingInput);

  if (alg === 'HS256') {
    if (key !== undefined) {
      throw new RangeError('HS256 signing requires secret, not key');
    }
    if (typeof secret !== 'string' || secret.length === 0) {
      throw new RangeError('HS256 signing requires a non-empty secret');
    }
    const secretBytes = new TextEncoder().encode(secret);
    if (secretBytes.byteLength < MIN_HS256_SECRET_BYTES) {
      throw new RangeError(
        `HS256 signing requires a secret of at least ${MIN_HS256_SECRET_BYTES} bytes (got ${secretBytes.byteLength}) — shorter secrets are brute-forceable`
      );
    }
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      secretBytes,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', hmacKey, signingBytes);
    return `${signingInput}.${encodeBase64Url(new Uint8Array(sig))}`;
  }

  if (secret !== undefined) {
    throw new RangeError(`${alg} signing requires key, not secret`);
  }
  if (!key) {
    throw new RangeError(`${alg} signing requires a private key`);
  }

  const cryptoKey = await resolveAsymmetricKey(key, alg, 'sign');
  const signParams =
    alg === 'RS256'
      ? { name: 'RSASSA-PKCS1-v1_5' }
      : { name: 'ECDSA', hash: 'SHA-256' };

  const sig = await crypto.subtle.sign(signParams, cryptoKey, signingBytes);
  return `${signingInput}.${encodeBase64Url(new Uint8Array(sig))}`;
}

/**
 * Verifies a compact JWT against a pinned `alg` and key/secret, and validates
 * `exp` and `nbf` claims when present (`iat` is informational and not checked).
 *
 * When `issuer` and/or `audience` options are provided, the `iss`/`aud` claims
 * are validated against them (RFC 7519 §4.1.1 / §4.1.3) and mismatches return
 * `null`. Without these options the claims are not checked.
 *
 * Returns `null` on malformed tokens, signature mismatch, algorithm header
 * mismatch, `crit` headers (RFC 7515 §4.1.11 — no critical extensions are
 * supported), failed temporal claims, or failed issuer/audience checks.
 * Throws `RangeError` when caller-supplied options/key types are missing or
 * incompatible with the pinned `alg` (algorithm-confusion guard).
 *
 * **Caller responsibilities:** `jti` and any custom claims are returned as-is
 * and are **not** validated. HS256 secrets are intentionally not
 * strength-checked here (only non-empty) so tokens signed before the 32-byte
 * minimum was introduced still verify during the migration window.
 */
export async function verify(
  token: string,
  options: JwtVerifyOptions
): Promise<Record<string, unknown> | null> {
  if (!options || !VALID_ALGS.has(options.alg)) {
    throw new RangeError('alg must be HS256, RS256, or ES256');
  }

  const { alg, secret, key, clockTolerance = 0, issuer, audience } = options;

  if (!Number.isFinite(clockTolerance) || clockTolerance < 0) {
    throw new RangeError('clockTolerance must be a non-negative finite number');
  }

  assertClaimOption('issuer', issuer, true);
  assertClaimOption('audience', audience, true);

  let cryptoKey: CryptoKey;
  if (alg === 'HS256') {
    if (key !== undefined) {
      throw new RangeError('HS256 verification requires secret, not key');
    }
    if (typeof secret !== 'string' || secret.length === 0) {
      throw new RangeError('HS256 verification requires a non-empty secret');
    }
    cryptoKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  } else {
    if (secret !== undefined) {
      throw new RangeError(`${alg} verification requires key, not secret`);
    }
    if (!key) {
      throw new RangeError(`${alg} verification requires a public key`);
    }
    cryptoKey = await resolveAsymmetricKey(key, alg, 'verify');
  }

  if (typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    return null;
  }

  const header = decodeJsonBase64Url(headerB64);
  const payload = decodeJsonBase64Url(payloadB64);
  if (!header || !payload) {
    return null;
  }

  if (header.alg !== alg) {
    return null;
  }

  // RFC 7515 §4.1.11: reject tokens declaring unsupported critical headers.
  if ('crit' in header) {
    return null;
  }

  let sigBytes: Uint8Array;
  try {
    sigBytes = decodeBase64Url(sigB64);
  } catch {
    return null;
  }
  if (sigBytes.byteLength === 0) {
    return null;
  }

  const signingBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);

  if (alg === 'HS256') {
    const expected = new Uint8Array(
      await crypto.subtle.sign('HMAC', cryptoKey, signingBytes)
    );
    if (!timingSafeEqualBytes(expected, sigBytes)) {
      return null;
    }
  } else {
    const verifyParams =
      alg === 'RS256'
        ? { name: 'RSASSA-PKCS1-v1_5' }
        : { name: 'ECDSA', hash: 'SHA-256' };
    try {
      const ok = await crypto.subtle.verify(
        verifyParams,
        cryptoKey,
        sigBytes as BufferSource,
        signingBytes
      );
      if (!ok) {
        return null;
      }
    } catch {
      return null;
    }
  }

  if (!validateTimeClaims(payload, clockTolerance)) {
    return null;
  }

  if (!validateIssuer(payload, issuer)) {
    return null;
  }

  if (!validateAudience(payload, audience)) {
    return null;
  }

  return payload;
}

/**
 * Decodes a JWT's header and payload **without** verifying its signature.
 * Intended only for pre-verification inspection (e.g., reading `kid` or `iss`).
 */
export function decode(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
} | null {
  if (typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return null;
  }

  const header = decodeJsonBase64Url(parts[0]);
  const payload = decodeJsonBase64Url(parts[1]);
  if (!header || !payload) {
    return null;
  }

  return { header, payload };
}

/**
 * Generates an extractable Web Crypto key pair for `RS256` (RSA 2048) or `ES256` (P-256).
 *
 * @throws {RangeError} If `alg` is not `'RS256'` or `'ES256'`.
 */
export async function generateKeyPair(
  alg: AsymmetricJwtAlgorithm
): Promise<CryptoKeyPair> {
  if (alg === 'RS256') {
    return (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
  }

  if (alg === 'ES256') {
    return (await crypto.subtle.generateKey(
      {
        name: 'ECDSA',
        namedCurve: 'P-256',
      },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
  }

  throw new RangeError('alg must be RS256 or ES256');
}

/**
 * Exports a `CryptoKey` as a `JsonWebKey` with normalized `alg` metadata.
 */
export async function exportJWK(key: CryptoKey): Promise<JwtJwk> {
  if (!isCryptoKey(key)) {
    throw new RangeError('key must be a CryptoKey');
  }
  const jwk = (await crypto.subtle.exportKey('jwk', key)) as JwtJwk;
  const keyAlg = key.algorithm as { name?: string; namedCurve?: string };

  if (!jwk.alg) {
    if (keyAlg.name === 'RSASSA-PKCS1-v1_5') {
      jwk.alg = 'RS256';
    } else if (keyAlg.name === 'ECDSA' && keyAlg.namedCurve === 'P-256') {
      jwk.alg = 'ES256';
    } else if (keyAlg.name === 'HMAC') {
      jwk.alg = 'HS256';
    }
  }

  return jwk;
}

/**
 * Imports a `JsonWebKey` into a `CryptoKey` for the requested `usage`.
 *
 * @throws {RangeError} If the JWK is malformed, uses an unsupported key type/curve, or lacks private material when `'sign'` is requested.
 */
export async function importJWK(
  jwk: JwtJwk,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  if (!isPlainObject(jwk) || typeof jwk.kty !== 'string') {
    throw new RangeError('jwk must be a valid JsonWebKey object');
  }
  if (!Array.isArray(usage) || usage.length === 0) {
    throw new RangeError('usage must be a non-empty array of KeyUsage');
  }

  const wantsSign = usage.includes('sign');
  const wantsVerify = usage.includes('verify');

  // Clone and sanitize key_ops so Web Crypto doesn't reject RFC JWKs whose
  // key_ops metadata is absent or differs from the caller's usage.
  const sanitizedJwk: JsonWebKey = { ...jwk };
  delete sanitizedJwk.key_ops;

  if (jwk.kty === 'RSA') {
    assertJwkMatchesAlg(jwk, 'RS256', wantsSign);
    if (wantsVerify && !wantsSign) {
      delete sanitizedJwk.d;
      delete sanitizedJwk.p;
      delete sanitizedJwk.q;
      delete sanitizedJwk.dp;
      delete sanitizedJwk.dq;
      delete sanitizedJwk.qi;
      delete sanitizedJwk.oth;
    }
    return crypto.subtle.importKey(
      'jwk',
      sanitizedJwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      true,
      usage
    );
  }

  if (jwk.kty === 'EC') {
    assertJwkMatchesAlg(jwk, 'ES256', wantsSign);
    if (wantsVerify && !wantsSign) {
      delete sanitizedJwk.d;
    }
    return crypto.subtle.importKey(
      'jwk',
      sanitizedJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      usage
    );
  }

  if (jwk.kty === 'oct') {
    if (
      typeof jwk.k !== 'string' ||
      jwk.k.length === 0 ||
      (jwk.alg !== undefined && jwk.alg !== 'HS256')
    ) {
      throw new RangeError('oct JWK does not match HS256');
    }
    return crypto.subtle.importKey(
      'jwk',
      sanitizedJwk,
      { name: 'HMAC', hash: 'SHA-256' },
      true,
      usage
    );
  }

  throw new RangeError(`unsupported JWK kty: ${jwk.kty}`);
}

/**
 * Computes the RFC 7638 JWK SHA-256 thumbprint (Base64url-encoded).
 *
 * @throws {RangeError} If `jwk` is missing required RFC 7638 members.
 */
export async function jwkThumbprint(jwk: JwtJwk): Promise<string> {
  const canonical = canonicalJwkString(jwk);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return encodeBase64Url(new Uint8Array(digest));
}

function jwkThumbprintSync(jwk: JwtJwk): string {
  const canonical = canonicalJwkString(jwk);
  const bytes = new TextEncoder().encode(canonical);
  return encodeBase64Url(sha256Sync(bytes));
}

/**
 * Builds a public JSON Web Key Set (`{ keys: [...] }`) per RFC 7517.
 * Each entry defaults `kid` to its RFC 7638 thumbprint and `use` to `'sig'`,
 * and strips any private key parameters so the result is safe to serve publicly.
 *
 * Symmetric (`oct`) keys are **rejected** (throws `RangeError`): a public JWKS
 * endpoint must only expose asymmetric keys, and silently dropping `k` would
 * produce a broken entry. Fail fast at deploy time instead.
 *
 * @throws {RangeError} If `keys` is not an array, an entry lacks a `jwk`
 * object, or a JWK has an unsupported `kty` (including `oct`).
 */
export function buildJWKS(keys: JwksKeyInput[]): {
  keys: JwtJwk[];
} {
  if (!Array.isArray(keys)) {
    throw new RangeError('keys must be an array');
  }

  const out = keys.map((entry) => {
    if (!isPlainObject(entry) || !isPlainObject(entry.jwk)) {
      throw new RangeError('each JWKS entry must contain a jwk object');
    }
    const { jwk, kid, use = 'sig' } = entry;
    if (jwk.kty === 'oct') {
      throw new RangeError(
        'buildJWKS rejects oct (symmetric) keys — a public JWKS must only expose asymmetric (RSA/EC) keys'
      );
    }
    const resolvedKid = kid ?? jwkThumbprintSync(jwk);
    const alg = inferJwkAlg(jwk);

    const publicJwk: JwtJwk = { ...jwk };
    delete publicJwk.d;
    delete publicJwk.p;
    delete publicJwk.q;
    delete publicJwk.dp;
    delete publicJwk.dq;
    delete publicJwk.qi;
    delete publicJwk.oth;
    delete publicJwk.k;

    return {
      ...publicJwk,
      kid: resolvedKid,
      use,
      alg,
    };
  });

  return { keys: out };
}

/**
 * Verifies a JWT against a JSON Web Key Set (`jwks`).
 * Selects keys by `kid` when present on the token header, otherwise tries all
 * keys whose key type matches the token's algorithm (within `options.algs`).
 *
 * When `issuer` and/or `audience` options are provided, the `iss`/`aud` claims
 * are validated **once, after a candidate key has verified the signature**,
 * and a mismatch returns `null` immediately — remaining keys are not tried.
 * The claims are key-independent, so retrying would only waste CPU and could
 * mask a confused-issuer token.
 *
 * @throws {RangeError} If `jwks`/`algs`/`clockTolerance`/`issuer`/`audience`
 * options are invalid (caller error).
 */
export async function verifyWithJWKS(
  token: string,
  options: JwtVerifyWithJwksOptions
): Promise<Record<string, unknown> | null> {
  if (
    !options ||
    !isPlainObject(options.jwks) ||
    !Array.isArray(options.jwks.keys)
  ) {
    throw new RangeError('jwks must be an object with a keys array');
  }

  const algs: AsymmetricJwtAlgorithm[] = options.algs ?? ['RS256', 'ES256'];
  if (
    !Array.isArray(algs) ||
    algs.length === 0 ||
    algs.some((a) => !VALID_ASYMMETRIC_ALGS.has(a))
  ) {
    throw new RangeError(
      'algs must be a non-empty array of RS256 and/or ES256'
    );
  }

  if (
    options.clockTolerance !== undefined &&
    (!Number.isFinite(options.clockTolerance) || options.clockTolerance < 0)
  ) {
    throw new RangeError('clockTolerance must be a non-negative finite number');
  }

  assertClaimOption('issuer', options.issuer, false);
  assertClaimOption('audience', options.audience, true);

  const decoded = decode(token);
  if (!decoded) {
    return null;
  }

  const tokenAlg = decoded.header.alg;
  if (
    typeof tokenAlg !== 'string' ||
    !algs.includes(tokenAlg as AsymmetricJwtAlgorithm)
  ) {
    return null;
  }
  const pinnedAlg = tokenAlg as AsymmetricJwtAlgorithm;
  const tokenKid =
    typeof decoded.header.kid === 'string' && decoded.header.kid.length > 0
      ? decoded.header.kid
      : undefined;

  const candidates = options.jwks.keys.filter((jwk) => {
    if (!isPlainObject(jwk)) {
      return false;
    }
    if (tokenKid !== undefined && jwk.kid !== tokenKid) {
      return false;
    }
    if (jwk.use !== undefined && jwk.use !== 'sig') {
      return false;
    }
    if (jwk.alg !== undefined && jwk.alg !== pinnedAlg) {
      return false;
    }
    if (pinnedAlg === 'RS256') {
      return jwk.kty === 'RSA';
    }
    return jwk.kty === 'EC' && jwk.crv === 'P-256';
  });

  for (const candidate of candidates) {
    let payload: Record<string, unknown> | null;
    try {
      payload = await verify(token, {
        alg: pinnedAlg,
        key: candidate,
        clockTolerance: options.clockTolerance,
      });
    } catch {
      // Ignore malformed candidate keys and try the next matching key
      continue;
    }
    if (payload === null) {
      continue;
    }

    // The signature verified against this key. `iss`/`aud` are key-independent:
    // validate them once and fail fast instead of retrying the remaining keys.
    if (
      !validateIssuer(payload, options.issuer) ||
      !validateAudience(payload, options.audience)
    ) {
      return null;
    }

    return payload;
  }

  return null;
}
