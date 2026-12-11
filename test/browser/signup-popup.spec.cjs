// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * Tests for the newsletter signup popup functionality.
 *
 * The popup:
 * - Appears after 60 seconds on blog post pages
 * - Can be closed by clicking the close button or pressing Escape
 * - Stays dismissed across reloads and post navigations
 * - Only appears on blog post pages
 */

const POPUP_DELAY_MS = 60_000;

async function advancePastPopupDelay(page) {
  // Flush post-render effects (e.g., framework hooks scheduled on rAF/setTimeout)
  // before advancing past the 60s popup delay, and flush again after so effects
  // triggered by the popup appearing (like Escape listeners) are attached.
  await page.clock.runFor(50);
  await page.clock.fastForward(POPUP_DELAY_MS);
  await page.clock.runFor(50);
}

test.describe('Newsletter signup popup', () => {
  test('popup is hidden by default', async ({ page }) => {
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/');

    const popup = page.locator('#innocuous');
    await expect(popup).toBeHidden();
  });

  test('popup appears after timeout', async ({ page }) => {
    await page.clock.install();
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', { waitUntil: 'networkidle' });

    const popup = page.locator('#innocuous');
    await expect(popup).toBeHidden();

    await advancePastPopupDelay(page);
    await expect(popup).toBeVisible();
  });

  test('close button hides popup and persists dismissal across reloads', async ({ page }) => {
    await page.clock.install();
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', { waitUntil: 'networkidle' });

    const popup = page.locator('#innocuous');
    const closeButton = page.locator('#innocuous-close');

    await advancePastPopupDelay(page);
    await expect(popup).toBeVisible();

    await closeButton.click();
    await expect(popup).toBeHidden();

    await page.reload({ waitUntil: 'networkidle' });
    await advancePastPopupDelay(page);
    await expect(popup).toBeHidden();
  });

  test('popup does not appear on non-post pages', async ({ page }) => {
    await page.clock.install();
    await page.goto('/', { waitUntil: 'networkidle' });

    await advancePastPopupDelay(page);
    await expect(page.locator('#innocuous')).toHaveCount(0);
  });

  test('popup initializes after navigating from a non-post page to a post', async ({ page }) => {
    await page.clock.install();
    await page.goto('/blog/', { waitUntil: 'networkidle' });
    await expect(page.locator('#innocuous')).toHaveCount(0);

    await page.locator('a[href="/blog/announcing-apocrypha/"]').first().click();
    await expect(page).toHaveURL(/\/blog\/announcing-apocrypha\/$/);
    await expect(page.locator('#innocuous')).toBeHidden();

    await advancePastPopupDelay(page);
    await expect(page.locator('#innocuous')).toBeVisible();
  });

  test('popup stays dismissed after navigating to another post', async ({ page }) => {
    await page.clock.install();
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', { waitUntil: 'networkidle' });

    const popup = page.locator('#innocuous');
    await advancePastPopupDelay(page);
    await expect(popup).toBeVisible();

    await page.locator('#innocuous-close').click();
    await expect(popup).toBeHidden();

    const otherPostLink = page.locator('a[href="/blog/announcing-apocrypha/"]').first();
    await expect(otherPostLink).toHaveCount(1);

    await otherPostLink.click();
    await expect(page).toHaveURL(/\/blog\/announcing-apocrypha\/$/);

    await advancePastPopupDelay(page);
    await expect(page.locator('#innocuous')).toBeHidden();
  });

  test('popup uses accessible dialog semantics, button close control, and Escape dismissal', async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', { waitUntil: 'networkidle' });

    const popup = page.locator('#innocuous');
    await advancePastPopupDelay(page);
    await expect(popup).toBeVisible();
    await expect(popup).toHaveAttribute('role', 'dialog');

    const closeBtn = page.locator('button#innocuous-close');
    await expect(closeBtn).toHaveAttribute('type', 'button');

    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();

    await page.reload({ waitUntil: 'networkidle' });
    await advancePastPopupDelay(page);
    await expect(popup).toBeHidden();
  });
});
