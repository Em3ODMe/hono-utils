import type { Logger } from 'hierarchical-area-logger';
import type { Context } from 'hono';
import type { Env } from 'hono/types';

/**
 * The scoped logging API handed to middleware wrapped with `withLogger`.
 *
 * It combines the area-scoped log methods (`info`, `warn`, `error`, `log`,
 * `debug`) returned by `Logger#getArea()` with the request logger's
 * `eventId` and the bound `dump`/`dumpFlat` helpers, so the wrapped
 * middleware can both write to its own area and inspect the whole log.
 */
export type LoggerFunctions = ReturnType<Logger['getArea']> &
  Pick<Logger, 'eventId' | 'dump' | 'dumpFlat'>;

/**
 * A middleware implementation that runs with an initialized request logger.
 *
 * It receives the Hono context and a {@link LoggerFunctions} instance scoped
 * to `middleware:${name}`. It should perform its work and return (or throw);
 * it must **not** call `next()` itself — `withLogger` calls `next()` after the
 * wrapped middleware resolves.
 */
export type WrappableMiddleware<E extends Env> = (
  c: Context<E>,
  loggerFunctions: LoggerFunctions
) => void | Promise<void>;
