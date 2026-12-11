#!/usr/bin/env node
// Prepares real Speedshop CSS, data, SVGs, image dimensions, static assets,
// feeds (feed.xml, sitemap.xml, llms.txt), business card assets, and all blog posts.

import { Schema } from 'effect';
import esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { purgeCssBundle } from './purge-css.mjs';
import { createHeadingSlugger, extractHeadingText } from './markdown-headings.mjs';
import { highlightCodeBlock } from './syntax-highlight.mjs';
import { buildDataFromSnapshot } from './snapshot-schema.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');
const genDir = path.join(repoRoot, 'src/generated');
const publicDir = path.join(repoRoot, 'public');
const publicAssetsDir = path.join(publicDir, 'assets');
const SITE_URL = 'https://www.speedshop.co';

fs.mkdirSync(genDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

function copyDir(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) {return;}
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(src, dst);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

// Lightweight PNG/JPEG/GIF/SVG dimension reader (zero external dependencies)
function readImageDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  // PNG: signature 89 50 4E 47, IHDR width at 16, height at 20
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), type: 'image/png' };
  }
  // GIF: signature GIF87a or GIF89a, width at 6 (LE), height at 8 (LE)
  if (buf.length >= 10 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8), type: 'image/gif' };
  }
  // JPEG: scan SOF0..SOF3 markers
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {break;}
      const marker = buf[offset + 1];
      const len = buf.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
          type: 'image/jpeg',
        };
      }
      offset += 2 + len;
    }
  }
  // SVG: read width/height or viewBox attributes
  if (filePath.endsWith('.svg')) {
    const text = buf.toString('utf8', 0, Math.min(buf.length, 4096));
    const svgTag = text.match(/<svg\b[^>]*>/i)?.[0] || '';
    const wMatch = svgTag.match(/\bwidth=["']([\d.]+)(?:px)?["']/i);
    const hMatch = svgTag.match(/\bheight=["']([\d.]+)(?:px)?["']/i);
    if (wMatch && hMatch) {
      return { width: Math.round(Number(wMatch[1])), height: Math.round(Number(hMatch[1])), type: 'image/svg+xml' };
    }
    const vbMatch = svgTag.match(/\bviewBox=["'][\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)["']/i);
    if (vbMatch) {
      return { width: Math.round(Number(vbMatch[1])), height: Math.round(Number(vbMatch[2])), type: 'image/svg+xml' };
    }
  }
  return null;
}

// 1. Read site data from WEBSITE_SNAPSHOT_PATH / GENERATED_DATA_FIXTURES_PATH (or local _data/ fallback)
function renderHolidaysIcs(holidays) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Speedshop//Japanese Holidays//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Speedshop SLA Holidays',
  ];
  for (const h of holidays || []) {
    const start = String(h.date).replaceAll('-', '');
    const nextDate = new Date(`${h.date}T00:00:00Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const end = nextDate.toISOString().slice(0, 10).replaceAll('-', '');
    const summary = String(h.name || 'Holiday').replaceAll(/[\\\n,;]/g, (c) => (c === '\n' ? String.raw`\n` : `\\${c}`));
    lines.push(
      'BEGIN:VEVENT',
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${summary}`,
      'DESCRIPTION:Speedshop SLA does not apply on this day',
      'TRANSP:TRANSPARENT',
      `UID:${start}-speedshop-holiday@speedshop.co`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

const PostFrontMatterSchema = Schema.Struct({
  title: Schema.String.pipe(Schema.minLength(1)),
  date: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  readtime: Schema.optional(Schema.String),
  wordcount: Schema.optional(Schema.String),
  image: Schema.optional(Schema.String),
});

const decodeFrontMatter = Schema.decodeUnknownSync(PostFrontMatterSchema);

const explicitSnapshot =
  process.env.WEBSITE_SNAPSHOT_PATH ||
  (process.env.GENERATED_DATA_FIXTURES_PATH
    ? path.join(repoRoot, process.env.GENERATED_DATA_FIXTURES_PATH, 'snapshot.json')
    : null);
const checkFreshness =
  Boolean(process.env.WEBSITE_SNAPSHOT_PATH) && process.env.SPEEDSHOP_ALLOW_STALE_SNAPSHOT !== '1';
const fallbackFixture = path.join(repoRoot, 'test/fixtures/generated_data/snapshot.json');
const localDataAvail = path.join(repoRoot, '_data/availability.json');

let availability;
let trackRecord;
let slaStatus;
let fourLineArchive;
let snapshotHolidays = null;

if (explicitSnapshot && fs.existsSync(explicitSnapshot)) {
  const built = buildDataFromSnapshot(JSON.parse(fs.readFileSync(explicitSnapshot, 'utf8')), {
    checkFreshness,
  });
  ({ availability, trackRecord, slaStatus, fourLineArchive, holidays: snapshotHolidays } = built);
} else if (fs.existsSync(localDataAvail)) {
  availability = JSON.parse(fs.readFileSync(path.join(repoRoot, '_data/availability.json'), 'utf8'));
  trackRecord = JSON.parse(fs.readFileSync(path.join(repoRoot, '_data/track_record.json'), 'utf8'));
  slaStatus = JSON.parse(fs.readFileSync(path.join(repoRoot, '_data/sla_status.json'), 'utf8'));
  const rawFourLineArchive = JSON.parse(
    fs.readFileSync(path.join(repoRoot, '_data/four_line_archive.json'), 'utf8')
  );
  fourLineArchive = {
    generated_at: rawFourLineArchive.generated_at,
    issue_count: rawFourLineArchive.issue_count,
    line_count: rawFourLineArchive.line_count,
    lines: (rawFourLineArchive.lines || []).map(({ id, issue_date, line_html, line_text }) => ({
      id,
      issue_date,
      line_html,
      line_text,
    })),
  };
} else if (fs.existsSync(fallbackFixture)) {
  const built = buildDataFromSnapshot(JSON.parse(fs.readFileSync(fallbackFixture, 'utf8')));
  ({ availability, trackRecord, slaStatus, fourLineArchive, holidays: snapshotHolidays } = built);
} else {
  throw new Error('No website snapshot or _data/ directory found.');
}

const wordmarkSvg = fs
  .readFileSync(path.join(repoRoot, 'assets/icons/speedshop_wordmark.svg'), 'utf8')
  .trim();
const wordmarkBlogSvg = fs
  .readFileSync(path.join(repoRoot, 'assets/icons/speedshop_wordmark_blog.svg'), 'utf8')
  .trim();

const imageInfo = {};
for (const [dirRel, urlPrefix] of [
  ['assets/img', '/assets/img/'],
  ['assets/posts/img', '/assets/posts/img/'],
]) {
  const fullDir = path.join(repoRoot, dirRel);
  if (fs.existsSync(fullDir)) {
    for (const file of fs.readdirSync(fullDir)) {
      const full = path.join(fullDir, file);
      if (!fs.statSync(full).isFile()) {continue;}
      const dims = readImageDimensions(full);
      if (dims) {
        imageInfo[`${urlPrefix}${file}`] = dims;
      }
    }
  }
}

fs.writeFileSync(
  path.join(genDir, 'site-data.ts'),
  `// Auto-generated by scripts/prepare.mjs
export interface AvailabilityMonth {
  readonly label: string;
  readonly status: 'available' | 'limited' | 'full';
}

export interface TrackRecordWork {
  readonly name: string;
  readonly description: string;
  readonly count: number;
  readonly percent: number;
  readonly types: ReadonlyArray<{
    readonly label: string;
    readonly description: string;
    readonly phrase: string;
  }>;
}

export interface TrackRecord {
  readonly clients: ReadonlyArray<string>;
  readonly retainer_clients: number;
  readonly work_total: number;
  readonly work_last_12_months: ReadonlyArray<TrackRecordWork>;
}

export interface SlaStatus {
  readonly start_date: string;
  readonly end_date: string;
  readonly sla_policy: string;
  readonly generated_at: string;
  readonly performance: {
    readonly last_30_days: number;
    readonly last_90_days: number;
    readonly last_6_months?: number;
  };
  readonly days: Readonly<Record<string, string>>;
  readonly holidays?: ReadonlyArray<{ readonly date: string; readonly name: string }>;
  readonly reply_histogram?: unknown;
}

export interface FourLineEntry {
  readonly id: string;
  readonly issue_date: string;
  readonly line_html: string;
  readonly line_text: string;
}

export interface FourLineArchive {
  readonly generated_at: string;
  readonly issue_count: number;
  readonly line_count: number;
  readonly lines: ReadonlyArray<FourLineEntry>;
}

export interface ImageDimensions {
  readonly width: number;
  readonly height: number;
  readonly type: string;
}

export const AVAILABILITY: { readonly months: ReadonlyArray<AvailabilityMonth> } = ${JSON.stringify(availability, null, 2)};
export const TRACK_RECORD: TrackRecord = ${JSON.stringify(trackRecord, null, 2)};
export const SLA_STATUS: SlaStatus = ${JSON.stringify(slaStatus)};
export const FOUR_LINE_ARCHIVE: FourLineArchive = ${JSON.stringify(fourLineArchive)};
export const IMAGE_INFO: Readonly<Record<string, ImageDimensions>> = ${JSON.stringify(imageInfo, null, 2)};
export const WORDMARK_SVG = ${JSON.stringify(wordmarkSvg)};
`
);

fs.writeFileSync(
  path.join(genDir, 'wordmark-blog.ts'),
  `// Auto-generated by scripts/prepare.mjs\nexport const WORDMARK_BLOG_SVG = ${JSON.stringify(wordmarkBlogSvg)};\n`
);

// 3. Parse all real blog posts in _posts/
function parseFrontMatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {return { meta: {}, body: raw };}
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) {continue;}
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    meta[key] = val;
  }
  return { meta, body: match[2] };
}

function truncateWords(text, count) {
  const plain = text.replaceAll(/<[^>]+>/g, '').replaceAll(/\s+/g, ' ').trim();
  const words = plain.split(' ');
  return words.length > count ? `${words.slice(0, count).join(' ')}...` : plain;
}

function escapeXml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&apos;');
}

const postsDir = path.join(repoRoot, '_posts');
const draftsDir = path.join(repoRoot, '_drafts');
const includeDrafts = process.env.SPEEDSHOP_DEV === '1';

const postEntries = fs
  .readdirSync(postsDir)
  .filter((f) => f.endsWith('.md') || f.endsWith('.markdown'))
  .map((f) => ({ dir: postsDir, file: f, isDraft: false }));

if (includeDrafts && fs.existsSync(draftsDir)) {
  for (const f of fs.readdirSync(draftsDir)) {
    if (f.endsWith('.md') || f.endsWith('.markdown')) {
      postEntries.push({ dir: draftsDir, file: f, isDraft: true });
    }
  }
}

postEntries.sort((a, b) => b.file.localeCompare(a.file));

const posts = [];

for (const { dir, file, isDraft } of postEntries) {
  const match = file.match(/^(\d{4}-\d{1,2}-\d{1,2})-(.+)\.(?:md|markdown)$/);
  if (!match) {continue;}
  const [, fileDate, slug] = match;
  const rawPost = fs.readFileSync(path.join(dir, file), 'utf8');
  const { meta: rawMeta, body } = parseFrontMatter(rawPost);
  const meta = decodeFrontMatter(rawMeta);
  if (meta.image && meta.image.startsWith('/assets/')) {
    const imgFile = path.join(repoRoot, meta.image.slice(1));
    if (!fs.existsSync(imgFile)) {
      throw new Error(`Post ${file} references missing image: ${meta.image}`);
    }
  }

  const renderMp4Video = (src, altText) => {
    const poster = `${src.slice(0, -4)}.poster.jpg`;
    const dims = imageInfo[poster];
    const dimAttrs = dims ? ` width="${dims.width}" height="${dims.height}"` : '';
    const safeAlt = altText.replaceAll('"', '&quot;');
    return `<video class="post-gif" autoplay loop muted playsinline preload="metadata" poster="${poster}"${dimAttrs} aria-label="${safeAlt}"><source src="${src}" type="video/mp4" /><img src="${poster}" alt="${safeAlt}"${dimAttrs} loading="lazy" decoding="async" /></video>`;
  };

  let processed = body.replaceAll(
    /\{%\s*marginnote_lazy\s+([\s\S]*?)\s*%\}/g,
    (_, args) => {
      const [rawImg, caption, noMobile] = args.split('|').map((s) => s.trim());
      const src =
        rawImg.startsWith('http://') || rawImg.startsWith('https://') || rawImg.startsWith('/')
          ? rawImg
          : `/assets/posts/img/${rawImg}`;
      const cls = noMobile === 'true' ? 'marginnote no-mobile' : 'marginnote';
      const captionHtml = caption ? `<figcaption>${marked.parseInline(caption)}</figcaption>` : '';
      const fallbackAlt = path.basename(src).replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' ');
      const altText = caption || fallbackAlt;
      const mediaHtml = src.toLowerCase().endsWith('.mp4')
        ? renderMp4Video(src, altText)
        : `<img src="${src}" loading="lazy" alt="${altText.replaceAll('"', '&quot;')}" />`;
      return `<figure class="${cls}">${mediaHtml}${captionHtml}</figure>`;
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

  const headings = [];
  const nextSlug = createHeadingSlugger();
  const renderer = new marked.Renderer();
  renderer.heading = ({ tokens, depth }) => {
    const html = marked.Parser.parseInline(tokens);
    const plain = extractHeadingText(html);
    const id = nextSlug(plain);
    if (depth === 2 || depth === 3) {
      headings.push({ id, text: plain, depth });
    }
    return `<h${depth} id="${id}">${html}</h${depth}>\n`;
  };
  renderer.code = ({ text, lang }) => highlightCodeBlock(text, lang);

  const rawPostHtml = await marked.parse(processed, { renderer });
  // Convert any <img src="...mp4"> to <video> and ensure every <img> declares loading, decoding, and width/height
  const postHtml = rawPostHtml.replaceAll(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch = tag.match(/\bsrc="([^"]+)"/i);
    const src = srcMatch?.[1];
    if (src && src.toLowerCase().endsWith('.mp4')) {
      const altMatch = tag.match(/\balt="([^"]*)"/i);
      const fallbackAlt = path.basename(src).replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' ');
      return renderMp4Video(src, altMatch?.[1] || fallbackAlt);
    }
    let updated = tag;
    if (src && !/\bwidth=/i.test(updated) && !/\bheight=/i.test(updated)) {
      const dims = imageInfo[src];
      if (dims) {
        updated = updated.replace(/\/?>$/, (end) => ` width="${dims.width}" height="${dims.height}"${end}`);
      }
    }
    if (!/\bloading=/i.test(updated)) {
      updated = updated.replace(/\/?>$/, (end) => ` loading="lazy"${end}`);
    }
    if (!/\bdecoding=/i.test(updated)) {
      updated = updated.replace(/\/?>$/, (end) => ` decoding="async"${end}`);
    }
    return updated;
  });
  const dateStr = (meta.date || fileDate).split(' ')[0];

  posts.push({
    slug,
    url: `/blog/${slug}/`,
    title: meta.title || slug,
    date: dateStr,
    summary: meta.summary || '',
    shortSummary: truncateWords(meta.summary || '', 50),
    readtime: meta.readtime || '',
    wordcount: meta.wordcount ? Number(meta.wordcount) : undefined,
    image: meta.image || undefined,
    draft: isDraft || undefined,
    headings,
    html: postHtml,
  });
}

