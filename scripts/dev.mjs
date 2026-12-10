#!/usr/bin/env node
// Single-command live dev loop:
// 1. Runs prepare.mjs on startup and whenever _posts/, _drafts/, or assets/ change
// 2. Runs `vite build --watch` for automatic client bundle rebuilds
// 3. Runs `wrangler dev --port 8788` (Miniflare auto-reloads Worker + static assets)

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');
const port = process.env.PORT || '8788';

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

for (const dirRel of ['_posts', '_drafts', 'assets/css', 'assets/js/viz', 'assets/img', 'assets/icons']) {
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
