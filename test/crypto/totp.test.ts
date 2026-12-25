import { describe, expect, it } from 'vitest';
import { encodeBase32 } from '@/crypto/random';
import * as TOTP from '@/crypto/totp';

const encoder = new TextEncoder();

// RFC 4226 / RFC 6238 ASCII seeds encoded to Base32
const SEED_SHA1 = encodeBase32(encoder.encode('12345678901234567890'));
const SEED_SHA256 = encodeBase32(
  encoder.encode('12345678901234567890123456789012')
);
const SEED_SHA512 = encodeBase32(
  encoder.encode(
    '1234567890123456789012345678901234567890123456789012345678901234'
  )
);

describe('TOTP Module (RFC 6238 & RFC 4226)', () => {
  describe('RFC 4226 Appendix D (HOTP counters 0–9 via TOTP period=30)', () => {
    const expected6Digit = [
      '755224',
      '287082',
      '359152',
      '969429',
      '338314',
      '254676',
      '287922',
      '162583',
      '399871',
      '520489',
    ];

    const expected8Digit = [
      '84755224',
      '94287082',
      '37359152',
      '26969429',
      '40338314',
      '68254676',
      '18287922',
      '82162583',
      '73399871',
      '45520489',
    ];

    for (let counter = 0; counter < expected6Digit.length; counter++) {
      it(`matches RFC 4226 Appendix D vector for counter ${counter}`, async () => {
        const time = counter * 30;
        await expect(
          TOTP.generateCode(SEED_SHA1, { time, digits: 6, period: 30 })
        ).resolves.toBe(expected6Digit[counter]);
        await expect(
          TOTP.generateCode(SEED_SHA1, { time, digits: 8, period: 30 })
        ).resolves.toBe(expected8Digit[counter]);
      });
    }
  });

  describe('RFC 6238 Appendix B test vectors (SHA-1, SHA-256, SHA-512)', () => {
    const vectors: Array<{
      time: number;
      alg: TOTP.TotpAlgorithm;
      secret: string;
      expected8: string;
    }> = [
      { time: 59, alg: 'SHA-1', secret: SEED_SHA1, expected8: '94287082' },
      { time: 59, alg: 'SHA-256', secret: SEED_SHA256, expected8: '46119246' },
      { time: 59, alg: 'SHA-512', secret: SEED_SHA512, expected8: '90693936' },
      {
        time: 1111111109,
        alg: 'SHA-1',
        secret: SEED_SHA1,
        expected8: '07081804',
      },
      {
        time: 1111111109,
        alg: 'SHA-256',
        secret: SEED_SHA256,
        expected8: '68084774',
      },
      {
        time: 1111111109,
        alg: 'SHA-512',
        secret: SEED_SHA512,
        expected8: '25091201',
      },
      {
        time: 1111111111,
        alg: 'SHA-1',
        secret: SEED_SHA1,
        expected8: '14050471',
      },
      {
        time: 1111111111,
        alg: 'SHA-256',
        secret: SEED_SHA256,
        expected8: '67062674',
      },
      {
        time: 1111111111,
        alg: 'SHA-512',
        secret: SEED_SHA512,
        expected8: '99943326',
      },
      {
        time: 1234567890,
        alg: 'SHA-1',
        secret: SEED_SHA1,
        expected8: '89005924',
      },
      {
        time: 1234567890,
        alg: 'SHA-256',
        secret: SEED_SHA256,
        expected8: '91819424',
      },
      {
        time: 1234567890,
        alg: 'SHA-512',
        secret: SEED_SHA512,
        expected8: '93441116',
      },
      {
        time: 2000000000,
        alg: 'SHA-1',
        secret: SEED_SHA1,
        expected8: '69279037',
      },
      {
        time: 2000000000,
        alg: 'SHA-256',
        secret: SEED_SHA256,
        expected8: '90698825',
      },
      {
        time: 2000000000,
        alg: 'SHA-512',
        secret: SEED_SHA512,
        expected8: '38618901',
      },
      {
        time: 20000000000,
        alg: 'SHA-1',
        secret: SEED_SHA1,
        expected8: '65353130',
      },
      {
        time: 20000000000,
        alg: 'SHA-256',
        secret: SEED_SHA256,
        expected8: '77737706',
      },
      {
        time: 20000000000,
        alg: 'SHA-512',
        secret: SEED_SHA512,
        expected8: '47863826',
      },
    ];

    for (const v of vectors) {
      it(`matches RFC 6238 vector at T=${v.time} (${v.alg})`, async () => {
        await expect(
          TOTP.generateCode(v.secret, {
            time: v.time,
            digits: 8,
            period: 30,
            algorithm: v.alg,
          })
        ).resolves.toBe(v.expected8);
      });
    }

    it('preserves leading zeros on 6-digit codes (050471 at T=1111111111)', async () => {
      const code = await TOTP.generateCode(SEED_SHA1, {
        time: 1111111111,
        digits: 6,
      });
      expect(code).toBe('050471');
      await expect(
        TOTP.verify('050471', SEED_SHA1, { time: 1111111111, digits: 6 })
      ).resolves.toBe(true);
    });
  });

  describe('verify window & secret normalization', () => {
    it('verifies true at steps -1, 0, +1 and false at ±2 with default window=1', async () => {
      const baseTime = 3000;
      const codeAtBase = await TOTP.generateCode(SEED_SHA1, { time: baseTime });

      // Step 0
      await expect(
        TOTP.verify(codeAtBase, SEED_SHA1, { time: baseTime })
      ).resolves.toBe(true);
      // Step -1 (verifier is 1 step ahead of code)
      await expect(
        TOTP.verify(codeAtBase, SEED_SHA1, { time: baseTime + 30 })
      ).resolves.toBe(true);
      // Step +1 (verifier is 1 step behind code)
      await expect(
        TOTP.verify(codeAtBase, SEED_SHA1, { time: baseTime - 30 })
      ).resolves.toBe(true);
      // Step +2 / -2 -> false
      await expect(
        TOTP.verify(codeAtBase, SEED_SHA1, { time: baseTime + 60 })
      ).resolves.toBe(false);
      await expect(
        TOTP.verify(codeAtBase, SEED_SHA1, { time: baseTime - 60 })
      ).resolves.toBe(false);
    });

    it('normalizes lowercase, spaces, hyphens, and = padding in secrets', async () => {
      const formatted = `  gezd-gnbv gy3t-qojq gezd-gnbv gy3t-qojq====  `;
      const code = await TOTP.generateCode(formatted, { time: 59, digits: 8 });
      expect(code).toBe('94287082');
      await expect(
        TOTP.verify('94287082', formatted, { time: 59, digits: 8 })
      ).resolves.toBe(true);
    });

    it('returns false (never throws) on malformed code or invalid secret in verify', async () => {
      await expect(TOTP.verify('', SEED_SHA1)).resolves.toBe(false);
      await expect(TOTP.verify('12345', SEED_SHA1)).resolves.toBe(false);
      await expect(TOTP.verify('1234567', SEED_SHA1)).resolves.toBe(false);
      await expect(TOTP.verify('12345a', SEED_SHA1)).resolves.toBe(false);
      await expect(TOTP.verify('123456', 'INVALID_BASE32_1890!')).resolves.toBe(
        false
      );
      await expect(TOTP.verify('123456', '')).resolves.toBe(false);
    });

    it('throws RangeError in generateCode on invalid base32 secret', async () => {
      await expect(TOTP.generateCode('INVALID_BASE32_1890!')).rejects.toThrow(
        RangeError
      );
      await expect(TOTP.generateCode('')).rejects.toThrow(RangeError);
    });

    it('enforces the RFC 4226 §4 128-bit minimum (16 decoded bytes)', async () => {
      const fifteenBytes = encodeBase32(encoder.encode('123456789012345'));
      const oneByte = encodeBase32(encoder.encode('1'));

      await expect(TOTP.generateCode(fifteenBytes)).rejects.toThrow(RangeError);
      await expect(TOTP.generateCode(oneByte)).rejects.toThrow(RangeError);

      // verify never throws: short secrets just return false
      await expect(TOTP.verify('123456', fifteenBytes)).resolves.toBe(false);
      await expect(TOTP.verify('123456', oneByte)).resolves.toBe(false);

      // exactly 16 bytes is accepted
      const sixteenBytes = encodeBase32(encoder.encode('1234567890123456'));
      const code = await TOTP.generateCode(sixteenBytes, {
        time: 59,
        digits: 6,
      });
      await expect(
        TOTP.verify(code, sixteenBytes, { time: 59, digits: 6 })
      ).resolves.toBe(true);
    });
  });

  describe('generateSecret & generateUrl', () => {
    it('generates a 32-char uppercase unpadded Base32 secret (20 bytes)', () => {
      const secret = TOTP.generateSecret();
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    });

    it('builds a properly encoded otpauth://totp/ URI', () => {
      const url = TOTP.generateUrl({
        secret: 'gezd-gnbv-gy3t-qojq-gezd-gnbv-gy3t-qojq====',
        issuer: 'ModuApps Inc',
        account: 'alice@example.com',
      });
      expect(url).toBe(
        'otpauth://totp/ModuApps%20Inc:alice%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=ModuApps%20Inc&algorithm=SHA1&digits=6&period=30'
      );
    });

    it('rejects secrets decoding to fewer than 16 bytes in generateUrl', () => {
      expect(() =>
        TOTP.generateUrl({
          secret: encodeBase32(encoder.encode('123456789012345')),
          issuer: 'MyApp',
          account: 'alice@example.com',
        })
      ).toThrow(RangeError);
    });
  });
});
