// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('The Threadpilot coming-soon page must stay unlisted while capturing signups', () => {
  test('describes the product and offers the newsletter signup form', async ({ page }) => {
    await page.goto('/threadpilot.html');

    await expect(page).toHaveTitle(/Threadpilot/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Never set threads again');
    await expect(page.getByRole('heading', { name: /tired of guessing/ })).toBeVisible();
    await expect(page.getByText(/adaptively tunes your Sidekiq and Puma processes/)).toBeVisible();

    const form = page.locator('form.mailchimp');
    await expect(form).toBeVisible();
    await expect(form.locator('input[type="email"]')).toHaveAttribute('name', 'EMAIL');
    await expect(form.locator('input[type="submit"]')).toHaveValue('SUBSCRIBE!');
  });

  test('is not linked from the homepage', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('a[href*="threadpilot"]')).toHaveCount(0);
  });
});
