import { Fragment, h, options as preactOptions } from 'preact';
import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { DEV_CSS, ROUTE_CSS } from '../generated/route-css';
import {
  TYPE_SPECIMEN_HTML,
  VERTICAL_DEBUG_HTML,
  VERTICAL_DEBUG_OVERLAY_HTML,
} from '../generated/dev-tools';
import { AppShell } from '../shared/AppShell';
import HomePage from '../shared/pages/HomePage';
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
const vizAsset = manifest['src/client/viz.ts']?.file;
const postAsset = manifest['src/client/post.ts']?.file;
const fourLineAsset = manifest['src/client/four-line.ts']?.file;
export const BUILD_ID = vizAsset ?? 'dev';

const SPECULATION_RULES =
  '<script type="speculationrules">{"prefetch":[{"where":{"href_matches":"/*"},"eagerness":"moderate"}]}</script>';

function renderRouteElement(data: RoutePayload) {
  switch (data.kind) {
    case 'home':
      return <HomePage data={data} />;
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

function getRouteScriptAsset(kind: RoutePayload['kind']): string | undefined {
  if (kind === 'home' || kind === 'retainer') {return vizAsset;}
  if (kind === 'post') {return postAsset;}
  if (kind === 'four-line') {return fourLineAsset;}
  return undefined;
}

const commentNode: VNode = h(Fragment, null);
Object.assign(commentNode.props, { UNSTABLE_comment: '' });

function renderWithTextBoundaries(renderTree: () => VNode): string {
  const prevVnode = preactOptions.vnode ? preactOptions.vnode.bind(preactOptions) : undefined;
  preactOptions.vnode = (v: VNode<{ children?: ComponentChildren }>) => {
    const { children } = v.props;
    if (Array.isArray(children)) {
      const next: Array<unknown> = [];
      let prevPrim = false;
      for (const child of children as ReadonlyArray<unknown>) {
        const isPrim = typeof child === 'string' || typeof child === 'number';
        if (isPrim && prevPrim) {
          next.push(commentNode);
        }
        next.push(child);
        prevPrim = isPrim;
      }
      if (next.length !== children.length) {
        v.props.children = next as ComponentChildren;
      }
    }
    prevVnode?.(v);
  };
  try {
    return renderToString(renderTree());
  } finally {
    preactOptions.vnode = prevVnode;
  }
}

export function renderDocumentHtml(
  pathname: string,
  data: RoutePayload,
  options?: { readonly includeVerticalDebug?: boolean }
): string {
  const appHtml = renderWithTextBoundaries(() => <AppShell>{renderRouteElement(data)}</AppShell>);
  const seoTags = buildSeoHeadTags(pathname, data);
  const scriptAsset = getRouteScriptAsset(data.kind);

  const preloadTags = [
    ...(scriptAsset ? [`<link rel="modulepreload" href="/${scriptAsset}">`] : []),
    ...(data.kind === 'retainer'
      ? ['<link rel="modulepreload" href="/assets/js/viz/signal.js">']
      : []),
  ].join('');

  const vizHeadScript =
    data.kind === 'home'
      ? `<script>window.vizLoad=function(name){var vizOptions = name ? [name] : ['dazzle', 'xerox', 'copper', 'ansi', 'rave'];var v=new URLSearchParams(location.search).get('viz');if(vizOptions.indexOf(v)<0)v=vizOptions[(Math.random()*vizOptions.length)|0];return import('/assets/js/viz/'+v+'.js');};window.vizP=window.vizLoad();</script>`
      : data.kind === 'retainer'
        ? `<script>window.vizLoad=function(name){return import('/assets/js/viz/'+(name||'signal')+'.js');};window.vizPName='signal';window.vizP=window.vizLoad('signal');</script>`
        : '';

  const scriptTag = scriptAsset ? `<script type="module" src="/${scriptAsset}"></script>` : '';
  const debugHtml = options?.includeVerticalDebug ? VERTICAL_DEBUG_OVERLAY_HTML : '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${seoTags}<style id="inline-css">${ROUTE_CSS[data.kind]}</style>${preloadTags}${vizHeadScript}${SPECULATION_RULES}</head><body>${appHtml}${scriptTag}${debugHtml}</body></html>`;
}
