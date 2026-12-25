import type {
  ClientErrorStatusCode,
  ContentfulStatusCode,
  ContentlessStatusCode,
} from 'hono/utils/http-status';

/** Statuses that may be passed to the response helpers. */
export type ResponseStatusCode = ContentfulStatusCode | ContentlessStatusCode;

export type ResponseHandlers = {
  raw: <T extends { status?: ResponseStatusCode } & Record<string, unknown>>(
    data: T
  ) => Response;
  success: <T extends object>(
    message: string,
    data?: T,
    status?: ResponseStatusCode
  ) => Response;
  successNoContent: (message: string, status?: ResponseStatusCode) => Response;
  error: (message: string, status: ClientErrorStatusCode) => never;
  websocket: (pair: InstanceType<typeof WebSocketPair>) => Response;
};

export type HonoResponseVariables = {
  res: ResponseHandlers;
};
