import { HTTPException } from 'hono/http-exception';
import type z from 'zod';
import { formatZodError } from '@/utils/formatZodError';
import { ThreatAlertError } from './classes/ThreatAlertError';
import { CONTROL_CHARS_GLOBAL_REGEX } from './constants/controlChars';
import { THREAT_PATTERNS } from './constants/threatPatterns';
import type {
  SanitizeIssue,
  SanitizeResult,
  SanitizeRule,
  SecurityAlert,
  ThreatType,
} from './types';

const SANITIZE_ISSUE_MESSAGES: Record<SanitizeIssue, string> = {
  LENGTH_EXCEEDED: 'Invalid length',
  SCHEMA_VALIDATION_FAILED: 'Invalid value',
};

/**
 * Ends the request after a detected threat:
 * - `badRequestOnFailure` -> throws `HTTPException(400)` with a generic
 *   message (threat details are never exposed)
 * - otherwise            -> throws `ThreatAlertError` (handled in `app.onError`)
 */
export function rejectThreat(
  alert: SecurityAlert,
  result: SanitizeResult,
  badRequestOnFailure: boolean
): never {
  if (badRequestOnFailure) {
    throw new HTTPException(400, { message: 'Sanitization failed' });
  }
  throw new ThreatAlertError(alert, result);
}

/**
 * Builds the `400` message for plain validation failures (no threat
 * detected). Mirrors the `formatZodError` output: `field: message, ...`.
 */
export function validationFailureMessage(
  fieldName: string,
  result: SanitizeResult
): string {
  if (result.zodIssues && result.zodIssues.length > 0) {
    return formatZodError(result.zodIssues);
  }
  return (result.issues ?? [])
    .map((issue) => `${fieldName}: ${SANITIZE_ISSUE_MESSAGES[issue]}`)
    .join(', ');
}

/**
 * Decodes a URI-encoded string up to `maxPasses` times (double-encoding
 * protection). Returns the original input if decoding fails at any pass.
 */
export function safeDecode(input: string, maxPasses = 2): string {
  let current = input;
  for (let i = 0; i < maxPasses; i++) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch {
      break;
    }
  }
  return current;
}

/**
 * Recursively scans strings, arrays, and nested objects (including keys for
 * NoSQL $ operators). Stops as soon as the first pattern matches anywhere:
 * one pattern is enough evidence of a malicious payload, so the rest of the
 * value is left unscanned.
 */
function inspectValueForThreats(
  value: unknown,
  decodeStrings: boolean,
  threat: { type?: ThreatType }
): unknown {
  // A threat was already found somewhere in the value — skip the rest.
  if (threat.type) {
    return value;
  }

  if (typeof value === 'string') {
    const decoded = decodeStrings ? safeDecode(value) : value;
    for (const { type, regex } of THREAT_PATTERNS) {
      if (
        regex.test(value) ||
        (decodeStrings && decoded !== value && regex.test(decoded))
      ) {
        threat.type = type;
        break;
      }
    }
    return decoded;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      inspectValueForThreats(item, decodeStrings, threat)
    );
  }

  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (!threat.type) {
        for (const { type, regex } of THREAT_PATTERNS) {
          if (regex.test(k)) {
            threat.type = type;
            break;
          }
        }
      }
      out[k] = inspectValueForThreats(v, decodeStrings, threat);
    }
    return out;
  }

  return value;
}

export function sanitizeValue<T = unknown>(
  rawValue: unknown,
  rule: SanitizeRule<T>,
  decodeStrings = false
): SanitizeResult<T> {
  const issues = new Set<SanitizeIssue>();

  // 1. Inspect for malicious payloads first; stops at the first hit.
  const threat: { type?: ThreatType } = {};
  const decoded = inspectValueForThreats(rawValue, decodeStrings, threat);

  // A threat rejects the value outright — skip the remaining checks.
  if (threat.type) {
    return {
      valid: false,
      value: decoded as T,
      threat: threat.type,
    };
  }

  // 2. Optional normalization (strings only)
  const candidate =
    typeof decoded === 'string' && rule.normalize
      ? decoded.replace(CONTROL_CHARS_GLOBAL_REGEX, '').trim()
      : decoded;

  let finalValue: unknown = candidate;
  let zodIssues: z.core.$ZodIssue[] | undefined;

  // 3. Hard length check BEFORE Zod (ReDoS protection)
  const exceedsLength =
    typeof candidate === 'string' &&
    ((rule.maxLength !== undefined && candidate.length > rule.maxLength) ||
      (rule.minLength !== undefined && candidate.length < rule.minLength));

  if (exceedsLength) {
    issues.add('LENGTH_EXCEEDED');
  } else {
    // 4. Zod validation & coercion (missing values arrive as undefined and
    //    are handled by the schema: optional schemas accept them)
    const parsed = rule.schema.safeParse(candidate);
    if (!parsed.success) {
      issues.add('SCHEMA_VALIDATION_FAILED');
      zodIssues = parsed.error.issues;
    } else {
      finalValue = parsed.data;
    }
  }

  return {
    valid: issues.size === 0,
    value: finalValue as T,
    threat: undefined,
    issues: issues.size > 0 ? Array.from(issues) : undefined,
    zodIssues,
  };
}
