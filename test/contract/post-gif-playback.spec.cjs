// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Blog post MP4 GIFs must lazy-load, play only near the viewport, and toggle on click', () => {
  test('defers offscreen MP4 downloads at load, plays in viewport, pauses offscreen, and toggles on click', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const requestedMp4s = new Set();
    page.on('request', (req) => {
      if (req.url().endsWith('.mp4')) {
        requestedMp4s.add(req.url());
      }
    });

    await page.goto('/blog/page-weight-doesnt-matter/', { waitUntil: 'networkidle' });

    const initialState = await page.evaluate(() => {
      const videos = Array.from(document.querySelectorAll('video.post-gif'));
      const last = videos.at(-1);
      return {
        total: videos.length,
        anyAutoplayAttr: videos.some((v) => v.hasAttribute('autoplay')),
        lastPreload: last?.getAttribute('preload') ?? null,
        lastPaused: last?.paused ?? null,
      };
    });

    expect(initialState.total).toBeGreaterThanOrEqual(4);
    expect(initialState.anyAutoplayAttr).toBe(false);
    expect(initialState.lastPreload).toBe('none');
    expect(initialState.lastPaused).toBe(true);
    expect(
      requestedMp4s.size,
      'offscreen MP4s should not all download on initial load'
    ).toBeLessThan(initialState.total);

    // Scroll the last MP4 clip into view and verify it starts playing
    const lastVideo = page.locator('video.post-gif').last();
    await lastVideo.scrollIntoViewIfNeeded();
    await expect.poll(() => lastVideo.evaluate((v) => v.paused)).toBe(false);

    // Click to pause, then click again to resume
    await lastVideo.click();
    await expect.poll(() => lastVideo.evaluate((v) => v.paused)).toBe(true);
    await expect(lastVideo).toHaveAttribute('data-paused', '1');

    await lastVideo.click();
    await expect.poll(() => lastVideo.evaluate((v) => v.paused)).toBe(false);
    await expect(lastVideo).not.toHaveAttribute('data-paused', '1');

    // Scroll back to the top and verify the offscreen video pauses automatically
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => lastVideo.evaluate((v) => v.paused)).toBe(true);
  });

  test('keeps MP4 GIFs paused under prefers-reduced-motion until explicitly clicked', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/blog/page-weight-doesnt-matter/', { waitUntil: 'networkidle' });

    const firstVideo = page.locator('video.post-gif').first();
    await firstVideo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    expect(await firstVideo.evaluate((v) => v.paused)).toBe(true);

    // Explicit click still lets the user play and pause
    await firstVideo.click();
    await expect.poll(() => firstVideo.evaluate((v) => v.paused)).toBe(false);
    await firstVideo.click();
    await expect.poll(() => firstVideo.evaluate((v) => v.paused)).toBe(true);
  });
});
