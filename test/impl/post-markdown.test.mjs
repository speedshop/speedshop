import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { marked } from 'marked';
import { parseFrontMatter } from '../../scripts/front-matter.mjs';
import { preprocessPostMarkdown } from '../../scripts/post-markdown.mjs';

const postsDir = path.resolve(import.meta.dirname, '../../_posts');

describe('Post markdown preprocessing must not let marginnotes swallow following Markdown', () => {
  it('parses links and emphasis in a paragraph immediately following a line-start marginnote', async () => {
    const md = [
      '{% marginnote_lazy topfuel.jpg|TechEmpower\'s servers|true %}',
      'Let\'s take a look at the [TechEmpower web framework benchmarks](https://www.techempower.com/benchmarks/). It has *each* core busy.',
    ].join('\n');

    const html = await marked.parse(preprocessPostMarkdown(md));
    assert.match(html, /^<figure class="marginnote no-mobile">[\s\S]*<\/figure>\n+<p>/);
    assert.match(
      html,
      /<a href="https:\/\/www\.techempower\.com\/benchmarks\/">TechEmpower web framework benchmarks<\/a>/
    );
    assert.match(html, /<em>each<\/em>/);
    assert.doesNotMatch(html, /\[TechEmpower web framework benchmarks\]\(/);
  });

  it('parses links when text follows a line-start marginnote on the same line', async () => {
    const md =
      '{% marginnote_lazy /assets/posts/img/flash.jpg|Flash|true %} Remember when [Steve Jobs said](https://example.com/flash) no?';

    const html = await marked.parse(preprocessPostMarkdown(md));
    assert.match(html, /<figure class="marginnote no-mobile">[\s\S]*<\/figure>\n+<p>Remember when /);
    assert.match(html, /<a href="https:\/\/example\.com\/flash">Steve Jobs said<\/a>/);
  });

  it('parses blockquotes immediately following a line-start marginnote', async () => {
    const md = [
      '{% marginnote_lazy nielsen.jpg|Nielsen|true %}',
      '> 0.1 second: Limit for users feeling that they are directly manipulating objects.',
    ].join('\n');

    const html = await marked.parse(preprocessPostMarkdown(md));
    assert.match(html, /<blockquote>\s*<p>0\.1 second: Limit for users/);
  });

  it('keeps inline marginnotes inside list items without splitting the list', async () => {
    const md = [
      '* **Item one** {% marginnote_lazy /assets/posts/img/a.jpg %} Still inside [item one](https://example.com/1).',
      '* **Item two** Next item.',
    ].join('\n');

    const html = await marked.parse(preprocessPostMarkdown(md));
    assert.match(
      html,
      /<li><strong>Item one<\/strong> <figure class="marginnote">[\s\S]*<\/figure> Still inside <a href="https:\/\/example\.com\/1">item one<\/a>\.<\/li>/
    );
    assert.match(html, /<li><strong>Item two<\/strong> Next item\.<\/li>/);
  });

  it('strips markdown link syntax from alt and aria-label while preserving links in figcaption', async () => {
    const md =
      '{% marginnote_lazy sortafast.mp4|[for those unfamiliar with the meme](https://www.youtube.com/watch?v=hU7EHKFNMQg)|false %}';

    const html = await marked.parse(preprocessPostMarkdown(md));
    assert.match(
      html,
      /<figcaption><a href="https:\/\/www\.youtube\.com\/watch\?v=hU7EHKFNMQg">for those unfamiliar with the meme<\/a><\/figcaption>/
    );
    assert.match(html, /aria-label="for those unfamiliar with the meme"/);
    assert.match(html, /alt="for those unfamiliar with the meme"/);
    assert.doesNotMatch(html, /\[for those unfamiliar with the meme\]\(/);
  });

  it('renders all Markdown links in is-ruby-too-slow-for-web-scale without raw link syntax', async () => {
    const raw = fs.readFileSync(
      path.join(postsDir, '2017-07-05-is-ruby-too-slow-for-web-scale.md'),
      'utf8'
    );
    const { body } = parseFrontMatter(raw);
    const html = await marked.parse(preprocessPostMarkdown(body));

    assert.match(html, /<a href="https:\/\/www\.techempower\.com\/benchmarks\/">TechEmpower<\/a>/);
    assert.match(
      html,
      /<a href="https:\/\/twitter\.com\/jeremyevans0\/status\/864212426618675200">other Ruby frameworks can bury Rails<\/a>/
    );
    assert.match(
      html,
      /<a href="https:\/\/www\.techempower\.com\/benchmarks\/">TechEmpower web framework benchmarks<\/a>/
    );
    assert.match(html, /<blockquote>\s*<p>0\.1 second:/);
    assert.doesNotMatch(html, /\[[^\]]+\]\(https?:\/\/[^)]+\)/);
  });
});
