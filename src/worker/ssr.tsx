import { renderToString } from 'preact-render-to-string';
import { CONTENT_HASH } from '../generated/build-meta';
import { DEV_CSS, ROUTE_CSS } from '../generated/route-css';
import { WORDMARK_SVG } from '../generated/site-data';
import { OG_IMAGES } from '../generated/og-images';
import {
  DEV_ASSET_IMAGES,
  DEV_ASSET_VIDEOS,
  DEV_LIVE_OG,
  DEV_S_MARK_SVG,
  OG_PREVIEW_HTML,
  TYPE_SPECIMEN_HTML,
  VERTICAL_DEBUG_HTML,
  VERTICAL_DEBUG_OVERLAY_HTML,
} from '../generated/dev-tools';
import { AppShell } from '../shared/AppShell';
import { RouterContext } from '../shared/LinkContext';
import HomePage from '../shared/pages/HomePage';
import JpHomePage from '../shared/pages/JpHomePage';
import RetainerPage from '../shared/pages/RetainerPage';
import BlogIndexPage from '../shared/pages/BlogIndexPage';
import PostPage from '../shared/pages/PostPage';
import SlackPage from '../shared/pages/SlackPage';
import StatusPage from '../shared/pages/StatusPage';
import FourLineFridaysPage from '../shared/pages/FourLineFridaysPage';
import ThreadpilotPage from '../shared/pages/ThreadpilotPage';
import RpwSuccessPage from '../shared/pages/RpwSuccessPage';
import { buildSeoHeadTags } from './seo';
import type { RoutePayload } from '../shared/routes';
import clientManifest from '../../dist/client/.vite/manifest.json';

type ViteManifest = Record<
  string,
  {
    file: string;
    isEntry?: boolean;
    imports?: Array<string>;
    dynamicImports?: Array<string>;
  }
>;

const manifest = clientManifest as ViteManifest;
const entryAsset = manifest['src/client/entry.tsx']?.file;
export const BUILD_ID = `${entryAsset ?? 'dev'}:${CONTENT_HASH}`;

const CHUNK_BY_KIND: Record<RoutePayload['kind'], string> = {
  home: 'src/shared/pages/HomePage.tsx',
  'jp-home': 'src/shared/pages/JpHomePage.tsx',
  retainer: 'src/shared/pages/RetainerPage.tsx',
  blog: 'src/shared/pages/BlogIndexPage.tsx',
  post: 'src/shared/pages/PostPage.tsx',
  slack: 'src/shared/pages/SlackPage.tsx',
  status: 'src/shared/pages/StatusPage.tsx',
  'four-line': 'src/shared/pages/FourLineFridaysPage.tsx',
  threadpilot: 'src/shared/pages/ThreadpilotPage.tsx',
  'rpw-success': 'src/shared/pages/RpwSuccessPage.tsx',
};

function getPreloadFiles(kind: RoutePayload['kind']): ReadonlyArray<string> {
  const files = new Set<string>();
  if (entryAsset) {files.add(entryAsset);}

  const routeEntry = manifest[CHUNK_BY_KIND[kind]];
  if (routeEntry?.file) {
    files.add(routeEntry.file);
    // Also preload shared imported chunks (e.g. components.js) to avoid 2nd-hop waterfall
    for (const imp of routeEntry.imports ?? []) {
      const impFile = manifest[imp]?.file;
      if (impFile) {files.add(impFile);}
    }
  }
  if (kind === 'home' || kind === 'jp-home' || kind === 'retainer') {
    const vizCoreFile = manifest['src/client/viz-core.js']?.file;
    if (vizCoreFile) {files.add(vizCoreFile);}
  }
  return Array.from(files);
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replaceAll('<', String.raw`\u003c`);
}

function renderRouteElement(data: RoutePayload) {
  switch (data.kind) {
    case 'home':
      return <HomePage data={data} />;
    case 'jp-home':
      return <JpHomePage data={data} />;
    case 'retainer':
      return <RetainerPage data={data} />;
    case 'blog':
      return <BlogIndexPage data={data} />;
    case 'post':
      return <PostPage data={data} />;
    case 'slack':
      return <SlackPage data={data} />;
    case 'status':
      return <StatusPage data={data} />;
    case 'four-line':
      return <FourLineFridaysPage data={data} />;
    case 'threadpilot':
      return <ThreadpilotPage data={data} />;
    case 'rpw-success':
      return <RpwSuccessPage data={data} />;
  }
}

