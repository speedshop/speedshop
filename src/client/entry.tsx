import { hydrate } from 'preact';
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { AppShell } from '../shared/AppShell';
import { RouterContext } from '../shared/LinkContext';
import { kindFromPath, normalizePathname, toDataEndpoint } from '../shared/routes';
import type { RoutePayload } from '../shared/routes';
import type { boot as vizBootType, VizEngine, VizModule } from './viz-core.js';

let vizCorePromise: Promise<{ boot: typeof vizBootType }> | null = null;
function loadVizCore() {
  vizCorePromise ??= import('./viz-core.js');
  return vizCorePromise;
}

type PageRenderer = (data: RoutePayload) => ComponentChildren;

const chunkLoaders: Record<RoutePayload['kind'], () => Promise<PageRenderer>> = {
  home: () =>
    import('../shared/pages/HomePage').then(
      (mod) => (data) => (data.kind === 'home' ? <mod.default data={data} /> : null)
    ),
  retainer: () =>
    import('../shared/pages/RetainerPage').then(
      (mod) => (data) => (data.kind === 'retainer' ? <mod.default data={data} /> : null)
    ),
  blog: () =>
    import('../shared/pages/BlogIndexPage').then(
      (mod) => (data) => (data.kind === 'blog' ? <mod.default data={data} /> : null)
    ),
  post: () =>
    import('../shared/pages/PostPage').then(
      (mod) => (data) => (data.kind === 'post' ? <mod.default data={data} /> : null)
    ),
  slack: () =>
    import('../shared/pages/SlackPage').then(
      (mod) => (data) => (data.kind === 'slack' ? <mod.default data={data} /> : null)
    ),
  status: () =>
    import('../shared/pages/StatusPage').then(
      (mod) => (data) => (data.kind === 'status' ? <mod.default data={data} /> : null)
    ),
  'four-line': () =>
    import('../shared/pages/FourLineFridaysPage').then(
      (mod) => (data) => (data.kind === 'four-line' ? <mod.default data={data} /> : null)
    ),
  threadpilot: () =>
    import('../shared/pages/ThreadpilotPage').then(
      (mod) => (data) => (data.kind === 'threadpilot' ? <mod.default data={data} /> : null)
    ),
  'rpw-success': () =>
    import('../shared/pages/RpwSuccessPage').then(
      (mod) => (data) => (data.kind === 'rpw-success' ? <mod.default data={data} /> : null)
    ),
};

const cssLoaders: Record<RoutePayload['kind'], () => Promise<string>> = {
  home: () => import('../generated/css/home').then((mod) => mod.default),
  retainer: () => import('../generated/css/retainer').then((mod) => mod.default),
  blog: () => import('../generated/css/blog').then((mod) => mod.default),
  post: () => import('../generated/css/post').then((mod) => mod.default),
  slack: () => import('../generated/css/slack').then((mod) => mod.default),
  status: () => import('../generated/css/status').then((mod) => mod.default),
  'four-line': () => import('../generated/css/four-line').then((mod) => mod.default),
  threadpilot: () => import('../generated/css/threadpilot').then((mod) => mod.default),
  'rpw-success': () => import('../generated/css/rpw-success').then((mod) => mod.default),
};

const loadedPages = new Map<RoutePayload['kind'], PageRenderer>();
const loadedCss = new Map<RoutePayload['kind'], string>();

function loadPageChunk(kind: RoutePayload['kind']): Promise<PageRenderer> {
  const existing = loadedPages.get(kind);
  if (existing) {return Promise.resolve(existing);}
  return chunkLoaders[kind]().then((renderer) => {
    loadedPages.set(kind, renderer);
    return renderer;
  });
}

function loadRouteCss(kind: RoutePayload['kind']): Promise<string> {
  const existing = loadedCss.get(kind);
  if (existing !== undefined) {return Promise.resolve(existing);}
  return cssLoaders[kind]().then((css) => {
    loadedCss.set(kind, css);
    return css;
  });
}

function preloadChunk(pathname: string): Promise<PageRenderer | null> {
  const kind = kindFromPath(pathname);
  if (!kind) {return Promise.resolve(null);}
  void loadRouteCss(kind);
  return loadPageChunk(kind);
}

