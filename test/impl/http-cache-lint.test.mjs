import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  evaluateStaticHeaders,
  isHashedAssetPath,
  lintHttpCache,
  parseStaticHeaders,
  validateCacheControl,
} from '../../scripts/lint-http-cache.mjs';
import { STATIC_HEADERS } from '../../scripts/static-headers.mjs';
import { isResponseCacheableAtEdge } from '../../src/worker/cache-policy.ts';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('HTTP cache headers and edge caching policy must follow RFC 9111 and safety rules', () => {
  it('validates RFC 9111 Cache-Control directives and rejects contradictions', () => {
    assert.deepEqual(
      validateCacheControl('public, max-age=60, s-maxage=86400, stale-while-revalidate=86400', 'ok'),
      []
    );
    assert.deepEqual(validateCacheControl('public, max-age=31536000, immutable', 'ok'), []);
    assert.deepEqual(validateCacheControl('no-store', 'ok'), []);

    assert.ok(validateCacheControl('public, private', 'bad').length > 0);
    assert.ok(validateCacheControl('no-store, max-age=60', 'bad').length > 0);
    assert.ok(validateCacheControl('public, max-age=0, immutable', 'bad').length > 0);
    assert.ok(validateCacheControl('public, max-age=abc', 'bad').length > 0);
    assert.ok(validateCacheControl('public, max-age=60, max-age=120', 'bad').length > 0);
    assert.ok(validateCacheControl('public, unknown-directive', 'bad').length > 0);
    assert.ok(validateCacheControl('public, max-age=0, stale-while-revalidate=60', 'bad').length > 0);
  });

  it('evaluates Cloudflare _headers splats and ! unset rules accurately', () => {
    const { rules, errors } = parseStaticHeaders(STATIC_HEADERS);
    assert.deepEqual(errors, []);

    const hashed = evaluateStaticHeaders(rules, '/assets/entry-CkdUmleh.js');
    assert.deepEqual(hashed.get('cache-control'), ['public, max-age=31536000, immutable']);

    const viz = evaluateStaticHeaders(rules, '/assets/js/viz/dazzle.js');
    assert.deepEqual(viz.get('cache-control'), [
      'public, max-age=86400, stale-while-revalidate=604800',
    ]);

    const feed = evaluateStaticHeaders(rules, '/feed.xml');
    assert.deepEqual(feed.get('cache-control'), [
      'public, max-age=1800, s-maxage=86400, stale-while-revalidate=86400',
    ]);

    const pdf = evaluateStaticHeaders(rules, '/blog/cybersecurity-and-ai/index.pdf');
    assert.deepEqual(pdf.get('cache-control'), [
      'public, max-age=86400, stale-while-revalidate=604800',
    ]);
  });

  it('distinguishes Vite-hashed assets from unhashed static files', () => {
    assert.equal(isHashedAssetPath('/assets/entry-CkdUmleh.js'), true);
    assert.equal(isHashedAssetPath('/assets/viz-core-Ciz1Getu.js.map'), true);
    assert.equal(isHashedAssetPath('/assets/js/viz/dazzle.js'), false);
    assert.equal(isHashedAssetPath('/assets/css/home.css.map'), false);
    assert.equal(isHashedAssetPath('/feed.xml'), false);
  });

  it('detects overlapping splat rules that forget ! Cache-Control or mark unhashed files immutable', () => {
    const brokenHeaders = `
/assets/*.js
  Cache-Control: public, max-age=31536000, immutable

/assets/js/viz/*
  Cache-Control: public, max-age=86400
`;
    const result = lintHttpCache({
      repoRoot,
      staticHeaders: brokenHeaders,
      distClientDir: '',
    });
    assert.ok(
      result.violations.some((v) => v.includes('/assets/js/viz/dazzle.js') && v.includes('! Cache-Control'))
    );
  });

  it('guards Worker edge caching against error, private, no-store, Set-Cookie, and Vary: * responses', () => {
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', {
          status: 200,
          headers: { 'cache-control': 'public, max-age=60, s-maxage=86400' },
        })
      ),
      true
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', {
          status: 200,
          headers: { 'cache-control': 'public, max-age=0, s-maxage=86400' },
        })
      ),
      true
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } })
      ),
      false
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', { status: 200, headers: { 'cache-control': 'no-store' } })
      ),
      false
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', { status: 200, headers: { 'cache-control': 'private, max-age=60' } })
      ),
      false
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', {
          status: 200,
          headers: { 'cache-control': 'public, max-age=60', 'set-cookie': 'a=1' },
        })
      ),
      false
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', {
          status: 200,
          headers: { 'cache-control': 'public, max-age=60', vary: '*' },
        })
      ),
      false
    );
    assert.equal(
      isResponseCacheableAtEdge(
        new Response('ok', { status: 200, headers: { 'cache-control': 'public, max-age=0' } })
      ),
      false
    );
  });

  it('passes cleanly on the repository HTTP cache configuration', () => {
    const result = lintHttpCache({ repoRoot, distClientDir: '' });
    assert.deepEqual(result.violations, []);
  });
});
