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

test.describe('No-JS graceful degradation', () => {
  for (const route of CANONICAL_ROUTES) {
    test(`renders ${route} cleanly without JavaScript`, async ({ page }) => {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const response = await page.goto(route, { waitUntil: 'load' });
        expect(response?.status(), `${route} (${vp.name})`).toBe(200);

        const textLen = await page.locator('main').innerText().then((t) => t.trim().length);
        expect(textLen, `${route} (${vp.name}) main text`).toBeGreaterThan(20);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, `${route} (${vp.name}) horizontal overflow`).toBeLessThanOrEqual(1);

        const brokenImages = await page.evaluate(() =>
          Array.from(document.querySelectorAll('img'))
            .filter((img) => {
              const style = window.getComputedStyle(img);
              return (
                style.display !== 'none' &&
                style.visibility !== 'hidden' &&
                img.getAttribute('loading') !== 'lazy'
              );
            })
            .filter((img) => !img.complete || img.naturalWidth === 0)
            .map((img) => img.getAttribute('src'))
        );
        expect(brokenImages, `${route} (${vp.name}) broken images`).toEqual([]);
      }
    });
  }

  test('internal links navigate via standard full-page loads without JS', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'load' });
    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await expect(page.locator('.retainer-title')).toBeVisible();

    await page.goto('/blog/', { waitUntil: 'load' });
    await page.locator('a[href="/blog/cybersecurity-and-ai/"]').first().click();
    await page.waitForURL('**/blog/cybersecurity-and-ai/');
    await expect(page.locator('[data-post-body]')).toBeVisible();
  });

  test('supports server-side search on Four Line Fridays without JavaScript', async ({ page }) => {
    await page.goto('/four-line-fridays.html', { waitUntil: 'load' });
    await expect(page.locator('#four-line-search-controls')).toBeVisible();
    await expect(page.locator('.four-line-search-submit')).toBeVisible();
    const initialCount = await page.locator('.four-line-result').count();
    expect(initialCount).toBeGreaterThan(1);

    const firstLineText = await page.locator('.four-line-result .four-line-body').first().innerText();
    const searchTerm = (firstLineText.toLowerCase().match(/[a-z]{4,}/g) || ['puma'])[0];

    await page.locator('#four-line-search').fill(searchTerm);
    await page.locator('.four-line-search-submit').click();
    await page.waitForURL(new RegExp(`/four-line-fridays\\.html\\?q=${searchTerm}$`));

    const filteredCount = await page.locator('.four-line-result').count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThanOrEqual(initialCount);
    await expect(page.locator('.four-line-highlight').first()).toContainText(
      new RegExp(searchTerm, 'i')
    );
    await expect(page.locator('.four-line-clear')).toBeVisible();

    await page.locator('.four-line-clear').click();
    await page.waitForURL('**/four-line-fridays.html');
    await expect(page.locator('.four-line-result')).toHaveCount(initialCount);
  });
});