posts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

const postSummaries = posts.map(
  ({ slug, url, title, date, summary, shortSummary, readtime, wordcount, image }) => ({
    slug,
    url,
    title,
    date,
    summary,
    shortSummary,
    readtime,
    wordcount,
    image,
  })
);

fs.writeFileSync(
  path.join(genDir, 'posts.ts'),
  `// Auto-generated by scripts/prepare.mjs
export interface PostHeading {
  readonly id: string;
  readonly text: string;
  readonly depth: number;
}

export interface PostSummary {
  readonly slug: string;
  readonly url: string;
  readonly title: string;
  readonly date: string;
  readonly summary: string;
  readonly shortSummary: string;
  readonly readtime: string;
  readonly wordcount?: number;
  readonly image?: string;
}

export interface BlogPost extends PostSummary {
  readonly headings: ReadonlyArray<PostHeading>;
  readonly html: string;
}

export const POST_SUMMARIES: ReadonlyArray<PostSummary> = ${JSON.stringify(postSummaries)};
export const POSTS: ReadonlyArray<BlogPost> = ${JSON.stringify(posts)};
`
);

const cssTarget = ['chrome100', 'firefox100', 'safari15'];
const appCssSource = fs.readFileSync(path.join(repoRoot, 'assets/css/app.css'), 'utf8');
const postOnlyImports = new Set(['partials/post_specific.css', 'partials/syntax_highlighting.css']);
const baseCssSource = appCssSource
  .split(/\r?\n/)
  .filter((line) => !Array.from(postOnlyImports).some((p) => line.includes(p)))
  .join('\n');

