import { base64url, decodeBase64Url, encodeBase64Url } from './random';

/**
 * RFC 7636 §4.1 code verifier grammar: 43–128 unreserved URI characters
 * (`ALPHA / DIGIT / "-" / "." / "_" / "~"`).
 */
const VERIFIER_REGEX = /^[A-Za-z0-9\-._~]{43,128}$/;

function assertValidVerifier(verifier: string): void {
  if (typeof verifier !== 'string' || !VERIFIER_REGEX.test(verifier)) {
    throw new RangeError(
      'verifier must be 43–128 characters from [A-Za-z0-9-._~] per RFC 7636 §4.1'
    );
  }
}

/**
 * Generates a cryptographically random PKCE code verifier (32 random bytes
 * encoded as a 43-character unpadded Base64url string).
 */
export function generateVerifier(): string {
  return base64url(32);
}

/**
 * Computes the S256 PKCE code challenge (`BASE64URL(SHA256(ASCII(verifier)))`)
 * per RFC 7636 §4.2.
 *
 * @param {string} verifier - Code verifier matching RFC 7636 §4.1 (43–128 chars).
 * @throws {RangeError} If `verifier` does not conform to RFC 7636 §4.1.
 */
export async function challenge(verifier: string): Promise<string> {
  assertValidVerifier(verifier);

  const bytes = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return encodeBase64Url(new Uint8Array(digest));
}

/**
 * Verifies a PKCE `verifier` against an S256 `expectedChallenge` using a
 * constant-time byte comparison.
 *
 * @param {string} verifier - Code verifier matching RFC 7636 §4.1.
 * @param {string} expectedChallenge - Base64url-encoded S256 code challenge.
 * @throws {RangeError} If `verifier` does not conform to RFC 7636 §4.1.
 */
export async function verify(
  verifier: string,
  expectedChallenge: string
): Promise<boolean> {
  const computedChallenge = await challenge(verifier);

  if (typeof expectedChallenge !== 'string' || expectedChallenge.length === 0) {
    return false;
  }

  let left: Uint8Array;
  let right: Uint8Array;
  try {
    left = decodeBase64Url(computedChallenge);
    right = decodeBase64Url(expectedChallenge);
  } catch {
    return false;
  }

  if (left.byteLength !== right.byteLength) {
    return false;
  }

  // Plain constant-time byte comparison. Web Crypto (`SubtleCrypto`) exposes
  // no `timingSafeEqual` in any runtime, and `node:crypto.timingSafeEqual` is
  // Node-only — this package is Workers-first. The compared lengths are not
  // secret (S256 challenges are always 32 bytes), so the length fast-path is safe.
  let diff = 0;
  for (let i = 0; i < left.byteLength; i++) {
    diff |= left[i] ^ right[i];
  }
  return diff === 0;
}
