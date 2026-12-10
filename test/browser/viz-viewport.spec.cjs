// @ts-check
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

// Discover active homepage visualizations from src/worker/ssr.tsx so future vizzes are tested automatically.
const ssrSource = fs.readFileSync(path.resolve(__dirname, '../../src/worker/ssr.tsx'), 'utf8');
const vizMatch = ssrSource.match(/var\s+vizOptions\s*=\s*name\s*\?\s*\[name\]\s*:\s*\[([^\]]+)\]/);
if (!vizMatch) {
  throw new Error('Could not discover vizOptions list from src/worker/ssr.tsx');
}
const VISUALIZATIONS = Array.from(vizMatch[1].matchAll(/'([^']+)'/g), (m) => m[1]);

const VIEWPORTS = [
  { name: 'tall-desktop', width: 1000, height: 1400 },
  { name: 'laptop', width: 1280, height: 900 },
  { name: 'ultrawide', width: 2560, height: 1080 },
  { name: 'mobile-portrait', width: 390, height: 664 },
  { name: 'mobile-landscape', width: 740, height: 330 },
];

// Exercise WebGL rendering even when headless Chromium has no hardware GPU.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

/**
 * Capture the #sslogocanvas PNG at each viewport under reduced-motion (staticT).
 * When blankSdf is true, LUMINANCE SDF uploads are replaced with an empty (all-outside)
 * field so diffing against the normal render isolates the S-logo pixels.
 */
async function captureAcrossViewports(page, name, blankSdf) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
  await page.goto(`/?viz=${name}${blankSdf ? '&blank=1' : ''}`);
  const canvas = page.locator('#sslogocanvas');
  await expect(canvas).toHaveCSS('opacity', '1', { timeout: 5000 });

  /** @type {Record<string, string>} */
  const shots = {};
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    // Wait two rAFs so ResizeObserver + static frame redraw settle
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)))
        )
    );
    const buf = await canvas.screenshot();
    shots[vp.name] = buf.toString('base64');
  }
  return shots;
}

