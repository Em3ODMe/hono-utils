import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ThreatAlertError } from '@/middleware/sanitization/classes/ThreatAlertError';
import type { SecurityAlert } from '@/middleware/sanitization/types';
import { safeDecode, sanitizeValue } from '@/middleware/sanitization/utils';

describe('sanitizeValue', () => {
  it('returns a valid result for clean values', () => {
    const result = sanitizeValue('hello world 123', { schema: z.string() });

    expect(result.valid).toBe(true);
    expect(result.value).toBe('hello world 123');
    expect(result.threat).toBeUndefined();
    expect(result.issues).toBeUndefined();
    expect(result.zodIssues).toBeUndefined();
  });

  describe('threat detection', () => {
    it.each([
      ['XSS', '<script>alert(1)</script>'],
      ['XSS', '<img src=x onerror=alert(1)>'],
      ['SQL_INJECTION', "' OR 1=1 --"],
      ['SQL_INJECTION', '; DROP TABLE users'],
      ['PATH_TRAVERSAL', '../../etc/passwd'],
      ['COMMAND_INJECTION', '$(whoami)'],
      ['NOSQL_INJECTION', '{$ne: null}'],
      ['CONTROL_CHAR', 'line1\u0000line2'],
    ])('detects %s in %j', (expected, input) => {
      const result = sanitizeValue(input, { schema: z.unknown() });

      expect(result.valid).toBe(false);
      expect(result.threat).toBe(expected);
    });

    it('stops scanning at the first threat found in the value', () => {
      const result = sanitizeValue(
        { a: 'ok', b: '<script>', c: 'DROP TABLE' },
        { schema: z.unknown() }
      );

      // XSS is the first pattern in THREAT_PATTERNS (most common first)
      expect(result.threat).toBe('XSS');
    });

    it('detects threats in nested arrays', () => {
      const result = sanitizeValue(['fine', '../etc/passwd'], {
        schema: z.unknown(),
      });

      expect(result.threat).toBe('PATH_TRAVERSAL');
    });

    it('detects NoSQL operator keys', () => {
      const result = sanitizeValue(
        { $where: 'true', name: 'ok' },
        { schema: z.unknown() }
      );

      expect(result.threat).toBe('NOSQL_INJECTION');
    });

    it('skips the remaining validation when a threat is found', () => {
      const result = sanitizeValue(
        '<script>',
        { maxLength: 3, schema: z.string() },
        false
      );

      expect(result.valid).toBe(false);
      expect(result.threat).toBe('XSS');
      // length & schema were not evaluated
      expect(result.issues).toBeUndefined();
      expect(result.zodIssues).toBeUndefined();
    });
  });

  describe('decoding (params)', () => {
    it('detects threats in URI-encoded values and returns the decoded value', () => {
      const result = sanitizeValue(
        '%3Cscript%3Ealert(1)',
        { schema: z.unknown() },
        true
      );

      expect(result.threat).toBe('XSS');
      expect(result.value).toBe('<script>alert(1)');
    });

    it('detects double-encoded payloads', () => {
      const result = sanitizeValue(
        '%253Cscript%253E',
        { schema: z.unknown() },
        true
      );

      expect(result.threat).toBe('XSS');
    });

    it('does not run the decoded regex twice when decoding is a no-op', () => {
      const result = sanitizeValue(
        '../etc/passwd',
        { schema: z.unknown() },
        true
      );

      expect(result.threat).toBe('PATH_TRAVERSAL');
    });
  });

  describe('validation issues (never threats)', () => {
    it('rejects undefined through a non-optional schema', () => {
      const result = sanitizeValue(undefined, { schema: z.string() });

      expect(result.valid).toBe(false);
      expect(result.threat).toBeUndefined();
      expect(result.issues).toEqual(['SCHEMA_VALIDATION_FAILED']);
    });

    it('accepts undefined through an optional schema', () => {
      const result = sanitizeValue(undefined, {
        schema: z.string().optional(),
      });

      expect(result.valid).toBe(true);
      expect(result.value).toBeUndefined();
    });

    it('flags LENGTH_EXCEEDED for strings over maxLength', () => {
      const result = sanitizeValue('12345', {
        maxLength: 3,
        schema: z.string(),
      });

      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(['LENGTH_EXCEEDED']);
    });

    it('flags LENGTH_EXCEEDED for strings under minLength', () => {
      const result = sanitizeValue('ab', { minLength: 3, schema: z.string() });

      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(['LENGTH_EXCEEDED']);
    });

    it('flags SCHEMA_VALIDATION_FAILED for strings failing a regex schema', () => {
      const result = sanitizeValue('hello123', {
        schema: z.string().regex(/^[a-z]+$/),
      });

      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(['SCHEMA_VALIDATION_FAILED']);
    });

    it('flags SCHEMA_VALIDATION_FAILED and collects zod issues', () => {
      const result = sanitizeValue('not-a-number', {
        schema: z.coerce.number(),
      });

      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(['SCHEMA_VALIDATION_FAILED']);
      expect(result.zodIssues?.length).toBeGreaterThan(0);
    });

    it('coerces and returns the parsed value on schema success', () => {
      const result = sanitizeValue('42', { schema: z.coerce.number() });

      expect(result.valid).toBe(true);
      expect(result.value).toBe(42);
    });

    it('does not run the schema check when length fails', () => {
      const result = sanitizeValue('WAYTOOLONG', {
        maxLength: 3,
        schema: z.coerce.number(),
      });

      expect(result.issues).toEqual(['LENGTH_EXCEEDED']);
      expect(result.zodIssues).toBeUndefined();
    });
  });

  describe('normalization', () => {
    it('trims and strips control characters from clean strings', () => {
      const result = sanitizeValue('  hello\u0000  ', {
        normalize: true,
        schema: z.string(),
      });

      // control characters are a threat, so they are flagged before trimming
      expect(result.threat).toBe('CONTROL_CHAR');
    });

    it('trims whitespace-only padding when no control chars are present', () => {
      const result = sanitizeValue('  hello  ', {
        normalize: true,
        schema: z.string(),
      });

      expect(result.valid).toBe(true);
      expect(result.value).toBe('hello');
    });
  });
});

describe('safeDecode', () => {
  it('decodes a single encoding pass', () => {
    expect(safeDecode('%3Cscript%3E')).toBe('<script>');
  });

  it('decodes double-encoded strings up to maxPasses', () => {
    expect(safeDecode('%253Cscript%253E')).toBe('<script>');
  });

  it('returns the input unchanged when there is nothing to decode', () => {
    expect(safeDecode('plain-text')).toBe('plain-text');
  });

  it('returns the input unchanged on invalid encoding', () => {
    expect(safeDecode('100%')).toBe('100%');
  });
});

describe('ThreatAlertError', () => {
  const alert: SecurityAlert = {
    source: 'param',
    fieldName: 'id',
    rawValue: "' OR 1=1 --",
    decodedValue: "' OR 1=1 --",
    threat: 'SQL_INJECTION',
  };
  const result = sanitizeValue("' OR 1=1 --", { schema: z.string() });

  it('is an Error with a descriptive message', () => {
    const error = new ThreatAlertError(alert, result);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ThreatAlertError');
    expect(error.message).toBe('Threat detected in param "id": SQL_INJECTION');
  });

  it('exposes the alert and the sanitize result', () => {
    const error = new ThreatAlertError(alert, result);

    expect(error.alert).toBe(alert);
    expect(error.result).toBe(result);
  });
});
