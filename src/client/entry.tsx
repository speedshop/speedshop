import { hydrate, type FunctionComponent } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { AppShell } from '../shared/AppShell';
import { RouterContext } from '../shared/LinkContext';
import { normalizePathname, toDataEndpoint, type RoutePayload } from '../shared/routes';
// Bundled directly into entry.tsx so cold load has 0 extra RTT for viz/core.js
// @ts-expect-error plain JS module copied from assets/js/viz/core.js
import { boot as vizBoot } from './viz-core.js';

type PageComponent = FunctionComponent<{ readonly data: any }>;

const chunkLoaders: Record<RoutePayload['kind'], () => Promise<{ default: PageComponent }>> = {
  home: () => import('../shared/pages/HomePage'),
  retainer: () => import('../shared/pages/RetainerPage'),
  blog: () => import('../shared/pages/BlogIndexPage'),
  post: () => import('../shared/pages/PostPage'),
  slack: () => import('../shared/pages/SlackPage'),
  status: () => import('../shared/pages/StatusPage'),
  'four-line': () => import('../shared/pages/FourLineFridaysPage'),
  threadpilot: () => import('../shared/pages/ThreadpilotPage'),
  'rpw-success': () => import('../shared/pages/RpwSuccessPage'),
};

const loadedPages = new Map<RoutePayload['kind'], PageComponent>();

function kindFromPath(pathname: string): RoutePayload['kind'] | null {
  const normalized = normalizePathname(pathname);
  if (normalized === '/') return 'home';
  if (normalized === '/retainer.html') return 'retainer';
  if (normalized === '/slack.html') return 'slack';
  if (normalized === '/status.html') return 'status';
  if (normalized === '/four-line-fridays.html') return 'four-line';
  if (normalized === '/threadpilot.html') return 'threadpilot';
  if (normalized === '/rpw_checkout_success.html') return 'rpw-success';
  if (normalized === '/blog/') return 'blog';
  if (normalized.startsWith('/blog/') && normalized.endsWith('/')) return 'post';
  return null;
}

function loadPageChunk(kind: RoutePayload['kind']): Promise<PageComponent> {
  const existing = loadedPages.get(kind);
  if (existing) return Promise.resolve(existing);
  return chunkLoaders[kind]().then((mod) => {
    loadedPages.set(kind, mod.default);
    return mod.default;
  });
}

function preloadChunk(pathname: string): Promise<unknown> {
  const kind = kindFromPath(pathname);
  return kind ? loadPageChunk(kind) : Promise.resolve();
}

const prefetchCache = new Map<string, Promise<RoutePayload>>();

function fetchRouteData(pathname: string, lowPriority = false): Promise<RoutePayload> {
  const normalized = normalizePathname(pathname);
  const endpoint = toDataEndpoint(normalized);
  if (!endpoint) {
    return Promise.reject(new Error(`Unknown route: ${pathname}`));
  }

  const init: RequestInit & { priority?: 'low' | 'high' | 'auto' } = {
    headers: { Accept: 'application/json' },
  };
  if (lowPriority) {
    init.priority = 'low';
  }

  return fetch(endpoint, init).then(async (res) => {
    if (!res.ok) {
      throw new Error(`Failed to fetch ${endpoint}: ${res.status}`);
    }
    return (await res.json()) as RoutePayload;
  });
}

const vizModuleCache = new Map<string, Promise<unknown>>();

function loadVizModule(name?: string): Promise<unknown> | null {
  if (!window.vizLoad) return null;
  if (!name) {
    const existing = window.vizP;
    if (existing) {
      window.vizP = null;
      return existing;
    }
    return window.vizLoad();
  }
  const cached = vizModuleCache.get(name);
  if (cached) return cached;
  const p = window.vizLoad(name);
  vizModuleCache.set(name, p);
  return p;
}

function prefetchRoute(pathname: string): void {
  const normalized = normalizePathname(pathname);
  if (prefetchCache.has(normalized)) return;

  void preloadChunk(normalized);
  if (normalized === '/retainer.html') {
    void loadVizModule('signal');
  }
  const promise = fetchRouteData(normalized, true).catch((err) => {
    prefetchCache.delete(normalized);
    throw err;
  });
  prefetchCache.set(normalized, promise);
}

type VizEngine = { resize: () => void; start: (asStill?: boolean) => void; stop: () => void };

declare global {
  interface Window {
    vizLoad?: (name?: string) => Promise<unknown>;
    vizP?: Promise<unknown> | null;
  }
}

function placeHomeCta() {
  const content = document.querySelector('.home-content');
  const cta = document.querySelector('.home-page .contact-cta');
  if (!content || !cta) return;
  const mobileLayout = window.matchMedia(
    '(max-width: 768px), (max-width: 940px) and (orientation: landscape)'
  );
  if (mobileLayout.matches && cta.nextElementSibling !== content) {
    content.parentNode?.insertBefore(cta, content);
  } else if (!mobileLayout.matches && content.nextElementSibling !== cta) {
    content.parentNode?.insertBefore(cta, content.nextSibling);
  }
}

