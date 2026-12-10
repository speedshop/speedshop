import type {
  AvailabilityMonth,
  FourLineArchive,
  SlaStatus,
  TrackRecord,
} from '../generated/site-data';
import type { BlogPost, PostSummary } from '../generated/posts';

export interface HomeRouteData {
  readonly kind: 'home';
  readonly title: string;
  readonly description: string;
  readonly clients: ReadonlyArray<string>;
}

export interface RetainerRouteData {
  readonly kind: 'retainer';
  readonly title: string;
  readonly description: string;
  readonly trackRecord: TrackRecord;
  readonly availability: ReadonlyArray<AvailabilityMonth>;
}

export interface BlogIndexRouteData {
  readonly kind: 'blog';
  readonly title: string;
  readonly description: string;
  readonly posts: ReadonlyArray<PostSummary>;
}

export interface PostRouteData {
  readonly kind: 'post';
  readonly title: string;
  readonly description: string;
  readonly post: BlogPost;
  readonly morePosts: ReadonlyArray<PostSummary>;
}

export interface SlackRouteData {
  readonly kind: 'slack';
  readonly title: string;
  readonly description: string;
}

export interface StatusRouteData {
  readonly kind: 'status';
  readonly title: string;
  readonly description: string;
  readonly slaStatus: SlaStatus;
  readonly trackRecord: TrackRecord;
}

export interface FourLineRouteData {
  readonly kind: 'four-line';
  readonly title: string;
  readonly description: string;
  readonly archive: FourLineArchive;
}

export interface ThreadpilotRouteData {
  readonly kind: 'threadpilot';
  readonly title: string;
  readonly description: string;
}

export interface RpwSuccessRouteData {
  readonly kind: 'rpw-success';
  readonly title: string;
  readonly description: string;
}

export type RoutePayload =
  | HomeRouteData
  | RetainerRouteData
  | BlogIndexRouteData
  | PostRouteData
  | SlackRouteData
  | StatusRouteData
  | FourLineRouteData
  | ThreadpilotRouteData
  | RpwSuccessRouteData;

export function normalizePathname(pathname: string): string {
  if (pathname === '/retainer' || pathname === '/retainer/') return '/retainer.html';
  if (pathname === '/slack' || pathname === '/slack/') return '/slack.html';
  if (pathname === '/status' || pathname === '/status/') return '/status.html';
  if (pathname === '/four-line-fridays' || pathname === '/four-line-fridays/') {
    return '/four-line-fridays.html';
  }
  if (pathname === '/threadpilot' || pathname === '/threadpilot/') return '/threadpilot.html';
  if (pathname === '/rpw_checkout_success' || pathname === '/rpw_checkout_success/') {
    return '/rpw_checkout_success.html';
  }
  if (pathname === '/blog') return '/blog/';
  if (pathname.startsWith('/blog/') && pathname !== '/blog/' && !pathname.endsWith('/')) {
    return `${pathname}/`;
  }
  return pathname;
}

export function toDataEndpoint(pathname: string): string | null {
  const normalized = normalizePathname(pathname);
  if (normalized === '/') return '/_data/home';
  if (normalized === '/retainer.html') return '/_data/retainer';
  if (normalized === '/slack.html') return '/_data/slack';
  if (normalized === '/status.html') return '/_data/status';
  if (normalized === '/four-line-fridays.html') return '/_data/four-line-fridays';
  if (normalized === '/threadpilot.html') return '/_data/threadpilot';
  if (normalized === '/rpw_checkout_success.html') return '/_data/rpw-checkout-success';
  if (normalized === '/blog/') return '/_data/blog';
  if (normalized.startsWith('/blog/') && normalized.endsWith('/')) {
    const slug = normalized.slice('/blog/'.length, -1);
    if (slug && !slug.includes('/')) {
      return `/_data/blog/${encodeURIComponent(slug)}`;
    }
  }
  return null;
}
