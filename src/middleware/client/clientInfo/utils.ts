import type { Context } from 'hono';
import { UAParser } from 'ua-parser-js';
import type { LoggerFunctions } from '@/middleware/logging/withLogger/types';
import type {
  CFData,
  ClientInfoConfig,
  ClientInfoEnv,
  UserAgentData,
} from './types';

/**
 * Shared extraction logic. `logger` is `undefined` when logging is disabled
 * (`useLogger: false`), in which case every log call is a no-op.
 */
export const extractClientInfo = async (
  c: Context<ClientInfoEnv>,
  logger: LoggerFunctions | undefined,
  config: ClientInfoConfig | undefined
): Promise<void> => {
  const { env, req, set } = c;

  if (!req.raw.cf) {
    throw new Error('Cloudflare data is not available');
  }

  logger?.debug('Retrieving hash secret from environment');
  const hashSecret = env[config?.hashSecretBinding ?? 'HASH_SECRET'] as
    | string
    | undefined;

  if (!hashSecret) {
    throw new Error('Hash secret is not available');
  }

  const {
    latitude,
    longitude,
    city,
    country,
    continent,
    colo,
    asn,
    isEUCountry,
    region,
    regionCode,
    postalCode,
    timezone,
  } = req.raw.cf as CFData;

  logger?.debug('Forming cloudflare client data object');
  const cf = {
    latitude,
    longitude,
    city,
    country,
    continent,
    colo,
    asn,
    isEUCountry: Boolean(isEUCountry),
    region,
    regionCode,
    postalCode,
    timezone,
  };

  logger?.debug('Parsing user agent');
  const userAgent = req.raw.headers.get('user-agent') ?? 'Unknown';
  const parser = new UAParser(userAgent);
  const userAgentParsed = parser.getResult();

  const { browser, device, engine, os, cpu } = userAgentParsed;

  const ua: UserAgentData = {
    browser: {
      name: browser.name ?? 'Unknown',
      version: browser.version ?? 'Unknown',
    },
    device: {
      model: device.model ?? 'Unknown',
      vendor: device.vendor ?? 'Unknown',
      type: device.type ?? 'desktop',
    },
    engine: {
      name: engine.name ?? 'Unknown',
      version: engine.version ?? 'Unknown',
    },
    os: {
      name: os.name ?? 'Unknown',
      version: os.version ?? 'Unknown',
    },
    cpu: cpu.architecture ?? 'Unknown',
  };

  logger?.debug('Getting ip address');
  const ip = req.raw.headers.get('CF-Connecting-IP');

  if (!ip) {
    throw new Error('Connecting IP is not available');
  }

  const clientContent = { ...cf, ...ua, ip };

  logger?.debug('Setting client data into context');
  set('client', {
    ...clientContent,
    userAgent,
    securityHash: config?.createSecurityHashString
      ? await config?.createSecurityHashString(clientContent, env)
      : 'unset',
  });
  logger?.info('Client data variable set');
};
