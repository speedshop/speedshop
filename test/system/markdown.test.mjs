import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.BASE_URL || 'https://www.speedshop.co';
const BLOG = '/blog/the-complete-guide-to-rails-caching';

const ALIASES = {
  '/': ['/index.md', '/.md', '/index.html.md'],
  '/retainer.html': [
    '/retainer.md',
    '/retainer.html.md',
    '/retainer/index.md',
    '/retainer/index.html.md',
    '/retainer/.md',
  ],
  [`${BLOG}/`]: [
    `${BLOG}.md`,
    `${BLOG}/index.md`,
    `${BLOG}/.md`,
    `${BLOG}/index.html.md`,
    '/2015/07/15/the-complete-guide-to-rails-caching.md',
    '/2015/07/15/the-complete-guide-to-rails-caching.html.md',
  ],
  '/archives/tune.html': [
    '/tune.md',
    '/tune.html.md',
    '/tune/index.md',
    '/tune/index.html.md',
    '/tune/.md',
  ],
  '/archives/rails-performance-workshop.html': [
    '/rails-performance-workshop.md',
    '/rails-performance-workshop.html.md',
    '/rails-performance-workshop/index.md',
    '/rails-performance-workshop/index.html.md',
    '/rails-performance-workshop/.md',
  ],
  '/archives/vertical_debug.html': [
    '/vertical_debug.md',
    '/vertical_debug.html.md',
    '/vertical_debug/index.md',
    '/vertical_debug/index.html.md',
    '/vertical_debug/.md',
  ],
};

async function req(urlPath, headers = {}, method = 'GET') {
  const res = await fetch(new URL(urlPath, BASE_URL), {
    method,
    headers,
    redirect: 'manual',
  });
  const body = method === 'HEAD' ? '' : await res.text();
  return { status: res.status, headers: res.headers, body };
}

describe('Production must serve Markdown for Agents consistently without cache leaks', () => {
  it('serves identical Markdown from explicit .md aliases and Accept: text/markdown requests', async () => {
    for (const [canonical, aliases] of Object.entries(ALIASES)) {
      const expected = await req(canonical, { Accept: 'text/markdown' });
      assert.equal(expected.status, 200, canonical);
      assert.match(expected.headers.get('content-type') || '', /text\/markdown/i, canonical);

      for (const alias of aliases) {
        for (const accept of ['*/*', 'text/html']) {
          const actual = await req(alias, { Accept: accept });
          assert.equal(actual.status, 200, `${alias} (Accept: ${accept})`);
          assert.equal(actual.headers.get('location'), null, alias);
          assert.match(actual.headers.get('content-type') || '', /text\/markdown/i, alias);
          assert.equal(actual.body, expected.body, alias);
        }
      }
    }
  });

  it('never leaks HTML and Markdown responses across consecutive requests', async () => {
    for (const [canonical, aliases] of Object.entries(ALIASES)) {
      const html = await req(canonical, { Accept: 'text/html' });
      assert.equal(html.status, 200, canonical);
      assert.match(html.headers.get('content-type') || '', /text\/html/i, canonical);

      for (let i = 0; i < 3; i++) {
        const md = await req(canonical, { Accept: 'text/markdown' });
        assert.match(md.headers.get('content-type') || '', /text\/markdown/i);
        assert.match((md.headers.get('vary') || '').toLowerCase(), /accept/);
        assert.match(md.headers.get('content-signal') || '', /ai-train=yes/);

        const explicit = await req(`${aliases[0]}?utm_source=markdown-system-test`, {
          Accept: 'text/html',
        });
        assert.equal(explicit.status, 200);
        assert.match(explicit.headers.get('content-type') || '', /text\/markdown/i);

        const ordinary = await req(canonical);
        assert.match(ordinary.headers.get('content-type') || '', /text\/html/i);
        assert.equal(ordinary.body, html.body);
      }
    }
  });

  it('returns 404 for unknown .md aliases and advertises /llms.txt in discovery headers', async () => {
    assert.equal((await req('/missing-markdown-system-test.md')).status, 404);
    assert.equal((await req('/llms-full.txt')).status, 404);

    const index = await req('/llms.txt');
    assert.equal(index.status, 200);
    assert.match(index.body, /Accept: text\/markdown/);
    assert.match(index.body, new RegExp(`${BLOG}/`));

    const home = await req('/');
    assert.match(home.headers.get('link') || '', /llms\.txt/);
  });
});
