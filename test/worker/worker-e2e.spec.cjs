// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Workers + Effect + SSR MPA E2E', () => {
  test('navigates / -> /retainer.html cleanly without eager viewport prefetching', async ({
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
    await page.goto('/?viz=dazzle', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('#sslogocanvas')?.dataset.viz === '1');

    expect(requests.filter((r) => r.url.startsWith('/_data/'))).toEqual([]);
    expect(requests.some((r) => r.url === '/assets/js/viz/signal.js')).toBe(false);

    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await expect(page.locator('.retainer-title')).toBeVisible();
  });

  test('signup popup initializes after navigating from /blog/ to a post', async ({ page }) => {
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

  test('serves SEO, JSON-LD, feeds, llms.txt, robots.txt, route-scoped scripts, and status calendar', async ({
    request,
    page,
  }) => {
    const home = await request.get('/');
    expect(home.headers()['cache-control']).toContain('s-maxage=86400');
    const homeHtml = await home.text();
    expect(homeHtml).toContain('application/ld+json');
    expect(homeHtml).toContain('property="og:title"');
    expect(homeHtml).toContain('id="inline-css"');
    expect(homeHtml).toContain('type="speculationrules"');
    expect(homeHtml).not.toContain('__ROUTE_DATA__');

    const retainerHtml = await (await request.get('/retainer.html')).text();
    expect(retainerHtml).toContain('<link rel="modulepreload" href="/assets/js/viz/signal.js">');
    expect(retainerHtml).toContain("window.vizLoad('signal')");

    const vizMatch = homeHtml.match(/src="(\/assets\/viz-[^"]+\.js)"/);
    expect(vizMatch).not.toBeNull();
    const vizRes = await request.get(vizMatch[1]);
    expect(vizRes.status()).toBe(200);
    expect(vizRes.headers()['cache-control']).toContain('immutable');

    for (const staticRoute of ['/blog/', '/slack.html', '/status.html', '/threadpilot.html', '/rpw_checkout_success.html']) {
      const html = await (await request.get(staticRoute)).text();
      expect(html, `${staticRoute} should ship zero module scripts`).not.toContain('<script type="module"');
      expect(html, `${staticRoute} should omit __ROUTE_DATA__`).not.toContain('__ROUTE_DATA__');
    }

    for (const assetPath of ['/assets/img/nate.png', '/assets/js/viz/dazzle.js']) {
      const assetRes = await request.get(assetPath);
      expect(assetRes.status(), assetPath).toBe(200);
      expect(assetRes.headers()['cache-control'], assetPath).toContain('stale-while-revalidate=604800');
    }

    for (const p of ['/robots.txt', '/llms.txt', '/feed.xml', '/sitemap.xml', '/holidays.ics']) {
      const res = await request.get(p);
      expect(res.status(), p).toBe(200);
    }

    await page.goto('/status.html');
    await expect(page.locator('#status-calendar .calendar-month').first()).toBeVisible();

    if (!process.env.BASE_URL) {
      for (const devPath of ['/type_specimen.html', '/vertical_debug.html']) {
        const devRes = await request.get(devPath);
        expect(devRes.status(), devPath).toBe(200);
        expect(devRes.headers()['content-type']).toContain('text/html');
      }
    }
  });

  test('renders post HTML cleanly with zero hydration payload and zero console errors', async ({
    request,
    page,
  }) => {
    const res = await request.get('/blog/cybersecurity-and-ai/');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).not.toContain('__ROUTE_DATA__');

    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-post-body]')).toContainText('Eye of Sauron');
    expect(errors).toEqual([]);
  });

  test('ships valid sourcemaps for minified CSS, Vite JS, and viz JS', async ({ request }) => {
    const homeHtml = await (await request.get('/')).text();
    expect(homeHtml).toContain('/*# sourceMappingURL=/assets/css/home.css.map */');

    const postHtml = await (await request.get('/blog/cybersecurity-and-ai/')).text();
    expect(postHtml).toContain('/*# sourceMappingURL=/assets/css/post.css.map */');

    const fourLineHtml = await (await request.get('/four-line-fridays.html')).text();

    for (const [html, pattern] of [
      [homeHtml, /src="(\/assets\/viz-[^"]+\.js)"/],
      [postHtml, /src="(\/assets\/post-[^"]+\.js)"/],
      [fourLineHtml, /src="(\/assets\/four-line-[^"]+\.js)"/],
    ]) {
      const m = html.match(pattern);
      expect(m).not.toBeNull();
      const body = await (await request.get(m[1])).text();
      expect(body).toContain(`//# sourceMappingURL=${m[1].split('/').pop()}.map`);

      const mapRes = await request.get(`${m[1]}.map`);
      expect(mapRes.status()).toBe(200);
      expect(mapRes.headers()['cache-control']).toContain('immutable');
      const map = await mapRes.json();
      expect(map.version).toBe(3);
      expect(map.sourcesContent.length).toBeGreaterThan(0);
    }

    for (const cssMapPath of ['/assets/css/home.css.map', '/assets/css/post.css.map']) {
      const res = await request.get(cssMapPath);
      expect(res.status(), cssMapPath).toBe(200);
      const map = await res.json();
      expect(map.version).toBe(3);
      expect(map.sourcesContent.length).toBeGreaterThan(0);
    }

    for (const viz of ['ansi', 'copper', 'dazzle', 'rave', 'signal', 'xerox']) {
      const jsPath = `/assets/js/viz/${viz}.js`;
      const jsRes = await request.get(jsPath);
      expect(jsRes.status(), jsPath).toBe(200);
      expect(await jsRes.text()).toContain(`//# sourceMappingURL=${viz}.js.map`);

      const mapRes = await request.get(`${jsPath}.map`);
      expect(mapRes.status(), `${jsPath}.map`).toBe(200);
      const map = await mapRes.json();
      expect(map.version).toBe(3);
      expect(map.sourcesContent.length).toBeGreaterThan(0);
    }

    const coreRes = await request.get('/assets/js/viz/core.js');
    expect(coreRes.status()).toBe(404);
  });
});
