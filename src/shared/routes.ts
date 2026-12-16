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

export interface JpHomeRouteData {
  readonly kind: 'jp-home';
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
  readonly initialQuery: string;
  readonly partial?: boolean;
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
  | JpHomeRouteData
  | RetainerRouteData
  | BlogIndexRouteData
  | PostRouteData
  | SlackRouteData
  | StatusRouteData
  | FourLineRouteData
  | ThreadpilotRouteData
  | RpwSuccessRouteData;

export type RouteKind = RoutePayload['kind'];

export interface StaticRouteDef {
  readonly kind: Exclude<RouteKind, 'post' | 'jp-home'>;
  readonly canonicalPath: string;
  readonly aliases: ReadonlyArray<string>;
  readonly dataEndpoint: string;
}

export const STATIC_ROUTES: ReadonlyArray<StaticRouteDef> = [
  { kind: 'home', canonicalPath: '/', aliases: ['/'], dataEndpoint: '/_data/home' },
  {
    kind: 'retainer',
    canonicalPath: '/retainer.html',
    aliases: ['/retainer', '/retainer/', '/retainer.html'],
    dataEndpoint: '/_data/retainer',
  },
  {
    kind: 'slack',
    canonicalPath: '/slack.html',
    aliases: ['/slack', '/slack/', '/slack.html'],
    dataEndpoint: '/_data/slack',
  },
  {
    kind: 'status',
    canonicalPath: '/status.html',
    aliases: ['/status', '/status/', '/status.html'],
    dataEndpoint: '/_data/status',
  },
  {
    kind: 'four-line',
    canonicalPath: '/four-line-fridays.html',
    aliases: ['/four-line-fridays', '/four-line-fridays/', '/four-line-fridays.html'],
    dataEndpoint: '/_data/four-line-fridays',
  },
  {
    kind: 'threadpilot',
    canonicalPath: '/threadpilot.html',
    aliases: ['/threadpilot', '/threadpilot/', '/threadpilot.html'],
    dataEndpoint: '/_data/threadpilot',
  },
  {
    kind: 'rpw-success',
    canonicalPath: '/rpw_checkout_success.html',
    aliases: ['/rpw_checkout_success', '/rpw_checkout_success/', '/rpw_checkout_success.html'],
    dataEndpoint: '/_data/rpw-checkout-success',
  },
  {
    kind: 'blog',
    canonicalPath: '/blog/',
    aliases: ['/blog', '/blog/'],
    dataEndpoint: '/_data/blog',
  },
];

const ROUTE_BY_ALIAS = new Map<string, StaticRouteDef>();
for (const def of STATIC_ROUTES) {
  for (const alias of def.aliases) {
    ROUTE_BY_ALIAS.set(alias, def);
  }
}

export function normalizePathname(pathname: string): string {
  const staticMatch = ROUTE_BY_ALIAS.get(pathname);
  if (staticMatch) {return staticMatch.canonicalPath;}
  if (pathname.startsWith('/blog/') && pathname !== '/blog/' && !pathname.endsWith('/')) {
    return `${pathname}/`;
  }
  return pathname;
}

export function kindFromPath(pathname: string): RouteKind | null {
  const normalized = normalizePathname(pathname);
  const staticMatch = ROUTE_BY_ALIAS.get(normalized);
  if (staticMatch) {return staticMatch.kind;}
  if (normalized.startsWith('/blog/') && normalized.endsWith('/')) {
    const slug = normalized.slice('/blog/'.length, -1);
    if (slug && !slug.includes('/')) {return 'post';}
  }
  return null;
}

export function toDataEndpoint(pathname: string): string | null {
  const normalized = normalizePathname(pathname);
  const staticMatch = ROUTE_BY_ALIAS.get(normalized);
  if (staticMatch) {return staticMatch.dataEndpoint;}
  if (normalized.startsWith('/blog/') && normalized.endsWith('/')) {
    const slug = normalized.slice('/blog/'.length, -1);
    if (slug && !slug.includes('/')) {
      return `/_data/blog/${encodeURIComponent(slug)}`;
    }
  }
  return null;
}
