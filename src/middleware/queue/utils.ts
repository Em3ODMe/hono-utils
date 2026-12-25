/**
 * Heuristic for detecting a Queue binding value: D1, KV and R2 bindings do
 * not expose `send`/`sendBatch`, so this only matches queues.
 */
export const isQueueBinding = (value: unknown): value is Queue =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { send?: unknown }).send === 'function' &&
  typeof (value as { sendBatch?: unknown }).sendBatch === 'function';

/**
 * Resolves the queue binding to use. When `name` is provided it is used
 * directly; otherwise the single Queue binding in the environment is
 * auto-detected.
 */
export const resolveQueueBinding = (
  env: Record<string, unknown>,
  name: string | undefined
): { key: string; queue: Queue } | undefined => {
  if (name) {
    const queue = env[name] as Queue | undefined;
    return queue ? { key: name, queue } : undefined;
  }

  const matches = Object.entries(env).filter(([, value]) =>
    isQueueBinding(value)
  );

  if (matches.length === 0) {
    return undefined;
  }

  if (matches.length > 1) {
    throw new Error(
      'Multiple queue bindings found in the environment, specify a queue name'
    );
  }

  const [key, queue] = matches[0];
  return { key, queue: queue as Queue };
};
