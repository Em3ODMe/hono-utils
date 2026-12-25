import type { z } from 'zod';

export interface SanitizeRule<T = unknown> {
  /** Hard upper bound checked BEFORE Zod to prevent ReDoS (strings only) */
  maxLength?: number;
  minLength?: number;
  /**
   * Zod schema for type validation & coercion. Missing values are passed to
   * the schema as `undefined`; use `schema.optional()` to accept them.
   */
  schema: z.ZodType<T>;
  /** Strip ASCII control chars & trim whitespace (strings only) */
  normalize?: boolean;
}

export type ThreatSource = 'param' | 'query' | 'json';

export type ThreatType =
  | 'SQL_INJECTION'
  | 'NOSQL_INJECTION'
  | 'XSS'
  | 'PATH_TRAVERSAL'
  | 'COMMAND_INJECTION'
  | 'CONTROL_CHAR';

/**
 * Regular input validation failures. Unlike {@link ThreatType}, these are
 * NOT security alerts: they can be false positives produced by legitimate
 * users, so they are answered with a `400` response and never recorded as
 * threats nor thrown as `ThreatAlertError`.
 */
export type SanitizeIssue = 'LENGTH_EXCEEDED' | 'SCHEMA_VALIDATION_FAILED';

export interface SecurityAlert {
  source: ThreatSource;
  fieldName: string;
  rawValue: unknown;
  decodedValue: unknown;
  /** The detected attack pattern */
  threat: ThreatType;
}

export interface SanitizeResult<T = unknown> {
  valid: boolean;
  value: T;
  /** First detected attack pattern, if any (scanning stops at the first hit) */
  threat?: ThreatType;
  /** Validation failures (never threats, never produce a SecurityAlert) */
  issues?: SanitizeIssue[];
  zodIssues?: z.core.$ZodIssue[];
}

export interface SanitizeOptions {
  /**
   * true              -> throws HTTPException(400) (plain Bad Request)
   * false | undefined -> throws ThreatAlertError (default, handled in app.onError)
   */
  badRequestOnFailure?: boolean;
}

// Output type inferred for server handlers (c.var.getParams / c.var.getJson)
export type InferRuleValue<
  TRule extends SanitizeRule,
  Default = string,
> = TRule extends { schema: infer TSchema extends z.ZodType }
  ? z.infer<TSchema>
  : Default;

export type InferRulesMap<
  TRules extends Record<string, SanitizeRule>,
  Default = string,
> = {
  [K in keyof TRules]: InferRuleValue<TRules[K], Default>;
};

// Input type inferred for Hono RPC client (hc)
export type InferRuleInput<
  TRule extends SanitizeRule,
  Default = unknown,
> = TRule extends { schema: infer TSchema extends z.ZodType }
  ? z.input<TSchema>
  : Default;

export type InferRulesInputMap<
  TRules extends Record<string, SanitizeRule>,
  Default = unknown,
> = {
  [K in keyof TRules]: InferRuleInput<TRules[K], Default>;
};
