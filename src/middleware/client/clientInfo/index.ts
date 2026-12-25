import { defineMiddleware } from 'hono/handler';
import { withLogger } from '@/middleware/logging';
import type { ClientInfoConfig, ClientInfoEnv } from './types';
import { extractClientInfo } from './utils';

export type { HonoClientInfoVariables } from './types';

/**
 * Hono middleware that extracts and injects comprehensive client information
 * into the request context, including geolocation data from Cloudflare and
 * parsed User-Agent details.
 * @param {Object} [config] - Optional configuration for the middleware.
 * @param {boolean} [config.useLogger] - When true, the middleware logs through
 * the request logger via `withLogger`. Requires the `logger` middleware to be
 * registered first.
 * @param {Function} [config.createSecurityHashString] - A custom function to generate the seed string
 * used for the security hash. Receives Cloudflare and User-Agent data as input.
 * When not provided, `securityHash` is set to `'unset'`.
 * @param {string} [config.hashSecretBinding] - The name of the environment variable
 * containing the hash secret. Defaults to 'HASH_SECRET'.
 * @returns {MiddlewareHandler} A Hono middleware handler.
 * @throws {Error} Throws an error if Cloudflare (`req.raw.cf`) data is missing.
 * @throws {Error} Throws an error if the `CF-Connecting-IP` header or the hash secret is unavailable.
 * @example
 * ```ts
 * const app = new Hono<{ Variables: HonoClientInfoVariables }>();
 *
 * app.use('*', clientInfo({
 *  useLogger: true // for debugging purposes
 * }));
 *
 * app.get('/me', (c) => {
 *  const client = c.get('client');
 *  return c.json({
 *    location: `${client.city}, ${client.country}`,
 *    device: client.device.type
 *  });
 * });
 * ```
 */
export const clientInfo = (config?: ClientInfoConfig) => {
  if (config?.useLogger) {
    return withLogger<ClientInfoEnv>('clientInfo', (c, logger) =>
      extractClientInfo(c, logger, config)
    );
  }

  return defineMiddleware<ClientInfoEnv>(async (c, next) => {
    await extractClientInfo(c, undefined, config);
    await next();
  });
};
