import type { IncomingRequestCfPropertiesBotManagementBase } from '@cloudflare/workers-types';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { LoggerFunctions } from '@/middleware/logging/withLogger/types';
import type { IsBotEnv } from './types';

/**
 * Shared detection logic. `logger` is `undefined` when logging is disabled
 * (`useLogger: false`), in which case every log call is a no-op.
 */
export const detectBot = async (
  c: Context<IsBotEnv>,
  logger: LoggerFunctions | undefined,
  threshold: number,
  allowVerifiedBot: boolean | undefined
): Promise<void> => {
  logger?.debug('Retrieving bot management data from cloudflare data');
  const botManagement = c.req.raw.cf?.botManagement as
    | IncomingRequestCfPropertiesBotManagementBase
    | undefined;

  if (!botManagement) {
    throw new Error('botManagement is not available');
  }

  const score = botManagement?.score ?? 54;
  const verifiedBot = botManagement?.verifiedBot ?? false;

  // Determine if this request should be treated as a bot based on score,
  // allowing verified bots when configured.
  const isBotByScore = score < threshold;
  const isVerifiedAllowed = !!(allowVerifiedBot && verifiedBot);

  logger?.debug('Setting isBot variable in context', {
    isBotByScore,
    isVerifiedAllowed,
    isBot: isBotByScore,
  });

  logger?.info('isBot variable set');
  c.set('isBot', isBotByScore);

  // Block non-verified bots when score is below threshold, or when non-verified
  // bots are not allowed by configuration.
  if (isBotByScore && !isVerifiedAllowed) {
    throw new HTTPException(401, { message: 'Bot detected' });
  }
};
