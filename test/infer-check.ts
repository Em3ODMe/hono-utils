import { Hono } from 'hono';
import { expectTypeOf } from 'vitest';
import { z } from 'zod';
import type { SanitizeResult, SanitizeRule, SecurityAlert } from '@/middleware';
import { ThreatAlertError } from '@/middleware';
import { sanitizeParams } from '@/middleware/sanitization/sanitizeParams';

// The sanitization types are part of the public API (`hono-utils` root).
type Threat =
  | 'SQL_INJECTION'
  | 'NOSQL_INJECTION'
  | 'XSS'
  | 'PATH_TRAVERSAL'
  | 'COMMAND_INJECTION'
  | 'CONTROL_CHAR';

expectTypeOf<SecurityAlert['threat']>().toEqualTypeOf<Threat>();
expectTypeOf<SecurityAlert['fieldName']>().toEqualTypeOf<string>();
expectTypeOf<SanitizeResult<{ id: string }>['value']>().toEqualTypeOf<{
  id: string;
}>();
expectTypeOf<SanitizeRule['schema']>().toMatchTypeOf<z.ZodType>();
expectTypeOf(ThreatAlertError).toBeConstructibleWith(
  {} as SecurityAlert,
  {} as SanitizeResult
);

const typedApp = new Hono();
typedApp.get(
  '/u/:id/:page',
  sanitizeParams({
    id: { schema: z.string() },
    page: { schema: z.coerce.number() },
    tag: { schema: z.string(), normalize: true },
  }),
  (c) => {
    expectTypeOf(c.var.getParams).returns.toEqualTypeOf<{
      id: string;
      page: number;
      tag: string;
    }>();
    return c.json({});
  }
);
