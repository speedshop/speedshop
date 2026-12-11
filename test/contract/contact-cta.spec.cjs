// @ts-check
const { test, expect } = require('@playwright/test');

const mobileViewports = [
  { width: 320, height: 568 },
  { width: 390, height: 664 },
  { width: 667, height: 300 },
  { width: 740, height: 330 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
];

test.describe('The shared contact CTA must fit cleanly across pages and viewports', () => {
  test('places the homepage CTA below the main content column on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?viz=dazzle');
    await expect(page.locator('.contact-cta')).toHaveCount(1);
    await expect(page.locator('.home-desktop-intro')).toBeVisible();
    const positions = await page.evaluate(() => ({
      contentBottom: document.querySelector('.home-content').getBoundingClientRect().bottom,
      ctaTop: document.querySelector('.contact-cta').getBoundingClientRect().top,
    }));
    expect(positions.ctaTop).toBeGreaterThanOrEqual(positions.contentBottom);
  });

  test('keeps homepage keyboard tab order aligned with the responsive layout', async ({ page }) => {
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 664 }]) {
      await page.setViewportSize(viewport);
      await page.goto('/?viz=dazzle');
      await expect(page.locator('#sslogocanvas')).toHaveCSS('opacity', '1');
      await page.keyboard.press('Tab');
      const firstLink = viewport.width > 940
        ? page.locator('a[href="https://www.speedshop.co.jp"]')
        : page.locator('.contact-cta .button');
      await expect(firstLink).toBeFocused();
    }
  });

  for (const viewport of mobileViewports) {
    test(`fits the homepage CTA above the fold at ${viewport.width} x ${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/?viz=dazzle');
      const cta = page.locator('.contact-cta');
      await expect(cta).toHaveCount(1);
      await expect(cta.getByRole('link', { name: 'Book a call' })).toBeVisible();

      const bounds = await cta.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
      });
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeLessThanOrEqual(viewport.height);
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(viewport.width);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  }

  for (const route of ['/retainer.html', '/blog/', '/blog/the-ruby-gvl-and-scaling/']) {
    test(`keeps the CTA box and links inside the content column on ${route}`, async ({ page }) => {
      for (const viewport of [{ width: 390, height: 664 }, { width: 1024, height: 768 }]) {
        await page.setViewportSize(viewport);
        await page.goto(route);
        const cta = page.locator('.contact-cta');
        await expect(cta).toHaveCount(1);
        await cta.scrollIntoViewIfNeeded();
        const heading = route === '/retainer.html' ? 'Start the retainer now.' : 'Speed is a feature.';
        await expect(cta.getByRole('heading', { name: heading })).toBeVisible();
        await expect(cta.getByRole('link', { name: 'Book a call' })).toHaveAttribute(
          'href', 'https://savvycal.com/nateberkopec/join-the-retainer'
        );
        await expect(cta.getByRole('link', { name: 'Email us instead' })).toHaveAttribute(
          'href', 'mailto:nate.berkopec+sales@speedshop.co'
        );

        const geometry = await cta.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const parent = element.parentElement.getBoundingClientRect();
          return {
            left: box.left,
            right: box.right,
            parentLeft: parent.left,
            parentRight: parent.right,
            contentWidth: element.scrollWidth,
            boxWidth: element.clientWidth,
          };
        });
        expect(geometry.left).toBeGreaterThanOrEqual(geometry.parentLeft);
        expect(geometry.right).toBeLessThanOrEqual(geometry.parentRight);
        expect(geometry.contentWidth).toBeLessThanOrEqual(geometry.boxWidth);

        if (route === '/blog/the-ruby-gvl-and-scaling/') {
          const gap = await page.evaluate(() => {
            const ctaBox = document.querySelector('.post .contact-cta').getBoundingClientRect();
            const heading = Array.from(document.querySelectorAll('.post h2')).find((el) =>
              el.textContent?.includes('Products from Speedshop')
            );
            return heading.getBoundingClientRect().top - ctaBox.bottom;
          });
          expect(gap).toBeGreaterThanOrEqual(20);
        }
      }
    });
  }
});
