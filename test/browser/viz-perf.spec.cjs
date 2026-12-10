// @ts-check
const { test, expect } = require('@playwright/test');

const BASELINE = 'xerox';
const VISUALIZATIONS = ['dazzle', 'xerox', 'copper', 'ansi', 'rave'];
const CANDIDATES = VISUALIZATIONS.filter((v) => v !== BASELINE);
const WEBGL_VIZZES = new Set(['dazzle', 'xerox', 'copper', 'ansi', 'rave']);
const RAYMARCH_VIZZES = new Set(['dazzle', 'xerox', 'copper', 'ansi']);
const MAX_DUEL_RATIO = 1.25;

// Exercise WebGL rendering even when headless Chromium has no hardware GPU.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

/**
 * Measure un-VSynced render + pipeline-flush frame times for a visualization
 * currently mounted on #sslogocanvas. Works uniformly for WebGL and Canvas 2D.
 */
async function sampleRenderTimes(page, frameCount) {
  return page.evaluate((count) => {
    const c = /** @type {HTMLCanvasElement & { __vizRender?: (t: number) => void }} */ (
      document.querySelector('#sslogocanvas')
    );
    if (!c || typeof c.__vizRender !== 'function') {
      throw new Error('#sslogocanvas.__vizRender is not available');
    }
    const tmp = document.createElement('canvas');
    tmp.width = 1;
    tmp.height = 1;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });

    // Warmup 3 frames
    for (let i = 0; i < 3; i++) {
      c.__vizRender(i * 0.1);
      tctx.drawImage(c, 0, 0, 1, 1, 0, 0, 1, 1);
      tctx.getImageData(0, 0, 1, 1);
    }

    const deltas = [];
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      c.__vizRender(1 + i * 0.1);
      tctx.drawImage(c, 0, 0, 1, 1, 0, 0, 1, 1);
      tctx.getImageData(0, 0, 1, 1);
      deltas.push(performance.now() - t0);
    }
    return deltas;
  }, frameCount);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

test.describe('Visualization runtime performance budgets', () => {
  for (const name of VISUALIZATIONS) {
    test(`${name} respects pixel budget, GL error=0, and post-boot longtask cap`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });

      await page.goto(`/?viz=${name}`);
      const canvas = page.locator('#sslogocanvas');
      await expect(canvas).toHaveCSS('opacity', '1', { timeout: 5000 });

      const metrics = await page.evaluate(async () => {
        const c = /** @type {HTMLCanvasElement} */ (document.querySelector('#sslogocanvas'));
        const longTasks = [];
        let obs = null;
        if (typeof PerformanceObserver !== 'undefined') {
          try {
            obs = new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                longTasks.push(entry.duration);
              }
            });
            obs.observe({ entryTypes: ['longtask'] });
          } catch {
            // longtask observer unsupported in some environments
          }
        }

        for (let i = 0; i < 10; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        if (obs) obs.disconnect();

        return {
          width: c.width,
          height: c.height,
          pixels: c.width * c.height,
          glError: c.dataset.vizGlError ?? null,
          frames: Number(c.dataset.vizFrames || 0),
          maxLongTask: longTasks.length ? Math.max(...longTasks) : 0,
        };
      });

      expect(errors).toEqual([]);
      expect(metrics.frames).toBeGreaterThan(0);

      // Backing-buffer pixel cap (protects mobile GPUs from accidental high-DPR shading)
      const maxPixels = RAYMARCH_VIZZES.has(name) ? 300_000 : 1_200_000;
      expect(
        metrics.pixels,
        `${name} backing buffer ${metrics.width}x${metrics.height} (${metrics.pixels} px) exceeds ${maxPixels} px`
      ).toBeLessThanOrEqual(maxPixels);

      if (WEBGL_VIZZES.has(name)) {
        expect(metrics.glError, `${name} WebGL error`).toBe('0');
      }

      expect(metrics.maxLongTask, `${name} max post-boot longtask (ms)`).toBeLessThan(250);
    });
  }

  for (const candidate of CANDIDATES) {
    test(`Duel A/B: ${candidate} stays within ${MAX_DUEL_RATIO}x of ${BASELINE} render cost`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const baseSamples = [];
      const candSamples = [];

      // Interleave baseline and candidate in the same browser to cancel CI runner jitter
      for (let round = 0; round < 2; round++) {
        await page.goto(`/?viz=${BASELINE}`);
        await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1', { timeout: 5000 });
        baseSamples.push(...(await sampleRenderTimes(page, 12)));

        await page.goto(`/?viz=${candidate}`);
        await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1', { timeout: 5000 });
        candSamples.push(...(await sampleRenderTimes(page, 12)));
      }

      const baseMedian = median(baseSamples);
      const candMedian = median(candSamples);
      const ratio = candMedian / Math.max(baseMedian, 0.1);

      expect(
        ratio,
        `Duel failed: ${candidate} (${candMedian.toFixed(2)}ms) vs ${BASELINE} (${baseMedian.toFixed(2)}ms) = ${ratio.toFixed(2)}x (limit ${MAX_DUEL_RATIO}x)`
      ).toBeLessThanOrEqual(MAX_DUEL_RATIO);
    });
  }

  test('stops drawing frames under prefers-reduced-motion and when scrolled offscreen', async ({
    page,
  }) => {
    // 1. Reduced motion: draws 1 static frame, then 0 frames over 400ms
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?viz=copper');
    const canvas = page.locator('#sslogocanvas');
    await expect(canvas).toHaveCSS('opacity', '1');
    await page.waitForTimeout(100);
    const reducedBefore = await canvas.evaluate((el) => Number(el.dataset.vizFrames || 0));
    await page.waitForTimeout(400);
    const reducedAfter = await canvas.evaluate((el) => Number(el.dataset.vizFrames || 0));
    expect(reducedBefore).toBeGreaterThanOrEqual(1);
    expect(reducedAfter).toBe(reducedBefore);

    // 2. Offscreen (IntersectionObserver): stops drawing when scrolled out of view on mobile
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/?viz=rave');
    await expect(canvas).toHaveCSS('opacity', '1');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(150);
    const offscreenBefore = await canvas.evaluate((el) => Number(el.dataset.vizFrames || 0));
    await page.waitForTimeout(400);
    const offscreenAfter = await canvas.evaluate((el) => Number(el.dataset.vizFrames || 0));
    expect(offscreenAfter).toBe(offscreenBefore);
  });

  test('releases WebGL contexts cleanly across repeated soft navigations', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/?viz=copper');
    await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1');

    // Repeatedly soft-navigate away and back to `/` (exceeds typical browser WebGL limit if leaked)
    for (let i = 0; i < 4; i++) {
      await page.locator('a[href="/blog/"]').first().click();
      await expect(page).toHaveURL(/\/blog\/$/);
      await expect(page.locator('#sslogocanvas')).toHaveCount(0);

      await page.locator('a[href="/"]').first().click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1');
    }

    expect(errors).toEqual([]);
  });
});
