const { test, expect } = require('@playwright/test');

const SITE_ORIGIN = 'https://www.speedshop.co';

const STATIC_ROUTES = [
  '/',
  '/retainer.html',
  '/slack.html',
  '/status.html',
  '/four-line-fridays.html',
  '/threadpilot.html',
  '/rpw_checkout_success.html',
  '/blog/',
];

function toLocalPath(rawUrl) {
  if (rawUrl.startsWith('//')) {
    return null;
  }
  if (rawUrl.startsWith('/')) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin === SITE_ORIGIN) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    }
  } catch {
    return null;
  }
  return null;
}

function extractIds(html) {
  const ids = new Set();
  for (const match of html.matchAll(/\sid="([^"]+)"/g)) {
    ids.add(match[1]);
  }
  return ids;
}

async function discoverBlogPostUrls(request) {
  const res = await request.get('/sitemap.xml');
  expect(res.status(), '/sitemap.xml').toBe(200);
  const xml = await res.text();
  const urls = new Set();
  for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const local = toLocalPath(match[1].trim());
    if (local && /^\/blog\/[^/?#]+\/$/.test(local)) {
      urls.add(local);
    }
  }
  expect(urls.size, 'blog posts discovered from /sitemap.xml').toBeGreaterThanOrEqual(25);
  return [...urls];
}

