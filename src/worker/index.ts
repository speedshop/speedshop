import { HttpApp, HttpRouter, HttpServerRequest, HttpServerResponse } from '@effect/platform';
import { Effect, ManagedRuntime } from 'effect';
import { VERTICAL_DEBUG_OVERLAY_HTML } from '../generated/dev-tools';
import { ContentService, ContentServiceLive } from './services/content';
import {
  BUILD_ID,
  renderDevToolHtml,
  renderDocumentHtml,
  renderNotFoundHtml,
  renderOgPreviewHtml,
} from './ssr';
import { buildEdgeCacheKeyUrl, normalizeRequestPath } from './cache-key';
import {
  CACHE_CONTROL_DATA,
  CACHE_CONTROL_NO_STORE,
  CACHE_CONTROL_SSR,
  isResponseCacheableAtEdge,
} from './cache-policy';
import { handleCardRoute } from './card';
import { EN_SITE_URL, resolveJpHostAction } from './host';
import { BASE_SECURITY_HEADERS, HTML_SECURITY_HEADERS } from './security';
import type { RoutePayload } from '../shared/routes';

function renderSsrResponse(pathname: string, data: RoutePayload, startedAt: number) {
  const html = renderDocumentHtml(pathname, data);
  const dur = (performance.now() - startedAt).toFixed(2);
  return HttpServerResponse.text(html, {
    contentType: 'text/html; charset=utf-8',
    headers: {
      ...HTML_SECURITY_HEADERS,
      'cache-control': CACHE_CONTROL_SSR,
      'server-timing': `ssr;dur=${dur}`,
    },
  });
}

function renderJsonResponse(data: RoutePayload, startedAt: number) {
  const dur = (performance.now() - startedAt).toFixed(2);
  return HttpServerResponse.unsafeJson(data, {
    headers: {
      ...BASE_SECURITY_HEADERS,
      'cache-control': CACHE_CONTROL_DATA,
      'server-timing': `loader;dur=${dur}`,
    },
  });
}

function renderNotFoundSsrResponse() {
  return HttpServerResponse.text(renderNotFoundHtml(), {
    status: 404,
    contentType: 'text/html; charset=utf-8',
    headers: {
      ...HTML_SECURITY_HEADERS,
      'cache-control': CACHE_CONTROL_NO_STORE,
    },
  });
}

const ssrRoute = (
  canonicalPath: string,
  loader: Effect.Effect<RoutePayload, never, ContentService | HttpServerRequest.HttpServerRequest>
) =>
  Effect.gen(function* () {
    const t0 = performance.now();
    const data = yield* loader;
    return renderSsrResponse(canonicalPath, data, t0);
  });

const jsonRoute = (
  loader: Effect.Effect<RoutePayload, never, ContentService | HttpServerRequest.HttpServerRequest>
) =>
  Effect.gen(function* () {
    const t0 = performance.now();
    const data = yield* loader;
    return renderJsonResponse(data, t0);
  });

const homeLoader = Effect.flatMap(ContentService, (c) => c.getHomeData);
const jpHomeLoader = Effect.flatMap(ContentService, (c) => c.getJpHomeData);
const retainerLoader = Effect.flatMap(ContentService, (c) => c.getRetainerData);
const blogLoader = Effect.flatMap(ContentService, (c) => c.getBlogIndexData);
const slackLoader = Effect.flatMap(ContentService, (c) => c.getSlackData);
const statusLoader = Effect.flatMap(ContentService, (c) => c.getStatusData);
const fourLineLoader = Effect.gen(function* () {
  const req = yield* HttpServerRequest.HttpServerRequest;
  const content = yield* ContentService;
  const query = new URL(req.url, 'https://www.speedshop.co').searchParams.get('q') ?? '';
  return yield* content.getFourLineData(query);
});
const threadpilotLoader = Effect.flatMap(ContentService, (c) => c.getThreadpilotData);
const rpwSuccessLoader = Effect.flatMap(ContentService, (c) => c.getRpwSuccessData);

const renderPostSsr = Effect.gen(function* () {
  const t0 = performance.now();
  const { slug } = yield* HttpRouter.params;
  const content = yield* ContentService;
  const data = yield* content.getPostData(slug ?? '');
  return renderSsrResponse(`/blog/${slug}/`, data, t0);
}).pipe(
  Effect.catchTag('PostNotFound', () => renderNotFoundSsrResponse())
);

