export const EN_SITE_URL = 'https://www.speedshop.co';
export const JP_SITE_URL = 'https://www.speedshop.co.jp';

export type JpHostAction =
  | { readonly kind: 'serve-jp-home' }
  | { readonly kind: 'redirect'; readonly location: string };

export function isJpHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'speedshop.co.jp' || lower === 'www.speedshop.co.jp';
}

export function resolveJpHostAction(url: URL): JpHostAction | null {
  if (!isJpHostname(url.hostname)) {
    return null;
  }

  const lowerHost = url.hostname.toLowerCase();
  if (url.pathname === '/' || url.pathname === '/index.html') {
    if (lowerHost === 'speedshop.co.jp') {
      return {
        kind: 'redirect',
        location: `${JP_SITE_URL}/${url.search}`,
      };
    }
    return { kind: 'serve-jp-home' };
  }

  return {
    kind: 'redirect',
    location: `${EN_SITE_URL}${url.pathname}${url.search}`,
  };
}
