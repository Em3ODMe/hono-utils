import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ThreatAlertError } from '@/middleware/sanitization/classes/ThreatAlertError';
import { sanitizeParams } from '@/middleware/sanitization/sanitizeParams';

type App = Hono;

const setupApp = (): { app: App; alerts: ThreatAlertError[] } => {
  const alerts: ThreatAlertError[] = [];
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof ThreatAlertError) {
      alerts.push(err);
      return c.json({ message: err.message }, 403);
    }
    if (err instanceof HTTPException) {
      return err.getResponse();
    }
    return c.text('internal error', 500);
  });

  return { app, alerts };
};

describe('sanitizeParams', () => {
  let app: App;
  let alerts: ThreatAlertError[];

  beforeEach(() => {
    ({ app, alerts } = setupApp());
  });

  it('passes valid params through and exposes them via getParams()', async () => {
    app.get(
      '/u/:id',
      sanitizeParams({ id: { schema: z.string().uuid() } }),
      (c) => c.json(c.var.getParams())
    );

    const res = await app.request('/u/123e4567-e89b-12d3-a456-426614174000');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: '123e4567-e89b-12d3-a456-426614174000',
    });
  });

  it('types getParams() from the rule schemas', () => {
    const typedApp = new Hono();
    typedApp.get(
      '/u/:id/:page',
      sanitizeParams({
        id: { schema: z.string() },
        page: { schema: z.coerce.number() },
        tag: { schema: z.string(), normalize: true },
      }),
      (c) => {
        expectTypeOf(c.var.getParams).returns.toEqualTypeOf<{
          id: string;
          page: number;
          tag: string;
        }>();
        return c.json({});
      }
    );
  });

  it('throws ThreatAlertError for a malicious param by default', async () => {
    app.get('/p/:id', sanitizeParams({ id: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await app.request('/p/%27%20OR%201%3D1%20--');

    expect(res.status).toBe(403);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].alert).toMatchObject({
      source: 'param',
      fieldName: 'id',
      threat: 'SQL_INJECTION',
    });
  });

  it('detects threats in URL-encoded and double-encoded params', async () => {
    app.get('/p/:id', sanitizeParams({ id: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const single = await app.request('/p/%3Cscript%3E');
    expect(single.status).toBe(403);
    expect(alerts[0].alert.threat).toBe('XSS');

    const double = await app.request('/p/%253Cscript%253E');
    expect(double.status).toBe(403);
    expect(alerts[1].alert.threat).toBe('XSS');
  });

  it('returns 400 when badRequestOnFailure is true', async () => {
    app.get(
      '/p/:id',
      sanitizeParams(
        { id: { schema: z.string() } },
        { badRequestOnFailure: true }
      ),
      (c) => c.json({})
    );

    const res = await app.request('/p/select%20*');

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('Sanitization failed');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 for a length violation (not a threat)', async () => {
    app.get(
      '/p/:id',
      sanitizeParams(
        { id: { maxLength: 3, schema: z.string() } },
        { badRequestOnFailure: true }
      ),
      (c) => c.json({})
    );

    const res = await app.request('/p/1234');

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('id: Invalid length');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 for a regex schema violation', async () => {
    app.get(
      '/p/:id',
      sanitizeParams({ id: { schema: z.string().regex(/^[a-z]+$/) } }),
      (c) => c.json({})
    );

    const res = await app.request('/p/hello123');

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Invalid string: must match pattern');
  });

  it('returns 400 with formatZodError output for a schema violation', async () => {
    app.get(
      '/p/:id',
      sanitizeParams({ id: { schema: z.coerce.number() } }),
      (c) => c.json({})
    );

    const res = await app.request('/p/not-a-number');

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Invalid input: expected number');
  });

  it('coerces values through the schema on success', async () => {
    app.get(
      '/n/:n',
      sanitizeParams({ n: { schema: z.coerce.number() } }),
      (c) => c.json(c.var.getParams())
    );

    const res = await app.request('/n/42');

    expect(res.status).toBe(200);
    const body = (await res.json()) as { n: number };
    expect(body.n).toBe(42);
  });

  it('returns 400 when a param is missing and the schema is required', async () => {
    app.get(
      '/p/:id',
      sanitizeParams({
        id: { schema: z.string() },
        other: { schema: z.string() },
      }),
      (c) => c.json({})
    );

    const res = await app.request('/p/abc');

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('expected string, received undefined');
  });

  it('accepts a missing param through an optional schema', async () => {
    app.get(
      '/p/:id',
      sanitizeParams({
        id: { schema: z.string() },
        other: { schema: z.string().optional() },
      }),
      (c) => c.json(c.var.getParams())
    );

    const res = await app.request('/p/abc');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'abc', other: undefined });
  });

  it('works without an options argument', async () => {
    app.get(
      '/p/:id',
      sanitizeParams({ id: { maxLength: 3, schema: z.string() } }),
      (c) => c.json(c.var.getParams())
    );

    const ok = await app.request('/p/abc');
    expect(ok.status).toBe(200);

    const bad = await app.request('/p/abcd');
    expect(bad.status).toBe(400);
  });
});
