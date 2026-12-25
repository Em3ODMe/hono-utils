import type { Logger } from 'hierarchical-area-logger';

/**
 * The scoped logging API returned by the `routeLogger` function injected into
 * the context.
 *
 * It is the area-scoped log methods (`info`, `warn`, `error`, `log`, `debug`)
 * returned by `Logger#getArea()` for the area named after the matched route's
 * path (e.g. `/users/:id`).
 */
export type RouteLoggerFunctions = ReturnType<Logger['getArea']>;

export type HonoRouteLoggerVariables = {
  routeLogger: () => RouteLoggerFunctions;
};