const [rawBaseCssResult, rawFullCssResult] = await Promise.all([
  esbuild.build({
    stdin: {
      contents: baseCssSource,
      resolveDir: path.join(repoRoot, 'assets/css'),
      loader: 'css',
    },
    bundle: true,
    minify: false,
    write: false,
    target: cssTarget,
  }),
  esbuild.build({
    stdin: {
      contents: appCssSource,
      resolveDir: path.join(repoRoot, 'assets/css'),
      loader: 'css',
    },
    bundle: true,
    minify: false,
    write: false,
    target: cssTarget,
  }),
]);

const rawBaseCss = rawBaseCssResult.outputFiles[0].text;
const rawFullCss = rawFullCssResult.outputFiles[0].text;

const ROUTE_KINDS = [
  'home',
  'retainer',
  'blog',
  'post',
  'slack',
  'status',
  'four-line',
  'threadpilot',
  'rpw-success',
];

async function renderRouteHtmlByKind() {
  const rendererSource = `
import { renderToString } from 'preact-render-to-string';
import { AppShell } from './src/shared/AppShell';
import HomePage from './src/shared/pages/HomePage';
import RetainerPage from './src/shared/pages/RetainerPage';
import BlogIndexPage from './src/shared/pages/BlogIndexPage';
import PostPage from './src/shared/pages/PostPage';
import SlackPage from './src/shared/pages/SlackPage';
import StatusPage from './src/shared/pages/StatusPage';
import FourLineFridaysPage from './src/shared/pages/FourLineFridaysPage';
import ThreadpilotPage from './src/shared/pages/ThreadpilotPage';
import RpwSuccessPage from './src/shared/pages/RpwSuccessPage';
import { AVAILABILITY, FOUR_LINE_ARCHIVE, SLA_STATUS, TRACK_RECORD } from './src/generated/site-data';
import { POSTS, POST_SUMMARIES } from './src/generated/posts';

export function renderAll() {
  const samplePost = POSTS.find((p) => p.headings.length > 0 && p.summary) ?? POSTS[0];
  return {
    home: renderToString(<AppShell><HomePage data={{ kind: 'home', title: '', description: '', clients: TRACK_RECORD.clients }} /></AppShell>),
    retainer: renderToString(<AppShell><RetainerPage data={{ kind: 'retainer', title: '', description: '', trackRecord: TRACK_RECORD, availability: AVAILABILITY.months }} /></AppShell>),
    blog: renderToString(<AppShell><BlogIndexPage data={{ kind: 'blog', title: '', description: '', posts: POST_SUMMARIES }} /></AppShell>),
    post: [
      samplePost ? renderToString(<AppShell><PostPage data={{ kind: 'post', title: '', description: '', post: samplePost, morePosts: POST_SUMMARIES.slice(0, 4) }} /></AppShell>) : '',
      ...POSTS.map((p) => p.html),
    ].join('\\n'),
    slack: renderToString(<AppShell><SlackPage data={{ kind: 'slack', title: '', description: '' }} /></AppShell>),
    status: renderToString(<AppShell><StatusPage data={{ kind: 'status', title: '', description: '', slaStatus: SLA_STATUS, trackRecord: TRACK_RECORD }} /></AppShell>),
    'four-line': renderToString(<AppShell><FourLineFridaysPage data={{ kind: 'four-line', title: '', description: '', archive: FOUR_LINE_ARCHIVE, initialQuery: '', partial: false }} /></AppShell>),
    threadpilot: renderToString(<AppShell><ThreadpilotPage data={{ kind: 'threadpilot', title: '', description: '' }} /></AppShell>),
    'rpw-success': renderToString(<AppShell><RpwSuccessPage data={{ kind: 'rpw-success', title: '', description: '' }} /></AppShell>),
  };
}
`;
  const built = await esbuild.build({
    stdin: {
      contents: rendererSource,
      resolveDir: repoRoot,
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    packages: 'external',
    write: false,
  });
  const tmpRenderer = path.join(genDir, '.route-renderer.mjs');
  fs.writeFileSync(tmpRenderer, built.outputFiles[0].text);
  try {
    const mod = await import(`${tmpRenderer}?t=${Date.now()}`);
    return mod.renderAll();
  } finally {
    fs.rmSync(tmpRenderer, { force: true });
  }
}

const ROUTE_SAFELIST = {
  home: { standard: ['html', 'body'] },
  retainer: { standard: ['html', 'body', 'work-categories-expanded'], greedy: [/^img$/] },
  blog: { standard: ['html', 'body'] },
  post: { standard: ['html', 'body', 'sidenote-toggle', 'is-open'] },
  slack: { standard: ['html', 'body'], greedy: [/^img$/] },
  status: {
    standard: ['html', 'body', 'stat-bad', 'green', 'red', 'holiday', 'weekend', 'future', 'unknown'],
  },
  'four-line': { standard: ['html', 'body', 'four-line-highlight', 'four-line-clear'] },
  threadpilot: { standard: ['html', 'body'] },
  'rpw-success': { standard: ['html', 'body'] },
};

const cssOutDir = path.join(publicAssetsDir, 'css');
fs.rmSync(cssOutDir, { recursive: true, force: true });
fs.mkdirSync(cssOutDir, { recursive: true });

const routeCss = {};
if (includeDrafts) {
  const [minBase, minFull] = await Promise.all([
    esbuild.transform(rawBaseCss, {
      loader: 'css',
      minify: true,
      sourcemap: true,
      sourcesContent: true,
      sourcefile: 'app.css',
      target: cssTarget,
    }),
    esbuild.transform(rawFullCss, {
      loader: 'css',
      minify: true,
      sourcemap: true,
      sourcesContent: true,
      sourcefile: 'post.css',
      target: cssTarget,
    }),
  ]);
  for (const kind of ROUTE_KINDS) {
    const min = kind === 'post' ? minFull : minBase;
    fs.writeFileSync(path.join(cssOutDir, `${kind}.css.map`), min.map);
    routeCss[kind] = `${min.code}/*# sourceMappingURL=/assets/css/${kind}.css.map */`;
  }
} else {
  const routeHtml = await renderRouteHtmlByKind();
  await Promise.all(
    ROUTE_KINDS.map(async (kind) => {
      const sourceCss = kind === 'post' ? rawFullCss : rawBaseCss;
      const purged = await purgeCssBundle({
        css: sourceCss,
        rawHtml: [routeHtml[kind]],
        safelist: ROUTE_SAFELIST[kind],
        strictHtml: true,
      });
      const min = await esbuild.transform(purged.css, {
        loader: 'css',
        minify: true,
        sourcemap: true,
        sourcesContent: true,
        sourcefile: `${kind}.css`,
        target: cssTarget,
      });
      fs.writeFileSync(path.join(cssOutDir, `${kind}.css.map`), min.map);
      routeCss[kind] = `${min.code}/*# sourceMappingURL=/assets/css/${kind}.css.map */`;
    })
  );
}

const minDevCss = await esbuild.transform(rawFullCss, {
  loader: 'css',
  minify: true,
  target: cssTarget,
});

const genCssDir = path.join(genDir, 'css');
fs.mkdirSync(genCssDir, { recursive: true });
for (const kind of ROUTE_KINDS) {
  fs.writeFileSync(
    path.join(genCssDir, `${kind}.ts`),
    `export default ${JSON.stringify(routeCss[kind])};\n`
  );
}

fs.writeFileSync(
  path.join(genDir, 'route-css.ts'),
  `import type { RouteKind } from '../shared/routes';
export const ROUTE_CSS: Readonly<Record<RouteKind, string>> = ${JSON.stringify(routeCss)};
export const DEV_CSS = ${JSON.stringify(minDevCss.code)};
`
);
fs.rmSync(path.join(genDir, 'app-css.ts'), { force: true });
fs.rmSync(path.join(genDir, 'post-css.ts'), { force: true });

const contentHash = createHash('sha256')
  .update(fs.readFileSync(path.join(genDir, 'site-data.ts')))
  .update('\0')
  .update(fs.readFileSync(path.join(genDir, 'posts.ts')))
  .update('\0')
  .update(fs.readFileSync(path.join(genDir, 'route-css.ts')))
  .update('\0')
  .update(fs.readFileSync(path.join(genDir, 'wordmark-blog.ts')))
  .digest('hex')
  .slice(0, 16);

fs.writeFileSync(
  path.join(genDir, 'build-meta.ts'),
  `// Auto-generated by scripts/prepare.mjs\nexport const CONTENT_HASH = ${JSON.stringify(contentHash)};\n`
);

// 4b. Export dev-only typography / vertical rhythm tools (only rendered on localhost)
function readDevHtml(name) {
  const p = path.join(repoRoot, 'dev-tools', name);
  if (!fs.existsSync(p)) {return '';}
  const raw = fs.readFileSync(p, 'utf8');
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
}

fs.writeFileSync(
  path.join(genDir, 'dev-tools.ts'),
  `// Auto-generated by scripts/prepare.mjs
export const TYPE_SPECIMEN_HTML = ${JSON.stringify(readDevHtml('type_specimen.html'))};
export const VERTICAL_DEBUG_HTML = ${JSON.stringify(readDevHtml('vertical_debug.html'))};
export const VERTICAL_DEBUG_OVERLAY_HTML = ${JSON.stringify(readDevHtml('vertical_debug_overlay.html'))};
`
);

function minifyGlslTemplates(source) {
  return source.replaceAll(/`([^`]*)`/g, (_, body) => {
    const compacted = body
      .split(/\r?\n/)
      .map((line) => line.replace(/\/\/.*$/, '').trim())
      .filter(Boolean)
      .join(' ')
      .replaceAll(/\s*([{};,=()+\-*/<>?:])\s*/g, '$1');
    return `\`${compacted}\``;
  });
}

