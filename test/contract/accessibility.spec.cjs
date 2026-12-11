const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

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
  '/blog/why-premature-optimization-is-bad/',
];

const SCHEMES = ['light', 'dark'];

test.describe('Every public page must meet accessibility standards', () => {
  for (const route of CANONICAL_ROUTES) {
    for (const scheme of SCHEMES) {
      test(`${route} has no serious or critical axe violations in ${scheme} mode`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(route, { waitUntil: 'networkidle' });

        const results = await new AxeBuilder({ page })
          .disableRules(['link-in-text-block'])
          .analyze();
        const blocking = results.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical'
        );

        expect(
          blocking.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.slice(0, 3).map((n) => n.html),
          })),
          `${route} (${scheme})`
        ).toEqual([]);
      });
    }

    test(`${route} has a single <h1> and a non-skipping heading hierarchy`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'networkidle' });
      const levels = await page.evaluate(() =>
        Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
          .filter((el) => {
            const hiddenDialog = el.closest('[aria-hidden="true"]');
            return !hiddenDialog;
          })
          .map((el) => Number(el.tagName.slice(1)))
      );
      expect(levels.filter((l) => l === 1).length, `${route} h1 count`).toBe(1);
      for (let i = 1; i < levels.length; i += 1) {
        expect(
          levels[i] - levels[i - 1],
          `${route} skipped heading level: h${levels[i - 1]} -> h${levels[i]}`
        ).toBeLessThanOrEqual(1);
      }
    });
  }
});
