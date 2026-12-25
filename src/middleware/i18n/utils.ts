import type { I18nKey, I18nShape } from './types';

/**
 * Set i18n
 *
 * @param translations - Translations object
 * @param language - Language
 * @param defaultLanguage - Default language
 */
export const setI18n =
  <T extends I18nShape>(
    translations: T,
    language: keyof T,
    defaultLanguage: string
  ) =>
  (
    input: I18nKey<T>,
    params?: Record<string, string | number>,
    overrideLanguage?: keyof T
  ): string => {
    const lookup = (
      dictionary: I18nShape | string | undefined,
      path: string[]
    ): unknown => {
      let current: unknown = dictionary;
      for (const key of path) {
        if (current && typeof current === 'object' && key in current) {
          current = (current as I18nShape)[key];
        } else {
          return undefined;
        }
      }
      return current;
    };

    const path = input.split('.');

    // Look up the whole path in the active (or override) language first,
    // then fall back to the whole path in the default language. Falling
    // back per path segment would resolve nested keys against the wrong
    // subtree of the default language.
    const result =
      lookup(translations[overrideLanguage ?? language] as I18nShape, path) ??
      lookup(translations[defaultLanguage] as I18nShape | undefined, path);

    if (params) {
      return Object.keys(params).reduce(
        (acc, key) => {
          // Escape the key before interpolating so keys containing RegExp
          // metacharacters do not over-match.
          const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return acc.replace(
            new RegExp(`{{${escapedKey}}}`, 'g'),
            params[key].toString()
          );
        },
        typeof result === 'string' ? result : input
      );
    }

    return typeof result === 'string' ? result : input;
  };