const coreSource = fs.readFileSync(path.join(repoRoot, 'assets/js/viz/core.js'), 'utf8');
fs.writeFileSync(path.join(repoRoot, 'src/client/viz-core.js'), minifyGlslTemplates(coreSource));

copyDir(path.join(repoRoot, 'assets/img'), path.join(publicAssetsDir, 'img'));
copyDir(path.join(repoRoot, 'assets/icons'), path.join(publicAssetsDir, 'icons'));
copyDir(path.join(repoRoot, 'assets/posts'), path.join(publicAssetsDir, 'posts'));

const vizSrcDir = path.join(repoRoot, 'assets/js/viz');
const vizOutDir = path.join(publicAssetsDir, 'js/viz');
fs.rmSync(vizOutDir, { recursive: true, force: true });
fs.mkdirSync(vizOutDir, { recursive: true });
const vizEntryPoints = fs
  .readdirSync(vizSrcDir)
  .filter((f) => f.endsWith('.js') && f !== 'core.js')
  .map((f) => path.join(vizSrcDir, f));
await esbuild.build({
  entryPoints: vizEntryPoints,
  outdir: vizOutDir,
  format: 'esm',
  minify: true,
  sourcemap: 'linked',
  sourcesContent: true,
  target: cssTarget,
  plugins: [
    {
      name: 'minify-glsl',
      setup(build) {
        build.onLoad({ filter: /\.js$/ }, (args) => ({
          contents: minifyGlslTemplates(fs.readFileSync(args.path, 'utf8')),
          loader: 'js',
        }));
      },
    },
  ],
});