const ssrRouter = HttpRouter.empty.pipe(
  HttpRouter.get('/', ssrRoute('/', homeLoader)),
  HttpRouter.get('/retainer', ssrRoute('/retainer.html', retainerLoader)),
  HttpRouter.get('/retainer.html', ssrRoute('/retainer.html', retainerLoader)),
  HttpRouter.get('/slack', ssrRoute('/slack.html', slackLoader)),
  HttpRouter.get('/slack.html', ssrRoute('/slack.html', slackLoader)),
  HttpRouter.get('/status', ssrRoute('/status.html', statusLoader)),
  HttpRouter.get('/status.html', ssrRoute('/status.html', statusLoader)),
  HttpRouter.get('/four-line-fridays', ssrRoute('/four-line-fridays.html', fourLineLoader)),
  HttpRouter.get('/four-line-fridays.html', ssrRoute('/four-line-fridays.html', fourLineLoader)),
  HttpRouter.get('/threadpilot', ssrRoute('/threadpilot.html', threadpilotLoader)),
  HttpRouter.get('/threadpilot.html', ssrRoute('/threadpilot.html', threadpilotLoader)),
  HttpRouter.get('/rpw_checkout_success', ssrRoute('/rpw_checkout_success.html', rpwSuccessLoader)),
  HttpRouter.get(
    '/rpw_checkout_success.html',
    ssrRoute('/rpw_checkout_success.html', rpwSuccessLoader)
  ),
  HttpRouter.get('/blog', ssrRoute('/blog/', blogLoader)),
  HttpRouter.get('/blog/:slug', renderPostSsr)
);

const dataRouter = HttpRouter.empty.pipe(
  HttpRouter.get('/_data/home', jsonRoute(homeLoader)),
  HttpRouter.get('/_data/retainer', jsonRoute(retainerLoader)),
  HttpRouter.get('/_data/slack', jsonRoute(slackLoader)),
  HttpRouter.get('/_data/status', jsonRoute(statusLoader)),
  HttpRouter.get('/_data/four-line-fridays', jsonRoute(fourLineLoader)),
  HttpRouter.get('/_data/threadpilot', jsonRoute(threadpilotLoader)),
  HttpRouter.get('/_data/rpw-checkout-success', jsonRoute(rpwSuccessLoader)),
  HttpRouter.get('/_data/blog', jsonRoute(blogLoader)),
  HttpRouter.get(
    '/_data/blog/:slug',
    Effect.gen(function* () {
      const t0 = performance.now();
      const { slug } = yield* HttpRouter.params;
      const content = yield* ContentService;
      const data = yield* content.getPostData(slug ?? '');
      return renderJsonResponse(data, t0);
    }).pipe(
      Effect.catchTag('PostNotFound', (err) =>
        HttpServerResponse.unsafeJson(
          { error: 'PostNotFound', slug: err.slug },
          {
            status: 404,
            headers: {
              ...BASE_SECURITY_HEADERS,
              'cache-control': CACHE_CONTROL_NO_STORE,
            },
          }
        )
      )
    )
  )
);

const router = HttpRouter.concat(ssrRouter, dataRouter);

const runtime = ManagedRuntime.make(ContentServiceLive);
let handlerPromise: Promise<(request: Request) => Promise<Response>> | undefined;

function getHandler() {
  handlerPromise ??= runtime.runtime().then((rt) => HttpApp.toWebHandlerRuntime(rt)(router));
  return handlerPromise;
}

async function renderJpHomeResponse(): Promise<Response> {
  const t0 = performance.now();
  const data = await runtime.runPromise(jpHomeLoader);
  const html = renderDocumentHtml('/', data);
  const dur = (performance.now() - t0).toFixed(2);
  return new Response(html, {
    status: 200,
    headers: {
      ...HTML_SECURITY_HEADERS,
      'content-type': 'text/html; charset=utf-8',
      'cache-control': CACHE_CONTROL_SSR,
      'server-timing': `ssr;dur=${dur}`,
    },
  });
}

export interface Env {
  readonly ASSETS: Fetcher;
}

function isEdgeCache(value: unknown): value is Cache {
  return (
    value !== null &&
    typeof value === 'object' &&
    'match' in value &&
    typeof value.match === 'function' &&
    'put' in value &&
    typeof value.put === 'function'
  );
}

