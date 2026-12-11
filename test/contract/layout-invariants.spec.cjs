const { test, expect } = require('@playwright/test');

const CANONICAL_ROUTES = [
  '/',
  '/retainer.html',
  '/slack.html',
  '/status.html',
  '/four-line-fridays.html',
  '/threadpilot.html',
  '/rpw_checkout_success.html',
  '/blog/',
  '/blog/cybersecurity-and-ai/',
];

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
];

async function installClsObserver(page) {
  await page.addInitScript(() => {
    window.__clsScore = 0;
    window.__clsEntries = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.__clsScore += entry.value;
          window.__clsEntries.push({
            value: entry.value,
            sources: (entry.sources || []).map((s) =>
              s.node ? `${s.node.nodeName}.${s.node.className || ''}` : 'unknown'
            ),
          });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

async function waitTwoFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
}

async function waitForEagerImages(page) {
  await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        img.getAttribute('loading') !== 'lazy'
      );
    });
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) {
          return img.decode().catch(() => {});
        }
        return new Promise((resolve) => {
          const timer = setTimeout(resolve, 5000);
          const done = () => {
            clearTimeout(timer);
            resolve();
          };
          img.addEventListener(
            'load',
            () => {
              img.decode().catch(() => {}).finally(done);
            },
            { once: true }
          );
          img.addEventListener('error', done, { once: true });
        });
      })
    );
  });
}

async function assertLayoutInvariants(page, label) {
  await waitTwoFrames(page);
  await waitForEagerImages(page);
  await waitTwoFrames(page);
  const metrics = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const brokenImages = Array.from(document.querySelectorAll('img'))
      .filter((img) => {
        const style = window.getComputedStyle(img);
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          img.getAttribute('loading') !== 'lazy'
        );
      })
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src'));
    return {
      cls: window.__clsScore || 0,
      entries: window.__clsEntries || [],
      overflow,
      brokenImages,
    };
  });

  expect(metrics.cls, `${label} CLS entries: ${JSON.stringify(metrics.entries)}`).toBe(0);
  expect(metrics.overflow, `${label} horizontal overflow`).toBeLessThanOrEqual(1);
  expect(metrics.brokenImages, `${label} broken images`).toEqual([]);
}

test.describe('Pages must render with zero layout shift, no horizontal overflow, and loaded images', () => {
  for (const route of CANONICAL_ROUTES) {
    test(`${route} renders with zero CLS, zero horizontal overflow, and loaded images`, async ({ page }) => {
      await installClsObserver(page);
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const response = await page.goto(route, { waitUntil: 'networkidle' });
        expect(response?.status(), `${route} (${vp.name})`).toBe(200);
        await assertLayoutInvariants(page, `${route} (${vp.name})`);
      }
    });
  }

  test('maintains zero CLS and layout invariants across soft navigation', async ({ page }) => {
    await installClsObserver(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await assertLayoutInvariants(page, '/ cold (desktop)');

    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await page.locator('.retainer-title').waitFor();
    await assertLayoutInvariants(page, '/retainer.html soft (desktop)');

    await page.goto('/blog/', { waitUntil: 'networkidle' });
    await page.locator('a[href="/blog/cybersecurity-and-ai/"]').first().click();
    await page.waitForURL('**/blog/cybersecurity-and-ai/');
    await page.locator('.post').waitFor();
    await assertLayoutInvariants(page, '/blog/cybersecurity-and-ai/ soft (desktop)');
  });
});
