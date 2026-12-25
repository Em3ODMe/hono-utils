import { defineMiddleware } from 'hono/handler';
import type {
  HonoI18nVariables,
  HonoLanguageVariables,
  I18nShape,
} from './types';
import { setI18n } from './utils';

export type { HonoI18nVariables, HonoLanguageVariables, I18nShape };

/**
 * I18n Middleware and Queue Factory.
 * @description
 * Sets up the `t` translation function in the Hono context.
 * Note: Requires a preceding middleware to set the `language` variable.
 * @template T - The shape of the translations object.
 * @param translations - The dictionary of translations.
 * @param defaultLanguage - The fallback language code.
 * @returns An object containing the `middleware` for Hono and a `queue` helper for background tasks.
 * @example
 * ```ts
 * const translations = { en: { hi: "Hi {{name}}" }, fr: { hi: "Salut {{name}}" } };
 * // 1. Set language first
 * app.use('*', async (c, next) => {
 * c.set('language', 'en');
 * await next();
 * });
 * // 2. Initialize i18n
 * const { middleware } = i18n(translations, 'en');
 * app.use('*', middleware);
 * // 3. Use in routes
 * app.get('/', (c) => c.text(c.var.t('hi', { name: 'User' })));
 * ```
 */
export const i18n = <T extends I18nShape>(
  translations: T,
  defaultLanguage: string
) => ({
  middleware: defineMiddleware<{
    Variables: HonoLanguageVariables & HonoI18nVariables<T>;
  }>(async ({ set, var: { language } }, next) => {
    if (!language) {
      throw new Error(
        'Language variable should be initialized before translations middleware'
      );
    }
    set('t', setI18n<T>(translations, language, defaultLanguage));
    await next();
  }),
  queue: (language?: keyof T) =>
    setI18n(translations, language ?? defaultLanguage, defaultLanguage),
});
