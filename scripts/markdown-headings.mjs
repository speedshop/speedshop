const NAMED_ENTITIES = {
  amp: '&',
  apos: "'",
  gt: '>',
  ldquo: '\u201C',
  lsquo: '\u2018',
  lt: '<',
  mdash: '\u2014',
  nbsp: ' ',
  ndash: '\u2013',
  quot: '"',
  rdquo: '\u201D',
  rsquo: '\u2019',
};

export function decodeHtmlEntities(input) {
  return input.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const cp = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10_FF_FF ? String.fromCodePoint(cp) : match;
    }
    if (entity.startsWith('#')) {
      const cp = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10_FF_FF ? String.fromCodePoint(cp) : match;
    }
    const mapped = NAMED_ENTITIES[entity.toLowerCase()];
    return mapped ?? match;
  });
}

export function extractHeadingText(inlineHtml) {
  return decodeHtmlEntities(inlineHtml.replaceAll(/<[^>]+>/g, '')).trim();
}

export function slugify(text) {
  return text
    .toLowerCase()
    .replaceAll(/[^a-z0-9\s-]/g, '')
    .trim()
    .replaceAll(/\s+/g, '-');
}

export function createHeadingSlugger() {
  const used = new Set();
  return (plainText) => {
    const base = slugify(plainText) || 'section';
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let suffix = 2;
    while (used.has(`${base}-${suffix}`)) {
      suffix += 1;
    }
    const unique = `${base}-${suffix}`;
    used.add(unique);
    return unique;
  };
}
