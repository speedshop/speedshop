#!/usr/bin/env node
// Standalone Pandoc PDF/EPUB generator decoupled from Jekyll.
// Outputs /blog/<slug>/index.{pdf,epub} and /blog/<slug>.{pdf,epub} into dist/client/
// so Cloudflare Workers Static Assets serves them directly.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

if (process.env.SKIP_PANDOC === '1') {
  console.log('SKIP_PANDOC=1 set; skipping PDF/EPUB generation.');
  process.exit(0);
}

const repoRoot = path.resolve(import.meta.dirname, '..');
const distClientDir = path.join(repoRoot, 'dist/client');
const cacheDir = path.join(repoRoot, '.pandoc-cache');
const luaFilter = path.join(repoRoot, '_pandoc/url_filter.lua');

const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.split('=')[1]) : Infinity;
const formatsArg = args.find((a) => a.startsWith('--formats='));
const formats = formatsArg ? formatsArg.split('=')[1].split(',') : ['epub', 'pdf'];

// Resolve pandoc binary (PATH or mise install)
function resolvePandoc() {
  try {
    execFileSync('pandoc', ['--version'], { stdio: 'ignore' });
    return 'pandoc';
  } catch {
    const misePandoc = path.join(
      process.env.HOME || '',
      '.local/share/mise/installs/pandoc/3.9.0.2/bin/pandoc'
    );
    if (fs.existsSync(misePandoc)) return misePandoc;
    throw new Error('pandoc not found on PATH or in mise installs');
  }
}

const pandocBin = resolvePandoc();
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(path.join(distClientDir, 'blog'), { recursive: true });

// Read generated posts JSON from src/generated/posts.ts
const postsTs = fs.readFileSync(path.join(repoRoot, 'src/generated/posts.ts'), 'utf8');
const match = postsTs.match(/export const POSTS: ReadonlyArray<BlogPost> = (\[[\s\S]*\]);\s*$/);
if (!match) {
  throw new Error('Could not parse POSTS from src/generated/posts.ts — run prepare:content first');
}
const posts = JSON.parse(match[1]).slice(0, limit);

let generated = 0;
let cached = 0;
const errors = [];

for (const post of posts) {
  const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${post.title}</title></head>
<body><article><h1>${post.title}</h1>${post.html}</article></body>
</html>`;

  const hash = createHash('sha256').update(htmlDoc).digest('hex').slice(0, 16);
  const tmpHtml = path.join(cacheDir, `${post.slug}-${hash}.html`);
  fs.writeFileSync(tmpHtml, htmlDoc);

  const postDir = path.join(distClientDir, 'blog', post.slug);
  fs.mkdirSync(postDir, { recursive: true });

  for (const fmt of formats) {
    const cacheFile = path.join(cacheDir, `${post.slug}-${hash}.${fmt}`);
    const outPrimary = path.join(postDir, `index.${fmt}`);
    const outAlias = path.join(distClientDir, 'blog', `${post.slug}.${fmt}`);

    if (fs.existsSync(cacheFile)) {
      fs.copyFileSync(cacheFile, outPrimary);
      fs.copyFileSync(cacheFile, outAlias);
      cached += 1;
      continue;
    }

    const pandocArgs = [
      '--lua-filter',
      luaFilter,
      `--resource-path=${distClientDir}`,
      ...(fmt === 'pdf' ? ['--pdf-engine=xelatex'] : []),
      '-o',
      cacheFile,
      tmpHtml,
    ];

    try {
      execFileSync(pandocBin, pandocArgs, { stdio: 'pipe' });
      fs.copyFileSync(cacheFile, outPrimary);
      fs.copyFileSync(cacheFile, outAlias);
      generated += 1;
    } catch (err) {
      errors.push(`${fmt.toUpperCase()} ${post.slug}: ${err.stderr?.toString() || err.message}`);
    }
  }
}

console.log(
  `build-docs complete: ${posts.length} posts (${formats.join(',')}) -> generated=${generated}, cached=${cached}, errors=${errors.length}`
);
if (errors.length > 0) {
  for (const e of errors) console.error('  ERROR:', e);
  process.exit(1);
}
