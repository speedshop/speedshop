import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { highlightCodeBlock, normalizeCodeLanguage } from '../../scripts/syntax-highlight.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('build-time syntax highlighting', () => {
  it('normalizes common language aliases', () => {
    assert.equal(normalizeCodeLanguage('ruby'), 'ruby');
    assert.equal(normalizeCodeLanguage('rb'), 'ruby');
    assert.equal(normalizeCodeLanguage('HTML'), 'xml');
    assert.equal(normalizeCodeLanguage('js'), 'javascript');
    assert.equal(normalizeCodeLanguage(''), '');
  });

  it('highlights tagged Ruby and HTML blocks with hljs token spans', () => {
    const rubyHtml = highlightCodeBlock('def fast(x)\n  x + 1\nend', 'ruby');
    assert.match(rubyHtml, /<div class="highlight"><pre><code class="hljs language-ruby">/);
    assert.match(rubyHtml, /<span class="hljs-keyword">def<\/span>/);

    const htmlOut = highlightCodeBlock('<link rel="preload" href="/a.js">', 'html');
    assert.match(htmlOut, /class="hljs language-html"/);
    assert.match(htmlOut, /hljs-tag/);
  });

  it('escapes untagged blocks without injecting hljs spans', () => {
    const plain = highlightCodeBlock('a < b && c > d', '');
    assert.equal(plain, '<pre><code>a &lt; b &amp;&amp; c &gt; d</code></pre>\n');
  });

  it('emits highlighted code blocks in generated posts and retains .hljs CSS in post route CSS', () => {
    const postsSrc = fs.readFileSync(path.join(repoRoot, 'src/generated/posts.ts'), 'utf8');
    assert.match(postsSrc, /class=\\"hljs language-ruby\\"/);
    assert.match(postsSrc, /hljs-keyword/);

    const postCssSrc = fs.readFileSync(path.join(repoRoot, 'src/generated/css/post.ts'), 'utf8');
    assert.match(postCssSrc, /\.hljs-keyword/);
    assert.match(postCssSrc, /--hljs-keyword/);
  });
});
