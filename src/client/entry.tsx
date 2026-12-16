import { hydrate } from 'preact';
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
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
  'jp-home': () =>
    import('../shared/pages/JpHomePage').then(
      (mod) => (data) => (data.kind === 'jp-home' ? <mod.default data={data} /> : null)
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
  'jp-home': () => import('../generated/css/jp-home').then((mod) => mod.default),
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

function parseInternalTarget(raw: string) {
  const url = new URL(raw, window.location.origin);
  const normalizedPath = normalizePathname(url.pathname);
  const search = url.search;
  const hash = url.hash;
  const cacheKey =
    normalizedPath === '/four-line-fridays.html' && search
      ? `${normalizedPath}${search}`
      : normalizedPath;
  return {
    normalizedPath,
    search,
    hash,
    cacheKey,
    fullUrl: `${normalizedPath}${search}${hash}`,
  };
}

function fetchRouteData(
  pathname: string,
  lowPriority = false,
  search = ''
): Promise<RoutePayload> {
  const normalized = normalizePathname(pathname);
  const baseEndpoint = toDataEndpoint(normalized);
  if (!baseEndpoint) {
    return Promise.reject(new Error(`Unknown route: ${pathname}`));
  }
  const endpoint =
    baseEndpoint === '/_data/four-line-fridays' && search
      ? `${baseEndpoint}${search}`
      : baseEndpoint;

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

function prefetchRoute(rawTarget: string): void {
  const { normalizedPath, search, cacheKey } = parseInternalTarget(rawTarget);
  if (prefetchCache.has(cacheKey)) {return;}

  void preloadChunk(normalizedPath);
  if (normalizedPath === '/' || normalizedPath === '/retainer.html') {
    void loadVizCore();
  }
  if (normalizedPath === '/retainer.html') {
    void loadVizModule('signal');
  }
  const promise = fetchRouteData(normalizedPath, true, search).catch((error: unknown) => {
    prefetchCache.delete(cacheKey);
    throw error;
  });
  prefetchCache.set(cacheKey, promise);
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

function initImageLightbox(): () => void {
  const images = Array.from(
    document.querySelectorAll<HTMLImageElement>('.post article img, .slack-page .column img')
  ).filter((img) => !img.closest('a, video'));
  if (images.length === 0 || typeof HTMLDialogElement === 'undefined') {return () => {};}

  let dialog: HTMLDialogElement | null = null;
  let dialogImg: HTMLImageElement | null = null;

  const ensureDialog = () => {
    if (dialog && dialogImg) {return { dialog, dialogImg };}
    dialog = document.createElement('dialog');
    dialog.className = 'image-lightbox';
    dialog.setAttribute('aria-label', 'Zoomed image');
    dialogImg = document.createElement('img');
    dialogImg.alt = '';
    dialog.appendChild(dialogImg);
    dialog.addEventListener('click', () => {
      dialog?.close();
    });
    dialog.addEventListener('close', () => {
      dialogImg?.removeAttribute('src');
    });
    document.body.appendChild(dialog);
    return { dialog, dialogImg };
  };

  const listeners: Array<{ img: HTMLImageElement; handler: () => void }> = [];
  for (const img of images) {
    const handler = () => {
      const src = img.currentSrc || img.src;
      if (!src) {return;}
      const lb = ensureDialog();
      lb.dialogImg.src = src;
      lb.dialogImg.alt = img.alt || '';
      if (!lb.dialog.open) {
        lb.dialog.showModal();
      }
    };
    img.addEventListener('click', handler);
    listeners.push({ img, handler });
  }

  return () => {
    for (const { img, handler } of listeners) {
      img.removeEventListener('click', handler);
    }
    if (dialog) {
      if (dialog.open) {dialog.close();}
      dialog.remove();
      dialog = null;
      dialogImg = null;
    }
  };
}

function initPostGifMotion(): () => void {
  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video.post-gif'));
  if (videos.length === 0) {return () => {};}

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const inView = new Set<HTMLVideoElement>();
  const userPaused = new WeakSet<HTMLVideoElement>();
  const userResumed = new WeakSet<HTMLVideoElement>();

  const syncVideo = (v: HTMLVideoElement) => {
    const shouldPlay =
      !document.hidden &&
      inView.has(v) &&
      (userResumed.has(v) || (!reduced.matches && !userPaused.has(v)));

    if (shouldPlay) {
      if (v.preload === 'none') {
        v.preload = 'metadata';
      }
      delete v.dataset.paused;
      void v.play().catch(() => {});
    } else {
      v.pause();
      if (userPaused.has(v)) {
        v.dataset.paused = '1';
      } else {
        delete v.dataset.paused;
      }
    }
  };

  const syncAll = () => {
    for (const v of videos) {
      syncVideo(v);
    }
  };

  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    const videoByEl = new Map<Element, HTMLVideoElement>();
    for (const v of videos) {
      videoByEl.set(v, v);
    }
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const v = videoByEl.get(entry.target);
          if (!v) {continue;}
          if (entry.isIntersecting) {
            inView.add(v);
          } else {
            inView.delete(v);
          }
          syncVideo(v);
        }
      },
      { rootMargin: '150px 0px', threshold: 0.01 }
    );
    for (const v of videos) {
      observer.observe(v);
    }
  } else {
    for (const v of videos) {
      inView.add(v);
    }
    syncAll();
  }

  const clickHandlers: Array<{ v: HTMLVideoElement; handler: () => void }> = [];
  for (const v of videos) {
    const handler = () => {
      if (v.paused) {
        userPaused.delete(v);
        userResumed.add(v);
        inView.add(v);
        if (v.preload === 'none') {
          v.preload = 'metadata';
        }
        delete v.dataset.paused;
        void v.play().catch(() => {});
      } else {
        userResumed.delete(v);
        userPaused.add(v);
        v.pause();
        v.dataset.paused = '1';
      }
    };
    v.addEventListener('click', handler);
    clickHandlers.push({ v, handler });
  }

  reduced.addEventListener?.('change', syncAll);
  document.addEventListener('visibilitychange', syncAll);

  return () => {
    observer?.disconnect();
    reduced.removeEventListener?.('change', syncAll);
    document.removeEventListener('visibilitychange', syncAll);
    for (const { v, handler } of clickHandlers) {
      v.removeEventListener('click', handler);
      v.pause();
    }
  };
}

