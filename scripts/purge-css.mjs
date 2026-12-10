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
    'four-line-highlight',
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
  const tags = new Set(['html', 'body']);
  const classes = new Set();
  const ids = new Set();
  const attrNames = new Set();
  const attrValues = new Set();

  for (const m of html.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)) {
    tags.add(m[1].toLowerCase());
    const attrs = m[2];
    for (const am of attrs.matchAll(/\b([a-zA-Z][a-zA-Z0-9-]*)(?:="([^"]*)")?/g)) {
      const name = am[1].toLowerCase();
      const val = am[2];
      attrNames.add(name);
      if (val !== undefined) {
        if (name === 'class') {
          for (const c of val.split(/\s+/)) {
            if (c) {classes.add(c);}
          }
        } else if (name === 'id') {
          if (val) {ids.add(val);}
        } else {
          attrValues.add(val);
        }
      }
    }
  }

  return {
    attributes: {
      names: Array.from(attrNames),
      values: Array.from(attrValues),
    },
    classes: Array.from(classes),
    ids: Array.from(ids),
    tags: Array.from(tags),
    undetermined: [],
  };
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