test.describe('Visualization viewport framing', () => {
  for (const name of VISUALIZATIONS) {
    test(`${name} keeps the S-logo framed and unclipped across all viewport shapes`, async ({
      browser,
    }) => {
      const context = await browser.newContext();
      await context.addInitScript(() => {
        if (!location.search.includes('blank=1')) return;
        const orig = WebGLRenderingContext.prototype.texImage2D;
        WebGLRenderingContext.prototype.texImage2D = function (...args) {
          // mkSDF uploads a 9-arg LUMINANCE UNSIGNED_BYTE texture; replace with all-outside (255)
          if (args.length === 9 && args[2] === this.LUMINANCE && args[8] instanceof Uint8Array) {
            const blank = new Uint8Array(args[8].length);
            blank.fill(255);
            args[8] = blank;
          }
          return orig.apply(this, args);
        };
      });

      const page = await context.newPage();
      const normalShots = await captureAcrossViewports(page, name, false);
      const blankShots = await captureAcrossViewports(page, name, true);

      // Compute S-logo bounding box from normal vs blank-SDF renders at each viewport
      const results = await page.evaluate(
        async ({ vizName, normalMap, blankMap, viewports }) => {
          const loadPixels = async (b64) => {
            const resp = await fetch(`data:image/png;base64,${b64}`);
            const blob = await resp.blob();
            const bmp = await createImageBitmap(blob);
            const c = document.createElement('canvas');
            c.width = bmp.width;
            c.height = bmp.height;
            const ctx = c.getContext('2d');
            ctx.drawImage(bmp, 0, 0);
            const { data, width, height } = ctx.getImageData(0, 0, bmp.width, bmp.height);
            bmp.close();
            return { data, width, height };
          };

          const out = [];
          for (const vp of viewports) {
            const a = await loadPixels(normalMap[vp.name]);
            const b = await loadPixels(blankMap[vp.name]);
            const w = Math.min(a.width, b.width);
            const h = Math.min(a.height, b.height);
            let minX = w,
              maxX = -1,
              minY = h,
              maxY = -1,
              count = 0;

            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const i = (y * a.width + x) * 4;
                const j = (y * b.width + x) * 4;
                // ansi's background rings and tunnel's CFD halo also sample the SDF; isolate
                // their S-logo foregrounds (bright EGA R>40 for ansi, white model rim for tunnel).
                const isLogo =
                  vizName === 'ansi'
                    ? a.data[i] - b.data[j] > 40
                    : vizName === 'tunnel'
                      ? a.data[i] > 220 &&
                        a.data[i + 1] > 220 &&
                        a.data[i + 2] > 220 &&
                        b.data[j] < 160
                      : Math.abs(a.data[i] - b.data[j]) +
                          Math.abs(a.data[i + 1] - b.data[j + 1]) +
                          Math.abs(a.data[i + 2] - b.data[j + 2]) >
                        40;
                if (isLogo) {
                  if (x < minX) minX = x;
                  if (x > maxX) maxX = x;
                  if (y < minY) minY = y;
                  if (y > maxY) maxY = y;
                  count++;
                }
              }
            }

            // Measure edge-band visual activity on the normal render so no viz leaves
            // dead/unfilled bands at the top, bottom, left, or right of any viewport shape.
            const bandActiveRatio = (x0, y0, x1, y1) => {
              const bw = Math.max(1, x1 - x0);
              const bh = Math.max(1, y1 - y0);
              const total = bw * bh;
              let sumR = 0,
                sumG = 0,
                sumB = 0;
              for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x++) {
                  const i = (y * a.width + x) * 4;
                  sumR += a.data[i];
                  sumG += a.data[i + 1];
                  sumB += a.data[i + 2];
                }
              }
              const meanR = sumR / total;
              const meanG = sumG / total;
              const meanB = sumB / total;
              let active = 0;
              for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x++) {
                  const i = (y * a.width + x) * 4;
                  const diff =
                    Math.abs(a.data[i] - meanR) +
                    Math.abs(a.data[i + 1] - meanG) +
                    Math.abs(a.data[i + 2] - meanB);
                  if (diff > 24) active++;
                }
              }
              return active / total;
            };

            const stripH = Math.max(1, Math.floor(h * 0.15));
            const stripW = Math.max(1, Math.floor(w * 0.15));
            const edgeActivity = {
              top: bandActiveRatio(0, 0, w, stripH),
              bottom: bandActiveRatio(0, h - stripH, w, h),
              left: bandActiveRatio(0, 0, stripW, h),
              right: bandActiveRatio(w - stripW, 0, w, h),
            };

            out.push({
              viewport: vp.name,
              width: w,
              height: h,
              minX,
              maxX,
              minY,
              maxY,
              count,
              edgeActivity,
            });
          }
          return out;
        },
        { vizName: name, normalMap: normalShots, blankMap: blankShots, viewports: VIEWPORTS }
      );

      await context.close();

      for (const r of results) {
        const minDim = Math.min(r.width, r.height);
        const logoW = r.maxX - r.minX + 1;
        const logoH = r.maxY - r.minY + 1;
        const centerX = (r.minX + r.maxX) / 2;
        const label = `${name} @ ${r.viewport} (${r.width}x${r.height}, box=[${r.minX}..${r.maxX}, ${r.minY}..${r.maxY}])`;

        expect(r.count, `${label}: logo pixels detected`).toBeGreaterThan(50);

        // Must not clip any canvas edge (at least 3% margin on all sides)
        expect(r.minX, `${label}: left edge clipped`).toBeGreaterThanOrEqual(r.width * 0.03);
        expect(r.maxX, `${label}: right edge clipped`).toBeLessThanOrEqual(r.width * 0.97);
        expect(r.minY, `${label}: top edge clipped`).toBeGreaterThanOrEqual(r.height * 0.03);
        expect(r.maxY, `${label}: bottom edge clipped`).toBeLessThanOrEqual(r.height * 0.97);

        // Must be clearly visible yet not oversized relative to the smaller canvas dimension
        expect(logoW / minDim, `${label}: logo width ratio`).toBeGreaterThanOrEqual(0.25);
        expect(logoH / minDim, `${label}: logo height ratio`).toBeGreaterThanOrEqual(0.25);
        expect(logoW / minDim, `${label}: logo too wide`).toBeLessThanOrEqual(0.85);
        expect(logoH / minDim, `${label}: logo too tall`).toBeLessThanOrEqual(0.85);

        // Must remain horizontally centered
        expect(
          Math.abs(centerX - r.width / 2) / r.width,
          `${label}: horizontal centering`
        ).toBeLessThanOrEqual(0.15);

        // Must fill the entire canvas edge-to-edge (no dead/flat unfilled bands)
        for (const [edge, ratio] of Object.entries(r.edgeActivity)) {
          expect(
            ratio,
            `${label}: ${edge} 15% edge band appears blank/unfilled (active pixel ratio=${ratio.toFixed(4)})`
          ).toBeGreaterThanOrEqual(0.02);
        }
      }
    });
  }
});
