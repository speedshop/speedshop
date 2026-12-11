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

test.describe('Accessibility (axe-core)', () => {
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
  }
});
