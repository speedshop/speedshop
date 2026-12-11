const { test, expect } = require('@playwright/test');

test.describe('Blog post tables of contents must adapt between mobile and desktop layouts', () => {
  test('renders the article summary before a collapsible ToC on mobile and expands cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });

    const summary = page.locator('.post .summary');
    const toc = page.locator('.post .toc');
    const toggle = page.locator('.post .toc-toggle');
    const list = page.locator('.post .toc-list');

    await expect(summary).toBeVisible();
    await expect(toc).toBeVisible();
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();

    const summaryBox = await summary.boundingBox();
    const tocBox = await toc.boundingBox();
    expect(summaryBox).not.toBeNull();
    expect(tocBox).not.toBeNull();
    expect(tocBox.y).toBeGreaterThanOrEqual(summaryBox.y + summaryBox.height - 1);

    const toggleBox = await toggle.boundingBox();
    expect(toggleBox.height).toBeGreaterThanOrEqual(44);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(list).toBeVisible();

    const textAlign = await list.evaluate((el) => window.getComputedStyle(el).textAlign);
    expect(textAlign).toBe('left');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await expect(list).not.toContainText('&#39;');
    await expect(list).toContainText("Build, Don't Buy");

    const firstLink = list.locator('a').first();
    const href = await firstLink.getAttribute('href');
    await firstLink.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();
  });

  test('renders an always-expanded ToC in the right margin on desktop without a toggle', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });

    const toggle = page.locator('.post .toc-toggle');
    const heading = page.locator('.post .toc-heading');
    const list = page.locator('.post .toc-list');

    await expect(toggle).toBeHidden();
    await expect(heading).toBeVisible();
    await expect(list).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
