export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self'",
  "font-src 'self' data:",
  "object-src 'self'",
  "connect-src 'self' data:",
  "form-action 'self' https://nateberkopec.us11.list-manage.com",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const BASE_SECURITY_HEADERS = {
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
} as const;

export const HTML_SECURITY_HEADERS = {
  ...BASE_SECURITY_HEADERS,
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-frame-options': 'DENY',
} as const;
