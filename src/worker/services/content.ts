import { Context, Data, Effect, Layer } from 'effect';
import {
  AVAILABILITY,
  FOUR_LINE_ARCHIVE,
  SLA_STATUS,
  TRACK_RECORD,
} from '../../generated/site-data';
import { POSTS, POST_SUMMARIES } from '../../generated/posts';
import { searchFourLines } from '../../shared/four-line-search';
import type {
  BlogIndexRouteData,
  FourLineRouteData,
  HomeRouteData,
  JpHomeRouteData,
  PostRouteData,
  RetainerRouteData,
  RpwSuccessRouteData,
  SlackRouteData,
  StatusRouteData,
  ThreadpilotRouteData,
} from '../../shared/routes';

export class PostNotFound extends Data.TaggedError('PostNotFound')<{
  readonly slug: string;
}> {}

export class ContentService extends Context.Tag('speedshop/ContentService')<
  ContentService,
  {
    readonly getHomeData: Effect.Effect<HomeRouteData>;
    readonly getJpHomeData: Effect.Effect<JpHomeRouteData>;
    readonly getRetainerData: Effect.Effect<RetainerRouteData>;
    readonly getBlogIndexData: Effect.Effect<BlogIndexRouteData>;
    readonly getPostData: (slug: string) => Effect.Effect<PostRouteData, PostNotFound>;
    readonly getSlackData: Effect.Effect<SlackRouteData>;
    readonly getStatusData: Effect.Effect<StatusRouteData>;
    readonly getFourLineData: (query?: string) => Effect.Effect<FourLineRouteData>;
    readonly getThreadpilotData: Effect.Effect<ThreadpilotRouteData>;
    readonly getRpwSuccessData: Effect.Effect<RpwSuccessRouteData>;
  }
>() {}

export const ContentServiceLive = Layer.succeed(ContentService, {
  getHomeData: Effect.sync(() => ({
    kind: 'home' as const,
    title: 'Speedshop - the Ruby on Rails performance company',
    description:
      'Speedshop is a Ruby on Rails performance consultancy that optimizes the full stack - frontend, backend and environment - to generate revenue and cut scaling costs for businesses on Rails. Fast sites are profitable sites. Speed is a feature.',
    clients: TRACK_RECORD.clients,
  })),

  getJpHomeData: Effect.sync(() => ({
    kind: 'jp-home' as const,
    title: 'スピードショップ - Ruby on Rails のパフォーマンスカンパニー',
    description:
      'スピードショップ株式会社は、Ruby on Rails のパフォーマンスコンサルティング企業です。ツール、情報、トレーニングを通じて、Rails を使ったビジネスの収益を上げ、スケーリングコストを削減するためにすべてのスタック（フロントエンド、バックエンド、インフラ）を最適化します。高速なサイトは収益性の高いサイトであり、スピードは価値です。',
    clients: TRACK_RECORD.clients,
  })),

  getRetainerData: Effect.sync(() => ({
    kind: 'retainer' as const,
    title: 'Ruby on Rails Performance Service | Speedshop',
    description:
      'Would you like a principal-level Ruby performance engineer on your team? Let someone else own the performance and scalability of your Ruby web application today.',
    trackRecord: TRACK_RECORD,
    availability: AVAILABILITY.months,
  })),

  getBlogIndexData: Effect.sync(() => ({
    kind: 'blog' as const,
    title: 'The Speedshop Ruby on Rails Performance Blog',
    description: 'The #1 Rails performance blog on the web. Make your Rails app faster - read on!',
    posts: POST_SUMMARIES,
  })),

  getPostData: (slug: string) =>
    Effect.suspend(() => {
      const post = POSTS.find((p) => p.slug === slug);
      if (!post) {
        return Effect.fail(new PostNotFound({ slug }));
      }
      const morePosts = POST_SUMMARIES.filter((p) => p.slug !== slug).slice(0, 4);
      return Effect.succeed({
        kind: 'post' as const,
        title: `${post.title} | Speedshop`,
        description: post.summary,
        post,
        morePosts,
      });
    }),

  getSlackData: Effect.sync(() => ({
    kind: 'slack' as const,
    title: 'The Rails Performance Slack | Speedshop',
    description:
      '6,000 professional Rails developers gathered in one place, to discuss Ruby on Rails Performance.',
  })),

  getStatusData: Effect.sync(() => ({
    kind: 'status' as const,
    title: 'SLA Status | Speedshop',
    description: 'Response time SLA status for Speedshop consulting services.',
    slaStatus: SLA_STATUS,
    trackRecord: TRACK_RECORD,
  })),

  getFourLineData: (query = '') =>
    Effect.sync(() => {
      const trimmed = query.trim();
      const partial = trimmed.length > 0;
      const lines = partial
        ? searchFourLines(FOUR_LINE_ARCHIVE.lines, trimmed)
        : FOUR_LINE_ARCHIVE.lines;
      return {
        kind: 'four-line' as const,
        title: 'Four Line Fridays Archive | Speedshop',
        description: 'Search every Four Line Fridays entry in one place.',
        archive: partial ? { ...FOUR_LINE_ARCHIVE, lines } : FOUR_LINE_ARCHIVE,
        initialQuery: trimmed,
        partial,
      };
    }),

  getThreadpilotData: Effect.sync(() => ({
    kind: 'threadpilot' as const,
    title: 'Threadpilot - Adaptive Ruby Concurrency | Speedshop',
    description:
      'Threadpilot adaptively tunes Puma and Sidekiq thread counts at runtime to improve throughput without excessive latency or memory use.',
  })),

  getRpwSuccessData: Effect.sync(() => ({
    kind: 'rpw-success' as const,
    title: 'Welcome to the Rails Performance Workshop! | Speedshop',
    description: 'Welcome to the Rails Performance Workshop!',
  })),
});
