const STATIC_HTML_ALIASES = new Map<string, string>([
  ['/retainer', '/retainer.html'],
  ['/slack', '/slack.html'],
  ['/status', '/status.html'],
  ['/four-line-fridays', '/four-line-fridays.html'],
  ['/threadpilot', '/threadpilot.html'],
  ['/rpw_checkout_success', '/rpw_checkout_success.html'],
]);

const QUERY_AWARE_PATHS = new Set(['/four-line-fridays.html', '/_data/four-line-fridays']);

export function normalizeRequestPath(pathname: string): string {
  // Handle Cloudflare Markdown for Agents rewrite targets (/index.html, /blog/index.html, /blog/:slug/index.html)
  if (pathname === '/index.html') {return '/';}
  if (pathname.endsWith('/index.html')) {
    const stripped = pathname.slice(0, -'/index.html'.length);
    return stripped || '/';
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function buildEdgeCacheKeyUrl(rawUrl: string, buildId: string): string {
  const parsed = new URL(rawUrl);
  const normalized = normalizeRequestPath(parsed.pathname);
  const canonicalPath = STATIC_HTML_ALIASES.get(normalized) ?? normalized;

  const keyUrl = new URL(canonicalPath, parsed.origin);
  if (QUERY_AWARE_PATHS.has(canonicalPath)) {
    const q = (parsed.searchParams.get('q') ?? '').trim();
    if (q) {
      keyUrl.searchParams.set('q', q);
    }
  }
  keyUrl.searchParams.set('__v', buildId);
  return keyUrl.toString();
}
