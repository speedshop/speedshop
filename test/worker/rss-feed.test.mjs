import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { escapeCdata, prepareFeedHtml, renderRssFeed } from '../../scripts/rss-feed.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('RSS feed generation (full HTML content)', () => {
  it('absolutizes root-relative URLs and removes duplicate margin sidenotes', () => {
    const raw =
      '<p>See <a href="/retainer.html">retainer</a><sup class="sidenote-number">1</sup><span class="sidenote-parens"> (extra)</span><span class="sidenote"><sup class="sidenote-number">1</sup> extra</span></p><video poster="/assets/posts/img/a.poster.jpg"><source src="/assets/posts/img/a.mp4" /></video><img src="//cdn.example.com/x.png" />';
    const out = prepareFeedHtml(raw, 'https://www.speedshop.co');
    assert.match(out, /href="https:\/\/www\.speedshop\.co\/retainer\.html"/);
    assert.match(out, /poster="https:\/\/www\.speedshop\.co\/assets\/posts\/img\/a\.poster\.jpg"/);
    assert.match(out, /src="https:\/\/www\.speedshop\.co\/assets\/posts\/img\/a\.mp4"/);
    assert.match(out, /src="\/\/cdn\.example\.com\/x\.png"/);
    assert.match(out, /\(extra\)/);
    assert.doesNotMatch(out, /class="sidenote"/);
  });

  it('escapes CDATA end sequences safely', () => {
    assert.equal(escapeCdata('a]]>b'), 'a]]]]><![CDATA[>b');
  });

  it('renders full content:encoded for all posts in public/feed.xml with no relative asset paths', () => {
    const xml = fs.readFileSync(path.join(repoRoot, 'public/feed.xml'), 'utf8');
    assert.match(xml, /xmlns:content="http:\/\/purl\.org\/rss\/1\.0\/modules\/content\/"/);
    const items = xml.match(/<item>/g) || [];
    const encoded = xml.match(/<content:encoded><!\[CDATA\[/g) || [];
    assert.ok(items.length >= 28, `expected >= 28 RSS items, got ${items.length}`);
    assert.equal(encoded.length, items.length);
    assert.doesNotMatch(xml, /\b(?:src|poster)="\/assets\//);
  });

  it('produces valid XML structure for sample posts', () => {
    const xml = renderRssFeed(
      [
        {
          title: 'A & B',
          summary: 'Summary <text>',
          html: '<p>Hello <a href="/blog/">blog</a> ]]> end</p>',
          date: '2026-12-04',
          url: '/blog/a-b/',
        },
      ],
      'https://www.speedshop.co'
    );
    assert.match(xml, /<title>A &amp; B<\/title>/);
    assert.match(xml, /<content:encoded><!\[CDATA\[<p>Hello <a href="https:\/\/www\.speedshop\.co\/blog\/">blog<\/a> \]\]\]\]><!\[CDATA\[> end<\/p>\]\]><\/content:encoded>/);
  });
});
