import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';
import type {
  InferRulesInputMap,
  InferRulesMap,
  SanitizeOptions,
  SanitizeRule,
  SecurityAlert,
} from './types';
import { rejectThreat, sanitizeValue, validationFailureMessage } from './utils';

/**
 * @description
 * JSON body sanitization middleware. Validates JSON body fields against
 * sanitize rules, exposes strongly-typed `c.var.getJson()` and preserves
 * Hono RPC (`hc`) input types.
 *
 * A malformed JSON body is a plain data failure: it throws
 * `HTTPException(400, { message: 'Malformed JSON' })`.
 * Detected threats throw `ThreatAlertError` (processed in `app.onError`) by
 * default, or `HTTPException(400)` when `options.badRequestOnFailure` is
 * `true`. Plain validation failures (length, schema) are never treated as
 * threats and always throw `HTTPException(400)`.
 *
 * A missing body field is passed to the schema as `undefined`; use an
 * optional schema (e.g. `z.string().optional()`) to accept it.
 *
 * @param rules - Map of JSON body field names to sanitize rules
 * @param options - Optional failure behavior (`badRequestOnFailure`)
 */
export function sanitizeJson<TRules extends Record<string, SanitizeRule>>(
  rules: TRules,
  options?: SanitizeOptions
) {
  type InputJson = InferRulesInputMap<TRules, unknown>;
  type ExtractedJson = InferRulesMap<TRules, unknown>;

  return defineMiddleware<
    {
      Variables: {
        getJson: () => ExtractedJson;
      };
    },
    string,
    {
      in: { json: InputJson };
      out: { json: ExtractedJson };
    }
  >(async (c, next) => {
    let body: Record<string, unknown>;

    try {
      const parsed = await c.req.json();
      if (
        parsed === null ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed)
      ) {
        throw new Error('JSON root must be an object');
      }
      body = parsed as Record<string, unknown>;
    } catch {
      throw new HTTPException(400, { message: 'Malformed JSON' });
    }

    const extracted: Record<string, unknown> = {};

    for (const [fieldName, rule] of Object.entries(rules)) {
      const rawValue = body[fieldName];
      const result = sanitizeValue(rawValue, rule, false);

      if (!result.valid) {
        if (result.threat) {
          const alert: SecurityAlert = {
            source: 'json',
            fieldName,
            rawValue,
            decodedValue: rawValue,
            threat: result.threat,
          };

          rejectThreat(alert, result, options?.badRequestOnFailure === true);
        }

        throw new HTTPException(400, {
          message: validationFailureMessage(fieldName, result),
        });
      }

      extracted[fieldName] = result.value;
    }

    const frozen = Object.freeze(extracted) as ExtractedJson;
    c.set('getJson', () => frozen);
    await next();
  });
}
