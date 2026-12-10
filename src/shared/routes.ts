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

export type RouteKind = RoutePayload['kind'];
