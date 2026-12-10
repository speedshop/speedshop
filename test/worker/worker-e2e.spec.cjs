// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Workers + Effect + Preact E2E', () => {
  test('soft-navigates / -> /retainer.html via JSON (0 HTML on wire) and stops home viz', async ({
    page,
  }) => {
    const requests = [];
    page.on('response', (res) => {
      requests.push({
        url: new URL(res.url()).pathname,
        type: res.headers()['content-type'] || '',
        status: res.status(),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?viz=ttt', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('#sslogocanvas')?.dataset.viz === '1');

    // Viewport prefetch should have fetched /_data/retainer as JSON and preloaded signal.js
    expect(
      requests.some((r) => r.url === '/_data/retainer' && r.type.includes('application/json'))
    ).toBe(true);
    expect(requests.some((r) => r.url === '/assets/js/viz/signal.js')).toBe(true);

    const beforeClick = requests.length;
    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await expect(page.locator('.retainer-title')).toBeVisible();

    const afterClick = requests.slice(beforeClick);
    // Zero text/html requests triggered on soft nav
    expect(afterClick.filter((r) => r.type.includes('text/html'))).toEqual([]);
  });

  test('signup popup initializes after soft navigation from /blog/ to a post', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = window.setTimeout;
      window.setTimeout = function (fn, delay, ...args) {
        if (delay === 60000) return orig(fn, 100, ...args);
        return orig(fn, delay, ...args);
      };
    });

    await page.goto('/blog/', { waitUntil: 'networkidle' });
    await expect(page.locator('#innocuous')).toHaveCount(0);

    await page.locator('a[href="/blog/announcing-apocrypha/"]').first().click();
    await page.waitForURL('**/blog/announcing-apocrypha/');
    await expect(page.locator('#innocuous')).toBeVisible({ timeout: 5000 });
  });

  test('serves /card content negotiation from Workers Static Assets', async ({ request }) => {
    const txt = await request.get('/card');
    expect(txt.status()).toBe(200);
    expect(txt.headers()['content-type']).toContain('text/plain');

    const json = await request.get('/card?format=json');
    expect(json.status()).toBe(200);
    expect(json.headers()['content-type']).toContain('application/json');

    const vcf = await request.get('/card/yuki.vcf');
    expect(vcf.status()).toBe(200);
    expect(vcf.headers()['content-type']).toContain('text/vcard');

    const help = await request.get('/card?format=help');
    expect(help.status()).toBe(200);
    expect(await help.text()).toContain('/card/yuki');
  });

  test('serves SEO, JSON-LD, feeds, llms.txt, robots.txt, and status calendar', async ({
    request,
    page,
  }) => {
    const home = await request.get('/');
    expect(home.headers()['cache-control']).toContain('s-maxage=86400');
    const homeHtml = await home.text();
    expect(homeHtml).toContain('application/ld+json');
    expect(homeHtml).toContain('property="og:title"');
    expect(homeHtml).toContain('id="inline-css"');

    const entryMatch = homeHtml.match(/src="(\/assets\/entry-[^"]+\.js)"/);
    expect(entryMatch).not.toBeNull();
    const entryRes = await request.get(entryMatch[1]);
    expect(entryRes.status()).toBe(200);
    expect(entryRes.headers()['cache-control']).toContain('immutable');

    for (const path of ['/robots.txt', '/llms.txt', '/feed.xml', '/sitemap.xml', '/holidays.ics']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
    }

    await page.goto('/status.html');
    await expect(page.locator('#status-calendar .calendar-month').first()).toBeVisible();

    // Dev-only typography and vertical rhythm pages work on localhost
    for (const devPath of ['/type_specimen.html', '/vertical_debug.html']) {
      const devRes = await request.get(devPath);
      expect(devRes.status(), devPath).toBe(200);
      expect(devRes.headers()['content-type']).toContain('text/html');
    }
  });

  test('omits duplicated post.html from __ROUTE_DATA__ on cold post SSR and hydrates cleanly', async ({
    request,
    page,
  }) => {
    const res = await request.get('/blog/cybersecurity-and-ai/');
    expect(res.status()).toBe(200);
    const html = await res.text();
    const match = html.match(/<script id="__ROUTE_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const parsed = JSON.parse(match[1]);
    expect(parsed.post.html).toBe('');
    expect(match[1].length).toBeLessThan(8000);

    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-post-body]')).toContainText('Eye of Sauron');
    expect(errors).toEqual([]);
  });
});
