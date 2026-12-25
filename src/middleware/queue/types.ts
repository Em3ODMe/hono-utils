import type { QueueHandler } from '@/queue';
import type { DataShape } from '@/queue/types';
import type { HonoLoggerVariables } from '../logging/logger';

/** Keys of the worker environment whose value is a Queue binding. */
export type QueueBindingKeys<Environment extends Record<string, unknown>> = {
  [K in keyof Environment & string]: Environment[K] extends Queue ? K : never;
}[keyof Environment & string];

/** Bindings exposed to the queue middleware and its finalization callback. */
export type QueueMiddlewareBindings<
  Environment extends Record<string, unknown>,
> = Environment & Record<string, Queue>;

/** Variables set by the queue middleware on the Hono context. */
export type QueueMiddlewareVariables<
  Schema extends DataShape,
  Environment extends Record<string, unknown>,
  Context,
> = HonoLoggerVariables &
  Record<
    string,
    ReturnType<QueueHandler<Schema, Environment, Context>['getProducer']>
  >;

/**
 * Context passed to the `callOnFinalization` callback once the request has
 * completed. `get` reads context variables (producer, logger, event ID, ...)
 * and `env` exposes the environment bindings (including the queue bindings).
 */
export type QueueFinalizationContext<
  Schema extends DataShape,
  Environment extends Record<string, unknown>,
  Context,
> = {
  get: <K extends keyof QueueMiddlewareVariables<Schema, Environment, Context>>(
    key: K
  ) => QueueMiddlewareVariables<Schema, Environment, Context>[K];
  env: QueueMiddlewareBindings<Environment>;
};
