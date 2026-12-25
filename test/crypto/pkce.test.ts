import { describe, expect, it } from 'vitest';
import * as PKCE from '@/crypto/pkce';
import { encodeBase64Url } from '@/crypto/random';

describe('PKCE Module (RFC 7636)', () => {
  it('matches RFC 7636 Appendix B test vector', async () => {
    const rfcOctets = new Uint8Array([
      116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187,
      186, 22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141,
      121,
    ]);
    const expectedVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

    expect(encodeBase64Url(rfcOctets)).toBe(expectedVerifier);
    await expect(PKCE.challenge(expectedVerifier)).resolves.toBe(
      expectedChallenge
    );
    await expect(
      PKCE.verify(expectedVerifier, expectedChallenge)
    ).resolves.toBe(true);
  });

  it('generates a 43-character verifier and verifies round-trip', async () => {
    const verifier = PKCE.generateVerifier();
    expect(verifier).toHaveLength(43);
    expect(verifier).toMatch(/^[A-Za-z0-9\-_]{43}$/);

    const codeChallenge = await PKCE.challenge(verifier);
    expect(codeChallenge).toHaveLength(43);

    await expect(PKCE.verify(verifier, codeChallenge)).resolves.toBe(true);
  });

  it('accepts all RFC 7636 §4.1 unreserved characters (- . _ ~) up to 128 chars', async () => {
    const verifier = `${'A1-._~'.repeat(20)}abcdefgh`; // 128 chars
    expect(verifier).toHaveLength(128);
    const ch = await PKCE.challenge(verifier);
    await expect(PKCE.verify(verifier, ch)).resolves.toBe(true);
  });

  it('rejects verifiers shorter than 43 or longer than 128 characters', async () => {
    await expect(PKCE.challenge('a'.repeat(42))).rejects.toThrow(RangeError);
    await expect(PKCE.challenge('a'.repeat(129))).rejects.toThrow(RangeError);
    await expect(PKCE.verify('a'.repeat(42), 'abc')).rejects.toThrow(
      RangeError
    );
  });

  it('rejects verifiers containing characters outside RFC 7636 §4.1', async () => {
    const invalidChars = ['+', '/', '=', ' ', '$', '😊'];
    for (const ch of invalidChars) {
      const badVerifier = 'a'.repeat(42) + ch;
      await expect(PKCE.challenge(badVerifier)).rejects.toThrow(RangeError);
      await expect(PKCE.verify(badVerifier, 'challenge')).rejects.toThrow(
        RangeError
      );
    }
  });

  it('returns false on tampered or malformed challenges', async () => {
    const verifier = PKCE.generateVerifier();
    const validChallenge = await PKCE.challenge(verifier);
    const tampered =
      (validChallenge[0] === 'A' ? 'B' : 'A') + validChallenge.slice(1);

    await expect(PKCE.verify(verifier, tampered)).resolves.toBe(false);
    await expect(PKCE.verify(verifier, '')).resolves.toBe(false);
    await expect(PKCE.verify(verifier, 'not-valid-base64url!')).resolves.toBe(
      false
    );
    await expect(PKCE.verify(verifier, 'short')).resolves.toBe(false);
  });
});