const prefetchCache = new Map<string, Promise<RoutePayload>>();

function isRoutePayload(value: unknown): value is RoutePayload {
  return (
    value !== null &&
    typeof value === 'object' &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    'title' in value &&
    typeof value.title === 'string'
  );
}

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
    const parsed: unknown = await res.json();
    if (!isRoutePayload(parsed)) {
      throw new Error(`Invalid route payload from ${endpoint}`);
    }
    return parsed;
  });
}

const vizModuleCache = new Map<string, Promise<VizModule>>();

function loadVizModule(name?: string): Promise<VizModule> | null {
  if (!window.vizLoad) {return null;}
  if (!name) {
    const existing = window.vizP;
    if (existing && !window.vizPName) {
      window.vizP = null;
      return existing;
    }
    return window.vizLoad();
  }
  const cached = vizModuleCache.get(name);
  if (cached) {return cached;}
  if (window.vizP && window.vizPName === name) {
    const existing = window.vizP;
    window.vizP = null;
    window.vizPName = null;
    vizModuleCache.set(name, existing);
    return existing;
  }
  const p = window.vizLoad(name);
  vizModuleCache.set(name, p);
  return p;
}

function prefetchRoute(pathname: string): void {
  const normalized = normalizePathname(pathname);
  if (prefetchCache.has(normalized)) {return;}

  void preloadChunk(normalized);
  if (normalized === '/' || normalized === '/retainer.html') {
    void loadVizCore();
  }
  if (normalized === '/retainer.html') {
    void loadVizModule('signal');
  }
  const promise = fetchRouteData(normalized, true).catch((error: unknown) => {
    prefetchCache.delete(normalized);
    throw error;
  });
  prefetchCache.set(normalized, promise);
}

declare global {
  interface Window {
    vizLoad?: (name?: string) => Promise<VizModule>;
    vizP?: Promise<VizModule> | null;
    vizPName?: string | null;
  }
}

