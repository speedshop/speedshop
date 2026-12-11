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

  test('prefetches internal link on pointerdown before click', async ({ page }) => {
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

  test('/blog/ uses intent prefetch for post links (no viewport prefetch storm)', async ({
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
      expect(assetRes.headers()['cache-control'], assetPath).toContain('stale-while-revalidate=604800');
    }

    for (const path of ['/robots.txt', '/llms.txt', '/feed.xml', '/sitemap.xml', '/holidays.ics']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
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

  test('ships valid sourcemaps for minified CSS, Vite JS, and viz JS', async ({ request }) => {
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

  test('Four Line Fridays deduplicates cold SSR payload, syncs ?q= URL, highlights multi-term matches, and hydrates from filtered SSR', async ({
    request,
    page,
  }) => {
    // 1. Cold unfiltered SSR omits archive.lines from __ROUTE_DATA__ and /_data omits unused line_markdown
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

    // 2. Client search hydrates from DOM, matches multi-term queries out of order, highlights, and syncs ?q=
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/four-line-fridays.html', { waitUntil: 'networkidle' });
    const totalCount = await page.locator('.four-line-result').count();
    expect(totalCount).toBeGreaterThan(1);

    // Pick two distinct words from the last entry in reverse order so the test works with any archive
    const sampleText =
      (await page.locator('.four-line-result .four-line-body').last().textContent()) || '';
    const sampleWords = [...new Set(sampleText.toLowerCase().match(/[a-z]{4,}/g) || [])];
    expect(sampleWords.length).toBeGreaterThanOrEqual(2);
    const multiTermQuery = `${sampleWords.at(-1)} ${sampleWords[0]}`;

    await page.locator('#four-line-search').fill(multiTermQuery);
    await expect(page).toHaveURL(
      new RegExp(`/four-line-fridays\\.html\\?q=${sampleWords.at(-1)}\\+${sampleWords[0]}$`)
    );
    const matchedCount = await page.locator('.four-line-result').count();
    expect(matchedCount).toBeGreaterThan(0);
    expect(matchedCount).toBeLessThanOrEqual(totalCount);
    expect(await page.locator('.four-line-highlight').count()).toBeGreaterThanOrEqual(2);

    // 3. Reloading filtered ?q= URL renders filtered SSR and background-fetches full archive so clearing restores all rows
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#four-line-search')).toHaveValue(multiTermQuery);
    await expect(page.locator('.four-line-result')).toHaveCount(matchedCount);

    await page.locator('.four-line-clear').click();
    await expect(page).toHaveURL(/\/four-line-fridays\.html$/);
    await expect(page.locator('.four-line-result')).toHaveCount(totalCount);
    expect(errors).toEqual([]);
  });

  test('sets baseline security headers and serves a styled HTML 404 page for missing routes', async ({
    request,
    page,
  }) => {
    const homeRes = await request.get('/');
    expect(homeRes.status()).toBe(200);
    expect(homeRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(homeRes.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(homeRes.headers()['x-frame-options']).toBe('DENY');
    expect(homeRes.headers()['permissions-policy']).toContain('camera=()');
    expect(homeRes.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(homeRes.headers()['content-security-policy']).toContain("object-src 'self'");

    const jsonRes = await request.get('/_data/home');
    expect(jsonRes.status()).toBe(200);
    expect(jsonRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(jsonRes.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');

    const imgRes = await request.get('/assets/img/nate.png');
    expect(imgRes.status()).toBe(200);
    expect(imgRes.headers()['x-content-type-options']).toBe('nosniff');

    for (const missingPath of ['/definitely-missing-page', '/blog/does-not-exist-999/']) {
      const notFound = await request.get(missingPath);
      expect(notFound.status(), missingPath).toBe(404);
      expect(notFound.headers()['content-type'], missingPath).toContain('text/html');
      expect(notFound.headers()['x-content-type-options'], missingPath).toBe('nosniff');
      const body = await notFound.text();
      expect(body).toContain('Page not found');
      expect(body).toContain('href="/"');
      expect(body).toContain('href="/blog/"');
    }

    const missingData = await request.get('/_data/nope-404');
    expect(missingData.status()).toBe(404);
    expect(missingData.headers()['content-type']).toContain('application/json');

    // Verify CSP does not break /status.html SVG <object> or cause console errors
    const cspErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') cspErrors.push(m.text());
    });
    await page.goto('/status.html', { waitUntil: 'networkidle' });
    await expect(page.locator('object.sla-histogram')).toBeVisible();
    expect(cspErrors).toEqual([]);
  });

  test('SPA router guards against out-of-order navigations, restores scroll on popstate, and updates canonical/meta', async ({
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
    await page.waitForFunction(() => document.querySelector('#sslogocanvas')?.dataset.viz === '1');
    await page.evaluate(() => window.scrollTo(0, 500));
    const scrolledBefore = await page.evaluate(() => window.scrollY);
    expect(scrolledBefore).toBeGreaterThan(200);

    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.getByRole('link', { name: 'Speedshop Blog' }).click();
    await page.waitForURL('**/blog/');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://www.speedshop.co/blog/'
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /#1 Rails performance blog/
    );

    // Release delayed retainer fetch; page must stay on /blog/
    releaseRetainer();
    await page.waitForTimeout(250);
    await expect(page).toHaveURL(/\/blog\/$/);

    // 2. Going back restores previous scroll position on /
    await page.goBack();
    await page.waitForURL(/\/$/);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(200);
  });
});
