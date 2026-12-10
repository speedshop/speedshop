import fs from 'node:fs';
import path from 'node:path';
import { PurgeCSS } from 'purgecss';

export const RUNTIME_CSS_SAFELIST = {
  standard: [
    'html',
    'body',
    'sidenote-toggle',
    'is-open',
    'stat-bad',
    'work-categories-expanded',
    'green',
    'red',
    'holiday',
    'weekend',
    'future',
    'unknown',
  ],
  greedy: [/^img$/],
};

export function strictHtmlExtractor(html) {
  const tokens = new Set(['html', 'body']);
  for (const m of html.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)) {
    tokens.add(m[1].toLowerCase());
    const attrs = m[2];
    const cls = attrs.match(/\bclass="([^"]*)"/i);
    if (cls) {
      for (const c of cls[1].split(/\s+/)) {
        if (c) {tokens.add(c);}
      }
    }
    const id = attrs.match(/\bid="([^"]*)"/i);
    if (id?.[1]) {tokens.add(id[1]);}
    const type = attrs.match(/\btype="([^"]*)"/i);
    if (type?.[1]) {tokens.add(type[1].toLowerCase());}
  }
  return Array.from(tokens);
}

export function collectFilesByExt(dir, extensions) {
  if (!fs.existsSync(dir)) {return [];}
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesByExt(full, extensions));
    } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results.sort((a, b) => a.localeCompare(b));
}

export async function purgeCssBundle({
  css,
  files = [],
  rawHtml = [],
  safelist = RUNTIME_CSS_SAFELIST,
  rejected = false,
  strictHtml = false,
}) {
  const content = [
    ...files,
    ...rawHtml.filter(Boolean).map((raw) => ({ raw, extension: 'html' })),
  ];

  const normalizedSafelist = Array.isArray(safelist) ? { standard: safelist } : safelist;

  const options = {
    content,
    css: [{ raw: css }],
    safelist: normalizedSafelist,
    variables: strictHtml,
    keyframes: strictHtml,
    rejected,
  };
  if (strictHtml) {
    options.defaultExtractor = strictHtmlExtractor;
  }

  const [result] = await new PurgeCSS().purge(options);

  return {
    css: result.css,
    rejected: result.rejected ?? [],
  };
}
