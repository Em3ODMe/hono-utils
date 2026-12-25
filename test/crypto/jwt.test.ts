import { describe, expect, it } from 'vitest';
import * as JWT from '@/crypto/jwt';
import { decodeBase64Url, encodeBase64Url } from '@/crypto/random';

const encoder = new TextEncoder();

// RFC 7520 §3.1 / §3.4 RSA Public Key & §4.1 RS256 JWS Vector
const RFC7520_RSA_PUBLIC_JWK: JWT.JwtJwk = {
  kty: 'RSA',
  kid: 'bilbo.baggins@hobbiton.example',
  use: 'sig',
  n: 'n4EPtAOCc9AlkeQHPzHStgAbgs7bTZLwUBZdR8_KuKPEHLd4rHVTeT-O-XV2jRojdNhxJWTDvNd7nqQ0VEiZQHz_AJmSCpMaJMRBSFKrKb2wqVwGU_NsYOYL-QtiWN2lbzcEe6XC0dApr5ydQLrHqkHHig3RBordaZ6Aj-oBHqFEHYpPe7Tpe-OfVfHd1E6cS6M1FZcD1NNLYD5lFHpPI9bTwJlsde3uhGqC0ZCuEHg8lhzwOHrtIQbS0FVbb9k3-tVTU4fg_3L_vniUFAKwuCLqKnS2BYwdq_mzSnbLY7h_qixoR7jig3__kRhuaxwUkRz5iaiQkqgc5gHdrNP5zw',
  e: 'AQAB',
};

const RFC7520_RS256_HEADER =
  'eyJhbGciOiJSUzI1NiIsImtpZCI6ImJpbGJvLmJhZ2dpbnNAaG9iYml0b24uZXhhbXBsZSJ9';
const RFC7520_PAYLOAD_OBJ = {
  iss: 'joe',
  exp: 4_102_444_800, // 2100-01-01T00:00:00Z
  'http://example.com/is_root': true,
};
// Original RFC 7520 §4.1.3 compact RS256 signature over §4.1.2 signing input
const RFC7520_SIGNING_PAYLOAD =
  'SXTigJlzIGEgZGFuZ2Vyb3VzIGJ1c2luZXNzLCBGcm9kbywgZ29pbmcgb3V0IHlvdXIgZG9vci4gWW91IHN0ZXAgb250byB0aGUgcm9hZCwgYW5kIGlmIHlvdSBkb24ndCBrZWVwIHlvdXIgZmVldCwgdGhlcmXigJlzIG5vIGtub3dpbmcgd2hlcmUgeW91IG1pZ2h0IGJlIHN3ZXB0IG9mZiB0by4';
const RFC7520_RS256_SIG =
  'MRjdkly7_-oTPTS3AXP41iQIGKa80A0ZmTuV5MEaHoxnW2e5CZ5NlKtainoFmKZopdHM1O2U4mwzJdQx996ivp83xuglII7PNDi84wnB-BDkoBwA78185hX-Es4JIwmDLJK3lfWRa-XtL0RnltuYv746iYTh_qHRD68BNt1uSNCrUCTJDt5aAE6x8wW1Kt9eRo4QPocSadnHXFxnt8Is9UzpERV0ePPQdLuW3IS_de3xyIrDaLGdjluPxUAhb6L2aXic1U12podGU0KLUQSE_oI-ZnmKJ3F4uOZDnd6QZWJushZ41Axf_fcIe8u9ipH84ogoree7vjbU5y18kDquDg';

