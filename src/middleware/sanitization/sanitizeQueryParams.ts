import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';
import type {
  InferRulesInputMap,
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
 * Query parameter sanitization middleware. Validates query params against
 * sanitize rules and exposes strongly-typed `c.var.getQueryParams()`.
 *
 * Query values always arrive as strings (percent-decoded once by the router);
 * double-encoded payloads are decoded before scanning.
 *
 * Detected threats throw `ThreatAlertError` (processed in `app.onError`) by
 * default, or `HTTPException(400)` when `options.badRequestOnFailure` is
 * `true`. Plain validation failures (length, schema) are never treated as
 * threats and always throw `HTTPException(400)`.
 *
 * A missing query param is passed to the schema as `undefined`; use an
 * optional schema (e.g. `z.string().optional()`) to accept it.
 *
 * @param rules - Map of query param names to sanitize rules
 * @param options - Optional failure behavior (`badRequestOnFailure`)
 */
export function sanitizeQueryParams<
  TRules extends Record<string, SanitizeRule>,
>(rules: TRules, options?: SanitizeOptions) {
  type InputQuery = InferRulesInputMap<TRules, string>;
  type ExtractedQuery = InferRulesMap<TRules, string>;

  return defineMiddleware<
    {
      Variables: {
        getQueryParams: () => ExtractedQuery;
      };
    },
    string,
    {
      in: { query: InputQuery };
      out: { query: ExtractedQuery };
    }
  >(async (c, next) => {
    const extracted: Record<string, unknown> = {};

    for (const [fieldName, rule] of Object.entries(rules)) {
      const rawValue = c.req.query(fieldName);
      const result = sanitizeValue(rawValue, rule, true);

      if (!result.valid) {
        if (result.threat) {
          const alert: SecurityAlert = {
            source: 'query',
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

    const frozen = Object.freeze(extracted) as ExtractedQuery;
    c.set('getQueryParams', () => frozen);
    await next();
  });
}
