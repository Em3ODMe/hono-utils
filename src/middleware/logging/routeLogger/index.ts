import { defineMiddleware } from 'hono/handler';
import { routePath } from 'hono/route';
import type { HonoLoggerVariables } from '../logger/types';
import type { HonoRouteLoggerVariables } from './types';

export type { HonoRouteLoggerVariables };

/**
 * Route Logger middleware
 *
 * @description
 * Requires the `logger` middleware to have run first (it reads `c.var.logger`)
 * and injects a `routeLogger` function into the context. When called, it
 * returns the request logger scoped to an area named after the matched
 * route's path (`routePath(c)` from `hono/route`), so route handlers can
 * write logs to an area derived from the route itself.
 *
 * @throws {Error} When `logger` is not initialized (the `logger` middleware
 * must be registered before the `routeLogger` middleware)
 *
 * @example
 * ```ts
 * app.use('*', logger({ details: { instance: 'api' } }));
 * app.use('*', routeLogger);
 *
 * app.get('/users/:id', (c) => {
 *   const routeLogger = c.get('routeLogger');
 *
 *   routeLogger().info('Fetching user', { userId: c.req.param('id') });
 *
 *   return c.json({ id: c.req.param('id') });
 * });
 * ```
 */
export const routeLogger = defineMiddleware<{
  Variables: HonoRouteLoggerVariables & HonoLoggerVariables;
}>(async (c, next) => {
  const logger = c.get('logger');

  if (!logger) {
    throw new Error('Logger should be initialized before middleware');
  }

  c.set('routeLogger', () => logger.getArea(routePath(c)));

  await next();
});
