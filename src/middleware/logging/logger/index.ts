import { createLogger, type RootPayload } from 'hierarchical-area-logger';
import { defineMiddleware } from 'hono/handler';
import type {
  HonoLoggerVariables,
  LoggerConfig,
  LoggerEnvironment,
  LoggerResolveContext,
} from './types';

export type { HonoLoggerVariables };

/**
 * Logger middleware
 *
 * @description
 * Sets up a `hierarchical-area-logger` for the request and injects it,
 * together with its `eventId`, into the context. Configuration values can be
 * static or resolved per request from runtime bindings (`c.env`) and from
 * variables set by middleware registered before the logger.
 *
 * @param config - Logger configuration
 * @param config.details - Metadata attached to every log entry (static or
 * resolved from bindings)
 * @param [config.parentEventIdHeader] - Header name to read the parent
 * event ID from for distributed tracing
 * @param [config.createEventId] - Event ID factory (defaults to
 * `crypto.randomUUID()`; may be async)
 * @param [config.dumpOptions] - Default options for `logger.dump()` (static
 * or resolved from bindings and variables)
 * @param [config.eventIdHeader] - Response header name that carries the
 * request `eventId` back to the client (defaults to `x-event-id`)
 *
 * @example
 * ```ts
 * app.use('*', logger({
 *   details: ({ bindings }) => ({
 *     instance: 'api-gateway',
 *     environment: bindings.ENVIRONMENT,
 *   }),
 *   parentEventIdHeader: 'parent-event-id',
 *   dumpOptions: ({ bindings }) =>
 *     bindings.ENVIRONMENT === 'production'
 *       ? { excludeLogTypes: ['debug'] }
 *       : {},
 * }));
 * ```
 */
export const logger = <
  E extends LoggerEnvironment = LoggerEnvironment,
  AdditionalDetails extends Record<string, unknown> = Record<string, unknown>,
>(
  config: LoggerConfig<AdditionalDetails, E> & { eventIdHeader?: string }
) =>
  defineMiddleware<E & { Variables: HonoLoggerVariables }>(async (c, next) => {
    const context: LoggerResolveContext<E> = {
      bindings: c.env,
      variables: c.var,
    };

    const details =
      typeof config.details === 'function'
        ? await config.details(context)
        : config.details;

    const dumpOptions =
      typeof config.dumpOptions === 'function'
        ? await config.dumpOptions(context)
        : config.dumpOptions;

    const eventId = config.createEventId
      ? await config.createEventId(details, context)
      : crypto.randomUUID();

    const logger = createLogger<AdditionalDetails>({
      details,
      expectParentEventId: !!config.parentEventIdHeader,
      parentEventId: config.parentEventIdHeader
        ? (c.req.header(config.parentEventIdHeader) ?? undefined)
        : undefined,
      path: c.req.path,
      method: c.req.method.toLowerCase() as RootPayload['method'],
      dumpOptions,
      eventId,
    });

    c.set('logger', logger);
    c.set('eventId', logger.eventId);

    c.header(config.eventIdHeader ?? 'x-event-id', logger.eventId);

    await next();
  });
