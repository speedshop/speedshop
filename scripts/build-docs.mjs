#!/usr/bin/env node
// Standalone Typst PDF generator (zero Pandoc / zero XeLaTeX).
// Compiles _posts/*.md directly to Typst via marked's lexer and _typst/template.typ.
// Outputs /blog/<slug>/index.pdf and /blog/<slug>.pdf into dist/client/
// so Cloudflare Workers Static Assets serves them directly.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

if (process.env.SKIP_DOCS === '1' || process.env.SKIP_PANDOC === '1') {
  console.log('SKIP_DOCS=1 set; skipping PDF generation.');
  process.exit(0);
}

const repoRoot = path.resolve(import.meta.dirname, '..');
const distClientDir = path.join(repoRoot, 'dist/client');
const cacheDir = path.join(repoRoot, '.typst-cache');
const templatePath = path.join(repoRoot, '_typst/template.typ');
const postsDir = path.join(repoRoot, '_posts');

const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.split('=')[1]) : Infinity;

// Resolve typst binary (PATH or mise install)
function resolveTypst() {
  try {
    execFileSync('typst', ['--version'], { stdio: 'ignore' });
    return 'typst';
  } catch {
    const miseBase = path.join(process.env.HOME || '', '.local/share/mise/installs/typst');
    if (fs.existsSync(miseBase)) {
      const versions = fs.readdirSync(miseBase).sort().reverse();
      for (const ver of versions) {
        const candidate = path.join(miseBase, ver, 'typst');
        if (fs.existsSync(candidate)) {return candidate;}
        const nested = path.join(miseBase, ver, 'bin', 'typst');
        if (fs.existsSync(nested)) {return nested;}
      }
    }
    throw new Error('typst not found on PATH or in mise installs (run `mise install typst`)');
  }
}

const typstBin = resolveTypst();
const typstVersion = execFileSync(typstBin, ['--version'], { encoding: 'utf8' }).trim();
const templateSource = fs.readFileSync(templatePath, 'utf8');

fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(path.join(distClientDir, 'blog'), { recursive: true });

// Read generated post metadata from src/generated/posts.ts
const postsTs = fs.readFileSync(path.join(repoRoot, 'src/generated/posts.ts'), 'utf8');
const match = postsTs.match(/export const POSTS: ReadonlyArray<BlogPost> = (\[[\s\S]*\]);\s*$/);
if (!match) {
  throw new Error('Could not parse POSTS from src/generated/posts.ts — run prepare:content first');
}
const generatedPosts = JSON.parse(match[1]);
const metaBySlug = new Map(generatedPosts.map((p) => [p.slug, p]));