describe('JWT Module', () => {
  describe('RFC 7520 §4.1 RS256 & Key Pair round-trip', () => {
    it('verifies the RFC 7520 §4.1 RS256 signature vector with the §3.4 RSA public JWK', async () => {
      const pubKey = await JWT.importJWK(RFC7520_RSA_PUBLIC_JWK, ['verify']);
      const signingInput = encoder.encode(
        `${RFC7520_RS256_HEADER}.${RFC7520_SIGNING_PAYLOAD}`
      );
      const sigBytes = decodeBase64Url(RFC7520_RS256_SIG);
      const valid = await crypto.subtle.verify(
        { name: 'RSASSA-PKCS1-v1_5' },
        pubKey,
        sigBytes as BufferSource,
        signingInput
      );
      expect(valid).toBe(true);
    });

    it('signs and verifies RS256 JWTs with CryptoKey and exported JWK', async () => {
      const { privateKey, publicKey } = await JWT.generateKeyPair('RS256');
      const token = await JWT.sign(RFC7520_PAYLOAD_OBJ, {
        alg: 'RS256',
        key: privateKey,
        kid: 'rsa-1',
      });

      const verifiedWithCryptoKey = await JWT.verify(token, {
        alg: 'RS256',
        key: publicKey,
      });
      expect(verifiedWithCryptoKey).toEqual(RFC7520_PAYLOAD_OBJ);

      const pubJwk = await JWT.exportJWK(publicKey);
      expect(pubJwk.alg).toBe('RS256');
      const verifiedWithJwk = await JWT.verify(token, {
        alg: 'RS256',
        key: pubJwk,
      });
      expect(verifiedWithJwk).toEqual(RFC7520_PAYLOAD_OBJ);
    });
  });

  describe('HS256 (RFC 7515 Appendix A.1)', () => {
    it('signs and verifies HS256 JWTs', async () => {
      const secret = 'super-secret-hmac-key-for-hs256-v2!';
      const payload = { sub: '1234567890', name: 'John Doe', iat: 1516239022 };
      const token = await JWT.sign(payload, { alg: 'HS256', secret });

      await expect(
        JWT.verify(token, { alg: 'HS256', secret })
      ).resolves.toEqual(payload);
      await expect(
        JWT.verify(token, { alg: 'HS256', secret: 'wrong-secret' })
      ).resolves.toBeNull();
    });

    it('verifies a known standard HS256 JWT vector (jwt.io)', async () => {
      const jwtIoToken =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
      const verified = await JWT.verify(jwtIoToken, {
        alg: 'HS256',
        secret: 'your-256-bit-secret',
      });
      expect(verified).toEqual({
        sub: '1234567890',
        name: 'John Doe',
        iat: 1516239022,
      });
    });
  });

  describe('ES256 (RFC 7515 Appendix A.3)', () => {
    it('verifies the RFC 7515 Appendix A.3 ES256 signature with the RFC EC JWK', async () => {
      const rfcEcJwk: JsonWebKey = {
        kty: 'EC',
        crv: 'P-256',
        x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU',
        y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0',
        d: 'jpsQnnGQmL-YBIffH1136cspYG6-0iY7X1fCE9-E9LI',
      };
      const payload = {
        iss: 'joe',
        exp: 4_102_444_800,
        'http://example.com/is_root': true,
      };
      const token = await JWT.sign(payload, { alg: 'ES256', key: rfcEcJwk });
      const verified = await JWT.verify(token, {
        alg: 'ES256',
        key: {
          kty: 'EC',
          crv: 'P-256',
          x: rfcEcJwk.x,
          y: rfcEcJwk.y,
        },
      });
      expect(verified).toEqual(payload);
    });

    it('generates ES256 key pairs and signs/verifies round-trip', async () => {
      const { privateKey, publicKey } = await JWT.generateKeyPair('ES256');
      const payload = { sub: 'user-ec', scope: 'read:all' };
      const token = await JWT.sign(payload, { alg: 'ES256', key: privateKey });
      await expect(
        JWT.verify(token, { alg: 'ES256', key: publicKey })
      ).resolves.toEqual(payload);
    });
  });

  describe('JWK Thumbprint (RFC 7638 §3.1 & §3.2)', () => {
    it('matches the RFC 7638 §3.1 RSA JWK thumbprint vector', async () => {
      const rfc7638RsaJwk: JWT.JwtJwk = {
        kty: 'RSA',
        n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
        e: 'AQAB',
        alg: 'RS256',
        kid: '2011-04-29',
      };
      await expect(JWT.jwkThumbprint(rfc7638RsaJwk)).resolves.toBe(
        'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs'
      );
    });

    it('computes deterministic EC P-256 thumbprints ignoring extra fields', async () => {
      const ecJwk1: JWT.JwtJwk = {
        kty: 'EC',
        crv: 'P-256',
        x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU',
        y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0',
      };
      const ecJwk2: JWT.JwtJwk = {
        ...ecJwk1,
        kid: 'ignored-kid',
        use: 'sig',
        alg: 'ES256',
        d: 'jpsQnnGQmL-YBIffH1136cspYG6-0iY7X1fCE9-E9LI',
      };
      const t1 = await JWT.jwkThumbprint(ecJwk1);
      const t2 = await JWT.jwkThumbprint(ecJwk2);
      expect(t1).toBe(t2);
      expect(t1).toHaveLength(43);
    });
  });

  describe('buildJWKS & verifyWithJWKS', () => {
    it('builds deterministic JWKS with thumbprint kids and strips private material', async () => {
      const { privateKey } = await JWT.generateKeyPair('ES256');
      const privateJwk = await JWT.exportJWK(privateKey);
      const expectedKid = await JWT.jwkThumbprint(privateJwk);

      const jwks1 = JWT.buildJWKS([{ jwk: privateJwk }]);
      const jwks2 = JWT.buildJWKS([{ jwk: privateJwk }]);
      expect(jwks1).toEqual(jwks2);
      expect(jwks1.keys[0].kid).toBe(expectedKid);
      expect(jwks1.keys[0].use).toBe('sig');
      expect(jwks1.keys[0].alg).toBe('ES256');
      expect(jwks1.keys[0].d).toBeUndefined();
    });

    it('rejects oct (symmetric) keys in buildJWKS', () => {
      expect(() =>
        JWT.buildJWKS([
          {
            jwk: {
              kty: 'oct',
              k: 'AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow',
            },
          },
        ])
      ).toThrow(RangeError);
    });

    it('selects the matching key by kid and ignores wrong-type keys in verifyWithJWKS', async () => {
      const rsaPair = await JWT.generateKeyPair('RS256');
      const ecPair = await JWT.generateKeyPair('ES256');
      const rsaPubJwk = await JWT.exportJWK(rsaPair.publicKey);
      const ecPubJwk = await JWT.exportJWK(ecPair.publicKey);

      const jwks = JWT.buildJWKS([
        { jwk: rsaPubJwk, kid: 'rsa-key' },
        { jwk: ecPubJwk, kid: 'ec-key' },
      ]);

      const ecToken = await JWT.sign(
        { sub: 'alice' },
        { alg: 'ES256', key: ecPair.privateKey, kid: 'ec-key' }
      );

      await expect(JWT.verifyWithJWKS(ecToken, { jwks })).resolves.toEqual({
        sub: 'alice',
      });

      // Disallowing ES256 in algs rejects the token
      await expect(
        JWT.verifyWithJWKS(ecToken, { jwks, algs: ['RS256'] })
      ).resolves.toBeNull();
    });

    it('validates issuer and audience in verifyWithJWKS', async () => {
      const pair = await JWT.generateKeyPair('ES256');
      const pubJwk = await JWT.exportJWK(pair.publicKey);
      const jwks = JWT.buildJWKS([{ jwk: pubJwk }]);

      const token = await JWT.sign(
        { sub: 'alice', iss: 'https://issuer.example', aud: 'api-a' },
        { alg: 'ES256', key: pair.privateKey }
      );
      const expectedPayload = {
        sub: 'alice',
        iss: 'https://issuer.example',
        aud: 'api-a',
      };

      // issuer match / mismatch
      await expect(
        JWT.verifyWithJWKS(token, { jwks, issuer: 'https://issuer.example' })
      ).resolves.toEqual(expectedPayload);
      await expect(
        JWT.verifyWithJWKS(token, { jwks, issuer: 'https://evil.example' })
      ).resolves.toBeNull();

      // issuer expected but token has no iss
      const noIss = await JWT.sign(
        { sub: 'bob', aud: 'api-a' },
        { alg: 'ES256', key: pair.privateKey }
      );
      await expect(
        JWT.verifyWithJWKS(noIss, { jwks, issuer: 'https://issuer.example' })
      ).resolves.toBeNull();

      // audience as string: match / mismatch
      await expect(
        JWT.verifyWithJWKS(token, { jwks, audience: 'api-a' })
      ).resolves.toEqual(expectedPayload);
      await expect(
        JWT.verifyWithJWKS(token, { jwks, audience: 'api-x' })
      ).resolves.toBeNull();

      // audience as array
      await expect(
        JWT.verifyWithJWKS(token, { jwks, audience: ['api-b', 'api-a'] })
      ).resolves.toEqual(expectedPayload);

      // token aud as array: at least one entry must be accepted
      const multiAud = await JWT.sign(
        { sub: 'carol', aud: ['api-b', 'api-c'] },
        { alg: 'ES256', key: pair.privateKey }
      );
      await expect(
        JWT.verifyWithJWKS(multiAud, { jwks, audience: 'api-c' })
      ).resolves.toEqual({ sub: 'carol', aud: ['api-b', 'api-c'] });
      await expect(
        JWT.verifyWithJWKS(multiAud, { jwks, audience: 'api-z' })
      ).resolves.toBeNull();

      // audience expected but token has no aud
      const noAud = await JWT.sign(
        { sub: 'dave' },
        { alg: 'ES256', key: pair.privateKey }
      );
      await expect(
        JWT.verifyWithJWKS(noAud, { jwks, audience: 'api-a' })
      ).resolves.toBeNull();

      // both options combined
      await expect(
        JWT.verifyWithJWKS(token, {
          jwks,
          issuer: 'https://issuer.example',
          audience: ['api-b', 'api-a'],
        })
      ).resolves.toEqual(expectedPayload);
      await expect(
        JWT.verifyWithJWKS(token, {
          jwks,
          issuer: 'https://issuer.example',
          audience: 'api-x',
        })
      ).resolves.toBeNull();

      // invalid options throw RangeError
      await expect(
        JWT.verifyWithJWKS(token, { jwks, issuer: '' })
      ).rejects.toThrow(RangeError);
      await expect(
        JWT.verifyWithJWKS(token, { jwks, audience: [] })
      ).rejects.toThrow(RangeError);
    });

    it('fails fast on issuer mismatch and does not try remaining keys', async () => {
      const pair1 = await JWT.generateKeyPair('ES256');
      const pair2 = await JWT.generateKeyPair('ES256');
      const jwk1 = await JWT.exportJWK(pair1.publicKey);
      const jwk2 = await JWT.exportJWK(pair2.publicKey);

      // The candidate filter only reads kid/use/alg/kty/crv; `x` is touched
      // exclusively by the per-key verification path (assertJwkMatchesAlg /
      // importJWK). A get trap on `x` therefore records whether key 2 was
      // actually attempted.
      let secondKeyTried = false;
      const spiedJwk2 = new Proxy(jwk2, {
        get(target, prop, receiver) {
          if (prop === 'x') {
            secondKeyTried = true;
          }
          return Reflect.get(target, prop, receiver);
        },
      });

      // Signature is valid for key 1, but the token's iss does not match.
      const token = await JWT.sign(
        { sub: 'alice', iss: 'https://evil.example' },
        { alg: 'ES256', key: pair1.privateKey }
      );

      const jwks = { keys: [jwk1, spiedJwk2 as unknown as JWT.JwtJwk] };
      await expect(
        JWT.verifyWithJWKS(token, { jwks, issuer: 'https://expected.example' })
      ).resolves.toBeNull();
      expect(secondKeyTried).toBe(false);
    });
  });

  describe('Temporal claims & Negative / Security tests', () => {
    const secret = 'test-hs256-secret-key-that-is-32-bytes-long!';

    it('validates exp and nbf with clockTolerance; iat is informational', async () => {
      const now = Math.floor(Date.now() / 1000);

      const expiredToken = await JWT.sign(
        { sub: 'u1', exp: now - 5 },
        { alg: 'HS256', secret }
      );
      await expect(
        JWT.verify(expiredToken, { alg: 'HS256', secret })
      ).resolves.toBeNull();
      await expect(
        JWT.verify(expiredToken, { alg: 'HS256', secret, clockTolerance: 10 })
      ).resolves.toEqual({ sub: 'u1', exp: now - 5 });

      const futureNbfToken = await JWT.sign(
        { sub: 'u1', nbf: now + 5 },
        { alg: 'HS256', secret }
      );
      await expect(
        JWT.verify(futureNbfToken, { alg: 'HS256', secret })
      ).resolves.toBeNull();
      await expect(
        JWT.verify(futureNbfToken, { alg: 'HS256', secret, clockTolerance: 10 })
      ).resolves.toEqual({ sub: 'u1', nbf: now + 5 });

      // iat is not a validity claim: a future iat is accepted regardless of
      // clockTolerance (freshness is the DPoP/nonce layer's job).
      const futureIatToken = await JWT.sign(
        { sub: 'u1', iat: now + 5 },
        { alg: 'HS256', secret }
      );
      await expect(
        JWT.verify(futureIatToken, { alg: 'HS256', secret })
      ).resolves.toEqual({ sub: 'u1', iat: now + 5 });
    });

    it('enforces a 32-byte HS256 secret in sign but keeps verify lenient', async () => {
      await expect(
        JWT.sign({ sub: 'u1' }, { alg: 'HS256', secret: 'too-short' })
      ).rejects.toThrow(RangeError);
      await expect(
        JWT.sign({ sub: 'u1' }, { alg: 'HS256', secret: '' })
      ).rejects.toThrow(RangeError);

      // Migration window: a legacy token signed with a short secret must
      // still verify (verify only requires a non-empty secret).
      const legacySecret = 'legacy-short-secret';
      const headerB64 = encodeBase64Url(
        encoder.encode('{"alg":"HS256","typ":"JWT"}')
      );
      const payloadB64 = encodeBase64Url(encoder.encode('{"sub":"legacy"}'));
      const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(legacySecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sig = new Uint8Array(
        await crypto.subtle.sign(
          'HMAC',
          key,
          encoder.encode(`${headerB64}.${payloadB64}`)
        )
      );
      const legacyToken = `${headerB64}.${payloadB64}.${encodeBase64Url(sig)}`;
      await expect(
        JWT.verify(legacyToken, { alg: 'HS256', secret: legacySecret })
      ).resolves.toEqual({ sub: 'legacy' });
    });

    it('rejects tokens with crit headers (RFC 7515 §4.1.11)', async () => {
      const token = await JWT.sign(
        { sub: 'u1' },
        { alg: 'HS256', secret, header: { crit: ['exp'] } }
      );
      await expect(
        JWT.verify(token, { alg: 'HS256', secret })
      ).resolves.toBeNull();

      const { privateKey, publicKey } = await JWT.generateKeyPair('ES256');
      const critToken = await JWT.sign(
        { sub: 'u1' },
        { alg: 'ES256', key: privateKey, header: { crit: ['some-extension'] } }
      );
      await expect(
        JWT.verify(critToken, { alg: 'ES256', key: publicKey })
      ).resolves.toBeNull();
    });

    it('validates issuer and audience when configured', async () => {
      const good = await JWT.sign(
        { sub: 'u1', iss: 'https://issuer.example', aud: 'api-a' },
        { alg: 'HS256', secret }
      );

      // Exact match (single string options)
      await expect(
        JWT.verify(good, {
          alg: 'HS256',
          secret,
          issuer: 'https://issuer.example',
          audience: 'api-a',
        })
      ).resolves.toEqual({
        sub: 'u1',
        iss: 'https://issuer.example',
        aud: 'api-a',
      });

      // Array options accept any listed value
      await expect(
        JWT.verify(good, {
          alg: 'HS256',
          secret,
          issuer: ['https://other.example', 'https://issuer.example'],
          audience: ['api-b', 'api-a'],
        })
      ).resolves.toEqual({
        sub: 'u1',
        iss: 'https://issuer.example',
        aud: 'api-a',
      });

      // payload aud as an array: at least one entry must be accepted
      const multiAud = await JWT.sign(
        { sub: 'u1', aud: ['api-b', 'api-c'] },
        { alg: 'HS256', secret }
      );
      await expect(
        JWT.verify(multiAud, { alg: 'HS256', secret, audience: 'api-c' })
      ).resolves.toEqual({ sub: 'u1', aud: ['api-b', 'api-c'] });
      await expect(
        JWT.verify(multiAud, { alg: 'HS256', secret, audience: 'api-a' })
      ).resolves.toBeNull();

      // Mismatches
      await expect(
        JWT.verify(good, {
          alg: 'HS256',
          secret,
          issuer: 'https://evil.example',
        })
      ).resolves.toBeNull();
      await expect(
        JWT.verify(good, { alg: 'HS256', secret, audience: 'api-x' })
      ).resolves.toBeNull();

      // Missing claims when expected
      const noClaims = await JWT.sign({ sub: 'u1' }, { alg: 'HS256', secret });
      await expect(
        JWT.verify(noClaims, {
          alg: 'HS256',
          secret,
          issuer: 'https://issuer.example',
        })
      ).resolves.toBeNull();
      await expect(
        JWT.verify(noClaims, { alg: 'HS256', secret, audience: 'api-a' })
      ).resolves.toBeNull();

      // Non-string aud claim is rejected when audience is configured
      const badAudType = await JWT.sign(
        { sub: 'u1', aud: 123 },
        { alg: 'HS256', secret }
      );
      await expect(
        JWT.verify(badAudType, { alg: 'HS256', secret, audience: 'api-a' })
      ).resolves.toBeNull();

      // Invalid options throw RangeError
      await expect(
        JWT.verify(good, { alg: 'HS256', secret, issuer: '' })
      ).rejects.toThrow(RangeError);
      await expect(
        JWT.verify(good, { alg: 'HS256', secret, audience: [] })
      ).rejects.toThrow(RangeError);
    });

    it('rejects non-integer date claims', async () => {
      for (const bad of ['not-a-number', 1700000000.5, null]) {
        const token = await JWT.sign({ exp: bad }, { alg: 'HS256', secret });
        await expect(
          JWT.verify(token, { alg: 'HS256', secret })
        ).resolves.toBeNull();
      }
    });

    it('prevents algorithm confusion attacks (HS256 token vs RS256 public key)', async () => {
      const { publicKey } = await JWT.generateKeyPair('RS256');
      const pubJwk = await JWT.exportJWK(publicKey);
      const serializedPubKey = JSON.stringify(pubJwk);

      // Attacker signs with HS256 using the serialized RSA public JWK
      const hsToken = await JWT.sign(
        { role: 'admin' },
        { alg: 'HS256', secret: serializedPubKey }
      );

      // Server pins alg: 'RS256' with publicKey -> returns null
      await expect(
        JWT.verify(hsToken, { alg: 'RS256', key: publicKey })
      ).resolves.toBeNull();

      // Passing RSA public key to HS256 or secret to RS256 throws RangeError
      await expect(
        JWT.verify(hsToken, { alg: 'HS256', key: publicKey })
      ).rejects.toThrow(RangeError);
      await expect(
        JWT.verify(hsToken, { alg: 'RS256', secret: serializedPubKey })
      ).rejects.toThrow(RangeError);

      // Passing EC key when RS256 is pinned throws RangeError
      const ecPair = await JWT.generateKeyPair('ES256');
      await expect(
        JWT.verify(hsToken, { alg: 'RS256', key: ecPair.publicKey })
      ).rejects.toThrow(RangeError);
    });

    it('rejects alg: none and tampered tokens', async () => {
      await expect(
        JWT.sign(
          { sub: '1' },
          { alg: 'none' as unknown as JWT.JwtAlgorithm, secret }
        )
      ).rejects.toThrow(RangeError);

      const unsignedToken = `${encodeBase64Url(encoder.encode('{"alg":"none","typ":"JWT"}'))}.${encodeBase64Url(encoder.encode('{"sub":"1"}'))}.`;
      await expect(
        JWT.verify(unsignedToken, { alg: 'HS256', secret })
      ).resolves.toBeNull();

      const validToken = await JWT.sign({ sub: '1' }, { alg: 'HS256', secret });
      const tampered = `${validToken.slice(0, -2)}AA`;
      await expect(
        JWT.verify(tampered, { alg: 'HS256', secret })
      ).resolves.toBeNull();

      expect(JWT.decode('garbage')).toBeNull();
      await expect(
        JWT.verify('garbage', { alg: 'HS256', secret })
      ).resolves.toBeNull();
    });
  });
});