function getDefaultEdgeCache(): Cache | null {
  if (typeof caches === 'undefined') {return null;}
  if ('default' in caches && isEdgeCache(caches.default)) {
    return caches.default;
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // speedshop.co.jp host routing (Option A: single Worker serves JP landing page & redirects non-root paths to speedshop.co)
    const jpAction = resolveJpHostAction(url);
    if (jpAction?.kind === 'redirect') {
      return new Response(null, {
        status: 301,
        headers: {
          ...BASE_SECURITY_HEADERS,
          location: jpAction.location,
          'cache-control': CACHE_CONTROL_SSR,
        },
      });
    }

    // Business card content negotiation (/card, /card/yuki, /card.vcf, ?format=json, etc.)
    if (
      url.pathname === '/card' ||
      url.pathname.startsWith('/card/') ||
      url.pathname.startsWith('/card.')
    ) {
      const cardRes = await handleCardRoute(request, env.ASSETS);
      if (cardRes) {return cardRes;}
    }

    const isLocal = url.hostname === '127.0.0.1' || url.hostname === 'localhost';

    // Dev-only typography & vertical rhythm tools (404 in production)
    if (isLocal && (url.pathname === '/type_specimen.html' || url.pathname === '/type_specimen')) {
      return new Response(renderDevToolHtml('type_specimen'), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': CACHE_CONTROL_NO_STORE,
        },
      });
    }
    if (isLocal && (url.pathname === '/vertical_debug.html' || url.pathname === '/vertical_debug')) {
      return new Response(renderDevToolHtml('vertical_debug'), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': CACHE_CONTROL_NO_STORE,
        },
      });
    }
    if (isLocal && (url.pathname === '/og_preview.html' || url.pathname === '/og_preview')) {
      return new Response(renderOgPreviewHtml(), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    // Edge cache lookup via Cloudflare Cache API for GET requests (versioned by BUILD_ID)
    const acceptsMarkdown = (request.headers.get('accept') || '').split(',').some((range) => {
      const [type, ...params] = range.trim().toLowerCase().split(';');
      return type.trim() === 'text/markdown' && !params.some((param) => /^q=0(?:\.0*)?$/.test(param.trim()));
    });
    const isCacheable =
      !isLocal &&
      request.method === 'GET' &&
      !acceptsMarkdown &&
      !(request.headers.get('cache-control') || '').includes('no-cache');

    const edgeCache = getDefaultEdgeCache();

    const cacheKey = new Request(buildEdgeCacheKeyUrl(request.url, BUILD_ID), { method: 'GET' });

    if (isCacheable && edgeCache) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {return cached;}
    }

    const normalizedPath = normalizeRequestPath(url.pathname);
    const normalizedRequest =
      normalizedPath !== url.pathname
        ? new Request(new URL(normalizedPath + url.search, url.origin), request)
        : request;

    const isLocalJpPreview =
      isLocal && (url.pathname === '/jp' || url.pathname === '/jp/');

    let response: Response;
    if (jpAction?.kind === 'serve-jp-home' || isLocalJpPreview) {
      response = await renderJpHomeResponse();
    } else {
      const handleRequest = await getHandler();
      response = await handleRequest(normalizedRequest);
    }

    // Both unmatched routes and server-rendered missing posts reach this point.
    if (response.status === 404 && acceptsMarkdown && !normalizedPath.startsWith('/_data/')) {
      return new Response(
        `# 404 — Page not found\n\nThe requested page could not be found.\n\n[Browse Speedshop pages](${EN_SITE_URL}/llms.txt)\n`,
        {
          status: 404,
          headers: {
            ...BASE_SECURITY_HEADERS,
            'content-type': 'text/markdown; charset=utf-8',
            'cache-control': CACHE_CONTROL_NO_STORE,
            vary: 'Accept',
          },
        }
      );
    }

    if (response.status === 404 && !(response.headers.get('content-type') || '').includes('text/html')) {
      if (normalizedPath.startsWith('/_data/')) {
        if (!(response.headers.get('content-type') || '').includes('application/json')) {
          response = new Response(JSON.stringify({ error: 'NotFound' }), {
            status: 404,
            headers: {
              ...BASE_SECURITY_HEADERS,
              'content-type': 'application/json; charset=utf-8',
              'cache-control': CACHE_CONTROL_NO_STORE,
            },
          });
        }
      } else {
        response = new Response(renderNotFoundHtml(), {
          status: 404,
          headers: {
            ...HTML_SECURITY_HEADERS,
            'content-type': 'text/html; charset=utf-8',
            'cache-control': CACHE_CONTROL_NO_STORE,
          },
        });
      }
    }

    if (
      isLocal &&
      url.searchParams.get('vertical_debug') === '1' &&
      (response.headers.get('content-type') || '').includes('text/html')
    ) {
      const html = (await response.text()).replace('</body>', `${VERTICAL_DEBUG_OVERLAY_HTML}\n</body>`);
      response = new Response(html, { status: response.status, headers: response.headers });
    }

    if (isCacheable && edgeCache && isResponseCacheableAtEdge(response)) {
      ctx.waitUntil(edgeCache.put(cacheKey, response.clone()));
    }

    return response;
  },
} satisfies ExportedHandler<Env>;
