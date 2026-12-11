import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildEdgeCacheKeyUrl, normalizeRequestPath } from '../../src/worker/cache-key.ts';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('Edge caching must normalize cache keys and fingerprint builds', () => {
  it('strips tracking and client-only query parameters from cache keys', () => {
    const k1 = buildEdgeCacheKeyUrl('https://www.speedshop.co/?utm_source=twitter&fbclid=123', 'v1');
    const k2 = buildEdgeCacheKeyUrl('https://www.speedshop.co/?viz=dazzle', 'v1');
    const k3 = buildEdgeCacheKeyUrl('https://www.speedshop.co/', 'v1');
    assert.equal(k1, 'https://www.speedshop.co/?__v=v1');
    assert.equal(k2, k3);
  });

  it('canonicalizes equivalent static path aliases into a single cache key', () => {
    const a = buildEdgeCacheKeyUrl('https://www.speedshop.co/retainer', 'v1');
    const b = buildEdgeCacheKeyUrl('https://www.speedshop.co/retainer/', 'v1');
    const c = buildEdgeCacheKeyUrl('https://www.speedshop.co/retainer.html', 'v1');
    assert.equal(a, c);
    assert.equal(b, c);
    assert.equal(
      buildEdgeCacheKeyUrl('https://www.speedshop.co/blog/foo/index.html', 'v1'),
      buildEdgeCacheKeyUrl('https://www.speedshop.co/blog/foo/', 'v1')
    );
  });

  it('preserves a trimmed ?q= query only on Four Line Fridays routes', () => {
    assert.equal(
      buildEdgeCacheKeyUrl('https://www.speedshop.co/four-line-fridays?q=+puma+&utm_medium=email', 'v1'),
      'https://www.speedshop.co/four-line-fridays.html?q=puma&__v=v1'
    );
    assert.equal(
      buildEdgeCacheKeyUrl('https://www.speedshop.co/_data/four-line-fridays?q=sidekiq&ref=x', 'v1'),
      'https://www.speedshop.co/_data/four-line-fridays?q=sidekiq&__v=v1'
    );
    assert.equal(
      buildEdgeCacheKeyUrl('https://www.speedshop.co/four-line-fridays.html?q=   ', 'v1'),
      'https://www.speedshop.co/four-line-fridays.html?__v=v1'
    );
    assert.equal(
      buildEdgeCacheKeyUrl('https://www.speedshop.co/blog/?q=ignored', 'v1'),
      'https://www.speedshop.co/blog?__v=v1'
    );
  });

  it('normalizes Markdown-for-Agents rewrite paths and trailing slashes', () => {
    assert.equal(normalizeRequestPath('/index.html'), '/');
    assert.equal(normalizeRequestPath('/blog/index.html'), '/blog');
    assert.equal(normalizeRequestPath('/blog/post/'), '/blog/post');
  });

  it('generates a 16-character hex build hash for cache busting', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'src/generated/build-meta.ts'), 'utf8');
    assert.match(src, /export const CONTENT_HASH = "[0-9a-f]{16}";/);
  });
});
