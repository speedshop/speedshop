#!/usr/bin/env node
// Single-command live dev loop:
// 1. Runs prepare.mjs on startup and whenever _posts/, _drafts/, or assets/ change
// 2. Runs `vite build --watch` for automatic client bundle rebuilds
// 3. Runs `wrangler dev --port 8788` (Miniflare auto-reloads Worker + static assets)

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createOgRenderer } from './og-renderer.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');
const port = process.env.PORT || '8788';
const ogPort = Number(process.env.OG_DEV_PORT || '8789');

function runPrepare() {
  const t0 = performance.now();
  try {
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/prepare.mjs')], {
      cwd: repoRoot,
      stdio: 'inherit',
      env: { ...process.env, SPEEDSHOP_DEV: '1' },
    });
    console.log(`[dev] prepare.mjs done in ${(performance.now() - t0).toFixed(0)}ms`);
  } catch (error) {
    console.error('[dev] prepare.mjs failed:', error instanceof Error ? error.message : String(error));
  }
}

// Initial content + client build before starting Wrangler so manifest.json exists
runPrepare();
execFileSync('npx', ['vite', 'build'], { cwd: repoRoot, stdio: 'inherit' });

const children = [];
const watchers = [];

function startChild(cmd, args, label) {
  const child = spawn(cmd, args, {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, SPEEDSHOP_DEV: '1' },
  });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[dev] ${label} exited with code ${code}`);
    }
  });
  children.push(child);
  return child;
}

startChild('npx', ['vite', 'build', '--watch'], 'vite');
startChild('npx', ['wrangler', 'dev', '--port', port], 'wrangler');

// Localhost-only live Satori OG preview render server for /og_preview editor
const ogRenderer = createOgRenderer(repoRoot);
async function handleOgRequest(req, res) {
  const origin = req.headers.origin || '';
  const allowOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)
    ? origin
    : `http://localhost:${port}`;
  res.setHeader('access-control-allow-origin', allowOrigin);
  res.setHeader('access-control-expose-headers', 'x-og-font-size');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${ogPort}`);
  if (reqUrl.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, fontName: path.basename(ogRenderer.fontPath) }));
    return;
  }

  if (reqUrl.pathname === '/render') {
    const title = reqUrl.searchParams.get('title') || 'Speedshop';
    const rawImage = (reqUrl.searchParams.get('image') || '').trim();
    const fit = reqUrl.searchParams.get('fit') === 'contain' ? 'contain' : 'cover';

    let image = null;
    if (rawImage) {
      const normalized = rawImage.startsWith('/') ? rawImage : `/assets/posts/img/${rawImage}`;
      const resolved = path.resolve(repoRoot, normalized.slice(1));
      const assetsRoot = path.resolve(repoRoot, 'assets');
      if (!resolved.startsWith(`${assetsRoot}${path.sep}`)) {
        res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Image path must be inside /assets/');
        return;
      }
      image = normalized;
    }

    try {
      const result = await ogRenderer.render({ title, image, imageFit: fit, useCache: false });
      res.writeHead(200, {
        'content-type': 'image/png',
        'cache-control': 'no-store',
        'x-og-font-size': String(result.fontSize),
      });
      res.end(result.png);
    } catch (error) {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(error instanceof Error ? error.message : String(error));
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
}

const ogServer = http.createServer((req, res) => {
  void handleOgRequest(req, res);
});

ogServer.listen(ogPort, '127.0.0.1', () => {
  console.log(`[dev] Live OG Satori server on http://127.0.0.1:${ogPort} (gallery at http://localhost:${port}/og_preview)`);
});

// Debounced watcher for content, CSS, and static assets
let timer = null;
function schedulePrepare(changedPath) {
  if (timer) {clearTimeout(timer);}
  timer = setTimeout(() => {
    timer = null;
    console.log(`[dev] change detected (${changedPath}) — rebuilding content...`);
    runPrepare();
  }, 150);
}

for (const dirRel of [
  '_posts',
  '_drafts',
  'assets/css',
  'assets/js/viz',
  'assets/img',
  'assets/icons',
  'dev-tools',
  'src/shared/og-static-routes.json',
]) {
  const full = path.join(repoRoot, dirRel);
  if (!fs.existsSync(full)) {continue;}
  try {
    const watcher = fs.watch(full, { recursive: true }, (_event, filename) => {
      schedulePrepare(filename ? `${dirRel}/${filename}` : dirRel);
    });
    watchers.push(watcher);
  } catch {
    // Ignore platforms where recursive watch is unsupported for optional dirs
  }
}

function shutdown() {
  ogServer.close();
  for (const w of watchers) {w.close();}
  for (const child of children) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
