import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createHeadingSlugger,
  decodeHtmlEntities,
  extractHeadingText,
  slugify,
} from '../../scripts/markdown-headings.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('markdown-headings', () => {
  it('decodes named, decimal, and hex HTML entities in a single pass', () => {
    assert.equal(decodeHtmlEntities('Build, Don&#39;t Buy'), "Build, Don't Buy");
    assert.equal(
      decodeHtmlEntities('&quot;Polyglots&quot; &amp; &lt;tags&gt;'),
      '"Polyglots" & <tags>'
    );
    assert.equal(decodeHtmlEntities('It&#x27;s &amp;quot;literal&amp;quot;'), "It's &quot;literal&quot;");
  });

  it('extracts plain heading text from inline HTML without leaving entities', () => {
    assert.equal(
      extractHeadingText('<code>load_admin_banner</code> doesn&#39;t need caching'),
      "load_admin_banner doesn't need caching"
    );
    assert.equal(slugify(extractHeadingText('Build, Don&#39;t Buy')), 'build-dont-buy');
  });

  it('deduplicates repeated heading slugs within a post', () => {
    const nextSlug = createHeadingSlugger();
    assert.equal(nextSlug('Polling'), 'polling');
    assert.equal(nextSlug('Polling'), 'polling-2');
    assert.equal(nextSlug('Polling 2'), 'polling-2-2');
    assert.equal(nextSlug('Polling'), 'polling-3');
  });

  it('generates entity-free TOC text and unique heading IDs across all posts', () => {
    const postsSrc = fs.readFileSync(path.join(repoRoot, 'src/generated/posts.ts'), 'utf8');
    const match = postsSrc.match(/export const POSTS: ReadonlyArray<BlogPost> = (\[[\s\S]*\]);/);
    assert.ok(match, 'POSTS array should exist in src/generated/posts.ts');
    const posts = JSON.parse(match[1]);

    for (const post of posts) {
      const seenIds = new Set();
      for (const h of post.headings) {
        assert.doesNotMatch(
          h.text,
          /&(?:#x[0-9a-f]+|#\d+|quot|amp|lt|gt|apos);/i,
          `${post.slug}: TOC heading "${h.text}" contains raw HTML entity`
        );
        assert.ok(
          !seenIds.has(h.id),
          `${post.slug}: duplicate heading id "${h.id}"`
        );
        seenIds.add(h.id);
      }
    }
  });
});