test.describe('All links, anchors, images, and discovery feeds must resolve cleanly', () => {
  test('every URL in sitemap.xml, feed.xml, and llms.txt returns HTTP 200', async ({ request }) => {
    const urls = new Set();

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemap = await sitemapRes.text();
    for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      urls.add(match[1].trim());
    }

    const feedRes = await request.get('/feed.xml');
    expect(feedRes.status()).toBe(200);
    const feed = await feedRes.text();
    expect(feed).toContain('xmlns:content="http://purl.org/rss/1.0/modules/content/"');
    expect(feed).toContain('<content:encoded><![CDATA[');
    for (const match of feed.matchAll(/<link>([^<]+)<\/link>/g)) {
      urls.add(match[1].trim());
    }

    const llmsRes = await request.get('/llms.txt');
    expect(llmsRes.status()).toBe(200);
    const llms = await llmsRes.text();
    for (const match of llms.matchAll(/\(https:\/\/www\.speedshop\.co([^)]*)\)/g)) {
      urls.add(`${SITE_ORIGIN}${match[1] || '/'}`);
    }

    expect(urls.size).toBeGreaterThan(10);

    const broken = [];
    for (const raw of urls) {
      const localPath = toLocalPath(raw);
      if (!localPath) {
        continue;
      }
      const res = await request.get(localPath);
      if (res.status() !== 200) {
        broken.push(`${localPath} -> ${res.status()}`);
      }
    }
    expect(broken).toEqual([]);
  });

  test('every internal link, fragment anchor, and image source resolves without errors', async ({
    request,
  }) => {
    test.setTimeout(60000);
    const postUrls = await discoverBlogPostUrls(request);
    const allRoutes = [...STATIC_ROUTES, ...postUrls];

    const pageCache = new Map();
    const statusCache = new Map();

    async function fetchPage(pathname) {
      if (pageCache.has(pathname)) {
        return pageCache.get(pathname);
      }
      const res = await request.get(pathname);
      const html = res.status() === 200 ? await res.text() : '';
      const entry = { status: res.status(), html, ids: extractIds(html) };
      pageCache.set(pathname, entry);
      statusCache.set(pathname, res.status());
      return entry;
    }

    async function checkAsset(pathname) {
      if (statusCache.has(pathname)) {
        return statusCache.get(pathname);
      }
      let res = await request.head(pathname);
      if (res.status() === 405) {
        res = await request.get(pathname);
      }
      statusCache.set(pathname, res.status());
      return res.status();
    }

    const brokenLinks = [];
    const brokenAnchors = [];
    const brokenImages = [];

    for (const route of allRoutes) {
      const page = await fetchPage(route);
      expect(page.status, route).toBe(200);

      for (const match of page.html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
        const href = match[1].trim();
        if (
          !href ||
          href.startsWith('mailto:') ||
          href.startsWith('tel:') ||
          href.startsWith('javascript:')
        ) {
          continue;
        }
        if (href.startsWith('#')) {
          const frag = href.slice(1);
          if (frag && !page.ids.has(frag)) {
            brokenAnchors.push(`${route} -> #${frag}`);
          }
          continue;
        }
        const local = toLocalPath(href);
        if (!local) {
          continue;
        }
        const [pathWithQuery, frag] = local.split('#');
        const pathname = pathWithQuery.split('?')[0] || '/';
        if (pathname.endsWith('.pdf')) {
          continue;
        }
        if (frag) {
          const target = await fetchPage(pathname);
          if (target.status !== 200) {
            brokenLinks.push(`${route} -> ${pathname} (${target.status})`);
          } else if (!target.ids.has(frag)) {
            brokenAnchors.push(`${route} -> ${pathname}#${frag}`);
          }
        } else {
          const status = await checkAsset(pathname);
          if (status !== 200) {
            brokenLinks.push(`${route} -> ${pathname} (${status})`);
          }
        }
      }

      for (const match of page.html.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/g)) {
        const src = match[1].trim();
        const local = toLocalPath(src);
        if (!local) {
          brokenImages.push(`${route} -> external hotlinked image ${src}`);
          continue;
        }
        const pathname = local.split('?')[0];
        const status = await checkAsset(pathname);
        if (status !== 200) {
          brokenImages.push(`${route} -> ${pathname} (${status})`);
        }
      }

      for (const match of page.html.matchAll(/<(?:video|source)\b[^>]*\s(?:poster|src)="([^"]+)"/g)) {
        const src = match[1].trim();
        const local = toLocalPath(src);
        if (!local) {
          brokenImages.push(`${route} -> external media ${src}`);
          continue;
        }
        const pathname = local.split('?')[0];
        const status = await checkAsset(pathname);
        if (status !== 200) {
          brokenImages.push(`${route} -> ${pathname} (${status})`);
        }
      }
    }

    expect(brokenLinks, 'broken internal links').toEqual([]);
    expect(brokenAnchors, 'broken fragment anchors').toEqual([]);
    expect(brokenImages, 'broken internal images').toEqual([]);
  });

  test('every image declares explicit width, height, loading, and decoding attributes', async ({
    request,
  }) => {
    const postUrls = await discoverBlogPostUrls(request);
    const allRoutes = [...STATIC_ROUTES, ...postUrls];

    const violations = [];
    for (const route of allRoutes) {
      const res = await request.get(route);
      expect(res.status(), route).toBe(200);
      const html = await res.text();

      for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
        const tag = match[0];
        const src = tag.match(/\bsrc="([^"]+)"/i)?.[1] || '<missing src>';
        const missing = [];

        if (!/\bloading="(lazy|eager)"/i.test(tag)) {
          missing.push('loading="lazy|eager"');
        }
        if (!/\bdecoding="(async|sync)"/i.test(tag)) {
          missing.push('decoding="async|sync"');
        }
        if (toLocalPath(src)) {
          if (!/\bwidth="\d+"/i.test(tag)) {
            missing.push('width');
          }
          if (!/\bheight="\d+"/i.test(tag)) {
            missing.push('height');
          }
        }

        if (missing.length > 0) {
          violations.push(`${route} -> ${src} missing: ${missing.join(', ')}`);
        }
      }
    }

    expect(violations, 'images missing explicit performance attributes').toEqual([]);
  });

  test('navigation, sitemap.xml, and llms.txt cover all public pages and link back home', async ({
    request,
  }) => {
    const homepageLinkedPages = [
      '/retainer.html',
      '/slack.html',
      '/four-line-fridays.html',
      '/blog/',
    ];
    const publicPages = [...homepageLinkedPages, '/status.html', '/threadpilot.html'];

    const homeHtml = await (await request.get('/')).text();
    for (const p of homepageLinkedPages) {
      expect(homeHtml, `homepage should link to ${p}`).toContain(`href="${p}"`);
    }
    expect(homeHtml, 'homepage should not link to /status.html').not.toContain('href="/status.html"');

    for (const p of publicPages) {
      const html = await (await request.get(p)).text();
      expect(html, `${p} should link back to /`).toContain('href="/"');
    }

    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const p of ['/', ...publicPages]) {
      expect(sitemap, `sitemap.xml should include ${p}`).toContain(`<loc>${SITE_ORIGIN}${p}</loc>`);
    }
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);

    const llms = await (await request.get('/llms.txt')).text();
    for (const p of ['/', ...publicPages]) {
      expect(llms, `llms.txt should include ${p}`).toContain(`${SITE_ORIGIN}${p})`);
    }
  });
});
