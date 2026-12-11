// @ts-check
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const REPO_ROOT = path.resolve(__dirname, '../..');
const SITE_DIR = path.join(REPO_ROOT, '_site');

function listSiteHtmlRoutes() {
  const routes = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'assets' || entry.name === '.well-known') continue;
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        let rel = '/' + path.relative(SITE_DIR, full).replace(/\\/g, '/');
        if (rel === '/index.html') rel = '/';
        else if (rel.endsWith('/index.html')) rel = rel.slice(0, -'index.html'.length);
        // Skip dev-only debug pages
        if (rel.includes('vertical_debug') || rel.includes('type_specimen')) continue;
        routes.push({ route: rel, file: full });
      }
    }
  }
  walk(SITE_DIR);
  return routes.sort((a, b) => a.route.localeCompare(b.route));
}

test.describe('Oracle Parity & Full Coverage', () => {
  test('all canonical, archive, and Cloudflare Markdown rewrite routes return 200', async ({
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

  test('all blog posts render with 0 leaked Liquid tags, 0 broken TOC anchors, and 0 404 assets', async ({
    request,
    page,
  }) => {
    const blogRes = await request.get('/_data/blog');
    expect(blogRes.status()).toBe(200);
    const { posts } = await blogRes.json();
    expect(posts.length).toBeGreaterThanOrEqual(25);

    const failures = [];
    for (const post of posts) {
      const res = await request.get(post.url);
      if (res.status() !== 200) {
        failures.push(`${post.url}: status ${res.status()}`);
        continue;
      }
      const html = await res.text();
      // Check for leaked Liquid tags (excluding code blocks where Liquid might be discussed)
      const withoutCode = html.replace(/<pre[\s\S]*?<\/pre>/gi, '').replace(/<code[\s\S]*?<\/code>/gi, '');
      const liquidMatch = withoutCode.match(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/);
      if (liquidMatch) {
        failures.push(`${post.url}: leaked Liquid "${liquidMatch[0].slice(0, 60)}"`);
      }

      // Verify every image src referenced in <article> resolves 200
      const articleMatch = html.match(/<article>([\s\S]*?)<\/article>/i);
      if (articleMatch) {
        const imgSrcs = [...articleMatch[1].matchAll(/<img[^>]+src="(\/[^"]+)"/gi)].map((m) => m[1]);
        for (const src of imgSrcs) {
          const imgRes = await request.get(src);
          if (imgRes.status() !== 200) {
            failures.push(`${post.url}: broken image ${src} (${imgRes.status()})`);
          }
        }

        // Verify every TOC anchor matches an existing id in <article>
        const tocMatch = articleMatch[1].match(/<nav class="toc"[^>]*>([\s\S]*?)<\/nav>/i);
        if (tocMatch) {
          const tocIds = [...tocMatch[1].matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
          for (const id of tocIds) {
            if (!articleMatch[1].includes(`id="${id}"`)) {
              failures.push(`${post.url}: broken TOC anchor #${id}`);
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

  test('SEO metadata and JSON-LD @graph types are valid on key routes', async ({ request }) => {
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
      const twitterCard = (html.match(/<meta name="twitter:card" content="([^"]+)"/i) || [])[1];
      const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
      const ld = ldMatch ? JSON.parse(ldMatch[1]) : null;
      const graphTypes = (ld?.['@graph'] || []).map((n) => n['@type']).sort();
      return { canonical, ogType, ogImage, ogWidth, ogHeight, twitterCard, graphTypes };
    };

    for (const { route, expectedOgType, expectedTypes } of checkRoutes) {
      const workerHtml = await (await request.get(route)).text();
      const w = extractMeta(workerHtml);

      expect(w.ogType, `${route} og:type`).toBe(expectedOgType);
      expect(w.twitterCard, `${route} twitter:card`).toBe('summary_large_image');
      expect(w.canonical, `${route} canonical`).toMatch(/^https:\/\/www\.speedshop\.co\//);
      expect(w.ogImage, `${route} og:image`).toMatch(/^https:\/\/www\.speedshop\.co\/assets\//);
      expect(Number(w.ogWidth), `${route} og:image:width`).toBeGreaterThan(0);
      expect(Number(w.ogHeight), `${route} og:image:height`).toBeGreaterThan(0);
      const imgPath = new URL(w.ogImage).pathname;
      expect((await request.get(imgPath)).status(), `${route} og:image 200`).toBe(200);
      if (expectedOgType === 'website') {
        expect(w.ogImage, `${route} default og:image`).toBe('https://www.speedshop.co/assets/img/opengraph.jpg');
        expect(w.ogWidth).toBe('1200');
        expect(w.ogHeight).toBe('630');
      }
      for (const reqType of expectedTypes) {
        expect(w.graphTypes, `${route} JSON-LD missing ${reqType}`).toContain(reqType);
      }
    }
  });

  test('Back/Forward (popstate) and TOC hash anchor navigation work cleanly', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Speedshop Blog' }).click();
    await page.waitForURL('**/blog/');

    await page.getByRole('link', { name: 'Cybersecurity for Web Apps In 2027' }).click();
    await page.waitForURL('**/blog/cybersecurity-and-ai/');
    await expect(page.locator('article h1')).toContainText('Cybersecurity');

    // Clicking a TOC hash link should update hash without fetching /_data/*
    const dataFetches = [];
    page.on('request', (req) => {
      if (req.url().includes('/_data/')) dataFetches.push(req.url());
    });
    const firstTocLink = page.locator('article .marginnote a[href^="#"]').first();
    const hash = await firstTocLink.getAttribute('href');
    await firstTocLink.click();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    expect(dataFetches).toEqual([]);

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

  test('returns 404 on unknown blog post and falls back to full nav when /_data/* fails', async ({
    request,
    page,
  }) => {
    const notFound = await request.get('/blog/does-not-exist-999/');
    expect(notFound.status()).toBe(404);

    // Intercept /_data/retainer with 500 to verify <Link> gracefully falls back to full navigation
    await page.route('**/_data/retainer', (route) =>
      route.fulfill({ status: 500, body: 'boom' })
    );
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Ongoing support' }).click();
    await page.waitForURL('**/retainer.html');
    await expect(page.locator('.retainer-title')).toBeVisible();
  });

  test('status page histogram SVG, tooltips, and holidays.ics work', async ({ request, page }) => {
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

  test('/card handles OPTIONS CORS, Accept negotiation, unknown person 404, and wav headers', async ({
    request,
  }) => {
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

  test('dark mode renders cleanly without console errors or horizontal overflow', async ({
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
