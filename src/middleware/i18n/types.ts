export type HonoLanguageVariables = {
  language: string;
};

export type I18nShape = {
  [key: string]: I18nShape | string;
};

export type I18nPaths<T> = T extends string
  ? never
  : {
      [K in keyof T]: K extends string
        ? T[K] extends string
          ? K
          : `${K}.${I18nPaths<T[K]>}`
        : never;
    }[keyof T];

/**
 * Dot-notated translation keys derived from a translations dictionary.
 * @example
 * ```ts
 * type Keys = I18nKey<typeof translations>; // 'greetings.polite' | 'success.user.created'
 * ```
 */
export type I18nKey<T extends I18nShape> = I18nPaths<T[keyof T]>;

export type I18nTranslate<T extends I18nShape> = (
  input: I18nKey<T>,
  params?: Record<string, string | number>,
  overrideLanguage?: keyof T
) => string;

export type HonoI18nVariables<T extends I18nShape = I18nShape> = {
  t: I18nTranslate<T>;
};
