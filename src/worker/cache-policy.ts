export const CACHE_CONTROL_SSR =
  'public, max-age=60, s-maxage=86400, stale-while-revalidate=86400';

export const CACHE_CONTROL_DATA =
  'public, max-age=60, s-maxage=86400, stale-while-revalidate=86400';

export const CACHE_CONTROL_CARD =
  'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400';

export const CACHE_CONTROL_NO_STORE = 'no-store';

export function isResponseCacheableAtEdge(response: Response): boolean {
  if (response.status !== 200) {
    return false;
  }
  if (response.headers.has('set-cookie')) {
    return false;
  }
  const vary = (response.headers.get('vary') || '').toLowerCase();
  if (vary.split(',').some((token) => token.trim() === '*')) {
    return false;
  }
  const cc = (response.headers.get('cache-control') || '').toLowerCase();
  if (!cc) {
    return false;
  }
  const directives = cc.split(',').map((part) => part.trim());
  if (directives.some((d) => d === 'no-store' || d === 'private')) {
    return false;
  }
  const hasPositiveSMaxAge = directives.some((d) => /^s-maxage=[1-9]\d*$/.test(d));
  const hasZeroMaxAge = directives.includes('max-age=0');
  if (hasZeroMaxAge && !hasPositiveSMaxAge) {
    return false;
  }
  return true;
}
