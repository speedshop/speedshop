#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { assertVisualChangeScreenshots } from './check-visual-change-screenshots.mjs';

const POST_ROUTE = { name: 'post', path: '/blog/cybersecurity-and-ai/' };

function discoverRoutes(repoDir, excludeBlogIndex) {
  const routesFile = path.join(repoDir, 'src/shared/routes.ts');
  const source = fs.readFileSync(routesFile, 'utf8');
  const blockMatch = source.match(/export\s+const\s+STATIC_ROUTES[\s\S]*?=\s*\[([\s\S]*?)\];/);
  if (!blockMatch) {
    throw new Error(`Could not parse STATIC_ROUTES from ${routesFile}`);
  }
  const routes = [];
  const entryRe = /kind:\s*'([^']+)'[\s\S]*?canonicalPath:\s*'([^']+)'/g;
  let match;
  while ((match = entryRe.exec(blockMatch[1])) !== null) {
    const [, name, routePath] = match;
    if (excludeBlogIndex && name === 'blog') {
      continue;
    }
    routes.push({ name, path: routePath });
  }
  if (routes.length === 0) {
    throw new Error(`No static routes discovered in ${routesFile}`);
  }
  routes.push(POST_ROUTE);
  return routes;
}

const VARIANTS = [
  { name: 'desktop-light', width: 1280, height: 800, colorScheme: 'light' },
  { name: 'mobile-light', width: 390, height: 844, colorScheme: 'light' },
  { name: 'desktop-dark', width: 1280, height: 800, colorScheme: 'dark' },
];

function parseArgs(argv) {
  let baseDir = '';
  let headDir = process.cwd();
  let outDir = path.join(process.cwd(), 'tmp/visual-diff');
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base-dir' && argv[i + 1]) {
      baseDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--head-dir' && argv[i + 1]) {
      headDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--out-dir' && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  if (!baseDir) {
    throw new Error('Missing required --base-dir argument');
  }
  return { baseDir, headDir, outDir };
}

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return;
      }
    } catch {
      // server not ready yet
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function startWrangler(cwd, port) {
  const wranglerBin = path.join(cwd, 'node_modules/.bin/wrangler');
  const child = spawn(wranglerBin, ['dev', '--port', String(port), '--inspector-port', '0'], {
    cwd,
    stdio: 'pipe',
    env: { ...process.env, CI: 'true' },
  });
  let output = '';
  const append = (chunk) => {
    output = (output + String(chunk)).slice(-4000);
  };
  child.stdout?.on('data', append);
  child.stderr?.on('data', append);
  return { child, getOutput: () => output };
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) {
    return;
  }
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
      resolve();
    }, 5000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function captureAll(browser, baseUrl, routes, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const results = new Map();

  for (const variant of VARIANTS) {
    const context = await browser.newContext({
      viewport: { width: variant.width, height: variant.height },
      colorScheme: variant.colorScheme,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();

    for (const route of routes) {
      const key = `${route.name}--${variant.name}`;
      const url = `${baseUrl}${route.path}`;
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts?.ready);
      // Force lazy images to load and decode before fullPage screenshot to prevent race flakes
      await page.evaluate(async () => {
        const imgs = Array.from(document.querySelectorAll('img'));
        for (const img of imgs) {
          if (img.loading === 'lazy') {
            img.loading = 'eager';
          }
        }
        await Promise.all(
          imgs.map((img) => {
            if (img.complete) {
              return img.decode().catch(() => {});
            }
            return new Promise((resolve) => {
              img.addEventListener(
                'load',
                () => {
                  img
                    .decode()
                    .catch(() => {})
                    .finally(resolve);
                },
                { once: true }
              );
              img.addEventListener('error', () => resolve(), { once: true });
            });
          })
        );
      });
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          })
      );

      const canvas = page.locator('#sslogocanvas');
      const mask = (await canvas.count()) > 0 ? [canvas] : [];
      const filePath = path.join(outDir, `${key}.png`);
      await page.screenshot({
        path: filePath,
        fullPage: true,
        animations: 'disabled',
        mask,
      });
      results.set(key, filePath);
    }

    await context.close();
  }

  return results;
}

