import type { HonoLoggerVariables } from '@/middleware/logging/logger/types';

export type HonoIsBotVariables = {
  isBot: boolean;
};

export type IsBotEnv = {
  Variables: HonoIsBotVariables & HonoLoggerVariables;
};
