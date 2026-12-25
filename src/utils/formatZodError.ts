import type { z } from 'zod';

/**
 * @description
 * Formats a Zod error as a simple list:
 * `propname: message, anotherprop: message`.
 *
 * Accepts a `ZodError` or a raw issue list (as returned by `safeParse`).
 *
 * @param error - The Zod error (or its issues) to format
 */
export const formatZodError = (
  error: z.ZodError | z.core.$ZodIssue[]
): string =>
  (Array.isArray(error) ? error : error.issues)
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join(', ');
