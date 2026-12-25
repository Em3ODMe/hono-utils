import type { HonoLoggerVariables } from '@/middleware/logging/logger/types';

export type CFData = {
  isEUCountry: boolean;
  latitude: string;
  longitude: string;
  city: string;
  country: Iso3166Alpha2Code | 'T1';
  continent: ContinentCode;
  region?: string;
  regionCode?: string;
  postalCode: string;
  timezone: string;
  colo: string;
  asn?: number;
};

export type UserAgentData = {
  browser: {
    name: string;
    version: string;
  };
  device: {
    model: string;
    vendor: string;
    type: UAParser.IDevice['type'] | 'desktop';
  };
  engine: {
    name: string;
    version: string;
  };
  os: {
    name: string;
    version: string;
  };
  cpu: string;
};

export type HonoClientInfoVariables = {
  client: CFData & {
    ip: string;
    userAgent: string;
    securityHash: string;
  } & UserAgentData;
};

export type ClientInfoEnv = {
  Bindings: Record<string, string>;
  Variables: HonoClientInfoVariables & HonoLoggerVariables;
};

export type ClientInfoConfig = {
  useLogger?: boolean;
  hashSecretBinding?: string;
  createSecurityHashString?: (
    content: CFData & UserAgentData & { ip: string },
    bindings: Record<string, unknown>
  ) => Promise<string>;
};