export function renderDevToolHtml(tool: 'type_specimen' | 'vertical_debug'): string {
  const title = tool === 'type_specimen' ? 'Type Specimen | Speedshop' : 'Vertical Rhythm Debug | Speedshop';
  const bodyHtml = tool === 'type_specimen' ? TYPE_SPECIMEN_HTML : VERTICAL_DEBUG_HTML;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style id="inline-css">${DEV_CSS}</style></head><body><main aria-label="Content">${bodyHtml}</main>${VERTICAL_DEBUG_OVERLAY_HTML}</body></html>`;
}

export function renderOgPreviewHtml(): string {
  const payload = {
    entries: Object.values(OG_IMAGES),
    allImages: DEV_ASSET_IMAGES,
    allVideos: DEV_ASSET_VIDEOS,
    wordmarkSvg: WORDMARK_SVG,
    sMarkSvg: DEV_S_MARK_SVG,
    liveRenderEnabled: DEV_LIVE_OG,
    renderServerUrl: 'http://127.0.0.1:8789',
  };
  const scriptTag = `<script id="__OG_PREVIEW_DATA__" type="application/json">${safeJsonForScript(payload)}</script>`;
  return OG_PREVIEW_HTML.replace('<!-- __OG_PREVIEW_PAYLOAD__ -->', scriptTag);
}

export function renderNotFoundHtml(): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Speedshop</title><link rel="icon" type="image/svg+xml" href="/assets/icons/speedshop_s.svg" sizes="any"><meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)"><style id="inline-css">${ROUTE_CSS.home}</style></head><body><main aria-label="Content"><div class="container"><div class="row" style="margin-top:3.5rem"><div class="column"><p style="max-width:22rem"><a href="/" aria-label="Speedshop homepage">${WORDMARK_SVG}</a></p><h1>404 &mdash; Page not found</h1><p>The page you requested does not exist or may have moved.</p><p><a class="button" href="/">Go to homepage</a> <a href="/blog/" style="margin-left:1.5rem">Read the blog</a></p></div></div></div></main></body></html>`;
}

export function renderDocumentHtml(
  pathname: string,
  data: RoutePayload
): string {
  const appHtml = renderToString(
    <RouterContext.Provider
      value={{
        navigate: () => {},
        prefetch: () => {},
      }}
    >
      <AppShell>{renderRouteElement(data)}</AppShell>
    </RouterContext.Provider>
  );

  const preloadTags = [
    ...getPreloadFiles(data.kind).map((file) => `<link rel="modulepreload" href="/${file}">`),
    ...(data.kind === 'retainer'
      ? ['<link rel="modulepreload" href="/assets/js/viz/signal.js">']
      : []),
  ].join('');

  const vizBootScript =
    data.kind === 'home' || data.kind === 'jp-home'
      ? 'window.vizP=window.vizLoad();'
      : data.kind === 'retainer'
        ? "window.vizPName='signal';window.vizP=window.vizLoad('signal');"
        : '';
  const seoTags = buildSeoHeadTags(pathname, data);

  const dehydratedData =
    data.kind === 'post'
      ? { ...data, post: { ...data.post, html: '' } }
      : data.kind === 'four-line' && !data.partial
        ? { ...data, archive: { ...data.archive, lines: [] } }
        : data;

  const entryTag = entryAsset ? `<script type="module" src="/${entryAsset}"></script>` : '';
  const htmlLang = data.kind === 'jp-home' ? 'ja' : 'en';

  return `<!DOCTYPE html><html lang="${htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${seoTags}<style id="inline-css">${ROUTE_CSS[data.kind]}</style>${preloadTags}<script>window.vizLoad=function(name){var vizOptions = name ? [name] : ['dazzle', 'xerox', 'copper', 'ansi', 'rave', 'tunnel', 'c64-plasma', 'c64-petscii', 'dos-memories'];var v=new URLSearchParams(location.search).get('viz');if(vizOptions.indexOf(v)<0)v=vizOptions[(Math.random()*vizOptions.length)|0];return import('/assets/js/viz/'+v+'.js');};${vizBootScript}</script></head><body><div id="root">${appHtml}</div><script id="__ROUTE_DATA__" type="application/json">${safeJsonForScript(dehydratedData)}</script>${entryTag}</body></html>`;
}
