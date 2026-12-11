// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Blog post sidenotes and margin images must adapt cleanly between mobile and desktop', () => {
  test('expands unnumbered sidenotes via inline pills and keeps marginnote images inline on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/blog/the-ruby-gvl-and-scaling/');

    const toggle = page.locator('.post .sidenote-toggle').first();
    const sidenote = page.locator('.post .sidenote').first();

    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveText('Note +');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(sidenote).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveText('Note \u2212');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(sidenote).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveText('Note +');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(sidenote).toBeHidden();

    const marginnote = page.locator('.post .marginnote.no-mobile').first();
    await expect(marginnote).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });

  test('toggles numbered sidenotes via numbered pills on mobile while keeping them in the margin on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/blog/what-i-learned-teaching-rails-performance/');

    const toggle = page.locator('.post .sidenote-toggle').first();
    const sidenote = page.locator('.post .sidenote').first();

    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveText('1');
    await expect(sidenote).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveText('1');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(sidenote).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(toggle).toBeHidden();
    await expect(page.locator('.post .sidenote').nth(1)).toBeVisible();
  });
});
