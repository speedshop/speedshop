import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseFrontMatter } from '../../scripts/front-matter.mjs';

const postsDir = path.resolve(import.meta.dirname, '../../_posts');

describe('Blog post frontmatter parsing must preserve multiline values', () => {
  it('parses multiline double-quoted scalars containing colons on continuation lines', () => {
    const raw = [
      '---',
      'title: "Page Weight Doesn\'t Matter"',
      'summary: "The total size of a webpage, measured in bytes, has little to do with',
      'its load time. Instead, increase network utilization: make your site preloader-friendly."',
      'wordcount: 4697',
      '---',
      'Post body here.',
    ].join('\n');

    const { meta, body } = parseFrontMatter(raw);
    assert.equal(meta.title, "Page Weight Doesn't Matter");
    assert.equal(
      meta.summary,
      'The total size of a webpage, measured in bytes, has little to do with its load time. Instead, increase network utilization: make your site preloader-friendly.'
    );
    assert.equal(meta.wordcount, '4697');
    assert.equal(body, 'Post body here.');
  });

  it('parses multiline single-quoted, indented plain, and YAML block scalars', () => {
    const raw = [
      '---',
      "single: 'hello",
      "it''s multiline: yes'",
      'plain: first line',
      '  second line: still plain',
      'folded: >',
      '  line one',
      '  line two',
      'literal: |',
      '  line a',
      '  line b',
      '---',
      'Body',
    ].join('\n');

    const { meta } = parseFrontMatter(raw);
    assert.equal(meta.single, "hello it's multiline: yes");
    assert.equal(meta.plain, 'first line second line: still plain');
    assert.equal(meta.folded, 'line one line two');
    assert.equal(meta.literal, 'line a\nline b');
  });

  it('parses every real post in _posts/ without dangling opening quotes in summaries', () => {
    const files = fs
      .readdirSync(postsDir)
      .filter((f) => f.endsWith('.md') || f.endsWith('.markdown'));
    assert.ok(files.length >= 25);

    for (const file of files) {
      const raw = fs.readFileSync(path.join(postsDir, file), 'utf8');
      const { meta } = parseFrontMatter(raw);
      assert.ok(meta.title, `${file} should have a title`);
      if (meta.summary) {
        assert.ok(
          !meta.summary.startsWith('"') || meta.summary.endsWith('"'),
          `${file} summary should not have an unmatched leading quote: ${meta.summary}`
        );
      }
    }

    const pageWeight = fs.readFileSync(
      path.join(postsDir, '2015-11-05-page-weight-doesnt-matter.md'),
      'utf8'
    );
    const { meta } = parseFrontMatter(pageWeight);
    assert.equal(
      meta.summary,
      'The total size of a webpage, measured in bytes, has little to do with its load time. Instead, increase network utilization: make your site preloader-friendly, minimize parser blocking, and start downloading resources ASAP with Resource Hints.'
    );
  });
});
