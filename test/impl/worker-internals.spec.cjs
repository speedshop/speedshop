// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Client-side navigation and prefetching must feel instant and avoid prefetch storms', () => {
  test('soft-navigates from / to /retainer.html via JSON without requesting HTML and preloads signal.js', async ({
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

    // Viewport prefetch (scheduled via requestIdleCallback) should fetch /_data/retainer as JSON and preload signal.js
    await expect
      .poll(() =>
        requests.some((r) => r.url === '/_data/retainer' && r.type.includes('application/json'))
      )
      .toBe(true);
    await expect
      .poll(() => requests.some((r) => r.url === '/assets/js/viz/signal.js'))
      .toBe(true);

    const beforeClick = requests.length;
    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await expect(page.locator('.retainer-title')).toBeVisible();

    const afterClick = requests.slice(beforeClick);
    // Zero text/html requests triggered on soft nav
    expect(afterClick.filter((r) => r.type.includes('text/html'))).toEqual([]);
  });

  test('prefetches internal links on pointerdown before click', async ({ page }) => {
    const dataRequests = [];
    page.on('request', (req) => {
      const pathname = new URL(req.url()).pathname;
      if (pathname.startsWith('/_data/')) dataRequests.push(pathname);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/blog/', { waitUntil: 'networkidle' });

    // Pick a post link far below the fold so viewport prefetch has not fired for it
    const bottomLink = page.locator('a[href^="/blog/"]').last();
    const href = await bottomLink.getAttribute('href');
    expect(href).toBeTruthy();
    const slug = href.replace(/^\/blog\/|\/$/g, '');
    const expectedEndpoint = `/_data/blog/${slug}`;
    expect(dataRequests).not.toContain(expectedEndpoint);

    await bottomLink.dispatchEvent('pointerdown');
    await expect.poll(() => dataRequests).toContain(expectedEndpoint);
  });

  test('prefetches blog post links on user intent rather than triggering a viewport prefetch storm', async ({
    page,
  }) => {
    const postDataRequests = [];
    page.on('request', (req) => {
      const pathname = new URL(req.url()).pathname;
      if (pathname.startsWith('/_data/blog/')) postDataRequests.push(pathname);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/blog/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    expect(postDataRequests).toEqual([]);

    const firstPostLink = page.locator('h3 a[href^="/blog/"]').first();
    const href = await firstPostLink.getAttribute('href');
    expect(href).toBeTruthy();
    const slug = href.replace(/^\/blog\/|\/$/g, '');

    await firstPostLink.hover();
    await expect.poll(() => postDataRequests).toContain(`/_data/blog/${slug}`);
  });

});

test.describe('Build assets and SSR payloads must be lean, cacheable, and ship sourcemaps', () => {
  test('emits inline CSS, Vite chunk splits, modulepreload hints, edge caching headers, and dev tools', async ({
    request,
  }) => {
    const home = await request.get('/');
    expect(home.headers()['cache-control']).toContain('s-maxage=86400');
    const homeHtml = await home.text();
    expect(homeHtml).toContain('id="inline-css"');

    const retainerHtml = await (await request.get('/retainer.html')).text();
    expect(retainerHtml).toContain('<link rel="modulepreload" href="/assets/js/viz/signal.js">');
    expect(retainerHtml).toContain("window.vizLoad('signal')");

    const entryMatch = homeHtml.match(/src="(\/assets\/entry-[^"]+\.js)"/);
    expect(entryMatch).not.toBeNull();
    const entryRes = await request.get(entryMatch[1]);
    expect(entryRes.status()).toBe(200);
    expect(entryRes.headers()['cache-control']).toContain('immutable');

    // viz-core is split out of entry.js: preloaded on / and /retainer.html, omitted on non-viz routes
    expect(homeHtml).toMatch(/<link rel="modulepreload" href="\/assets\/viz-core-[^"]+\.js">/);
    const blogHtml = await (await request.get('/blog/')).text();
    expect(blogHtml).not.toMatch(/viz-core-/);

    // Static assets include stale-while-revalidate
    for (const assetPath of ['/assets/img/nate.png', '/assets/js/viz/dazzle.js']) {
      const assetRes = await request.get(assetPath);
      expect(assetRes.status(), assetPath).toBe(200);
      expect(assetRes.headers()['cache-control'], assetPath).toContain(
        'stale-while-revalidate=604800'
      );
    }

    if (!process.env.BASE_URL) {
      for (const devPath of ['/type_specimen.html', '/vertical_debug.html']) {
        const devRes = await request.get(devPath);
        expect(devRes.status(), devPath).toBe(200);
        expect(devRes.headers()['content-type']).toContain('text/html');
      }
    }
  });

  test('omits duplicated post HTML from the cold hydration payload and hydrates cleanly', async ({
    request,
    page,
  }) => {
    const res = await request.get('/blog/cybersecurity-and-ai/');
    expect(res.status()).toBe(200);
    const html = await res.text();
    const match = html.match(
      /<script id="__ROUTE_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    expect(match).not.toBeNull();
    const parsed = JSON.parse(match[1]);
    expect(parsed.post.html).toBe('');
    expect(match[1].length).toBeLessThan(8000);

    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-post-body]')).toContainText('Eye of Sauron');
    expect(errors).toEqual([]);
  });

  test('ships valid sourcemaps for minified CSS, client JS, and visualization JS', async ({ request }) => {
    const homeHtml = await (await request.get('/')).text();
    expect(homeHtml).toContain('/*# sourceMappingURL=/assets/css/home.css.map */');

    const postHtml = await (await request.get('/blog/cybersecurity-and-ai/')).text();
    expect(postHtml).toContain('/*# sourceMappingURL=/assets/css/post.css.map */');

    const entryMatch = homeHtml.match(/src="(\/assets\/entry-[^"]+\.js)"/);
    expect(entryMatch).not.toBeNull();
    const entryBody = await (await request.get(entryMatch[1])).text();
    expect(entryBody).toContain(`//# sourceMappingURL=${entryMatch[1].split('/').pop()}.map`);

    const entryMapRes = await request.get(`${entryMatch[1]}.map`);
    expect(entryMapRes.status()).toBe(200);
    expect(entryMapRes.headers()['cache-control']).toContain('immutable');
    const entryMap = await entryMapRes.json();
    expect(entryMap.version).toBe(3);
    expect(entryMap.sourcesContent.length).toBeGreaterThan(0);

    for (const cssMapPath of ['/assets/css/home.css.map', '/assets/css/post.css.map']) {
      const res = await request.get(cssMapPath);
      expect(res.status(), cssMapPath).toBe(200);
      const map = await res.json();
      expect(map.version).toBe(3);
      expect(map.sourcesContent.length).toBeGreaterThan(0);
    }

    for (const viz of ['ansi', 'copper', 'dazzle', 'rave', 'signal', 'tunnel', 'xerox']) {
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

  test('deduplicates Four Line Fridays cold SSR payloads and omits unused markdown from /_data', async ({
    request,
  }) => {
    const ssrRes = await request.get('/four-line-fridays.html');
    expect(ssrRes.status()).toBe(200);
    const ssrHtml = await ssrRes.text();
    const routeDataMatch = ssrHtml.match(
      /<script id="__ROUTE_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    expect(routeDataMatch).not.toBeNull();
    const dehydrated = JSON.parse(routeDataMatch[1]);
    expect(dehydrated.kind).toBe('four-line');
    expect(dehydrated.archive.lines).toEqual([]);

    const dataRes = await request.get('/_data/four-line-fridays');
    expect(dataRes.status()).toBe(200);
    const dataJson = await dataRes.json();
    expect(dataJson.archive.lines.length).toBeGreaterThan(0);
    expect('line_markdown' in dataJson.archive.lines[0]).toBe(false);
  });

});

test.describe('Internal data endpoints and client router must fail safely under errors and races', () => {
  test('sets security headers on /_data/* endpoints and returns JSON 404 for missing data routes', async ({
    request,
  }) => {
    const jsonRes = await request.get('/_data/home');
    expect(jsonRes.status()).toBe(200);
    expect(jsonRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(jsonRes.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');

    const missingData = await request.get('/_data/nope-404');
    expect(missingData.status()).toBe(404);
    expect(missingData.headers()['content-type']).toContain('application/json');
    expect(missingData.headers()['cache-control']).toBe('no-store');

    const missingPostData = await request.get('/_data/blog/does-not-exist-999');
    expect(missingPostData.status()).toBe(404);
    expect(missingPostData.headers()['content-type']).toContain('application/json');
    expect(missingPostData.headers()['cache-control']).toBe('no-store');

    const missingCard = await request.get('/card/nobody-404');
    expect(missingCard.status()).toBe(404);
    expect(missingCard.headers()['cache-control']).toBe('no-store');

    const validCard = await request.get('/card?format=json');
    expect(validCard.status()).toBe(200);
    expect(validCard.headers()['cache-control']).toContain('max-age=3600');
    expect(validCard.headers()['cache-control']).toContain('stale-while-revalidate=86400');
    expect(validCard.headers()['vary']).toContain('Accept');

    for (const staticPath of [
      '/robots.txt',
      '/llms.txt',
      '/feed.xml',
      '/sitemap.xml',
      '/holidays.ics',
      '/assets/generated/sla-reply-histogram.svg',
      '/archives/tune.html',
      '/.well-known/openpgpkey/policy',
    ]) {
      const res = await request.get(staticPath);
      expect(res.status(), staticPath).toBe(200);
      const cc = res.headers()['cache-control'] || '';
      expect(cc, staticPath).toContain('public');
      expect(cc, staticPath).not.toContain('max-age=0');
      expect(cc, staticPath).not.toContain('immutable');
    }

    const vizRes = await request.get('/assets/js/viz/dazzle.js');
    expect(vizRes.headers()['cache-control']).not.toContain('immutable');
  });

  test('guards against out-of-order /_data/* responses and falls back to full navigation on HTTP 500', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Rapid navigation race: slow /_data/retainer must not overwrite faster /_data/blog
    let releaseRetainer;
    const retainerGate = new Promise((resolve) => {
      releaseRetainer = resolve;
    });
    await page.route('**/_data/retainer', async (route) => {
      await retainerGate;
      await route.continue();
    });

    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1');

    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.getByRole('link', { name: 'Speedshop Blog' }).click();
    await page.waitForURL('**/blog/');

    // Release delayed retainer fetch; page must stay on /blog/
    releaseRetainer();
    await page.waitForTimeout(250);
    await expect(page).toHaveURL(/\/blog\/$/);

    // 2. Intercept /_data/retainer with 500 to verify <Link> gracefully falls back to full navigation
    await page.unroute('**/_data/retainer');
    await page.route('**/_data/retainer', (route) =>
      route.fulfill({ status: 500, body: 'boom' })
    );
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await expect(page.locator('.retainer-title')).toBeVisible();
  });
});
