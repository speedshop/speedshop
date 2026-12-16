// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('All canonical routes, archives, and blog posts must render cleanly', () => {
  test('serves HTTP 200 for every canonical, archive, and legacy route alias', async ({
    request,
  }) => {
    const requiredRoutes = [
      '/',
      '/index.html',
      '/retainer.html',
      '/slack.html',
      '/status.html',
      '/four-line-fridays.html',
      '/threadpilot.html',
      '/rpw_checkout_success.html',
      '/blog/',
      '/blog/index.html',
      '/blog/cybersecurity-and-ai/',
      '/blog/cybersecurity-and-ai/index.html',
      '/archives/rails-performance-workshop.html',
      '/archives/tune.html',
    ];

    const missing = [];
    for (const route of requiredRoutes) {
      const res = await request.get(route);
      if (res.status() !== 200) {
        missing.push(`${route} -> ${res.status()}`);
      }
    }
    expect(missing, `Missing routes: ${missing.join(', ')}`).toEqual([]);
  });

  test('renders every blog post without leaked Liquid tags, broken TOC anchors, missing assets, or console errors', async ({
    request,
    page,
  }) => {
    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    const postUrls = [
      ...new Set(
        [...sitemapXml.matchAll(/<loc>https:\/\/www\.speedshop\.co(\/blog\/[^<]+\/)<\/loc>/g)].map(
          (m) => m[1]
        )
      ),
    ];
    expect(postUrls.length).toBeGreaterThanOrEqual(25);

    const failures = [];
    for (const postUrl of postUrls) {
      const res = await request.get(postUrl);
      if (res.status() !== 200) {
        failures.push(`${postUrl}: status ${res.status()}`);
        continue;
      }
      const html = await res.text();
      // Check for leaked Liquid tags (excluding code blocks where Liquid might be discussed)
      const withoutCode = html.replace(/<pre[\s\S]*?<\/pre>/gi, '').replace(/<code[\s\S]*?<\/code>/gi, '');
      const liquidMatch = withoutCode.match(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/);
      if (liquidMatch) {
        failures.push(`${postUrl}: leaked Liquid "${liquidMatch[0].slice(0, 60)}"`);
      }

      // Verify every image src referenced in <article> resolves 200
      const articleMatch = html.match(/<article>([\s\S]*?)<\/article>/i);
      if (articleMatch) {
        const imgSrcs = [...articleMatch[1].matchAll(/<img[^>]+src="(\/[^"]+)"/gi)].map((m) => m[1]);
        for (const src of imgSrcs) {
          const imgRes = await request.get(src);
          if (imgRes.status() !== 200) {
            failures.push(`${postUrl}: broken image ${src} (${imgRes.status()})`);
          }
        }

        // Verify every TOC anchor matches an existing id in <article>
        const tocMatch = articleMatch[1].match(/<nav class="toc"[^>]*>([\s\S]*?)<\/nav>/i);
        if (tocMatch) {
          const tocIds = [...tocMatch[1].matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
          for (const id of tocIds) {
            if (!articleMatch[1].includes(`id="${id}"`)) {
              failures.push(`${postUrl}: broken TOC anchor #${id}`);
            }
          }
        }
      }
    }

    expect(failures, failures.join('\n')).toEqual([]);

    // Also verify zero runtime console/page errors on a post with marginnotes + sidenotes
    const consoleErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => consoleErrors.push(String(e)));
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });
    expect(consoleErrors).toEqual([]);
  });

});

