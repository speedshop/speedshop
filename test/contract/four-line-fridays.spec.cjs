// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Four Line Fridays archive search must filter, highlight, and sync URLs', () => {
  test('filters archive results as the reader types', async ({ page }) => {
    await page.goto('/four-line-fridays.html');

    const input = page.locator('#four-line-search');
    const resultCount = page.locator('#four-line-result-count');
    const noResults = page.locator('#four-line-no-results');
    const results = page.locator('.four-line-result:not([hidden])');

    await expect(input).toBeVisible();
    await expect(resultCount).toContainText(/\d+ result/);

    const initialCount = await results.count();

    await input.fill('zzzz-not-in-archive-12345');
    await page.waitForTimeout(250);

    await expect(noResults).toBeVisible();
    await expect(results).toHaveCount(0);

    if (initialCount === 0) {
      return;
    }

    await input.fill('line');
    await page.waitForTimeout(250);

    const filteredCount = await results.count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThanOrEqual(initialCount);
    await expect(noResults).toBeHidden();
  });

  test('matches multi-term queries in any word order, highlights matches, syncs ?q= to the URL, and restores all entries on clear after reload', async ({
    page,
  }) => {
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/four-line-fridays.html', { waitUntil: 'networkidle' });
    const totalCount = await page.locator('.four-line-result').count();
    expect(totalCount).toBeGreaterThan(1);

    // Pick two distinct words from the last entry in reverse order so the test works with any archive
    const sampleText =
      (await page.locator('.four-line-result .four-line-body').last().textContent()) || '';
    const sampleWords = [...new Set(sampleText.toLowerCase().match(/[a-z]{4,}/g) || [])];
    expect(sampleWords.length).toBeGreaterThanOrEqual(2);
    const multiTermQuery = `${sampleWords.at(-1)} ${sampleWords[0]}`;

    await page.locator('#four-line-search').fill(multiTermQuery);
    await expect(page).toHaveURL(
      new RegExp(`/four-line-fridays\\.html\\?q=${sampleWords.at(-1)}\\+${sampleWords[0]}$`)
    );
    const matchedCount = await page.locator('.four-line-result').count();
    expect(matchedCount).toBeGreaterThan(0);
    expect(matchedCount).toBeLessThanOrEqual(totalCount);
    expect(await page.locator('.four-line-highlight').count()).toBeGreaterThanOrEqual(2);

    // Reloading a filtered ?q= URL preserves the filtered view and clearing restores all rows
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#four-line-search')).toHaveValue(multiTermQuery);
    await expect(page.locator('.four-line-result')).toHaveCount(matchedCount);

    await page.locator('.four-line-clear').click();
    await expect(page).toHaveURL(/\/four-line-fridays\.html$/);
    await expect(page.locator('.four-line-result')).toHaveCount(totalCount);
    expect(errors).toEqual([]);
  });
});
