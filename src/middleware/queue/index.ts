import { defineMiddleware } from 'hono/handler';
import type { QueueHandler } from '@/queue';
import type { DataShape } from '@/queue/types';
import type {
  QueueBindingKeys,
  QueueFinalizationContext,
  QueueMiddlewareBindings,
  QueueMiddlewareVariables,
} from './types';
import { resolveQueueBinding } from './utils';

export type { QueueMiddlewareBindings, QueueMiddlewareVariables };

/**
 * Middleware to initialize a Queue producer and attach it to the Hono context.
 * @description
 * This middleware manages Cloudflare Queue interactions. If `callOnFinalization` is
 * provided, it is invoked after the request has been processed (post-`next()`),
 * receiving the queue producer and the Hono context's `get` and `env` helpers.
 * @param [options.name] - The name of the Queue binding defined in your `wrangler.toml`.
 * Optional: when omitted, the single Queue binding available in the environment is
 * auto-detected. Required when the environment has multiple Queue bindings.
 * @param options.queueHandler - An instance of your custom QueueHandler.
 * @param [options.callOnFinalization] - Optional: A callback invoked after the request is
 * processed. It receives the queue producer and `{ get, env }` so it can send a final
 * message and read context variables (e.g. the logger) and the environment bindings.
 * @example
 * ```ts
 * // OPTIONAL
 * app.use('*', logger({
 *  details: { instance: 'api-gateway' },
 *  parentEventIdHeader: 'parent-event-id',
 * }));
 *
 * app.use('*', queue({
 *  queueHandler: new QueueHandler(),
 *  callOnFinalization: async (producer, { get }) => {
 *    await producer('log', get('logger').dump());
 *  },
 * }));
 * ```
 */
export const queue = <
  Schema extends DataShape,
  Environment extends Record<string, unknown>,
  Context,
>({
  name,
  queueHandler,
  callOnFinalization,
}: {
  name?: QueueBindingKeys<Environment> | (string & {});
  queueHandler: QueueHandler<Schema, Environment, Context>;
  callOnFinalization?: (
    queueProducer: ReturnType<
      QueueHandler<Schema, Environment, Context>['getProducer']
    >,
    context: QueueFinalizationContext<Schema, Environment, Context>
  ) => Promise<void>;
}) =>
  defineMiddleware<{
    Bindings: QueueMiddlewareBindings<Environment>;
    Variables: QueueMiddlewareVariables<Schema, Environment, Context>;
  }>(async ({ env, set, get }, next) => {
    const resolved = resolveQueueBinding(env, name);

    if (!resolved) {
      throw new Error(
        name
          ? `Queue environment variable ${name} is not defined`
          : 'No queue binding is available in the environment'
      );
    }

    const { key: bindingKey, queue: queueEnv } = resolved;

    const language = get('language') as unknown as string | undefined;

    const logger = get('logger');

    let parentEventId: string | undefined;

    if (logger) {
      parentEventId = logger?.eventId;
    }

    const producer = queueHandler.getProducer(queueEnv, {
      parentEventId,
      language,
    });
    set(bindingKey, producer);

    await next();

    if (callOnFinalization) {
      await callOnFinalization(producer, { get, env });
    }
  });