copyDir(path.join(repoRoot, 'assets/generated'), path.join(publicAssetsDir, 'generated'));
copyDir(path.join(repoRoot, 'card'), path.join(publicDir, '_card'));
copyDir(path.join(repoRoot, '.well-known'), path.join(publicDir, '.well-known'));

if (snapshotHolidays) {
  fs.writeFileSync(path.join(publicDir, 'holidays.ics'), renderHolidaysIcs(snapshotHolidays));
} else if (fs.existsSync(path.join(repoRoot, 'holidays.ics'))) {
  fs.copyFileSync(path.join(repoRoot, 'holidays.ics'), path.join(publicDir, 'holidays.ics'));
}

// Ensure sla-reply-histogram.svg exists even on fresh CI checkouts without assets/generated/
const histogramDst = path.join(publicAssetsDir, 'generated/sla-reply-histogram.svg');
if (!fs.existsSync(histogramDst)) {
  fs.mkdirSync(path.dirname(histogramDst), { recursive: true });
  fs.writeFileSync(
    histogramDst,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420" width="900" height="420" role="img" aria-label="Histogram of business hours until reply"><rect width="900" height="420" fill="#ffffff"/><text x="450" y="210" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" fill="#666">No reply latency samples yet</text></svg>\n`
  );
}

