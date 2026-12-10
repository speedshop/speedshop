// @ts-check
const { test, expect } = require('@playwright/test');

const VISUALIZATIONS = ['dazzle', 'xerox', 'copper', 'ansi', 'rave'];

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
                // ansi's background rings also sample the SDF, but only use EGA blues/teals (R=0),
                // whereas the 3D S-logo foreground uses bright EGA bands with R>40.
                const isLogo =
                  vizName === 'ansi'
                    ? a.data[i] - b.data[j] > 40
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

            out.push({
              viewport: vp.name,
              width: w,
              height: h,
              minX,
              maxX,
              minY,
              maxY,
              count,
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
      }
    });
  }
});