test.describe('Key pages must publish valid SEO metadata, structured data, and discovery feeds', () => {
  test('includes valid Open Graph, Twitter, canonical, and JSON-LD @graph metadata on key routes', async ({ request }) => {
    const checkRoutes = [
      { route: '/', expectedOgType: 'website', expectedTypes: ['Person', 'Organization', 'WebSite', 'ImageObject'] },
      { route: '/retainer.html', expectedOgType: 'website', expectedTypes: ['Person', 'Organization', 'WebSite', 'Service'] },
      { route: '/slack.html', expectedOgType: 'website', expectedTypes: ['Person', 'Organization', 'WebSite'] },
      { route: '/blog/', expectedOgType: 'website', expectedTypes: ['Person', 'Organization', 'WebSite', 'CollectionPage'] },
      { route: '/blog/the-ruby-gvl-and-scaling/', expectedOgType: 'article', expectedTypes: ['Person', 'Organization', 'WebSite', 'BlogPosting'] },
    ];

    const extractMeta = (html) => {
      const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/i) || [])[1];
      const ogType = (html.match(/<meta property="og:type" content="([^"]+)"/i) || [])[1];
      const ogImage = (html.match(/<meta property="og:image" content="([^"]+)"/i) || [])[1];
      const ogWidth = (html.match(/<meta property="og:image:width" content="([^"]+)"/i) || [])[1];
      const ogHeight = (html.match(/<meta property="og:image:height" content="([^"]+)"/i) || [])[1];
      const ogVideo = (html.match(/<meta property="og:video" content="([^"]+)"/i) || [])[1];
      const ogVideoType = (html.match(/<meta property="og:video:type" content="([^"]+)"/i) || [])[1];
      const twitterCard = (html.match(/<meta name="twitter:card" content="([^"]+)"/i) || [])[1];
      const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
      const ld = ldMatch ? JSON.parse(ldMatch[1]) : null;
      const graphTypes = (ld?.['@graph'] || []).map((n) => n['@type']).sort();
      return {
        canonical,
        ogType,
        ogImage,
        ogWidth,
        ogHeight,
        ogVideo,
        ogVideoType,
        twitterCard,
        graphTypes,
        organization: ld?.['@graph']?.find((node) => node['@type'] === 'Organization'),
      };
    };

    for (const { route, expectedOgType, expectedTypes } of checkRoutes) {
      const workerHtml = await (await request.get(route)).text();
      const w = extractMeta(workerHtml);

      expect(w.organization, route).toMatchObject({
        email: 'nate@speedshop.co',
        address: {
          '@type': 'PostalAddress',
          streetAddress: '1-1-30-1 Hamatake',
          addressLocality: 'Chigasaki',
          postalCode: '253-0021',
          addressCountry: 'JP',
        },
      });
      expect(w.ogType, `${route} og:type`).toBe(expectedOgType);
      expect(w.twitterCard, `${route} twitter:card`).toBe('summary_large_image');
      expect(w.canonical, `${route} canonical`).toMatch(/^https:\/\/www\.speedshop\.co\//);
      expect(w.ogImage, `${route} og:image`).toMatch(/^https:\/\/www\.speedshop\.co\/assets\//);
      expect(Number(w.ogWidth), `${route} og:image:width`).toBeGreaterThan(0);
      expect(Number(w.ogHeight), `${route} og:image:height`).toBeGreaterThan(0);
      const imgPath = new URL(w.ogImage).pathname;
      expect((await request.get(imgPath)).status(), `${route} og:image 200`).toBe(200);
      expect(w.ogImage, `${route} generated og:image`).toMatch(
        /^https:\/\/www\.speedshop\.co\/assets\/og\/[a-z0-9-]+\.[a-f0-9]{12}\.png$/
      );
      expect(w.ogWidth).toBe('1200');
      expect(w.ogHeight).toBe('630');
      expect(w.ogVideo, `${route} generated og:video`).toMatch(
        /^https:\/\/www\.speedshop\.co\/assets\/og\/[a-z0-9-]+\.[a-f0-9]{12}\.mp4$/
      );
      expect(w.ogVideoType, `${route} og:video:type`).toBe('video/mp4');
      const vidPath = new URL(w.ogVideo).pathname;
      const vidRes = await request.get(vidPath);
      expect(vidRes.status(), `${route} og:video 200`).toBe(200);
      expect(vidRes.headers()['content-type'], `${route} og:video content-type`).toContain(
        'video/mp4'
      );
      const vidBuf = await vidRes.body();
      expect(vidBuf.subarray(4, 8).toString('ascii'), `${route} og:video ftyp`).toBe('ftyp');
      expect(vidBuf.length, `${route} og:video < 1MB`).toBeLessThan(1_048_576);
      for (const reqType of expectedTypes) {
        expect(w.graphTypes, `${route} JSON-LD missing ${reqType}`).toContain(reqType);
      }
    }
  });

});

test.describe('Client navigation must preserve browser history, anchors, metadata, and scroll position', () => {
  test('handles browser Back/Forward history and in-page TOC hash navigation cleanly', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Speedshop Blog' }).click();
    await page.waitForURL('**/blog/');

    await page.getByRole('link', { name: 'Cybersecurity for Web Apps In 2027' }).click();
    await page.waitForURL('**/blog/cybersecurity-and-ai/');
    await expect(page.locator('article h1')).toContainText('Cybersecurity');

    // Clicking a TOC hash link should update hash in-place without reloading the document
    await page.evaluate(() => {
      window.__sameDocumentMarker = true;
    });
    const firstTocLink = page.locator('article .marginnote a[href^="#"]').first();
    const hash = await firstTocLink.getAttribute('href');
    await firstTocLink.click();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    expect(await page.evaluate(() => window.__sameDocumentMarker)).toBe(true);

    // Browser Back/Forward restores routes cleanly
    await page.goBack(); // back from hash
    await page.goBack(); // back to /blog/
    await page.waitForURL('**/blog/');
    await expect(page.locator('h2').first()).toContainText('Rails performance blog');

    await page.goBack(); // back to /
    await page.waitForURL(/\/$/);
    await expect(page.locator('.home-page')).toBeVisible();

    await page.goForward(); // forward to /blog/
    await page.waitForURL('**/blog/');
  });

});