async function compareImages(page, basePath, headPath) {
  const baseBuf = fs.readFileSync(basePath);
  const headBuf = fs.readFileSync(headPath);
  if (Buffer.compare(baseBuf, headBuf) === 0) {
    return { diffPixels: 0, totalPixels: 1, ratio: 0, diffPng: null };
  }

  const baseDataUrl = `data:image/png;base64,${baseBuf.toString('base64')}`;
  const headDataUrl = `data:image/png;base64,${headBuf.toString('base64')}`;

  const result = await page.evaluate(
    async ({ baseSrc, headSrc }) => {
      const [a, b] = await Promise.all(
        [baseSrc, headSrc].map(
          (src) =>
            new Promise((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = reject;
              img.src = src;
            })
        )
      );
      const width = Math.max(a.width, b.width);
      const height = Math.max(a.height, b.height);

      const canvasA = document.createElement('canvas');
      canvasA.width = width;
      canvasA.height = height;
      const ctxA = canvasA.getContext('2d');
      ctxA.drawImage(a, 0, 0);

      const canvasB = document.createElement('canvas');
      canvasB.width = width;
      canvasB.height = height;
      const ctxB = canvasB.getContext('2d');
      ctxB.drawImage(b, 0, 0);

      const dataA = ctxA.getImageData(0, 0, width, height).data;
      const dataB = ctxB.getImageData(0, 0, width, height).data;

      const diffCanvas = document.createElement('canvas');
      diffCanvas.width = width;
      diffCanvas.height = height;
      const diffCtx = diffCanvas.getContext('2d');
      const diffImg = diffCtx.createImageData(width, height);
      const out = diffImg.data;

      let diffPixels = 0;
      const totalPixels = width * height;

      for (let i = 0; i < dataA.length; i += 4) {
        const dr = Math.abs(dataA[i] - dataB[i]);
        const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
        const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
        const da = Math.abs(dataA[i + 3] - dataB[i + 3]);
        if (Math.max(dr, dg, db, da) > 2) {
          diffPixels += 1;
          out[i] = 255;
          out[i + 1] = 0;
          out[i + 2] = 64;
          out[i + 3] = 255;
        } else {
          out[i] = Math.round(dataB[i] * 0.25 + 190);
          out[i + 1] = Math.round(dataB[i + 1] * 0.25 + 190);
          out[i + 2] = Math.round(dataB[i + 2] * 0.25 + 190);
          out[i + 3] = 255;
        }
      }

      diffCtx.putImageData(diffImg, 0, 0);
      const diffDataUrl = diffPixels > 0 ? diffCanvas.toDataURL('image/png') : null;
      return {
        diffPixels,
        totalPixels,
        ratio: totalPixels > 0 ? diffPixels / totalPixels : 0,
        diffDataUrl,
      };
    },
    { baseSrc: baseDataUrl, headSrc: headDataUrl }
  );

  const diffPng = result.diffDataUrl
    ? Buffer.from(result.diffDataUrl.slice('data:image/png;base64,'.length), 'base64')
    : null;

  return {
    diffPixels: result.diffPixels,
    totalPixels: result.totalPixels,
    ratio: result.ratio,
    diffPng,
  };
}

async function main() {
  const { baseDir, headDir, outDir } = parseArgs(process.argv.slice(2));
  const allowVisualChange = process.env.ALLOW_VISUAL_CHANGE === '1';
  const excludeBlogIndex = process.env.EXCLUDE_BLOG_INDEX === '1';
  if (allowVisualChange && process.env.PR_BODY !== undefined) {
    const screenshotCheck = assertVisualChangeScreenshots(process.env.PR_BODY);
    if (!screenshotCheck.ok) {
      console.error(screenshotCheck.message);
      process.exitCode = 1;
      return;
    }
  }
  const baseRoutes = discoverRoutes(baseDir, excludeBlogIndex);
  const headRoutes = discoverRoutes(headDir, excludeBlogIndex);

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const port = 4185;
  let browser;
  let activeChild = null;
  try {
    browser = await chromium.launch();

    async function captureTarget(dir, targetRoutes, targetOutDir) {
      const { child, getOutput } = startWrangler(dir, port);
      activeChild = child;
      try {
        await waitForServer(`http://127.0.0.1:${port}/card?format=help`);
      } catch (error) {
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}\n${getOutput()}`,
          { cause: error }
        );
      }
      const shots = await captureAll(
        browser,
        `http://127.0.0.1:${port}`,
        targetRoutes,
        targetOutDir
      );
      await stopProcess(child);
      activeChild = null;
      return shots;
    }

    const baseShots = await captureTarget(baseDir, baseRoutes, path.join(outDir, 'base'));
    const headShots = await captureTarget(headDir, headRoutes, path.join(outDir, 'head'));

    const diffPage = await browser.newPage();
    const diffs = [];
    const diffsDir = path.join(outDir, 'diffs');

    for (const [key, basePath] of baseShots.entries()) {
      const headPath = headShots.get(key);
      if (!headPath) {
        continue;
      }
      const comparison = await compareImages(diffPage, basePath, headPath);
      if (comparison.diffPixels > 0) {
        fs.mkdirSync(diffsDir, { recursive: true });
        if (comparison.diffPng) {
          fs.writeFileSync(path.join(diffsDir, `${key}.png`), comparison.diffPng);
        }
        diffs.push({
          key,
          diffPixels: comparison.diffPixels,
          totalPixels: comparison.totalPixels,
          percent: Number((comparison.ratio * 100).toFixed(4)),
        });
      }
    }

    await diffPage.close();

    const comparedCount = Array.from(baseShots.keys()).filter((key) => headShots.has(key)).length;
    const report = {
      checked: comparedCount,
      changed: diffs.length,
      allowVisualChange,
      excludeBlogIndex,
      diffs,
    };
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

    const lines = [
      `Checked ${comparedCount} screenshots (${comparedCount / VARIANTS.length} routes x ${VARIANTS.length} variants).`,
      '',
    ];
    if (diffs.length === 0) {
      lines.push('0 pixel diffs detected.');
    } else {
      lines.push('| Screenshot | Changed pixels | % |', '| --- | ---: | ---: |');
      for (const d of diffs) {
        lines.push(`| \`${d.key}\` | ${d.diffPixels} | ${d.percent}% |`);
      }
      if (!allowVisualChange) {
        lines.push(
          '',
          'Add the `visual-change` label and include relevant before/after screenshots (up to five pairs) in the PR description if these visual changes are intentional.'
        );
      }
    }
    fs.writeFileSync(path.join(outDir, 'summary.md'), `${lines.join('\n')}\n`);
    console.log(lines.join('\n'));

    if (diffs.length > 0 && !allowVisualChange) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) {
      await browser.close();
    }
    await stopProcess(activeChild);
  }
}

await main();
