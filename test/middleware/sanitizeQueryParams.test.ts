import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ThreatAlertError } from '@/middleware/sanitization/classes/ThreatAlertError';
import { sanitizeQueryParams } from '@/middleware/sanitization/sanitizeQueryParams';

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

describe('sanitizeQueryParams', () => {
  let app: App;
  let alerts: ThreatAlertError[];

  beforeEach(() => {
    ({ app, alerts } = setupApp());
  });

  it('passes valid query params through and exposes them via getQueryParams()', async () => {
    app.get(
      '/u',
      sanitizeQueryParams({
        name: { schema: z.string() },
        page: { schema: z.coerce.number() },
      }),
      (c) => c.json(c.var.getQueryParams())
    );

    const res = await app.request('/u?name=ada&page=3');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: 'ada', page: 3 });
  });

  it('types getQueryParams() from the rule schemas', () => {
    const typedApp = new Hono();
    typedApp.get(
      '/u',
      sanitizeQueryParams({
        q: { schema: z.string() },
        page: { schema: z.coerce.number() },
        tag: { schema: z.string(), normalize: true },
      }),
      (c) => {
        expectTypeOf(c.var.getQueryParams).returns.toEqualTypeOf<{
          q: string;
          page: number;
          tag: string;
        }>();
        return c.json({});
      }
    );
  });

  it('throws ThreatAlertError for a malicious query param by default', async () => {
    app.get('/u', sanitizeQueryParams({ q: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await app.request("/u?q='%20OR%201%3D1%20--");

    expect(res.status).toBe(403);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].alert).toMatchObject({
      source: 'query',
      fieldName: 'q',
      threat: 'SQL_INJECTION',
    });
  });

  it('detects threats in encoded and double-encoded query params', async () => {
    app.get('/u', sanitizeQueryParams({ q: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const single = await app.request('/u?q=%3Cscript%3E');
    expect(single.status).toBe(403);
    expect(alerts[0].alert.threat).toBe('XSS');

    const double = await app.request('/u?q=%253Cscript%253E');
    expect(double.status).toBe(403);
    expect(alerts[1].alert.threat).toBe('XSS');
  });

  it('returns 400 when badRequestOnFailure is true', async () => {
    app.get(
      '/u',
      sanitizeQueryParams(
        { q: { schema: z.string() } },
        { badRequestOnFailure: true }
      ),
      (c) => c.json({})
    );

    const res = await app.request('/u?q=select%20*');

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('Sanitization failed');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 for a length violation (not a threat)', async () => {
    app.get(
      '/u',
      sanitizeQueryParams(
        { q: { maxLength: 3, schema: z.string() } },
        { badRequestOnFailure: true }
      ),
      (c) => c.json({})
    );

    const res = await app.request('/u?q=1234');

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('q: Invalid length');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 for a regex schema violation', async () => {
    app.get(
      '/u',
      sanitizeQueryParams({ q: { schema: z.string().regex(/^[a-z]+$/) } }),
      (c) => c.json({})
    );

    const res = await app.request('/u?q=hello123');

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Invalid string: must match pattern');
  });

  it('returns 400 with formatZodError output for a schema violation', async () => {
    app.get(
      '/u',
      sanitizeQueryParams({ page: { schema: z.coerce.number() } }),
      (c) => c.json({})
    );

    const res = await app.request('/u?page=not-a-number');

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Invalid input: expected number');
  });

  it('accepts a missing query param through an optional schema', async () => {
    app.get(
      '/u',
      sanitizeQueryParams({ q: { schema: z.string().optional() } }),
      (c) => c.json(c.var.getQueryParams())
    );

    const res = await app.request('/u');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ q: undefined });
  });

  it('returns 400 for a missing query param with a required schema', async () => {
    app.get('/u', sanitizeQueryParams({ q: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await app.request('/u');

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('expected string, received undefined');
  });

  it('works without an options argument', async () => {
    app.get(
      '/u',
      sanitizeQueryParams({ q: { maxLength: 3, schema: z.string() } }),
      (c) => c.json(c.var.getQueryParams())
    );

    const ok = await app.request('/u?q=abc');
    expect(ok.status).toBe(200);

    const bad = await app.request('/u?q=abcd');
    expect(bad.status).toBe(400);
  });
});
