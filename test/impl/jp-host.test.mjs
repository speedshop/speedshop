import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EN_SITE_URL,
  JP_SITE_URL,
  isJpHostname,
  resolveJpHostAction,
} from '../../src/worker/host.ts';
import { buildEdgeCacheKeyUrl } from '../../src/worker/cache-key.ts';

describe('speedshop.co.jp host routing (Option A)', () => {
  it('recognizes apex and www speedshop.co.jp hostnames case-insensitively', () => {
    assert.equal(isJpHostname('speedshop.co.jp'), true);
    assert.equal(isJpHostname('www.speedshop.co.jp'), true);
    assert.equal(isJpHostname('WWW.SPEEDSHOP.CO.JP'), true);
    assert.equal(isJpHostname('www.speedshop.co'), false);
    assert.equal(isJpHostname('speedshop.co'), false);
    assert.equal(isJpHostname('localhost'), false);
  });

  it('serves the Japanese landing page on www.speedshop.co.jp root', () => {
    assert.deepEqual(resolveJpHostAction(new URL('https://www.speedshop.co.jp/')), {
      kind: 'serve-jp-home',
    });
    assert.deepEqual(resolveJpHostAction(new URL('https://www.speedshop.co.jp/index.html')), {
      kind: 'serve-jp-home',
    });
  });

  it('301-redirects apex speedshop.co.jp root to www.speedshop.co.jp preserving query params', () => {
    assert.deepEqual(resolveJpHostAction(new URL('https://speedshop.co.jp/')), {
      kind: 'redirect',
      location: `${JP_SITE_URL}/`,
    });
    assert.deepEqual(resolveJpHostAction(new URL('https://speedshop.co.jp/?utm_source=card')), {
      kind: 'redirect',
      location: `${JP_SITE_URL}/?utm_source=card`,
    });
  });

  it('301-redirects non-root paths on speedshop.co.jp to www.speedshop.co', () => {
    assert.deepEqual(resolveJpHostAction(new URL('https://www.speedshop.co.jp/retainer.html')), {
      kind: 'redirect',
      location: `${EN_SITE_URL}/retainer.html`,
    });
    assert.deepEqual(
      resolveJpHostAction(new URL('https://speedshop.co.jp/blog/cybersecurity-and-ai/?ref=jp')),
      {
        kind: 'redirect',
        location: `${EN_SITE_URL}/blog/cybersecurity-and-ai/?ref=jp`,
      }
    );
  });

  it('returns null for non-JP hosts', () => {
    assert.equal(resolveJpHostAction(new URL('https://www.speedshop.co/')), null);
    assert.equal(resolveJpHostAction(new URL('http://127.0.0.1:4174/')), null);
  });

  it('keeps speedshop.co.jp and speedshop.co edge cache keys distinct', () => {
    const enKey = buildEdgeCacheKeyUrl('https://www.speedshop.co/', 'v1');
    const jpKey = buildEdgeCacheKeyUrl('https://www.speedshop.co.jp/', 'v1');
    assert.notEqual(enKey, jpKey);
    assert.equal(jpKey, 'https://www.speedshop.co.jp/?__v=v1');
  });
});
