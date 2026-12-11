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

test.describe('The newsletter signup popup must appear, dismiss, and persist cleanly', () => {
  test('stays hidden by default on initial page load', async ({ page }) => {
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/');

    const popup = page.locator('#innocuous');
    await expect(popup).toBeHidden();
  });

  test('appears automatically after the reading delay', async ({ page }) => {
    await page.clock.install();
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', { waitUntil: 'networkidle' });

    const popup = page.locator('#innocuous');
    await expect(popup).toBeHidden();

    await advancePastPopupDelay(page);
    await expect(popup).toBeVisible();
  });

  test('hides when dismissed via the close button and remembers dismissal across reloads', async ({ page }) => {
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

  test('does not appear on non-post pages', async ({ page }) => {
    await page.clock.install();
    await page.goto('/', { waitUntil: 'networkidle' });

    await advancePastPopupDelay(page);
    await expect(page.locator('#innocuous')).toHaveCount(0);
  });

  test('initializes after navigating from a non-post page to a post', async ({ page }) => {
    await page.clock.install();
    await page.goto('/blog/', { waitUntil: 'networkidle' });
    await expect(page.locator('#innocuous')).toHaveCount(0);

    await page.locator('a[href="/blog/announcing-apocrypha/"]').first().click();
    await expect(page).toHaveURL(/\/blog\/announcing-apocrypha\/$/);
    await expect(page.locator('#innocuous')).toBeHidden();

    await advancePastPopupDelay(page);
    await expect(page.locator('#innocuous')).toBeVisible();
  });

  test('stays dismissed after navigating to another post', async ({ page }) => {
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

  test('uses accessible dialog semantics, a real close button, and Escape key dismissal', async ({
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

  test('validates email addresses before submitting and dismisses across all posts on submit', async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', { waitUntil: 'networkidle' });

    const popup = page.locator('#innocuous');
    await advancePastPopupDelay(page);
    await expect(popup).toBeVisible();

    const form = popup.locator('form.mailchimp');
    const emailInput = form.locator('input[type="email"]');
    await expect(form).not.toHaveAttribute('novalidate', /.*/);

    // Empty and malformed addresses must fail native HTML5 validation
    expect(await form.evaluate((f) => f.checkValidity())).toBe(false);
    await emailInput.fill('not-an-email');
    expect(await form.evaluate((f) => f.checkValidity())).toBe(false);

    // Valid email passes validation; prevent opening an external tab during the test
    await emailInput.fill('reader@example.com');
    expect(await form.evaluate((f) => f.checkValidity())).toBe(true);
    await form.evaluate((f) => {
      f.addEventListener('submit', (e) => e.preventDefault(), { once: true });
    });
    await form.locator('input[type="submit"]').click();
    await expect(popup).toBeHidden();

    // Dismissal cookie must persist on a direct load of a different post path
    await page.goto('/blog/announcing-apocrypha/', { waitUntil: 'networkidle' });
    await advancePastPopupDelay(page);
    await expect(page.locator('#innocuous')).toBeHidden();
  });

  test('fits mobile viewports cleanly with >=16px input font size and accessible close target', async ({
    page,
  }) => {
    for (const vp of [
      { name: '390px', width: 390, height: 844 },
      { name: '320px', width: 320, height: 568 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.clock.install();
      await page.goto('/blog/100-ms-to-glass-with-rails-and-turbolinks/', {
        waitUntil: 'networkidle',
      });

      const popup = page.locator('#innocuous');
      await advancePastPopupDelay(page);
      await expect(popup).toBeVisible();

      const metrics = await page.evaluate(() => {
        const el = document.getElementById('innocuous');
        const email = el.querySelector('input[type="email"]');
        const close = document.getElementById('innocuous-close');
        const heading = document.getElementById('innocuous-heading');
        const box = el.getBoundingClientRect();
        const closeBox = close.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(heading);
        const textBox = range.getBoundingClientRect();
        return {
          left: box.left,
          right: box.right,
          viewportWidth: window.innerWidth,
          pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
          inputFontPx: Number.parseFloat(window.getComputedStyle(email).fontSize),
          closeHeight: closeBox.height,
          headingOverlapsClose: textBox.right > closeBox.left && textBox.top < closeBox.bottom,
        };
      });

      expect(metrics.left, `${vp.name} left`).toBeGreaterThanOrEqual(0);
      expect(metrics.right, `${vp.name} right`).toBeLessThanOrEqual(metrics.viewportWidth + 1);
      expect(metrics.pageOverflow, `${vp.name} page overflow`).toBeLessThanOrEqual(1);
      expect(metrics.inputFontPx, `${vp.name} input font >= 16px (no iOS zoom)`).toBeGreaterThanOrEqual(
        16
      );
      expect(metrics.closeHeight, `${vp.name} close button tap height`).toBeGreaterThanOrEqual(44);
      expect(metrics.headingOverlapsClose, `${vp.name} heading/close overlap`).toBe(false);
    }
  });
});
