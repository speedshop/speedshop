const { test, expect } = require('@playwright/test');

const EDITORIAL_ROUTES = [
  '/',
  '/retainer.html',
  '/slack.html',
  '/blog/',
  '/blog/cybersecurity-and-ai/',
  '/blog/the-ruby-gvl-and-scaling/',
  '/blog/why-premature-optimization-is-bad/',
  '/threadpilot.html',
];

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

test.describe('Pages must preserve quantized vertical rhythm and section spacing', () => {
  for (const route of EDITORIAL_ROUTES) {
    test(`${route} enforces quantized typography rhythm and section separation`, async ({ page }) => {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const response = await page.goto(route, { waitUntil: 'networkidle' });
        expect(response?.status(), `${route} (${vp.name})`).toBe(200);

        if (vp.name === 'mobile') {
          const tocToggle = page.locator('.post .toc-toggle');
          if ((await tocToggle.count()) > 0) {
            await tocToggle.click();
          }
          const sidenoteToggle = page.locator('.post .sidenote-toggle').first();
          if ((await sidenoteToggle.count()) > 0) {
            await sidenoteToggle.click();
          }
        }

        const report = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.cssText =
            'position:absolute;visibility:hidden;height:var(--rhythm-main);width:var(--rhythm-side);';
          document.body.appendChild(probe);
          const ps = window.getComputedStyle(probe);
          const side = Number.parseFloat(ps.width);
          probe.remove();

          const distToGrid = (value) => {
            const mod = value % side;
            return Math.min(mod, side - mod);
          };

          const lineHeightViolations = [];
          const seenLineHeights = new Set();
          const textEls = document.querySelectorAll(
            'main h1, main h2, main h3, main h4, main h5, main h6, main p, main li, main blockquote, main pre code, main .summary, main .post-byline'
          );
          for (const el of textEls) {
            if (el.closest('.work-categories, .status-page, .four-line-page, .innocuous')) {
              continue;
            }
            const st = window.getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') {
              continue;
            }
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) {
              continue;
            }
            const lh = Number.parseFloat(st.lineHeight);
            if (!Number.isFinite(lh)) {
              continue;
            }
            const offBy = distToGrid(lh);
            if (offBy > 1.0) {
              const cls = typeof el.className === 'string' ? el.className.trim() : '';
              const key = `${el.tagName}${cls ? `.${cls.split(/\s+/).join('.')}` : ''}@${lh.toFixed(2)}`;
              if (!seenLineHeights.has(key)) {
                seenLineHeights.add(key);
                lineHeightViolations.push({
                  key,
                  lineHeight: Number(lh.toFixed(2)),
                  rhythmSide: Number(side.toFixed(2)),
                  offBy: Number(offBy.toFixed(2)),
                });
              }
            }
          }

          const gapViolations = [];
          const blocks = Array.from(
            document.querySelectorAll(
              'main h1, main h2, main .summary, main .marginnote-toc, main .contact-cta, main pre, main blockquote, main form.mailchimp, main .more-posts'
            )
          ).filter((el) => {
            const st = window.getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') {
              return false;
            }
            if (el.closest('.contact-cta') && !el.classList.contains('contact-cta')) {
              return false;
            }
            if (el.closest('.toc') && !el.classList.contains('marginnote-toc')) {
              return false;
            }
            if (el.closest('.more-posts') && !el.classList.contains('more-posts')) {
              return false;
            }
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });

          for (let i = 0; i < blocks.length - 1; i += 1) {
            const a = blocks[i];
            const b = blocks[i + 1];
            if (a.contains(b) || b.contains(a)) {
              continue;
            }
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            const horizOverlap = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
            if (horizOverlap <= 10) {
              continue;
            }
            const gap = rb.top - ra.bottom;
            if (gap < side - 2) {
              gapViolations.push({
                prev: `${a.tagName}.${String(a.className || '').split(/\s+/)[0]}`,
                next: `${b.tagName}.${String(b.className || '').split(/\s+/)[0]}`,
                gap: Number(gap.toFixed(1)),
                minGap: Number((side - 2).toFixed(1)),
              });
            }
          }

          const proseMarginViolations = [];
          const proseEls = document.querySelectorAll(
            '.post [data-post-body] > p, .post [data-post-body] > h2, .post [data-post-body] > h3, .post [data-post-body] > ul, .post [data-post-body] > ol, .post [data-post-body] > blockquote, .post [data-post-body] > pre'
          );
          const seenMargins = new Set();
          for (const el of proseEls) {
            const st = window.getComputedStyle(el);
            if (st.display === 'none') {
              continue;
            }
            const mb = Number.parseFloat(st.marginBottom);
            const offBy = distToGrid(mb);
            if (mb > 0 && offBy > 1.0) {
              const key = `${el.tagName}@mb=${mb.toFixed(2)}`;
              if (!seenMargins.has(key)) {
                seenMargins.add(key);
                proseMarginViolations.push({
                  key,
                  marginBottom: Number(mb.toFixed(2)),
                  rhythmSide: Number(side.toFixed(2)),
                  offBy: Number(offBy.toFixed(2)),
                });
              }
            }
          }

          return { lineHeightViolations, gapViolations, proseMarginViolations };
        });

        expect(report.lineHeightViolations, `${route} (${vp.name}) line-height`).toEqual([]);
        expect(report.gapViolations, `${route} (${vp.name}) block separation`).toEqual([]);
        expect(report.proseMarginViolations, `${route} (${vp.name}) prose margin-bottom`).toEqual(
          []
        );
      }
    });
  }
});
