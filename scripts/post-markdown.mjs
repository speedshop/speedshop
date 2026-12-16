import path from 'node:path';
import { marked } from 'marked';
import { extractHeadingText } from './markdown-headings.mjs';

export function renderMp4Video(src, altText, imageInfo = {}) {
  const poster = `${src.slice(0, -4)}.poster.jpg`;
  const dims = imageInfo[poster];
  const dimAttrs = dims ? ` width="${dims.width}" height="${dims.height}"` : '';
  const safeAlt = altText.replaceAll('"', '&quot;');
  return `<video class="post-gif" loop muted playsinline preload="none" poster="${poster}"${dimAttrs} aria-label="${safeAlt}"><source src="${src}" type="video/mp4" /><img src="${poster}" alt="${safeAlt}"${dimAttrs} loading="lazy" decoding="async" /></video>`;
}

export function preprocessPostMarkdown(body, imageInfo = {}) {
  let processed = body.replaceAll(
    /\{%\s*marginnote_lazy\s+([\s\S]*?)\s*%\}([ \t]*)/g,
    (_, args, trailingSpace, offset, input) => {
      const [rawImg, caption, noMobile] = args.split('|').map((s) => s.trim());
      const src =
        rawImg.startsWith('http://') || rawImg.startsWith('https://') || rawImg.startsWith('/')
          ? rawImg
          : `/assets/posts/img/${rawImg}`;
      const cls = noMobile === 'true' ? 'marginnote no-mobile' : 'marginnote';
      const captionInlineHtml = caption ? String(marked.parseInline(caption)) : '';
      const captionHtml = captionInlineHtml ? `<figcaption>${captionInlineHtml}</figcaption>` : '';
      const fallbackAlt = path.basename(src).replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' ');
      const plainCaption = captionInlineHtml
        ? extractHeadingText(captionInlineHtml).replaceAll(/\s+/g, ' ').trim()
        : '';
      const altText = plainCaption || fallbackAlt;
      const mediaHtml = src.toLowerCase().endsWith('.mp4')
        ? renderMp4Video(src, altText, imageInfo)
        : `<img src="${src}" loading="lazy" alt="${altText.replaceAll('"', '&quot;')}" />`;
      const figureHtml = `<figure class="${cls}">${mediaHtml}${captionHtml}</figure>`;

      // In CommonMark, a <figure> at the start of a line begins a Type 6 HTML block
      // that swallows following lines (skipping Markdown links/emphasis/blockquotes)
      // until a blank line. Terminate line-start figures with a blank line while
      // keeping inline marginnotes inside paragraphs/list items untouched.
      const lineStart = input.lastIndexOf('\n', offset - 1) + 1;
      const isAtLineStart = /^[ \t]*$/.test(input.slice(lineStart, offset));
      return isAtLineStart ? `${figureHtml}\n\n` : `${figureHtml}${trailingSpace}`;
    }
  );

  processed = processed.replaceAll(/\{%\s*sidenote\s+([\s\S]*?)\s*%\}/g, (_, rawArgs) => {
    // Match Ruby's shellsplit behavior for quoted/unquoted sidenote arguments
    const tokens = [];
    const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(rawArgs)) !== null) {
      tokens.push(m[1] !== undefined ? m[1].replaceAll(/\\(.)/g, '$1') : (m[2] ?? m[3]));
    }
    if (tokens.length >= 2 && /^\d+$/.test(tokens[0])) {
      const [num, text] = tokens;
      return `<sup class="sidenote-number">${num}</sup><span class="sidenote-parens"> (${text})</span><span class="sidenote"><sup class="sidenote-number">${num}</sup> ${text}</span>`;
    }
    const text = tokens[0] || rawArgs.trim();
    return `<span class="sidenote-parens"> (${text})</span><span class="sidenote">${text}</span>`;
  });

  processed = processed.replaceAll(
    /\{\{\s*["']([^"']+)["']\s*\|\s*image_dimensions\s*\}\}/g,
    (_, imgPath) => {
      const dims = imageInfo[imgPath];
      return dims ? `width="${dims.width}" height="${dims.height}"` : '';
    }
  );

  return processed;
}