function updateHeadMeta(normalizedPath: string, data: RoutePayload): void {
  document.title = data.title.includes('Speedshop') ? data.title : `${data.title} | Speedshop`;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) {
    canonical.href = `https://www.speedshop.co${normalizedPath}`;
  }
  const desc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (desc) {
    desc.content = data.description;
  }
}

function getSavedScrollY(state: unknown): number | null {
  if (state !== null && typeof state === 'object' && 'scrollY' in state) {
    const val = state.scrollY;
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function saveCurrentScrollY(path: string): void {
  window.history.replaceState({ path, scrollY: window.scrollY }, '');
}

function scrollToHashOrPosition(hash: string, scrollY: number | null): void {
  if (hash.length > 1) {
    let targetId = hash.slice(1);
    try {
      targetId = decodeURIComponent(targetId);
    } catch {
      // keep raw fragment
    }
    const target = document.getElementById(targetId);
    if (target) {
      target.scrollIntoView();
      return;
    }
  }
  window.scrollTo(0, scrollY ?? 0);
}

function ClientApp({
  initialData,
  initialPath,
  initialSearch,
  initialRenderPage,
  initialCss,
}: {
  readonly initialData: RoutePayload;
  readonly initialPath: string;
  readonly initialSearch: string;
  readonly initialRenderPage: PageRenderer;
  readonly initialCss: string;
}) {
  const [routeState, setRouteState] = useState<{
    path: string;
    search: string;
    data: RoutePayload;
    renderPage: PageRenderer;
    css: string;
    navSeq: number;
  }>({
    path: initialPath,
    search: initialSearch,
    data: initialData,
    renderPage: initialRenderPage,
    css: initialCss,
    navSeq: 0,
  });

  const navSeqRef = useRef(0);
  const currentLocRef = useRef({ path: initialPath, search: initialSearch });
  const pendingScrollRef = useRef<{
    readonly hash: string;
    readonly scrollY: number | null;
    readonly focusMain: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    currentLocRef.current = { path: routeState.path, search: routeState.search };
    const styleEl = document.getElementById('inline-css');
    if (styleEl && styleEl.textContent !== routeState.css) {
      styleEl.textContent = routeState.css;
    }
  }, [routeState.css, routeState.path, routeState.search]);

  useEffect(() => {
    if (!('scrollRestoration' in window.history)) {return;}
    const prev = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = prev;
    };
  }, []);

  useEffect(() => {
    initMobileSidenotes();
    const cleanupLightbox = initImageLightbox();
    const cleanupGifs = initPostGifMotion();
    const cleanupViz = mountViz();
    return () => {
      cleanupLightbox();
      cleanupGifs();
      cleanupViz();
    };
  }, [routeState.path, routeState.navSeq]);

  useEffect(() => {
    const pending = pendingScrollRef.current;
    if (!pending) {return;}
    pendingScrollRef.current = null;
    scrollToHashOrPosition(pending.hash, pending.scrollY);
    if (pending.focusMain) {
      const main = document.querySelector<HTMLElement>('main');
      main?.focus({ preventScroll: true });
    }
  }, [routeState.navSeq]);

  const navigateInternal = useCallback(
    (to: string, pushHistory: boolean, popScrollY: number | null = null) => {
      const { normalizedPath, search, hash, cacheKey, fullUrl } = parseInternalTarget(to);
      const cur = currentLocRef.current;

      if (normalizedPath === cur.path && search === cur.search) {
        if (pushHistory && hash && hash !== window.location.hash) {
          saveCurrentScrollY(cur.path);
          window.history.pushState({ path: normalizedPath, scrollY: 0 }, '', fullUrl);
        }
        if (hash || popScrollY !== null) {
          scrollToHashOrPosition(hash, popScrollY);
        }
        return;
      }

      const kind = kindFromPath(normalizedPath);
      if (!kind) {
        window.location.href = fullUrl;
        return;
      }

      const seq = navSeqRef.current + 1;
      navSeqRef.current = seq;

      const dataPromise =
        prefetchCache.get(cacheKey) ?? fetchRouteData(normalizedPath, false, search);
      const pagePromise = loadPageChunk(kind);
      const cssPromise = loadRouteCss(kind);

      Promise.all([dataPromise, pagePromise, cssPromise])
        .then(([data, renderPage, css]) => {
          if (seq !== navSeqRef.current) {return;}
          if (pushHistory) {
            saveCurrentScrollY(cur.path);
            window.history.pushState({ path: normalizedPath, scrollY: 0 }, '', fullUrl);
          }
          updateHeadMeta(normalizedPath, data);
          pendingScrollRef.current = {
            hash,
            scrollY: pushHistory ? null : popScrollY,
            focusMain: pushHistory,
          };
          setRouteState({ path: normalizedPath, search, data, renderPage, css, navSeq: seq });
        })
        .catch(() => {
          if (seq !== navSeqRef.current) {return;}
          window.location.href = fullUrl;
        });
    },
    []
  );

  const navigate = useCallback((to: string) => navigateInternal(to, true), [navigateInternal]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const savedY = getSavedScrollY(event.state);
      navigateInternal(
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
        false,
        savedY
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [navigateInternal]);

  return (
    <RouterContext.Provider
      value={{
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
  const initialSearch = window.location.search;
  const initialCacheKey =
    initialPath === '/four-line-fridays.html' && initialSearch
      ? `${initialPath}${initialSearch}`
      : initialPath;
  const initialCss = document.getElementById('inline-css')?.textContent ?? '';
  loadedCss.set(initialData.kind, initialCss);
  prefetchCache.set(initialCacheKey, Promise.resolve(initialData));
  const initialRenderPage = await loadPageChunk(initialData.kind);
  hydrate(
    <ClientApp
      initialData={initialData}
      initialPath={initialPath}
      initialSearch={initialSearch}
      initialRenderPage={initialRenderPage}
      initialCss={initialCss}
    />,
    rootEl
  );
}

void hydrateApp();
