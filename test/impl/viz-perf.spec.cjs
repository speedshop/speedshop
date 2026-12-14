// @ts-check
const { test, expect } = require('@playwright/test');

const VISUALIZATIONS = ['dazzle', 'xerox', 'ttt', 'copper', 'ansi', 'rave', 'tunnel', 'c64-plasma', 'c64-petscii', 'dos-memories'];
const WEBGL_VIZZES = new Set(['dazzle', 'xerox', 'copper', 'ansi', 'rave', 'tunnel', 'c64-plasma', 'c64-petscii', 'dos-memories']);
const RAYMARCH_VIZZES = new Set(['dazzle', 'xerox', 'copper', 'ansi']);

// Exercise WebGL rendering even when headless Chromium has no hardware GPU.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

test.describe('Visualizations must meet runtime performance budgets and release GPU resources', () => {
  for (const name of VISUALIZATIONS) {
    test(`${name} stays within its pixel budget, produces zero WebGL errors, and meets the frame-time ceiling`, async ({ page }) => {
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

        // Measure 12 rAF deltas after boot
        const deltas = [];
        let prev = performance.now();
        for (let i = 0; i < 12; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const now = performance.now();
          deltas.push(now - prev);
          prev = now;
        }
        if (obs) obs.disconnect();

        deltas.sort((a, b) => a - b);
        const medianDelta = deltas[Math.floor(deltas.length / 2)];
        const maxLongTask = longTasks.length ? Math.max(...longTasks) : 0;

        return {
          width: c.width,
          height: c.height,
          pixels: c.width * c.height,
          glError: c.dataset.vizGlError ?? null,
          frames: Number(c.dataset.vizFrames || 0),
          medianDelta,
          maxLongTask,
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

      // Generous ceilings that still catch runaway shaders even on software SwiftShader
      expect(metrics.medianDelta, `${name} median rAF delta (ms)`).toBeLessThan(150);
      expect(metrics.maxLongTask, `${name} max post-boot longtask (ms)`).toBeLessThan(250);
    });
  }

  test('stops drawing frames when prefers-reduced-motion is enabled or when scrolled offscreen', async ({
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