// HTML entity decoder for text inside Markdown/HTML
function decodeEntities(str) {
  return str
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll(/&#39;|&apos;/g, "'")
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&mdash;', '—')
    .replaceAll('&ndash;', '–')
    .replaceAll('&hellip;', '…')
    .replaceAll('&rsquo;', '\u2019')
    .replaceAll('&lsquo;', '\u2018')
    .replaceAll('&rdquo;', '\u201D')
    .replaceAll('&ldquo;', '\u201C')
    .replaceAll(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replaceAll(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

// Escape plain text for Typst markup mode
function escapeTypst(text) {
  return decodeEntities(text).replaceAll(/([\\#$*_`<>@[\]~])/g, String.raw`\$1`);
}

// Escape string literal for Typst "..."
function typstStr(text) {
  return JSON.stringify(String(text ?? ''));
}

// Resolve a local image URL to a root-relative path if the file exists in repoRoot
function resolveLocalImage(rawSrc) {
  if (!rawSrc) {return null;}
  let src = rawSrc.trim();
  if (/^https?:\/\//i.test(src)) {
    if (/^https?:\/\/(?:localhost:\d+|(?:www\.)?speedshop\.co)\//i.test(src)) {
      src = src.replace(/^https?:\/\/(?:localhost:\d+|(?:www\.)?speedshop\.co)/i, '');
    } else {
      return null; // External URL — skip in PDF
    }
  }
  if (!src.startsWith('/')) {
    src = `/${src}`;
  }
  let cleanPath = src.split('?')[0].split('#')[0];
  let ext = path.extname(cleanPath).toLowerCase();
  if (ext === '.mp4') {
    cleanPath = `${cleanPath.slice(0, -4)}.poster.jpg`;
    ext = '.jpg';
  }
  const fullPath = path.join(repoRoot, cleanPath.slice(1));
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    return null;
  }
  if (!['.png', '.jpg', '.jpeg', '.gif', '.svg'].includes(ext)) {
    return null;
  }
  return cleanPath;
}

function renderFigure(rawSrc, captionTypst, altFallback) {
  const localPath = resolveLocalImage(rawSrc);
  if (!localPath) {
    const label = altFallback || rawSrc || 'image';
    return `\n#text(fill: rgb("#596069"), style: "italic")[\\[Image: ${escapeTypst(label)}\\]]\n`;
  }
  const cap = captionTypst ? `, caption: [${captionTypst}]` : '';
  return `\n#figure(block(breakable: false, image(${typstStr(localPath)}, width: 92%, height: 4.2in, fit: "contain"))${cap})\n`;
}

// Preprocess Jekyll Liquid tags in _posts/*.md into sentinel tokens
function preprocessLiquid(body) {
  const sentinels = [];
  const stash = (typstCode) => {
    const id = sentinels.length;
    sentinels.push(typstCode);
    return `TYPSTSENTINEL${id}END`;
  };

  let out = body.replaceAll(/\{%\s*marginnote_lazy\s+([\s\S]*?)\s*%\}/g, (_, rawArgs) => {
    const [rawImg, caption] = rawArgs.split('|').map((s) => s.trim());
    const src =
      rawImg.startsWith('http://') || rawImg.startsWith('https://') || rawImg.startsWith('/')
        ? rawImg
        : `/assets/posts/img/${rawImg}`;
    const captionTypst = caption ? renderInlineTokens(marked.Lexer.lexInline(caption), sentinels) : '';
    return `\n\n${stash(renderFigure(src, captionTypst, caption || rawImg))}\n\n`;
  });

  out = out.replaceAll(/\{%\s*sidenote\s+([\s\S]*?)\s*%\}/g, (_, rawArgs) => {
    const tokens = [];
    const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(rawArgs)) !== null) {
      tokens.push(m[1] !== undefined ? m[1].replaceAll(/\\(.)/g, '$1') : (m[2] ?? m[3]));
    }
    const text = tokens.length >= 2 && /^\d+$/.test(tokens[0]) ? tokens[1] : (tokens[0] || rawArgs.trim());
    const inner = renderInlineTokens(marked.Lexer.lexInline(text), sentinels);
    return stash(`#footnote[${inner}]`);
  });

  out = out.replaceAll(/\{\{\s*["']([^"']+)["']\s*\|\s*image_dimensions\s*\}\}/g, '');
  return { text: out, sentinels };
}

function restoreSentinels(str, sentinels) {
  return str.replaceAll(/TYPSTSENTINEL(\d+)END/g, (_, idx) => sentinels[Number(idx)] ?? '');
}

// Convert simple inline/block HTML snippets found in posts to Typst
function htmlSnippetToTypst(html, sentinels) {
  const cleaned = html
    .replaceAll(/<script[\s\S]*?<\/script>/gi, '')
    .replaceAll(/<style[\s\S]*?<\/style>/gi, '')
    .replaceAll(/<!--[\s\S]*?-->/g, '')
    .trim();
  if (!cleaned) {return '';}

  // Image tag
  const imgMatch = cleaned.match(/<img\b[^>]*>/i);
  if (imgMatch && /^<(?:p|figure|a|div)?[^>]*>\s*<img\b/i.test(cleaned)) {
    const srcMatch = imgMatch[0].match(/\bsrc=["']([^"']+)["']/i);
    const altMatch = imgMatch[0].match(/\balt=["']([^"']*)["']/i);
    if (srcMatch) {
      return renderFigure(srcMatch[1], altMatch?.[1] ? escapeTypst(altMatch[1]) : '', altMatch?.[1]);
    }
  }

  const isBlockquote = /^<blockquote\b/i.test(cleaned);
  const localSentinels = [];
  const stashLocal = (code) => {
    const id = localSentinels.length;
    localSentinels.push(code);
    return `HTMLSENTINEL${id}END`;
  };

  // Replace known HTML elements with stashed Typst expressions, then escape all remaining plain text
  let s = cleaned;
  s = s.replaceAll(/<br\s*\/?>/gi, () => stashLocal('#linebreak()'));
  s = s.replaceAll(/<\/p>\s*<p\b[^>]*>/gi, () => stashLocal('\n\n'));
  s = s.replaceAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const plain = label.replaceAll(/<[^>]+>/g, '').trim() || href;
    const absHref = href.startsWith('/') ? `https://www.speedshop.co${href}` : href;
    return stashLocal(`#link(${typstStr(absHref)})[${escapeTypst(plain)}]`);
  });
  s = s.replaceAll(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => {
    return stashLocal(`#strong[${escapeTypst(inner.replaceAll(/<[^>]+>/g, ''))}]`);
  });
  s = s.replaceAll(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, inner) => {
    return stashLocal(`#emph[${escapeTypst(inner.replaceAll(/<[^>]+>/g, ''))}]`);
  });
  s = s.replaceAll(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => {
    return stashLocal(`#raw(${typstStr(decodeEntities(inner.replaceAll(/<[^>]+>/g, '')))})`);
  });
  s = s.replaceAll(/<[^>]+>/g, '');
  const trimmed = s.trim();
  if (!trimmed) {return '';}

  let rendered = escapeTypst(trimmed);
  rendered = rendered.replaceAll(/HTMLSENTINEL(\d+)END/g, (_, idx) => localSentinels[Number(idx)] ?? '');
  rendered = restoreSentinels(rendered, sentinels);
  return isBlockquote ? `#quote(block: true)[\n${rendered}\n]` : rendered;
}

function renderInlineTokens(tokens, sentinels) {
  if (!tokens || tokens.length === 0) {return '';}
  let out = '';
  for (const tok of tokens) {
    switch (tok.type) {
      case 'text':
        if (tok.tokens && tok.tokens.length > 0) {
          out += renderInlineTokens(tok.tokens, sentinels);
        } else {
          out += restoreSentinels(escapeTypst(tok.text), sentinels);
        }
        break;
      case 'escape':
        out += escapeTypst(tok.text);
        break;
      case 'strong':
        out += `#strong[${renderInlineTokens(tok.tokens, sentinels)}]`;
        break;
      case 'em':
        out += `#emph[${renderInlineTokens(tok.tokens, sentinels)}]`;
        break;
      case 'del':
        out += `#strike[${renderInlineTokens(tok.tokens, sentinels)}]`;
        break;
      case 'codespan':
        out += `#raw(${typstStr(decodeEntities(tok.text))})`;
        break;
      case 'br':
        out += '#linebreak()\n';
        break;
      case 'link': {
        const href = tok.href || '';
        const label = renderInlineTokens(tok.tokens, sentinels) || escapeTypst(href);
        if (href.startsWith('#')) {
          out += label;
        } else {
          const absHref = href.startsWith('/') ? `https://www.speedshop.co${href}` : href;
          out += `#link(${typstStr(absHref)})[${label}]`;
        }
        break;
      }
      case 'image':
        out += renderFigure(tok.href, tok.text ? escapeTypst(tok.text) : '', tok.text || tok.title);
        break;
      case 'html':
        out += htmlSnippetToTypst(tok.text, sentinels);
        break;
      default:
        if (tok.raw) {out += restoreSentinels(escapeTypst(tok.raw), sentinels);}
        break;
    }
  }
  return out;
}

function renderBlockTokens(tokens, sentinels) {
  let out = '';
  for (const tok of tokens) {
    switch (tok.type) {
      case 'space':
        break;
      case 'heading': {
        const level = Math.min(Math.max(tok.depth, 1), 4);
        const text = renderInlineTokens(tok.tokens, sentinels);
        out += `\n${'='.repeat(level)} ${text}\n\n`;
        break;
      }
      case 'paragraph': {
        const inner = renderInlineTokens(tok.tokens, sentinels).trim();
        if (inner) {out += `${inner}\n\n`;}
        break;
      }
      case 'text': {
        const inner = tok.tokens
          ? renderInlineTokens(tok.tokens, sentinels).trim()
          : restoreSentinels(escapeTypst(tok.text), sentinels).trim();
        if (inner) {out += `${inner}\n\n`;}
        break;
      }
      case 'code': {
        const lang = (tok.lang || '').split(/\s+/)[0].trim();
        const langArg = lang ? `, lang: ${typstStr(lang)}` : '';
        out += `#raw(block: true${langArg}, ${typstStr(tok.text)})\n\n`;
        break;
      }
      case 'blockquote': {
        const inner = renderBlockTokens(tok.tokens, sentinels).trim();
        if (inner) {out += `#quote(block: true)[\n${inner}\n]\n\n`;}
        break;
      }
      case 'list': {
        const marker = tok.ordered ? '+' : '-';
        for (const item of tok.items) {
          const inner = renderBlockTokens(item.tokens, sentinels).trim();
          const indented = inner.replaceAll('\n', '\n  ');
          out += `${marker} ${indented}\n`;
        }
        out += '\n';
        break;
      }
      case 'table': {
        const cols = tok.header.length;
        const alignMap = { left: 'left', center: 'center', right: 'right' };
        const aligns = (tok.align || []).map((a) => alignMap[a] || 'left');
        const headerCells = tok.header
          .map((cell) => `[#strong[${renderInlineTokens(cell.tokens, sentinels)}]]`)
          .join(', ');
        const bodyCells = tok.rows
          .flatMap((row) => row.map((cell) => `[${renderInlineTokens(cell.tokens, sentinels)}]`))
          .join(',\n  ');
        out += `#table(\n  columns: ${cols},\n  align: (${aligns.join(', ')}),\n  table.header(${headerCells}),\n  ${bodyCells}\n)\n\n`;
        break;
      }
      case 'hr':
        out += '#line(length: 100%, stroke: 0.5pt + rgb("#d8dce2"))\n\n';
        break;
      case 'html': {
        const snippet = htmlSnippetToTypst(tok.text, sentinels);
        if (snippet) {out += `${snippet}\n\n`;}
        break;
      }
      default:
        break;
    }
  }
  return out;
}

function parseFrontMatterBody(raw) {
  const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/);
  return m ? m[1] : raw;
}