function mountViz(): () => void {
  placeHomeCta();
  const canvas = document.getElementById('sslogocanvas') as HTMLCanvasElement | null;
  if (!canvas || !window.vizLoad) {
    window.addEventListener('resize', placeHomeCta);
    return () => window.removeEventListener('resize', placeHomeCta);
  }

  let cancelled = false;
  let engine: VizEngine | null = null;
  let inView = true;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const vizName = canvas.dataset.vizName;
  const moduleP = loadVizModule(vizName);
  if (!moduleP) return () => {};

  canvas.dataset.viz = '1';

  const update = () => {
    placeHomeCta();
    if (!engine) return;
    if (
      !inView ||
      document.hidden ||
      canvas.clientWidth < 1 ||
      canvas.clientHeight < 1
    ) {
      engine.stop();
      return;
    }
    engine.resize();
    engine.start(reduced.matches);
  };

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === canvas) {
        inView = entry.isIntersecting;
        update();
      }
    }
  });
  observer.observe(canvas);

  let raf1: number | null = null;
  let raf2: number | null = null;

  const startBoot = () => {
    void (vizBoot(
      canvas,
      moduleP,
      () => {
        canvas.style.opacity = '1';
      },
      () => !cancelled
    ) as Promise<VizEngine | null>)
      .then((inst) => {
        if (cancelled || !inst) {
          inst?.stop();
          return;
        }
        engine = inst;
        update();
      })
      .catch(() => {});
  };

  // Defer heavy WebGL/2D canvas boot past the next paint so clicks finish painting first (INP)
  raf1 = window.requestAnimationFrame(() => {
    raf1 = null;
    if (cancelled) return;
    raf2 = window.requestAnimationFrame(() => {
      raf2 = null;
      if (!cancelled) startBoot();
    });
  });

  reduced.addEventListener?.('change', update);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('resize', update);

  return () => {
    cancelled = true;
    if (raf1 !== null) window.cancelAnimationFrame(raf1);
    if (raf2 !== null) window.cancelAnimationFrame(raf2);
    observer.disconnect();
    reduced.removeEventListener?.('change', update);
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('resize', update);
    delete canvas.dataset.viz;
    if (engine) {
      engine.stop();
      engine = null;
    }
  };
}

function initMobileSidenotes() {
  const sidenotes = document.querySelectorAll<HTMLElement>('.post .sidenote');
  sidenotes.forEach((sn, idx) => {
    if (sn.dataset.sidenoteBound || sn.querySelector('img')) return;
    sn.dataset.sidenoteBound = '1';

    const numEl = sn.querySelector('.sidenote-number');
    const num = numEl ? numEl.textContent?.trim() || '' : '';
    const noteId = sn.id || `sidenote-${idx}`;
    sn.id = noteId;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sidenote-toggle';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', noteId);
    btn.setAttribute('aria-label', num ? `Toggle sidenote ${num}` : 'Toggle sidenote');
    btn.dataset.sidenoteNum = num;
    btn.textContent = num || 'Note +';
    btn.addEventListener('click', () => {
      const open = sn.classList.toggle('is-open');
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!btn.dataset.sidenoteNum) {
        btn.textContent = open ? 'Note −' : 'Note +';
      }
    });

    sn.insertAdjacentElement('beforebegin', btn);
  });
}

function ClientApp({
  initialData,
  initialPath,
  initialPage,
}: {
  readonly initialData: RoutePayload;
  readonly initialPath: string;
  readonly initialPage: PageComponent;
}) {
  const [routeState, setRouteState] = useState<{
    path: string;
    data: RoutePayload;
    Page: PageComponent;
  }>({
    path: initialPath,
    data: initialData,
    Page: initialPage,
  });

  useEffect(() => {
    initMobileSidenotes();
    return mountViz();
  }, [routeState.path]);

  const navigateInternal = useCallback(
    (to: string, pushHistory: boolean) => {
      const normalized = normalizePathname(to);
      if (normalized === routeState.path) return;
      const kind = kindFromPath(normalized);
      if (!kind) {
        window.location.href = normalized;
        return;
      }

      const dataPromise = prefetchCache.has(normalized)
        ? prefetchCache.get(normalized)!
        : fetchRouteData(normalized);
      const pagePromise = loadPageChunk(kind);

      Promise.all([dataPromise, pagePromise])
        .then(([data, Page]) => {
          if (pushHistory) {
            window.history.pushState({ path: normalized }, '', normalized);
          }
          document.title = data.title;
          window.scrollTo(0, 0);
          setRouteState({ path: normalized, data, Page });
        })
        .catch(() => {
          window.location.href = normalized;
        });
    },
    [routeState.path]
  );

  const navigate = useCallback((to: string) => navigateInternal(to, true), [navigateInternal]);

  useEffect(() => {
    const onPopState = () => {
      navigateInternal(window.location.pathname, false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [navigateInternal]);

  const ActivePage = routeState.Page;

  return (
    <RouterContext.Provider
      value={{
        currentPath: routeState.path,
        navigate,
        prefetch: prefetchRoute,
      }}
    >
      <AppShell>
        <ActivePage data={routeState.data} />
      </AppShell>
    </RouterContext.Provider>
  );
}

const rootEl = document.getElementById('root');
const dataEl = document.getElementById('__ROUTE_DATA__');

if (rootEl && dataEl?.textContent) {
  let initialData = JSON.parse(dataEl.textContent) as RoutePayload;
  if (initialData.kind === 'post' && !initialData.post.html) {
    const bodyEl = rootEl.querySelector('[data-post-body]');
    if (bodyEl) {
      initialData = {
        ...initialData,
        post: { ...initialData.post, html: bodyEl.innerHTML },
      };
    }
  }
  const initialPath = normalizePathname(window.location.pathname);

  void loadPageChunk(initialData.kind).then((InitialPage) => {
    hydrate(
      <ClientApp
        initialData={initialData}
        initialPath={initialPath}
        initialPage={InitialPage}
      />,
      rootEl
    );
  });
}
