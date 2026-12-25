import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ThreatAlertError } from '@/middleware/sanitization/classes/ThreatAlertError';
import { sanitizeJson } from '@/middleware/sanitization/sanitizeJson';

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

describe('sanitizeJson', () => {
  let app: App;
  let alerts: ThreatAlertError[];

  beforeEach(() => {
    ({ app, alerts } = setupApp());
  });

  const postJson = (path: string, body: unknown) =>
    app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('passes valid JSON through and exposes it via getJson()', async () => {
    app.post(
      '/j',
      sanitizeJson({
        name: { schema: z.string() },
        age: { schema: z.coerce.number() },
      }),
      (c) => c.json(c.var.getJson())
    );

    const res = await postJson('/j', { name: 'Ada', age: '36' });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: 'Ada', age: 36 });
  });

  it('types getJson() from the rule schemas', () => {
    const typedApp = new Hono();
    typedApp.post(
      '/j',
      sanitizeJson({
        name: { schema: z.string() },
        score: { schema: z.coerce.number().min(0).max(100) },
      }),
      (c) => {
        expectTypeOf(c.var.getJson).returns.toEqualTypeOf<{
          name: string;
          score: number;
        }>();
        return c.json({});
      }
    );
  });

  it('throws ThreatAlertError for a malicious field by default', async () => {
    app.post('/j', sanitizeJson({ name: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await postJson('/j', { name: '<script>alert(1)</script>' });

    expect(res.status).toBe(403);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].alert).toMatchObject({
      source: 'json',
      fieldName: 'name',
      threat: 'XSS',
    });
  });

  it('returns 400 when badRequestOnFailure is true', async () => {
    app.post(
      '/j',
      sanitizeJson(
        { name: { schema: z.string() } },
        { badRequestOnFailure: true }
      ),
      (c) => c.json({})
    );

    const res = await postJson('/j', { name: "' OR 1=1 --" });

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('Sanitization failed');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 with formatZodError output for a schema violation', async () => {
    app.post('/j', sanitizeJson({ age: { schema: z.number() } }), (c) =>
      c.json({})
    );

    const res = await postJson('/j', { age: 'thirty' });

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Invalid input: expected number');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 for a missing field with a required schema', async () => {
    app.post('/j', sanitizeJson({ name: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await postJson('/j', {});

    expect(res.status).toBe(400);
    expect(await res.text()).toContain('expected string, received undefined');
  });

  it('accepts a missing field through an optional schema', async () => {
    app.post(
      '/j',
      sanitizeJson({ name: { schema: z.string().optional() } }),
      (c) => c.json(c.var.getJson())
    );

    const res = await postJson('/j', {});

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: undefined });
  });

  it('returns 400 for a malformed JSON body', async () => {
    app.post('/j', sanitizeJson({ name: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await postJson('/j', '{not json');

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('Malformed JSON');
    expect(alerts).toHaveLength(0);
  });

  it('returns 400 for a non-object JSON root', async () => {
    app.post('/j', sanitizeJson({ name: { schema: z.string() } }), (c) =>
      c.json({})
    );

    const res = await postJson('/j', [1, 2, 3]);

    expect(res.status).toBe(400);
    expect(await res.text()).toBe('Malformed JSON');
  });
});
