import { PurgeCSS } from 'purgecss';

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

export async function purgeCssBundle({
  css,
  files = [],
  rawHtml = [],
  safelist = {},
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