const postFiles = fs
  .readdirSync(postsDir)
  .filter((f) => f.endsWith('.md') || f.endsWith('.markdown'))
  .sort((a, b) => b.localeCompare(a))
  .slice(0, limit);

let generated = 0;
let cached = 0;
const errors = [];

for (const file of postFiles) {
  const m = file.match(/^(\d{4}-\d{1,2}-\d{1,2})-(.+)\.(?:md|markdown)$/);
  if (!m) {continue;}
  const [, fileDate, slug] = m;
  const meta = metaBySlug.get(slug);
  if (!meta) {continue;}

  const rawMd = fs.readFileSync(path.join(postsDir, file), 'utf8');
  const bodyMd = parseFrontMatterBody(rawMd);
  const { text: preprocessed, sentinels } = preprocessLiquid(bodyMd);
  const tokens = marked.lexer(preprocessed);
  const bodyTypst = renderBlockTokens(tokens, sentinels);

  const typstDoc = `#import "/_typst/template.typ": speedshop-post

#show: speedshop-post.with(
  title: ${typstStr(meta.title)},
  date: ${typstStr(meta.date || fileDate)},
  readtime: ${typstStr(meta.readtime || '')},
  summary: ${typstStr(meta.summary || '')},
  url: ${typstStr(`https://www.speedshop.co${meta.url}`)},
)

