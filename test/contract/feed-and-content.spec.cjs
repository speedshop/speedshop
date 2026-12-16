// @ts-check
const { test, expect } = require('@playwright/test');

const SITE_ORIGIN = 'https://www.speedshop.co';

async function discoverBlogPostUrls(request) {
  const res = await request.get('/sitemap.xml');
  expect(res.status(), '/sitemap.xml').toBe(200);
  const xml = await res.text();
  const urls = new Set();
  for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const raw = match[1].trim();
    if (raw.startsWith(`${SITE_ORIGIN}/blog/`)) {
      const local = raw.slice(SITE_ORIGIN.length);
      if (/^\/blog\/[^/?#]+\/$/.test(local)) {
        urls.add(local);
      }
    }
  }
  expect(urls.size, 'blog posts discovered from /sitemap.xml').toBeGreaterThanOrEqual(25);
  return [...urls];
}

test.describe('Blog feeds, syntax highlighting, and headings must render cleanly', () => {
  test('publishes /feed.xml as valid XML with full absolutized HTML content and no duplicate margin sidenotes', async ({
    request,
    page,
  }) => {
    const res = await request.get('/feed.xml');
    expect(res.status()).toBe(200);
    const xml = await res.text();

    expect(xml).toContain('xmlns:content="http://purl.org/rss/1.0/modules/content/"');

    // Parse XML in a real browser DOMParser to verify well-formed XML, entities, and CDATA
    await page.setContent('<!doctype html><html><body></body></html>');
    const parsed = await page.evaluate((rawXml) => {
      const doc = new DOMParser().parseFromString(rawXml, 'application/xml');
      const parseError = doc.querySelector('parsererror');
      if (parseError) {
        return { error: parseError.textContent || 'XML parse error', items: [] };
      }
      const CONTENT_NS = 'http://purl.org/rss/1.0/modules/content/';
      const items = Array.from(doc.querySelectorAll('channel > item')).map((item) => {
        const encoded = item.getElementsByTagNameNS(CONTENT_NS, 'encoded')[0];
        return {
          title: item.querySelector('title')?.textContent?.trim() || '',
          link: item.querySelector('link')?.textContent?.trim() || '',
          html: encoded?.textContent || '',
        };
      });
      return { error: null, items };
    }, xml);

    expect(parsed.error, 'RSS feed XML parse error').toBeNull();
    expect(parsed.items.length).toBeGreaterThanOrEqual(28);

    const issues = [];
    for (const item of parsed.items) {
      if (!item.title) issues.push(`${item.link}: missing title`);
      if (!item.link.startsWith(`${SITE_ORIGIN}/`)) {
        issues.push(`${item.title}: non-absolute link ${item.link}`);
      }
      if (!item.html || item.html.trim().length < 50) {
        issues.push(`${item.link}: missing or empty content:encoded`);
        continue;
      }
      if (/\b(?:src|poster|href)="\/(?!\/)/.test(item.html)) {
        issues.push(`${item.link}: root-relative URL leaked in content:encoded`);
      }
      if (/class="(?:[^"]*\s)?sidenote(?:\s|")/.test(item.html)) {
        issues.push(`${item.link}: duplicate margin sidenote leaked in content:encoded`);
      }
    }

    expect(issues, issues.join('\n')).toEqual([]);
  });

  test('renders styled syntax-highlighted Ruby and HTML code blocks in light and dark modes', async ({
    page,
  }) => {
    const cases = [
      {
        route: '/blog/100-ms-to-glass-with-rails-and-turbolinks/',
        codeSelector: 'pre code[class*="language-ruby"]',
      },
      {
        route: '/blog/hacking-head-tags-for-speed-and-profit/',
        codeSelector: 'pre code[class*="language-html"]',
      },
    ];

    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const { route, codeSelector } of cases) {
        await page.goto(route, { waitUntil: 'networkidle' });

        const codeBlock = page.locator(codeSelector).first();
        await expect(codeBlock, `${route} (${scheme}) code block`).toBeVisible();

        const check = await codeBlock.evaluate((code) => {
          const baseColor = window.getComputedStyle(code).color;
          const spans = Array.from(code.querySelectorAll('span'));
          const distinctColors = new Set(
            spans.map((span) => window.getComputedStyle(span).color).filter((c) => c !== baseColor)
          );
          const forbiddenElements = code.querySelectorAll('script, style, link, img, iframe').length;
          return {
            spanCount: spans.length,
            distinctColorCount: distinctColors.size,
            forbiddenElements,
          };
        });

        expect(check.spanCount, `${route} (${scheme}) token spans`).toBeGreaterThan(0);
        expect(
          check.distinctColorCount,
          `${route} (${scheme}) syntax token colors distinct from base text`
        ).toBeGreaterThan(0);
        expect(
          check.forbiddenElements,
          `${route} (${scheme}) unescaped HTML elements inside code block`
        ).toBe(0);
      }
    }
  });

  test('gives every blog post unique heading IDs and entity-free TOC text', async ({
    request,
    page,
  }) => {
    const postUrls = await discoverBlogPostUrls(request);
    const failures = [];

    await page.setContent('<!doctype html><html><body></body></html>');

    for (const postUrl of postUrls) {
      const res = await request.get(postUrl);
      expect(res.status(), postUrl).toBe(200);
      const html = await res.text();

      const postIssues = await page.evaluate(
        ({ rawHtml, url }) => {
          const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
          const article = doc.querySelector('article');
          if (!article) return [`${url}: missing <article>`];

          const issues = [];
          const headingIds = new Set();
          for (const heading of article.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')) {
            const id = heading.getAttribute('id') || '';
            if (headingIds.has(id)) {
              issues.push(`${url}: duplicate heading id "${id}"`);
            }
            headingIds.add(id);
          }

          const entityRe = /&(?:#x[0-9a-f]+|#\d+|quot|amp|lt|gt|apos);/i;
          for (const link of article.querySelectorAll('nav.toc a[href^="#"]')) {
            const targetId = (link.getAttribute('href') || '').slice(1);
            const text = (link.textContent || '').trim();
            if (entityRe.test(text)) {
              issues.push(`${url}: raw HTML entity in TOC link "${text}"`);
            }
            if (!headingIds.has(targetId)) {
              issues.push(`${url}: TOC anchor #${targetId} has no matching heading id`);
            }
          }
          return issues;
        },
        { rawHtml: html, url: postUrl }
      );

      failures.push(...postIssues);
    }

    expect(failures, failures.join('\n')).toEqual([]);

    // Browser verification of entity-free TOC rendering and slug target
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });
    const tocLink = page.locator('.post .toc-list a[href="#build-dont-buy"]');
    await expect(tocLink).toBeVisible();
    await expect(tocLink).toHaveText("Build, Don't Buy");
    await expect(page.locator('#build-dont-buy')).toBeVisible();
  });

  test('scrolls wide code blocks horizontally inside <pre> without wrapping or overflowing the page', async ({
    page,
  }) => {
    for (const vp of [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/blog/three-activerecord-mistakes/', { waitUntil: 'networkidle' });

      const result = await page.evaluate(() => {
        const pres = Array.from(document.querySelectorAll('.post pre'));
        const scrollable = pres.filter((pre) => pre.scrollWidth > pre.clientWidth + 1);
        const target = scrollable[0];
        if (!target) {
          return {
            preCount: pres.length,
            scrollableCount: 0,
            pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
          };
        }
        const code = target.querySelector('code');
        const preStyle = window.getComputedStyle(target);
        const codeStyle = code ? window.getComputedStyle(code) : null;
        target.scrollLeft = 40;
        return {
          preCount: pres.length,
          scrollableCount: scrollable.length,
          overflowX: preStyle.overflowX,
          whiteSpace: codeStyle?.whiteSpace ?? null,
          tabIndex: target.getAttribute('tabindex'),
          scrolledTo: target.scrollLeft,
          pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(result.scrollableCount, `${vp.name} should have scrollable wide code blocks`).toBeGreaterThan(0);
      expect(result.overflowX, `${vp.name} pre overflow-x`).toBe('auto');
      expect(result.whiteSpace, `${vp.name} code white-space`).toBe('pre');
      expect(result.tabIndex, `${vp.name} pre tabindex`).toBe('0');
      expect(result.scrolledTo, `${vp.name} pre actually scrolls`).toBeGreaterThan(0);
      expect(result.pageOverflow, `${vp.name} zero page overflow`).toBeLessThanOrEqual(1);
    }
  });

  test('renders markdown links and blockquotes following marginnotes across all blog posts', async ({
    request,
    page,
  }) => {
    const postUrls = await discoverBlogPostUrls(request);
    const failures = [];

    await page.setContent('<!doctype html><html><body></body></html>');

    for (const postUrl of postUrls) {
      const res = await request.get(postUrl);
      expect(res.status(), postUrl).toBe(200);
      const html = await res.text();

      const postIssues = await page.evaluate(
        ({ rawHtml, url }) => {
          const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
          const article = doc.querySelector('article');
          if (!article) return [`${url}: missing <article>`];

          for (const el of article.querySelectorAll('code, pre, script, style')) {
            el.remove();
          }

          const issues = [];
          const text = article.textContent || '';
          const unparsedLinkRe = /\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)/g;
          for (const match of text.matchAll(unparsedLinkRe)) {
            issues.push(`${url}: unparsed markdown link ${match[0]}`);
          }
          return issues;
        },
        { rawHtml: html, url: postUrl }
      );

      failures.push(...postIssues);
    }

    expect(failures, failures.join('\n')).toEqual([]);

    await page.goto('/blog/is-ruby-too-slow-for-web-scale/', { waitUntil: 'networkidle' });
    await expect(
      page.locator('article a[href="https://www.techempower.com/benchmarks/"]')
    ).toHaveCount(2);
    await expect(
      page.locator('article a[href="https://twitter.com/jeremyevans0/status/864212426618675200"]')
    ).toHaveCount(1);
    await expect(page.locator('article blockquote', { hasText: '0.1 second:' })).toBeVisible();
  });
});
