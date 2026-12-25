import { describe, expect, it } from 'vitest';
import { type HonoLoggerVariables, logger } from '@/middleware/logging/logger';
import {
  type HonoRouteLoggerVariables,
  routeLogger,
} from '@/middleware/logging/routeLogger';
import { createMiddlewareTester } from '../utils';

type Env = {
  Bindings: Record<string, unknown>;
  Variables: HonoLoggerVariables & HonoRouteLoggerVariables;
};

const details = { instance: 'routeLogger', service: 'routeLogger' };

describe(routeLogger.name, () => {
  it('should scope logs to an area named after the matched route path', async () => {
    const app = createMiddlewareTester<Env>(undefined, logger({ details }));

    app.use('*', routeLogger);

    app.get('/users/:id', (c) => {
      c.get('routeLogger')().info('Fetching user', {
        userId: c.req.param('id'),
      });

      return c.json({
        messages: c.var.logger
          .retrieveAreaEvents('/users/:id')
          .map((entry) => entry.message),
        areas: Object.keys(c.var.logger.dump()),
      });
    });

    const res = await app.request('/users/123');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      messages: ['Fetching user'],
      areas: ['root', '/users/:id'],
    });
  });

  it('should scope each route to its own area', async () => {
    const app = createMiddlewareTester<Env>(undefined, logger({ details }));

    app.use('*', routeLogger);

    app.get('/users/:id', (c) => {
      c.get('routeLogger')().info('user route');

      return c.json({ areas: Object.keys(c.var.logger.dump()) });
    });

    app.post('/orders', (c) => {
      c.get('routeLogger')().info('order route');

      return c.json({ areas: Object.keys(c.var.logger.dump()) });
    });

    const usersRes = await app.request('/users/1');
    const ordersRes = await app.request('/orders', { method: 'POST' });

    expect(usersRes.status).toBe(200);
    expect(await usersRes.json()).toEqual({ areas: ['root', '/users/:id'] });

    expect(ordersRes.status).toBe(200);
    expect(await ordersRes.json()).toEqual({ areas: ['root', '/orders'] });
  });

  it('should resolve the area from the matched route path when registered on a sub-path', async () => {
    const app = createMiddlewareTester<Env>(undefined, logger({ details }));

    app.use('/api/*', routeLogger);

    app.get('/api/users/:id', (c) => {
      c.get('routeLogger')().info('sub-path');

      return c.json({ areas: Object.keys(c.var.logger.dump()) });
    });

    const res = await app.request('/api/users/1');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ areas: ['root', '/api/users/:id'] });
  });

  it('should expose all area log methods', async () => {
    const app = createMiddlewareTester<Env>(undefined, logger({ details }));

    app.use('*', routeLogger);

    app.get('/test', (c) => {
      const log = c.get('routeLogger')();

      log.info('info message');
      log.warn('warn message');
      log.error('error message');
      log.log('log message');
      log.debug('debug message');

      const area = c.var.logger.retrieveAreaEvents('/test');

      return c.json({
        messages: area.map((entry) => entry.message),
        types: area.map((entry) => entry.type),
      });
    });

    const res = await app.request('/test');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      messages: [
        'info message',
        'warn message',
        'error message',
        'log message',
        'debug message',
      ],
      types: ['info', 'warn', 'error', 'log', 'debug'],
    });
  });

  it('should accept Error payloads through the scoped error method', async () => {
    const app = createMiddlewareTester<Env>(undefined, logger({ details }));

    app.use('*', routeLogger);

    app.get('/test', (c) => {
      c.get('routeLogger')().error('Request failed', new Error('boom'));

      return c.json({
        payload: c.var.logger.retrieveAreaEvents('/test')[0]?.payload,
      });
    });

    const res = await app.request('/test');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      payload: {
        name: 'Error',
        message: 'boom',
        stack: expect.any(Array),
      },
    });
  });

  it('should return 500 when the logger middleware has not run first', async () => {
    const app = createMiddlewareTester<Env>(undefined, routeLogger);

    app.get('/test', (c) => c.text('ok'));

    const res = await app.request('/test');

    expect(res.status).toBe(500);
  });
});
