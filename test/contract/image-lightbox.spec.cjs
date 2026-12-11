// @ts-check
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

test.describe('Article diagrams and Slack screenshots must support click-to-zoom lightbox', () => {
  test('opens a minimal lightbox on marginnote diagram click and closes on click or Escape', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/blog/cybersecurity-and-ai/', { waitUntil: 'networkidle' });

    const img = page.locator('.post figure.marginnote img[src*="swiss_cheese_model.png"]').first();
    await img.scrollIntoViewIfNeeded();
    await expect(img).toBeVisible();

    const thumbBox = await img.boundingBox();
    expect(thumbBox).not.toBeNull();

    await img.click();

    const dialog = page.locator('dialog.image-lightbox');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('open', '');
    await expect(dialog.locator('button')).toHaveCount(0);

    const zoomedImg = dialog.locator('img');
    await expect(zoomedImg).toHaveAttribute('src', /swiss_cheese_model\.png/);
    const zoomedBox = await zoomedImg.boundingBox();
    expect(zoomedBox).not.toBeNull();
    expect(zoomedBox.width).toBeGreaterThan(thumbBox.width);

    // Close via Escape
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Reopen and close via click
    await img.click();
    await expect(dialog).toBeVisible();
    await zoomedImg.click();
    await expect(dialog).toBeHidden();
  });

  test('opens Slack screenshots on click, passes axe checks while open, and keeps linked icons navigable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/slack.html', { waitUntil: 'networkidle' });

      const screenshot = page.locator('.slack-page img[src*="slack-announcements.jpg"]');
      await screenshot.scrollIntoViewIfNeeded();
      await screenshot.click();

      const dialog = page.locator('dialog.image-lightbox');
      await expect(dialog).toBeVisible();

      const results = await new AxeBuilder({ page }).include('dialog.image-lightbox').analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical'
      );
      expect(serious, `axe violations in ${scheme} lightbox`).toEqual([]);

      await dialog.click();
      await expect(dialog).toBeHidden();
    }

    // Linked Speedshop logo should navigate to /, not open lightbox
    await page.locator('.slack-page a[href="/"] img').click();
    await page.waitForURL('**/');
    await expect(page.locator('dialog.image-lightbox')).toHaveCount(0);
  });
});
