import type {
  Details,
  DumpLoggerOptions,
  Logger,
} from 'hierarchical-area-logger';

export type HonoLoggerVariables = {
  logger: Logger;
  eventId: string;
};

/**
 * Minimal environment the logger middleware runs on. The middleware is
 * generic over `E`, so callers can pass their own typed `Bindings` (e.g. a
 * generated `Env`) and get type-safe access to bindings in the
 * configuration resolvers.
 */
export type LoggerEnvironment = {
  Bindings: object;
  Variables: Partial<HonoLoggerVariables>;
};

/**
 * Per-request configuration data passed to `LoggerResolvable` factories.
 *
 * `bindings` are the runtime bindings of the current request (`c.env`).
 * `variables` are the context variables set by middleware registered
 * **before** the logger middleware (e.g. `language` from `i18n`). Variables
 * set after the logger runs are not available yet at configuration time.
 */
export type LoggerResolveContext<
  E extends LoggerEnvironment = LoggerEnvironment,
> = {
  bindings: E['Bindings'];
  variables: E['Variables'];
};

/**
 * A static value or a per-request factory (possibly async) that resolves it.
 * Factories are re-evaluated on every request, which is the recommended way
 * to configure the logger from runtime bindings and context variables.
 */
export type LoggerResolvable<
  T,
  E extends LoggerEnvironment = LoggerEnvironment,
> = T | ((context: LoggerResolveContext<E>) => T | Promise<T>);

export type LoggerConfig<
  AdditionalDetails extends Record<string, unknown> = Record<string, unknown>,
  E extends LoggerEnvironment = LoggerEnvironment,
> = {
  /** Metadata attached to every log entry. May be derived from bindings. */
  details: LoggerResolvable<Details<AdditionalDetails>, E>;
  /** Header name carrying the parent event ID for distributed tracing. */
  parentEventIdHeader?: string;
  /**
   * Event ID factory, called with the resolved `details` and the resolve
   * context. Defaults to `crypto.randomUUID()`. The generated ID is passed
   * to the logger constructor, so it may be produced asynchronously.
   */
  createEventId?: (
    details: Details<AdditionalDetails>,
    context: LoggerResolveContext<E>
  ) => string | Promise<string>;
  /**
   * Default options applied on every `logger.dump()`. May be derived from
   * bindings and variables.
   */
  dumpOptions?: LoggerResolvable<DumpLoggerOptions, E>;
};
