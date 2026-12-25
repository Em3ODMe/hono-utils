import { defineMiddleware } from 'hono/handler';
import type { HonoLoggerVariables } from '../logging/logger/types';
import type { HonoResponseVariables } from './types';
import { setResponseHandlers } from './utils';

export type { HonoResponseVariables };

/**
 * Response Middleware
 * @description
 * Injects a `res` object into the Hono context (`c.var.res`).
 * This ensures all outgoing responses follow a consistent schema.
 * @example
 * ```ts
 * app.use('*', response);
 * ```
 */
export const response = defineMiddleware<{
  Variables: HonoResponseVariables & HonoLoggerVariables;
}>(async (c, next) => {
  c.set('res', setResponseHandlers(c));
  await next();
});
