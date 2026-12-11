// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('The retainer page must surface an early CTA, SLA proof, and clear availability', () => {
  test('renders an early Book a call CTA and Pricing & availability jump link under the headline', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/retainer.html', { waitUntil: 'networkidle' });

    const heroCta = page.locator('.retainer-hero-cta');
    await expect(heroCta).toBeVisible();
    await expect(heroCta.getByRole('link', { name: 'Book a call' })).toHaveAttribute(
      'href',
      'https://savvycal.com/nateberkopec/join-the-retainer'
    );

    const jumpLink = heroCta.getByRole('link', { name: /Pricing & availability/ });
    await expect(jumpLink).toHaveAttribute('href', '#availability');

    // Early CTA should appear near the top of the page, above the opening body paragraph
    const order = await page.evaluate(() => {
      const ctaBottom = document.querySelector('.retainer-hero-cta').getBoundingClientRect().bottom;
      const firstBodyP = document.querySelector('.retainer-page p').getBoundingClientRect().top;
      return { ctaBottom, firstBodyP };
    });
    expect(order.ctaBottom).toBeLessThanOrEqual(order.firstBodyP + 1);

    await expect(page.locator('#availability')).toBeAttached();
  });

  test('links to live SLA status proof and displays accessible month/year availability labels', async ({
    page,
  }) => {
    for (const vp of [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/retainer.html', { waitUntil: 'networkidle' });

      const slaLink = page.locator('.retainer-page a[href="/status.html"]');
      await expect(slaLink).toBeVisible();

      const tableInfo = await page.evaluate(() => {
        const table = document.querySelector('.availability-table');
        const headers = Array.from(table.querySelectorAll('thead th')).map((th) => ({
          text: th.textContent.replace(/\s+/g, ' ').trim(),
          scope: th.getAttribute('scope'),
        }));
        const cells = Array.from(table.querySelectorAll('tbody td')).map((td) => ({
          text: td.textContent.replace(/\s+/g, ' ').trim(),
          hasAriaHiddenIcon: Boolean(td.querySelector('[aria-hidden="true"]')),
        }));
        return {
          headers,
          cells,
          pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(tableInfo.headers.length).toBeGreaterThanOrEqual(3);
      for (const h of tableInfo.headers) {
        expect(h.scope, `${vp.name} th scope`).toBe('col');
        expect(h.text, `${vp.name} header includes year`).toMatch(/\b20\d{2}\b/);
      }
      for (const c of tableInfo.cells) {
        expect(c.hasAriaHiddenIcon, `${vp.name} decorative icon aria-hidden`).toBe(true);
        expect(c.text, `${vp.name} readable status text`).toMatch(/Available|Limited|Full/);
      }
      expect(tableInfo.pageOverflow, `${vp.name} zero overflow`).toBeLessThanOrEqual(1);
    }

    // Verify clicking the SLA link navigates cleanly to /status.html
    await page.locator('.retainer-page a[href="/status.html"]').click();
    await page.waitForURL('**/status.html');
    await expect(page.getByRole('heading', { name: 'Response Time Status' })).toBeVisible();
  });
});
