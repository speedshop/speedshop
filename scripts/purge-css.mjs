import fs from 'node:fs';
import path from 'node:path';
import { PurgeCSS } from 'purgecss';

export const RUNTIME_CSS_SAFELIST = {
  standard: [
    // Mobile sidenote toggle elements created dynamically in src/client/entry.tsx
    'sidenote-toggle',
    'is-open',
    // Dynamic state classes applied via template literals in Preact components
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
  greedy: [
    // PurgeCSS does not match `$=` attribute selectors like `img[src$="speedshop_s.svg"]` in dark.css
    /^img$/,
  ],
};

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
}) {
  const content = [
    ...files,
    ...rawHtml.filter(Boolean).map((raw) => ({ raw, extension: 'html' })),
  ];

  const normalizedSafelist = Array.isArray(safelist) ? { standard: safelist } : safelist;

  const [result] = await new PurgeCSS().purge({
    content,
    css: [{ raw: css }],
    safelist: normalizedSafelist,
    rejected,
  });

  return {
    css: result.css,
    rejected: result.rejected ?? [],
  };
}