${bodyTypst}
`;

  const hash = createHash('sha256')
    .update(typstVersion)
    .update('\0')
    .update(templateSource)
    .update('\0')
    .update(typstDoc)
    .digest('hex')
    .slice(0, 16);

  const tmpTyp = path.join(cacheDir, `${slug}-${hash}.typ`);
  const cachePdf = path.join(cacheDir, `${slug}-${hash}.pdf`);

  const postDir = path.join(distClientDir, 'blog', slug);
  fs.mkdirSync(postDir, { recursive: true });
  const outPrimary = path.join(postDir, 'index.pdf');
  const outAlias = path.join(distClientDir, 'blog', `${slug}.pdf`);

  if (fs.existsSync(cachePdf)) {
    fs.copyFileSync(cachePdf, outPrimary);
    fs.copyFileSync(cachePdf, outAlias);
    cached += 1;
    continue;
  }

  fs.writeFileSync(tmpTyp, typstDoc);
  try {
    execFileSync(typstBin, ['compile', '--root', repoRoot, tmpTyp, cachePdf], { stdio: 'pipe' });
    fs.copyFileSync(cachePdf, outPrimary);
    fs.copyFileSync(cachePdf, outAlias);
    generated += 1;
  } catch (error) {
    errors.push(`PDF ${slug}: ${error.stderr?.toString() || error.message}`);
  }
}

console.log(
  `build-docs complete (${typstVersion}): ${postFiles.length} posts (pdf) -> generated=${generated}, cached=${cached}, errors=${errors.length}`
);
if (errors.length > 0) {
  for (const e of errors) {console.error('  ERROR:', e);}
  process.exit(1);
}
