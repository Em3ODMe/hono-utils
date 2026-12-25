import { defineMiddleware } from 'hono/handler';
import { withLogger } from '../../logging';
import type { IsBotEnv } from './types';
import { detectBot } from './utils';

export type { HonoIsBotVariables } from './types';

/**
 * Middleware to detect and optionally block requests based on Cloudflare's Bot Management score.
 * @param {Object} options - Configuration options for bot detection.
 * @param {number} [options.threshold=49] - The bot score threshold (1-100).
 * Cloudflare scores below this value are treated as bots. A lower score indicates a higher
 * probability that the request is automated.
 * @param {boolean} [options.allowVerifiedBot] - If true, the middleware strictly requires
 * bots to be "verified" (e.g., Googlebot, Bingbot).
 * Note: If this is enabled, non-verified bots will be blocked regardless of their score.
 * @param {boolean} [options.useLogger] - When true, the middleware logs through the request
 * logger via `withLogger`. Requires the `logger` middleware to be registered first.
 * @returns {MiddlewareHandler} A Hono middleware handler.
 * @throws {HTTPException} Throws a 401 "Bot detected" error if the score is below the
 * threshold or if a non-verified bot is detected when `allowVerifiedBot` is true.
 * @example
 * ```ts
 * const app = new Hono<{ Variables: HonoIsBotVariables }>();
 * // Block suspected bots with a score lower than 50
 * app.use('/api/*', isBot({ threshold: 50, allowVerifiedBot: true }));
 * ```
 */
export const isBot = ({
  threshold = 49,
  allowVerifiedBot,
  useLogger,
}: {
  useLogger?: boolean;
  threshold?: number;
  allowVerifiedBot?: boolean;
}) => {
  if (useLogger) {
    return withLogger<IsBotEnv>('isBot', (c, logger) =>
      detectBot(c, logger, threshold, allowVerifiedBot)
    );
  }

  return defineMiddleware<IsBotEnv>(async (c, next) => {
    await detectBot(c, undefined, threshold, allowVerifiedBot);
    await next();
  });
};