test.describe('Discovery feeds, security headers, and 404 pages must be served consistently', () => {
  test('serves discovery endpoints (robots.txt, llms.txt, feed.xml, sitemap.xml, holidays.ics)', async ({
    request,
  }) => {
    for (const path of ['/robots.txt', '/llms.txt', '/feed.xml', '/sitemap.xml', '/holidays.ics']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
    }
  });

  test('returns Markdown 404s with an explanation and discovery link', async ({ request }) => {
    for (const path of ['/some-path-that-does-not-exist', '/blog/does-not-exist-999/']) {
      const res = await request.get(path, { headers: { Accept: 'text/markdown' } });
      expect(res.status(), path).toBe(404);
      expect(res.headers()['content-type'], path).toMatch(/^text\/markdown\b/i);
      expect(res.headers().vary, path).toMatch(/\baccept\b/i);
      const body = await res.text();
      expect(body).toContain('The requested page could not be found.');
      expect(body).toMatch(/\[.+?\]\(https:\/\/www\.speedshop\.co\/llms\.txt\)/);
    }
  });

  test('sets baseline security headers and returns styled HTML 404 pages for missing routes', async ({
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

    // Verify CSP does not break /status.html SVG <object> or cause console errors
    const cspErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') cspErrors.push(m.text());
    });
    await page.goto('/status.html', { waitUntil: 'networkidle' });
    await expect(page.locator('object.sla-histogram')).toBeVisible();
    expect(cspErrors).toEqual([]);
  });

});

test.describe('Navigation must keep document metadata and scroll position in sync', () => {
  test('updates canonical and description metadata on navigation and restores scroll position on Back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1');
    await page.evaluate(() => window.scrollTo(0, 500));
    const scrolledBefore = await page.evaluate(() => window.scrollY);
    expect(scrolledBefore).toBeGreaterThan(200);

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

    await page.goBack();
    await page.waitForURL(/\/$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  });

});

test.describe('Status and /card endpoints must serve their specialized assets and headers', () => {
  test('serves the SLA reply histogram SVG, holidays.ics calendar, and interactive status page', async ({ request, page }) => {
    const svg = await request.get('/assets/generated/sla-reply-histogram.svg');
    expect(svg.status()).toBe(200);
    expect(svg.headers()['content-type']).toContain('image/svg+xml');

    const ics = await request.get('/holidays.ics');
    expect(ics.status()).toBe(200);
    expect(await ics.text()).toContain('BEGIN:VCALENDAR');

    await page.goto('/status.html', { waitUntil: 'networkidle' });
    await expect(page.locator('#status-calendar .calendar-month').first()).toBeVisible();
    await expect(page.locator('.work-term').first()).toBeVisible();
  });

  test('handles content negotiation, formats, OPTIONS CORS, unknown person 404s, and byte-range WAV headers on /card', async ({
    request,
  }) => {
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

    const opt = await request.fetch('/card', { method: 'OPTIONS' });
    expect(opt.status()).toBe(204);
    expect(opt.headers()['access-control-allow-methods']).toContain('GET');

    const unknown = await request.get('/card/nobody');
    expect(unknown.status()).toBe(404);

    const negotiated = await request.get('/card', { headers: { Accept: 'application/json' } });
    expect(negotiated.status()).toBe(200);
    expect(negotiated.headers()['content-type']).toContain('application/json');

    const wav = await request.get('/card.wav');
    expect(wav.status()).toBe(200);
    expect(wav.headers()['content-type']).toContain('audio/wav');
    expect(wav.headers()['accept-ranges']).toBe('bytes');
  });

});

test.describe('Dark mode must render cleanly on mobile viewports', () => {
  test('renders key routes in dark mode without console errors or horizontal overflow', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    for (const route of ['/', '/retainer.html', '/blog/cybersecurity-and-ai/']) {
      await page.goto(route, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `${route} horizontal overflow in dark mode`).toBe(false);
    }
    expect(errors).toEqual([]);
  });
});

test.describe('Dev-only OpenGraph preview must stay local-only', () => {
  test('renders all generated OG cards locally and returns 404 on remote hosts', async ({
    request,
    page,
  }) => {
    if (process.env.BASE_URL) {
      const res = await request.get('/og_preview');
      expect(res.status()).toBe(404);
      return;
    }

    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/og_preview', { waitUntil: 'networkidle' });
    await expect(page.locator('#editorPanel')).toBeVisible();
    const cards = page.locator('#galleryGrid .card-slot');
    expect(await cards.count()).toBeGreaterThanOrEqual(36);
    await expect(page.locator('#edSnippet')).toContainText('Rails Made Fast.');

    await page.locator('[data-media="video"]').click();
    const videos = page.locator('#galleryGrid .card-slot video.og-img');
    expect(await videos.count()).toBeGreaterThanOrEqual(36);
    expect(errors).toEqual([]);
  });
});