// Copy archived static HTML pages from archives/
const archivesSrc = path.join(repoRoot, 'archives');
if (fs.existsSync(archivesSrc)) {
  copyDir(archivesSrc, path.join(publicDir, 'archives'));
}

// 6. Generate _headers (Workers Static Assets), robots.txt, llms.txt, feed.xml, sitemap.xml into public/
fs.writeFileSync(
  path.join(publicDir, '_headers'),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  X-Frame-Options: SAMEORIGIN

/assets/*.js
  Cache-Control: public, max-age=31536000, immutable

/assets/*.js.map
  Cache-Control: public, max-age=31536000, immutable

/assets/css/*.css.map
  Cache-Control: public, max-age=86400

/assets/img/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/icons/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/posts/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/js/viz/*
  ! Cache-Control
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
`
);

fs.writeFileSync(
  path.join(publicDir, 'robots.txt'),
  `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`
);

const llmsLines = [
  '# Speedshop',
  '',
  '> Ruby on Rails performance consulting, scaling, and optimization.',
  '',
  'Request a page with `Accept: text/markdown` to receive Markdown instead of HTML. Explicit Markdown URLs also work without a special header: append `.md` to a page URL, use `/retainer.md`, or use `/blog/post/index.md`.',
  '',
  '## Pages',
  '',
  `- [Homepage](${SITE_URL}/)`,
  `- [Performance retainer](${SITE_URL}/retainer.html)`,
  `- [Threadpilot](${SITE_URL}/threadpilot.html)`,
  `- [Rails Performance Slack](${SITE_URL}/slack.html)`,
  `- [SLA Status](${SITE_URL}/status.html)`,
  `- [Four Line Fridays Archive](${SITE_URL}/four-line-fridays.html)`,
  `- [Speedshop Blog](${SITE_URL}/blog/)`,
  '',
  '## Blog posts',
  ...posts.map((p) => `- [${p.title}](${SITE_URL}${p.url}): ${p.summary.slice(0, 160)}`),
  '',
];
fs.writeFileSync(path.join(publicDir, 'llms.txt'), llmsLines.join('\n'));

const rssItems = posts
  .slice(0, 20)
  .map(
    (p) => `    <item>
      <title>${escapeXml(p.title)}</title>
      <description>${escapeXml(p.summary)}</description>
      <pubDate>${new Date(p.date).toUTCString()}</pubDate>
      <link>${SITE_URL}${p.url}</link>
      <guid isPermaLink="true">${SITE_URL}${p.url}</guid>
    </item>`
  )
  .join('\n');

fs.writeFileSync(
  path.join(publicDir, 'feed.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Speedshop - Ruby on Rails performance consulting</title>
    <description>Ruby on Rails performance articles from Speedshop about profiling, optimization, scaling, memory, and web performance.</description>
    <link>${SITE_URL}/</link>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>
${rssItems}
  </channel>
</rss>
`
);

function toIsoDate(raw) {
  if (!raw) {return null;}
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {return null;}
  return d.toISOString().slice(0, 10);
}

const latestPostDate = toIsoDate(posts[0]?.date);
const statusLastMod = toIsoDate(slaStatus?.generated_at);
const fourLineLastMod = toIsoDate(fourLineArchive?.generated_at);

const sitemapEntries = [
  { url: '/', lastmod: latestPostDate },
  { url: '/retainer.html', lastmod: statusLastMod },
  { url: '/slack.html', lastmod: null },
  { url: '/threadpilot.html', lastmod: null },
  { url: '/status.html', lastmod: statusLastMod },
  { url: '/four-line-fridays.html', lastmod: fourLineLastMod },
  { url: '/blog/', lastmod: latestPostDate },
  ...posts.map((p) => ({ url: p.url, lastmod: toIsoDate(p.date) })),
];

fs.writeFileSync(
  path.join(publicDir, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
  .map(({ url, lastmod }) =>
    lastmod
      ? `  <url><loc>${SITE_URL}${url}</loc><lastmod>${lastmod}</lastmod></url>`
      : `  <url><loc>${SITE_URL}${url}</loc></url>`
  )
  .join('\n')}
</urlset>
`
);

const cssSummary = ROUTE_KINDS.map((k) => `${k}=${(routeCss[k].length / 1024).toFixed(1)}KB`).join(', ');
console.log(
  `Prepared prototype assets: CSS(${cssSummary}), posts=${posts.length}, images=${Object.keys(imageInfo).length}`
);
