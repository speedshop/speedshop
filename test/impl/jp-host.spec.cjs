// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('speedshop.co.jp Japanese landing page', () => {
  test('renders Japanese landing page with lang="ja", hreflang, and canonical speedshop.co.jp', async ({
    request,
  }) => {
    const res = await request.get('/jp');
    expect(res.status()).toBe(200);
    const html = await res.text();

    expect(html).toContain('<html lang="ja">');
    expect(html).toContain('<link rel="canonical" href="https://www.speedshop.co.jp/">');
    expect(html).toContain('<link rel="alternate" hreflang="en" href="https://www.speedshop.co/">');
    expect(html).toContain('<link rel="alternate" hreflang="ja" href="https://www.speedshop.co.jp/">');
    expect(html).toContain('<meta property="og:locale" content="ja_JP">');
    expect(html).toContain('スピードショップ株式会社は、Ruby on Rails');
    expect(html).toContain('href="https://www.speedshop.co/"');
  });

  test('emits bidirectional hreflang on the English homepage', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    const html = await res.text();

    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<link rel="alternate" hreflang="ja" href="https://www.speedshop.co.jp/">');
    expect(html).toContain('<link rel="alternate" hreflang="en" href="https://www.speedshop.co/">');
  });
});
