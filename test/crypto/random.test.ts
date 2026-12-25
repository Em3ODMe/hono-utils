import { describe, expect, it } from 'vitest';
import * as Random from '@/crypto/random';

const encoder = new TextEncoder();

describe('Random Module', () => {
  describe('RFC 4648 §10 test vectors', () => {
    const vectors: Array<{
      plain: string;
      hex: string;
      base64: string;
      base64url: string;
      base32: string;
    }> = [
      { plain: '', hex: '', base64: '', base64url: '', base32: '' },
      { plain: 'f', hex: '66', base64: 'Zg==', base64url: 'Zg', base32: 'MY' },
      {
        plain: 'fo',
        hex: '666f',
        base64: 'Zm8=',
        base64url: 'Zm8',
        base32: 'MZXQ',
      },
      {
        plain: 'foo',
        hex: '666f6f',
        base64: 'Zm9v',
        base64url: 'Zm9v',
        base32: 'MZXW6',
      },
      {
        plain: 'foob',
        hex: '666f6f62',
        base64: 'Zm9vYg==',
        base64url: 'Zm9vYg',
        base32: 'MZXW6YQ',
      },
      {
        plain: 'fooba',
        hex: '666f6f6261',
        base64: 'Zm9vYmE=',
        base64url: 'Zm9vYmE',
        base32: 'MZXW6YTB',
      },
      {
        plain: 'foobar',
        hex: '666f6f626172',
        base64: 'Zm9vYmFy',
        base64url: 'Zm9vYmFy',
        base32: 'MZXW6YTBOI',
      },
    ];

    for (const v of vectors) {
      it(`encodes and decodes "${v.plain}" across hex, base64, base64url, and base32`, () => {
        const bytes = encoder.encode(v.plain);

        expect(Random.encodeHex(bytes)).toBe(v.hex);
        expect(Random.decodeHex(v.hex)).toEqual(bytes);

        expect(Random.encodeBase64(bytes)).toBe(v.base64);
        expect(Random.decodeBase64(v.base64)).toEqual(bytes);

        expect(Random.encodeBase64Url(bytes)).toBe(v.base64url);
        expect(Random.decodeBase64Url(v.base64url)).toEqual(bytes);

        expect(Random.encodeBase32(bytes)).toBe(v.base32);
        expect(Random.decodeBase32(v.base32)).toEqual(bytes);
      });
    }

    it('correctly handles 0xfb, 0xff bytes that produce - and _ in base64url', () => {
      const bytes = new Uint8Array([0xfb, 0xff, 0xfe]);
      expect(Random.encodeBase64(bytes)).toBe('+//+');
      expect(Random.encodeBase64Url(bytes)).toBe('-__-');
      expect(Random.decodeBase64Url('-__-')).toEqual(bytes);
    });
  });

  describe('generators & output lengths', () => {
    it('Random.hex produces 2 * length lowercase hex characters', () => {
      const h16 = Random.hex(16);
      const h32 = Random.hex(32);
      expect(h16).toMatch(/^[0-9a-f]{32}$/);
      expect(h32).toMatch(/^[0-9a-f]{64}$/);
    });

    it('Random.base64 produces padded standard Base64 strings', () => {
      const b16 = Random.base64(16);
      const b32 = Random.base64(32);
      expect(b16).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(b32).toMatch(/^[A-Za-z0-9+/]{43}=$/);
      expect(Random.decodeBase64(b16)).toHaveLength(16);
      expect(Random.decodeBase64(b32)).toHaveLength(32);
    });

    it('Random.base64url produces unpadded URL-safe Base64 strings', () => {
      const u16 = Random.base64url(16);
      const u32 = Random.base64url(32);
      expect(u16).toMatch(/^[A-Za-z0-9\-_]{22}$/);
      expect(u32).toMatch(/^[A-Za-z0-9\-_]{43}$/);
      expect(Random.decodeBase64Url(u16)).toHaveLength(16);
      expect(Random.decodeBase64Url(u32)).toHaveLength(32);
    });

    it('Random.base32 produces uppercase unpadded Base32 strings', () => {
      const t20 = Random.base32(20);
      expect(t20).toMatch(/^[A-Z2-7]{32}$/);
      expect(Random.decodeBase32(t20)).toHaveLength(20);
    });
  });

  describe('distribution sanity', () => {
    it('1000 samples have no collisions or fixed-byte collapse', () => {
      const samples = new Set<string>();
      const byteZeroCounts = new Uint32Array(16);

      for (let i = 0; i < 1000; i++) {
        const val = Random.hex(16);
        samples.add(val);
        const raw = Random.decodeHex(val);
        for (let b = 0; b < 16; b++) {
          if (raw[b] === 0) {
            byteZeroCounts[b]++;
          }
        }
      }

      expect(samples.size).toBe(1000);
      for (let b = 0; b < 16; b++) {
        // A stuck byte would be 0 on all 1000 iterations
        expect(byteZeroCounts[b]).toBeLessThan(50);
      }
    });
  });

  describe('input validation', () => {
    it('throws RangeError on 0, negative, non-integer, or oversized lengths', () => {
      for (const fn of [
        Random.hex,
        Random.base64,
        Random.base64url,
        Random.base32,
      ]) {
        expect(() => fn(0)).toThrow(RangeError);
        expect(() => fn(-1)).toThrow(RangeError);
        expect(() => fn(3.5)).toThrow(RangeError);
        expect(() => fn(Number.NaN)).toThrow(RangeError);
        expect(() => fn(Number.POSITIVE_INFINITY)).toThrow(RangeError);
        expect(() => fn(65_537)).toThrow(RangeError);
      }
    });

    it('rejects malformed encoded inputs in decoders', () => {
      expect(() => Random.decodeHex('abc')).toThrow(RangeError);
      expect(() => Random.decodeHex('zzzz')).toThrow(RangeError);
      expect(() => Random.decodeBase64('a')).toThrow(RangeError);
      expect(() => Random.decodeBase64('ab!d')).toThrow(RangeError);
      expect(() => Random.decodeBase64Url('ab+d')).toThrow(RangeError);
      expect(() => Random.decodeBase32('1890')).toThrow(RangeError);
      expect(() => Random.decodeBase32('A')).toThrow(RangeError);
    });
  });
});
