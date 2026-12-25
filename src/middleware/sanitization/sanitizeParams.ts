import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';
import type {
  InferRulesMap,
  SanitizeOptions,
  SanitizeRule,
  SecurityAlert,
} from './types';
import {
  rejectThreat,
  safeDecode,
  sanitizeValue,
  validationFailureMessage,
} from './utils';

/**
 * @description
 * URL parameter sanitization middleware. Validates URL params against
 * sanitize rules and exposes strongly-typed `c.var.getParams()`.
 *
 * Detected threats throw `ThreatAlertError` (processed in `app.onError`) by
 * default, or `HTTPException(400)` when `options.badRequestOnFailure` is
 * `true`. Plain validation failures (length, schema) are never treated as
 * threats and always throw `HTTPException(400)`.
 *
 * A missing param is passed to the schema as `undefined`; use an optional
 * schema (e.g. `z.string().optional()`) to accept it.
 *
 * @param rules - Map of URL param names to sanitize rules
 * @param options - Optional failure behavior (`badRequestOnFailure`)
 */
export function sanitizeParams<TRules extends Record<string, SanitizeRule>>(
  rules: TRules,
  options?: SanitizeOptions
) {
  type ExtractedParams = InferRulesMap<TRules, string>;

  return defineMiddleware<{
    Variables: {
      getParams: () => ExtractedParams;
    };
  }>(async (c, next) => {
    const extracted: Record<string, unknown> = {};

    for (const [fieldName, rule] of Object.entries(rules)) {
      const rawValue = c.req.param(fieldName);
      const result = sanitizeValue(rawValue, rule, true);

      if (!result.valid) {
        if (result.threat) {
          const alert: SecurityAlert = {
            source: 'param',
            fieldName,
            rawValue,
            decodedValue:
              typeof rawValue === 'string' ? safeDecode(rawValue) : rawValue,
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

    const frozen = Object.freeze(extracted) as ExtractedParams;
    c.set('getParams', () => frozen);
    await next();
  });
}
