import type { ThreatType } from '../types';
import { CONTROL_CHARS_REGEX } from './controlChars';

/**
 * Ordered from most to least common attack pattern in web traffic. The
 * inspection stops at the first match, so this order minimizes the number
 * of regex passes on malicious payloads.
 */
export const THREAT_PATTERNS: Array<{ type: ThreatType; regex: RegExp }> = [
  {
    type: 'XSS',
    regex: /(<\s*script|javascript:|on\w+\s*=|<\s*iframe|<\s*img[^>]+onerror)/i,
  },
  {
    type: 'SQL_INJECTION',
    regex:
      /(\b(SELECT|UNION|INSERT|UPDATE|DELETE|DROP|ALTER|EXEC)\b|--|\/\*|\*\/|;\s*\w+|'\s*(OR|AND)\s*['\d])/i,
  },
  {
    type: 'PATH_TRAVERSAL',
    regex: /(\.\.[/\\]|%2e%2e[/\\]|[/\\]etc[/\\]passwd)/i,
  },
  {
    type: 'COMMAND_INJECTION',
    regex: /([;&|`$]\s*(cat|ls|sh|bash|curl|wget|nc|whoami)\b|\$\([^)]+\))/i,
  },
  {
    type: 'NOSQL_INJECTION',
    regex: /(\$(ne|gt|gte|lt|lte|in|nin|regex|where|exists)\b|\{\s*"\$)/i,
  },
  {
    type: 'CONTROL_CHAR',
    regex: CONTROL_CHARS_REGEX,
  },
];