function placeHomeCta() {
  const content = document.querySelector('.home-content');
  const cta = document.querySelector('.home-page .contact-cta');
  if (!content || !cta) {return;}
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
  const canvas = document.querySelector<HTMLCanvasElement>('#sslogocanvas');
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
  if (!moduleP) {return () => {};}
  const coreP = loadVizCore();

  canvas.dataset.viz = '1';

  const update = () => {
    placeHomeCta();
    if (!engine) {return;}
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
    void coreP
      .then(({ boot }) =>
        boot(
          canvas,
          moduleP,
          () => {
            canvas.style.opacity = '1';
          },
          () => !cancelled
        )
      )
      .then((inst) => {
        if (cancelled || !inst) {
          if (inst) {
            if (inst.destroy) {inst.destroy();}
            else {inst.stop();}
          }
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
    if (cancelled) {return;}
    raf2 = window.requestAnimationFrame(() => {
      raf2 = null;
      if (!cancelled) {startBoot();}
    });
  });

  reduced.addEventListener?.('change', update);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('resize', update);

  return () => {
    cancelled = true;
    if (raf1 !== null) {window.cancelAnimationFrame(raf1);}
    if (raf2 !== null) {window.cancelAnimationFrame(raf2);}
    observer.disconnect();
    reduced.removeEventListener?.('change', update);
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('resize', update);
    delete canvas.dataset.viz;
    if (engine) {
      if (engine.destroy) {engine.destroy();}
      else {engine.stop();}
      engine = null;
    }
  };
}

function initMobileSidenotes() {
  const sidenotes = document.querySelectorAll<HTMLElement>('.post .sidenote');
  sidenotes.forEach((sn, idx) => {
    if (sn.dataset.sidenoteBound || sn.querySelector('img, video')) {return;}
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

function initPostGifMotion(): () => void {
  const videos = document.querySelectorAll<HTMLVideoElement>('video.post-gif');
  if (videos.length === 0) {return () => {};}
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sync = () => {
    videos.forEach((v) => {
      if (reduced.matches) {
        v.removeAttribute('autoplay');
        v.pause();
      } else {
        void v.play().catch(() => {});
      }
    });
  };
  sync();
  reduced.addEventListener?.('change', sync);
  return () => {
    reduced.removeEventListener?.('change', sync);
  };
}

function ClientApp({
  initialData,
  initialPath,
  initialRenderPage,
  initialCss,
}: {
  readonly initialData: RoutePayload;
  readonly initialPath: string;
  readonly initialRenderPage: PageRenderer;
  readonly initialCss: string;
}) {
  const [routeState, setRouteState] = useState<{
    path: string;
    data: RoutePayload;
    renderPage: PageRenderer;
    css: string;
  }>({
    path: initialPath,
    data: initialData,
    renderPage: initialRenderPage,
    css: initialCss,
  });

  useLayoutEffect(() => {
    const styleEl = document.getElementById('inline-css');
    if (styleEl && styleEl.textContent !== routeState.css) {
      styleEl.textContent = routeState.css;
    }
  }, [routeState.css]);

  useEffect(() => {
    initMobileSidenotes();
    const cleanupGifs = initPostGifMotion();
    const cleanupViz = mountViz();
    return () => {
      cleanupGifs();
      cleanupViz();
    };
  }, [routeState.path]);

  const navigateInternal = useCallback(
    (to: string, pushHistory: boolean) => {
      const normalized = normalizePathname(to);
      if (normalized === routeState.path) {return;}
      const kind = kindFromPath(normalized);
      if (!kind) {
        window.location.href = normalized;
        return;
      }

      const dataPromise = prefetchCache.get(normalized) ?? fetchRouteData(normalized);
      const pagePromise = loadPageChunk(kind);
      const cssPromise = loadRouteCss(kind);

      Promise.all([dataPromise, pagePromise, cssPromise])
        .then(([data, renderPage, css]) => {
          if (pushHistory) {
            window.history.pushState({ path: normalized }, '', normalized);
          }
          document.title = data.title;
          window.scrollTo(0, 0);
          setRouteState({ path: normalized, data, renderPage, css });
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

  return (
    <RouterContext.Provider
      value={{
        currentPath: routeState.path,
        navigate,
        prefetch: prefetchRoute,
      }}
    >
      <AppShell>{routeState.renderPage(routeState.data)}</AppShell>
    </RouterContext.Provider>
  );
}

async function hydrateApp() {
  const rootEl = document.getElementById('root');
  const dataEl = document.getElementById('__ROUTE_DATA__');
  if (!rootEl || !dataEl?.textContent) {return;}

  const parsed: unknown = JSON.parse(dataEl.textContent);
  if (!isRoutePayload(parsed)) {return;}

  let initialData = parsed;
  if (initialData.kind === 'post' && !initialData.post.html) {
    const bodyEl = rootEl.querySelector('[data-post-body]');
    if (bodyEl) {
      initialData = {
        ...initialData,
        post: { ...initialData.post, html: bodyEl.innerHTML },
      };
    }
  } else if (
    initialData.kind === 'four-line' &&
    !initialData.partial &&
    initialData.archive.lines.length === 0
  ) {
    const items = rootEl.querySelectorAll<HTMLLIElement>('li.four-line-result');
    const reconstructed = Array.from(items, (item) => {
      const bodyEl = item.querySelector('.four-line-body');
      return {
        id: item.id,
        issue_date: item.dataset.issueDate ?? '',
        line_html: bodyEl?.innerHTML ?? '',
        line_text: bodyEl?.textContent?.trim() ?? '',
      };
    });
    initialData = {
      ...initialData,
      archive: { ...initialData.archive, lines: reconstructed },
    };
  }
  const initialPath = normalizePathname(window.location.pathname);
  const initialCss = document.getElementById('inline-css')?.textContent ?? '';
  loadedCss.set(initialData.kind, initialCss);
  prefetchCache.set(initialPath, Promise.resolve(initialData));
  const initialRenderPage = await loadPageChunk(initialData.kind);
  hydrate(
    <ClientApp
      initialData={initialData}
      initialPath={initialPath}
      initialRenderPage={initialRenderPage}
      initialCss={initialCss}
    />,
    rootEl
  );
}

void hydrateApp();
