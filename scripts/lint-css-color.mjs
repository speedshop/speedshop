import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const defaultRepoRoot = path.resolve(import.meta.dirname, '..');

export const PALETTE_CSS_REL = 'assets/css/partials/palette.css';
export const SYNTAX_CSS_REL = 'assets/css/partials/syntax_highlighting.css';

export const ALLOWED_UI_TOKENS = new Set([
  '--color-bg',
  '--color-surface',
  '--color-surface-strong',
  '--color-border',
  '--color-border-strong',
  '--color-ink-muted',
  '--color-ink',
  '--color-accent',
  '--color-accent-hover',
  '--color-visited',
  '--color-status-ok',
  '--color-status-ok-fill',
  '--color-status-bad',
  '--color-status-bad-fill',
  '--color-status-holiday-fill',
  '--color-highlight-bg',
  '--color-scrim',
  '--color-canvas-black',
  '--shadow-popup',
]);

export const ALLOWED_SYNTAX_TOKENS = new Set([
  '--hljs-comment',
  '--hljs-keyword',
  '--hljs-string',
  '--hljs-number',
  '--hljs-title',
  '--hljs-attr',
  '--hljs-symbol',
  '--hljs-tag',
  '--hljs-deletion',
  '--hljs-deletion-bg',
  '--hljs-addition',
  '--hljs-addition-bg',
]);

export const ALL_ALLOWED_TOKENS = new Set([...ALLOWED_UI_TOKENS, ...ALLOWED_SYNTAX_TOKENS]);

const COLOR_PROPERTIES = new Set([
  'accent-color',
  'background',
  'background-color',
  'background-image',
  'border',
  'border-block',
  'border-block-color',
  'border-block-end',
  'border-block-end-color',
  'border-block-start',
  'border-block-start-color',
  'border-bottom',
  'border-bottom-color',
  'border-color',
  'border-inline',
  'border-inline-color',
  'border-inline-end',
  'border-inline-end-color',
  'border-inline-start',
  'border-inline-start-color',
  'border-left',
  'border-left-color',
  'border-right',
  'border-right-color',
  'border-top',
  'border-top-color',
  'box-shadow',
  'caret-color',
  'color',
  'column-rule',
  'column-rule-color',
  'fill',
  'flood-color',
  'lighting-color',
  'outline',
  'outline-color',
  'stop-color',
  'stroke',
  'text-decoration',
  'text-decoration-color',
  'text-emphasis',
  'text-emphasis-color',
  'text-shadow',
]);

const TSX_COLOR_STYLE_PROPS = new Set([
  'accentColor',
  'background',
  'backgroundColor',
  'backgroundImage',
  'border',
  'borderBottom',
  'borderBottomColor',
  'borderColor',
  'borderLeft',
  'borderLeftColor',
  'borderRight',
  'borderRightColor',
  'borderTop',
  'borderTopColor',
  'boxShadow',
  'caretColor',
  'color',
  'fill',
  'outline',
  'outlineColor',
  'stroke',
  'textDecorationColor',
  'textShadow',
]);

// Full W3C CSS Color 4 named colors (excluding transparent and currentcolor).
const CSS_NAMED_COLORS = new Set([
  'aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure', 'beige', 'bisque', 'black',
  'blanchedalmond', 'blue', 'blueviolet', 'brown', 'burlywood', 'cadetblue', 'chartreuse',
  'chocolate', 'coral', 'cornflowerblue', 'cornsilk', 'crimson', 'cyan', 'darkblue', 'darkcyan',
  'darkgoldenrod', 'darkgray', 'darkgreen', 'darkgrey', 'darkkhaki', 'darkmagenta',
  'darkolivegreen', 'darkorange', 'darkorchid', 'darkred', 'darksalmon', 'darkseagreen',
  'darkslateblue', 'darkslategray', 'darkslategrey', 'darkturquoise', 'darkviolet', 'deeppink',
  'deepskyblue', 'dimgray', 'dimgrey', 'dodgerblue', 'firebrick', 'floralwhite', 'forestgreen',
  'fuchsia', 'gainsboro', 'ghostwhite', 'gold', 'goldenrod', 'gray', 'green', 'greenyellow',
  'grey', 'honeydew', 'hotpink', 'indianred', 'indigo', 'ivory', 'khaki', 'lavender',
  'lavenderblush', 'lawngreen', 'lemonchiffon', 'lightblue', 'lightcoral', 'lightcyan',
  'lightgoldenrodyellow', 'lightgray', 'lightgreen', 'lightgrey', 'lightpink', 'lightsalmon',
  'lightseagreen', 'lightskyblue', 'lightslategray', 'lightslategrey', 'lightsteelblue',
  'lightyellow', 'lime', 'limegreen', 'linen', 'magenta', 'maroon', 'mediumaquamarine',
  'mediumblue', 'mediumorchid', 'mediumpurple', 'mediumseagreen', 'mediumslateblue',
  'mediumspringgreen', 'mediumturquoise', 'mediumvioletred', 'midnightblue', 'mintcream',
  'mistyrose', 'moccasin', 'navajowhite', 'navy', 'oldlace', 'olive', 'olivedrab', 'orange',
  'orangered', 'orchid', 'palegoldenrod', 'palegreen', 'paleturquoise', 'palevioletred',
  'papayawhip', 'peachpuff', 'peru', 'pink', 'plum', 'powderblue', 'purple', 'rebeccapurple',
  'red', 'rosybrown', 'royalblue', 'saddlebrown', 'salmon', 'sandybrown', 'seagreen', 'seashell',
  'sienna', 'silver', 'skyblue', 'slateblue', 'slategray', 'slategrey', 'snow', 'springgreen',
  'steelblue', 'tan', 'teal', 'thistle', 'tomato', 'turquoise', 'violet', 'wheat', 'white',
  'whitesmoke', 'yellow', 'yellowgreen',
]);

const HEX_LITERAL_RE = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
const COLOR_FN_RE = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\s*\(/gi;
const ENCODED_HEX_RE = /%23(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/gi;
const VAR_COLOR_RE = /var\(\s*(--(?:color|hljs|shadow)-[a-z0-9-]+)\b/gi;

// WCAG contrast pairs enforced programmatically for both light and dark modes.
const CONTRAST_REQUIREMENTS = [
  // Primary & muted ink on all neutral surfaces
  { fg: '--color-ink', bg: '--color-bg', min: 4.5, label: 'ink on bg' },
  { fg: '--color-ink', bg: '--color-surface', min: 4.5, label: 'ink on surface' },
  { fg: '--color-ink', bg: '--color-surface-strong', min: 4.5, label: 'ink on surface-strong' },
  { fg: '--color-ink-muted', bg: '--color-bg', min: 4.5, label: 'ink-muted on bg' },
  { fg: '--color-ink-muted', bg: '--color-surface', min: 4.5, label: 'ink-muted on surface' },
  { fg: '--color-ink-muted', bg: '--color-surface-strong', min: 4.5, label: 'ink-muted on surface-strong' },
  // Links on all neutral surfaces (including .summary)
  { fg: '--color-accent', bg: '--color-bg', min: 4.5, label: 'accent on bg' },
  { fg: '--color-accent', bg: '--color-surface', min: 4.5, label: 'accent on surface' },
  { fg: '--color-accent', bg: '--color-surface-strong', min: 4.5, label: 'accent on surface-strong' },
  { fg: '--color-accent-hover', bg: '--color-bg', min: 4.5, label: 'accent-hover on bg' },
  { fg: '--color-accent-hover', bg: '--color-surface', min: 4.5, label: 'accent-hover on surface' },
  { fg: '--color-visited', bg: '--color-bg', min: 4.5, label: 'visited on bg' },
  { fg: '--color-visited', bg: '--color-surface', min: 4.5, label: 'visited on surface' },
  { fg: '--color-visited', bg: '--color-surface-strong', min: 4.5, label: 'visited on surface-strong' },
  // Primary button text (inverted --color-bg on --color-accent)
  { fg: '--color-bg', bg: '--color-accent', min: 4.5, label: 'button text on accent' },
  // Status text & search highlight
  { fg: '--color-status-ok', bg: '--color-bg', min: 4.5, label: 'status-ok on bg' },
  { fg: '--color-status-bad', bg: '--color-bg', min: 4.5, label: 'status-bad on bg' },
  { fg: '--color-ink', bg: '--color-highlight-bg', min: 4.5, label: 'ink on highlight-bg' },
  // Non-text UI contrast (WCAG 1.4.11 >= 3:1)
  { fg: '--color-border-strong', bg: '--color-bg', min: 3.0, label: 'border-strong on bg (UI)' },
  // Syntax highlighting tokens on code surface
  { fg: '--hljs-comment', bg: '--color-surface', min: 4.5, label: 'hljs-comment on surface' },
  { fg: '--hljs-keyword', bg: '--color-surface', min: 4.5, label: 'hljs-keyword on surface' },
  { fg: '--hljs-string', bg: '--color-surface', min: 4.5, label: 'hljs-string on surface' },
  { fg: '--hljs-number', bg: '--color-surface', min: 4.5, label: 'hljs-number on surface' },
  { fg: '--hljs-title', bg: '--color-surface', min: 4.5, label: 'hljs-title on surface' },
  { fg: '--hljs-attr', bg: '--color-surface', min: 4.5, label: 'hljs-attr on surface' },
  { fg: '--hljs-symbol', bg: '--color-surface', min: 4.5, label: 'hljs-symbol on surface' },
  { fg: '--hljs-tag', bg: '--color-surface', min: 4.5, label: 'hljs-tag on surface' },
  { fg: '--hljs-deletion', bg: '--hljs-deletion-bg', min: 4.5, label: 'hljs-deletion on deletion-bg' },
  { fg: '--hljs-addition', bg: '--hljs-addition-bg', min: 4.5, label: 'hljs-addition on addition-bg' },
];

function stripCssCommentsPreserveLines(css) {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, (match) => match.replaceAll(/[^\n]/g, ' '));
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') {
      line += 1;
    }
  }
  return line;
}

export function normalizeHex(hex) {
  const raw = hex.trim().toLowerCase();
  if (!raw.startsWith('#')) {
    return null;
  }
  const body = raw.slice(1);
  if (/^[0-9a-f]{3}$/.test(body)) {
    return `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}`;
  }
  if (/^[0-9a-f]{6}$/.test(body)) {
    return `#${body}`;
  }
  return null;
}

function relativeLuminance(hex6) {
  const r = Number.parseInt(hex6.slice(1, 3), 16) / 255;
  const g = Number.parseInt(hex6.slice(3, 5), 16) / 255;
  const b = Number.parseInt(hex6.slice(5, 7), 16) / 255;
  const [rl, gl, bl] = [r, g, b].map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
}

export function contrastRatio(hexA, hexB) {
  const a = normalizeHex(hexA);
  const b = normalizeHex(hexB);
  if (!a || !b) {
    return null;
  }
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function extractBraceBlock(text, openBraceIdx) {
  let depth = 0;
  for (let i = openBraceIdx; i < text.length; i += 1) {
    if (text[i] === '{') {
      depth += 1;
    } else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          body: text.slice(openBraceIdx + 1, i),
          start: openBraceIdx + 1,
          end: i,
        };
      }
    }
  }
  return null;
}

function extractCustomProps(blockText, baseOffset, fullText) {
  const props = new Map();
  const re = /(--[a-z0-9-]+)\s*:\s*([^;{}]+);/gi;
  let m;
  while ((m = re.exec(blockText)) !== null) {
    const name = m[1].trim();
    const value = m[2].trim();
    props.set(name, {
      value,
      line: lineNumberAt(fullText, baseOffset + m.index),
    });
  }
  return props;
}

export function parsePaletteCss(rawCss) {
  const stripped = stripCssCommentsPreserveLines(rawCss);
  let lightTokens = new Map();
  let darkTokens = new Map();

  // Locate @media (prefers-color-scheme: dark) block first so we exclude it from light :root search.
  const darkMediaRe = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{/i;
  const darkMediaMatch = darkMediaRe.exec(stripped);
  let darkSpan = null;
  if (darkMediaMatch) {
    const openIdx = darkMediaMatch.index + darkMediaMatch[0].length - 1;
    const mediaBlock = extractBraceBlock(stripped, openIdx);
    if (mediaBlock) {
      darkSpan = { start: darkMediaMatch.index, end: mediaBlock.end + 1 };
      const darkRootMatch = /:root\s*\{/i.exec(mediaBlock.body);
      if (darkRootMatch) {
        const rootOpen = mediaBlock.start + darkRootMatch.index + darkRootMatch[0].length - 1;
        const rootBlock = extractBraceBlock(stripped, rootOpen);
        if (rootBlock) {
          darkTokens = extractCustomProps(rootBlock.body, rootBlock.start, stripped);
        }
      }
    }
  }

  // Locate top-level light :root block (outside dark @media span).
  const rootRe = /:root\s*\{/gi;
  let rootMatch;
  while ((rootMatch = rootRe.exec(stripped)) !== null) {
    if (darkSpan && rootMatch.index >= darkSpan.start && rootMatch.index <= darkSpan.end) {
      continue;
    }
    const rootOpen = rootMatch.index + rootMatch[0].length - 1;
    const rootBlock = extractBraceBlock(stripped, rootOpen);
    if (rootBlock) {
      lightTokens = extractCustomProps(rootBlock.body, rootBlock.start, stripped);
      break;
    }
  }

  return { lightTokens, darkTokens };
}

export function lintPaletteContract(rawCss, relPath = PALETTE_CSS_REL) {
  const violations = [];
  const { lightTokens, darkTokens } = parsePaletteCss(rawCss);

  if (lightTokens.size === 0) {
    violations.push({
      file: relPath,
      line: 1,
      reason: 'palette.css must define a top-level :root block with light-mode color tokens',
    });
    return { violations, lightTokens, darkTokens, approvedHexes: new Set() };
  }

  if (darkTokens.size === 0) {
    violations.push({
      file: relPath,
      line: 1,
      reason: 'palette.css must define a @media (prefers-color-scheme: dark) :root block',
    });
    return { violations, lightTokens, darkTokens, approvedHexes: new Set() };
  }

  for (const [token, info] of lightTokens) {
    if (!ALL_ALLOWED_TOKENS.has(token)) {
      violations.push({
        file: relPath,
        line: info.line,
        reason: `unapproved palette token "${token}" — update ALLOWED_UI_TOKENS in scripts/lint-css-color.mjs only when intentionally changing the site palette`,
      });
    }
    if (!darkTokens.has(token)) {
      violations.push({
        file: relPath,
        line: info.line,
        reason: `token "${token}" is defined in light :root but missing in dark :root`,
      });
    }
  }

  for (const [token, info] of darkTokens) {
    if (!ALL_ALLOWED_TOKENS.has(token)) {
      violations.push({
        file: relPath,
        line: info.line,
        reason: `unapproved dark palette token "${token}" — update ALLOWED_UI_TOKENS in scripts/lint-css-color.mjs only when intentionally changing the site palette`,
      });
    }
    if (!lightTokens.has(token)) {
      violations.push({
        file: relPath,
        line: info.line,
        reason: `token "${token}" is defined in dark :root but missing in light :root`,
      });
    }
  }

  for (const required of ALL_ALLOWED_TOKENS) {
    if (!lightTokens.has(required)) {
      violations.push({
        file: relPath,
        line: 1,
        reason: `required palette token "${required}" is missing from light :root`,
      });
    }
    if (!darkTokens.has(required)) {
      violations.push({
        file: relPath,
        line: 1,
        reason: `required palette token "${required}" is missing from dark :root`,
      });
    }
  }

  // Verify WCAG AA contrast invariants for both light and dark modes.
  for (const [mode, tokens] of [
    ['light', lightTokens],
    ['dark', darkTokens],
  ]) {
    for (const req of CONTRAST_REQUIREMENTS) {
      const fg = tokens.get(req.fg);
      const bg = tokens.get(req.bg);
      if (!fg || !bg) {
        continue;
      }
      const ratio = contrastRatio(fg.value, bg.value);
      if (ratio === null) {
        violations.push({
          file: relPath,
          line: fg.line,
          reason: `${mode} contrast check (${req.label}): expected hex values for ${req.fg} (${fg.value}) and ${req.bg} (${bg.value})`,
        });
        continue;
      }
      if (ratio < req.min) {
        violations.push({
          file: relPath,
          line: fg.line,
          reason: `${mode} WCAG contrast fail (${req.label}): ${fg.value} on ${bg.value} is ${ratio.toFixed(2)}:1 (minimum ${req.min}:1)`,
        });
      }
    }
  }

  const approvedHexes = new Set();
  for (const tokens of [lightTokens, darkTokens]) {
    for (const { value } of tokens.values()) {
      const norm = normalizeHex(value);
      if (norm) {
        approvedHexes.add(norm);
      }
    }
  }

  return { violations, lightTokens, darkTokens, approvedHexes };
}

function findNamedColorsInValue(value) {
  // Remove var(...), url(...), and quoted strings before checking standalone identifiers.
  const sanitized = value
    .replaceAll(/var\([^)]*\)/gi, ' ')
    .replaceAll(/url\([^)]*\)/gi, ' ')
    .replaceAll(/"[^"]*"|'[^']*'/g, ' ');
  const found = [];
  const wordRe = /\b([a-z]+)\b/gi;
  let m;
  while ((m = wordRe.exec(sanitized)) !== null) {
    const word = m[1].toLowerCase();
    if (CSS_NAMED_COLORS.has(word)) {
      found.push(word);
    }
  }
  return found;
}

export function lintCssFileContent(rawCss, relPath, definedTokens = ALL_ALLOWED_TOKENS) {
  const violations = [];
  const stripped = stripCssCommentsPreserveLines(rawCss);

  // Match property declarations (supports multi-line declarations like gradient lists).
  const declRe = /(?:^|[{;])\s*(--?[a-z0-9-]+|[a-z-]+)\s*:\s*([^;{}]+);/gi;
  let match;
  while ((match = declRe.exec(stripped)) !== null) {
    const prop = match[1].trim().toLowerCase();
    const val = match[2].trim();
    const line = lineNumberAt(stripped, match.index + match[0].indexOf(match[1]));

    // 1. Disallow defining color/syntax/shadow tokens outside palette.css.
    if (/^--(?:color|hljs|shadow)-/i.test(prop)) {
      violations.push({
        file: relPath,
        line,
        reason: `custom property "${prop}" must be defined in ${PALETTE_CSS_REL}, not ${relPath}`,
      });
      continue;
    }

    // 2. Validate every var(--color-*) / var(--hljs-*) / var(--shadow-*) reference.
    VAR_COLOR_RE.lastIndex = 0;
    let varMatch;
    while ((varMatch = VAR_COLOR_RE.exec(val)) !== null) {
      const token = varMatch[1];
      if (!definedTokens.has(token)) {
        violations.push({
          file: relPath,
          line,
          reason: `unknown palette token "${token}" — use a token defined in ${PALETTE_CSS_REL}`,
        });
      } else if (token.startsWith('--hljs-') && relPath !== SYNTAX_CSS_REL) {
        violations.push({
          file: relPath,
          line,
          reason: `syntax token "${token}" may only be used in ${SYNTAX_CSS_REL}`,
        });
      }
    }

    // 3. Reject raw hex literals, color functions, or URL-encoded hexes in any declaration value.
    //    Exclude url(...) without data:image/svg+xml so normal fragment URLs (if any) aren't tripped,
    //    while still checking data URIs for encoded/raw hexes.
    const valueWithoutExternalUrls = val.replaceAll(
      /url\(\s*['"]?(?!data:)[^)]*\)/gi,
      ' '
    );

    HEX_LITERAL_RE.lastIndex = 0;
    const hexMatch = HEX_LITERAL_RE.exec(valueWithoutExternalUrls);
    if (hexMatch) {
      violations.push({
        file: relPath,
        line,
        reason: `raw hex color "${hexMatch[0]}" in "${prop}" — use a var(--color-*) token from ${PALETTE_CSS_REL}`,
      });
      continue;
    }

    ENCODED_HEX_RE.lastIndex = 0;
    const encodedMatch = ENCODED_HEX_RE.exec(val);
    if (encodedMatch) {
      violations.push({
        file: relPath,
        line,
        reason: `URL-encoded hex color "${encodedMatch[0]}" in "${prop}" — use palette tokens instead of hardcoded SVG colors`,
      });
      continue;
    }

    COLOR_FN_RE.lastIndex = 0;
    const fnMatch = COLOR_FN_RE.exec(val);
    if (fnMatch) {
      violations.push({
        file: relPath,
        line,
        reason: `raw color function "${fnMatch[0].trim()}...)" in "${prop}" — use a token from ${PALETTE_CSS_REL}`,
      });
      continue;
    }

    // 4. Reject CSS named colors in color-bearing properties.
    if (COLOR_PROPERTIES.has(prop)) {
      const named = findNamedColorsInValue(val);
      if (named.length > 0) {
        violations.push({
          file: relPath,
          line,
          reason: `named CSS color "${named[0]}" in "${prop}" — use a var(--color-*) token from ${PALETTE_CSS_REL}`,
        });
      }
    }
  }

  return violations;
}

function stripJsCommentsPreserveLines(src) {
  // Replace block comments and line comments (without clobbering http:// or https://).
  return src
    .replaceAll(/\/\*[\s\S]*?\*\//g, (match) => match.replaceAll(/[^\n]/g, ' '))
    .replaceAll(/(^|[^:\\])\/\/[^\n]*/g, (match, prefix) => `${prefix}${' '.repeat(match.length - prefix.length)}`);
}

export function lintTsxFileContent(rawSrc, relPath, themeBgHexes = new Set(['#ffffff', '#000000'])) {
  const violations = [];
  const stripped = stripJsCommentsPreserveLines(rawSrc);

  // 1. Validate <meta name="theme-color" content="..."> values match --color-bg light/dark.
  const themeColorRe = /<meta\s+name=["']theme-color["']\s+content=["']([^"']+)["']/gi;
  let tcMatch;
  while ((tcMatch = themeColorRe.exec(stripped)) !== null) {
    const norm = normalizeHex(tcMatch[1]);
    if (!norm || !themeBgHexes.has(norm)) {
      violations.push({
        file: relPath,
        line: lineNumberAt(stripped, tcMatch.index),
        reason: `meta theme-color "${tcMatch[1]}" must match --color-bg (${Array.from(themeBgHexes).join(' or ')}) from ${PALETTE_CSS_REL}`,
      });
    }
  }

  // 2. Check JSX inline style objects for color properties with raw color literals.
  const jsxStyleRe = /style=\{\{([\s\S]*?)\}\}/g;
  let jsxMatch;
  while ((jsxMatch = jsxStyleRe.exec(stripped)) !== null) {
    const body = jsxMatch[1];
    const propRe = /\b([a-zA-Z]+)\s*:\s*(['"`])([^'"`]*)\2/g;
    let pm;
    while ((pm = propRe.exec(body)) !== null) {
      const prop = pm[1];
      const val = pm[3].trim();
      if (!TSX_COLOR_STYLE_PROPS.has(prop)) {
        continue;
      }
      if (/^(?:none|transparent|currentColor|inherit|initial|unset|var\(--color-[a-z0-9-]+\))$/i.test(val)) {
        continue;
      }
      if (
        HEX_LITERAL_RE.test(val) ||
        COLOR_FN_RE.test(val) ||
        findNamedColorsInValue(val).length > 0
      ) {
        HEX_LITERAL_RE.lastIndex = 0;
        COLOR_FN_RE.lastIndex = 0;
        violations.push({
          file: relPath,
          line: lineNumberAt(stripped, jsxMatch.index + pm.index),
          reason: `inline style color "${prop}: ${val}" — move styling to CSS using var(--color-*) tokens from ${PALETTE_CSS_REL}`,
        });
      }
      HEX_LITERAL_RE.lastIndex = 0;
      COLOR_FN_RE.lastIndex = 0;
    }
  }

  // 3. Check raw HTML string style="..." attributes for color declarations with raw literals.
  const htmlStyleRe = /\bstyle=(["'])([^"']*)\1/gi;
  let hsMatch;
  while ((hsMatch = htmlStyleRe.exec(stripped)) !== null) {
    const styleVal = hsMatch[2];
    const parts = styleVal.split(';');
    for (const part of parts) {
      const colonIdx = part.indexOf(':');
      if (colonIdx === -1) {
        continue;
      }
      const prop = part.slice(0, colonIdx).trim().toLowerCase();
      const val = part.slice(colonIdx + 1).trim();
      if (!COLOR_PROPERTIES.has(prop)) {
        continue;
      }
      if (/^(?:none|transparent|currentColor|inherit|initial|unset|var\(--color-[a-z0-9-]+\))$/i.test(val)) {
        continue;
      }
      if (
        HEX_LITERAL_RE.test(val) ||
        COLOR_FN_RE.test(val) ||
        findNamedColorsInValue(val).length > 0
      ) {
        HEX_LITERAL_RE.lastIndex = 0;
        COLOR_FN_RE.lastIndex = 0;
        violations.push({
          file: relPath,
          line: lineNumberAt(stripped, hsMatch.index),
          reason: `inline HTML style "${prop}: ${val}" — move styling to CSS using var(--color-*) tokens from ${PALETTE_CSS_REL}`,
        });
      }
      HEX_LITERAL_RE.lastIndex = 0;
      COLOR_FN_RE.lastIndex = 0;
    }
  }

  // 4. Check inline SVG fill="..." / stroke="..." attributes (allow currentColor and none).
  const svgAttrRe = /\b(fill|stroke)=(["'])([^"']+)\2/gi;
  let svgMatch;
  while ((svgMatch = svgAttrRe.exec(stripped)) !== null) {
    const attr = svgMatch[1];
    const val = svgMatch[3].trim();
    if (/^(?:currentColor|none|transparent|inherit|var\(--color-[a-z0-9-]+\))$/i.test(val)) {
      continue;
    }
    if (
      HEX_LITERAL_RE.test(val) ||
      COLOR_FN_RE.test(val) ||
      findNamedColorsInValue(val).length > 0
    ) {
      HEX_LITERAL_RE.lastIndex = 0;
      COLOR_FN_RE.lastIndex = 0;
      violations.push({
        file: relPath,
        line: lineNumberAt(stripped, svgMatch.index),
        reason: `raw SVG attribute ${attr}="${val}" — use "currentColor", "none", or CSS var(--color-*) tokens`,
      });
    }
    HEX_LITERAL_RE.lastIndex = 0;
    COLOR_FN_RE.lastIndex = 0;
  }

  return violations;
}

export function lintPaletteAlignedHexFile(rawSrc, relPath, approvedHexes) {
  const violations = [];
  // Matches Typst rgb("#...") and SVG fill="#..." / stroke="#...".
  const re = /(?:rgb\(\s*["']|(?:fill|stroke)=["'])(#[0-9a-fA-F]{3,8})["']/gi;
  let m;
  while ((m = re.exec(rawSrc)) !== null) {
    const hex = m[1];
    const norm = normalizeHex(hex);
    if (!norm || !approvedHexes.has(norm)) {
      violations.push({
        file: relPath,
        line: lineNumberAt(rawSrc, m.index),
        reason: `color "${hex}" is not in ${PALETTE_CSS_REL} — use an approved palette hex`,
      });
    }
  }
  return violations;
}

function collectFiles(dir, extensions, out = []) {
  if (!fs.existsSync(dir)) {
    return out;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, extensions, out);
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

export function runColorLint(repoRoot = defaultRepoRoot) {
  const violations = [];
  const paletteAbs = path.join(repoRoot, PALETTE_CSS_REL);
  const paletteRaw = fs.readFileSync(paletteAbs, 'utf8');
  const contract = lintPaletteContract(paletteRaw, PALETTE_CSS_REL);
  violations.push(...contract.violations);

  const definedTokens = new Set([
    ...contract.lightTokens.keys(),
    ...contract.darkTokens.keys(),
  ]);

  const themeBgHexes = new Set();
  for (const tokens of [contract.lightTokens, contract.darkTokens]) {
    const bg = tokens.get('--color-bg');
    if (bg) {
      const norm = normalizeHex(bg.value);
      if (norm) {
        themeBgHexes.add(norm);
      }
    }
  }

  // 1. Lint every CSS file under assets/css/ except palette.css.
  const cssFiles = collectFiles(path.join(repoRoot, 'assets/css'), ['.css'])
    .map((abs) => path.relative(repoRoot, abs))
    .filter((rel) => rel !== PALETTE_CSS_REL)
    .toSorted((a, b) => a.localeCompare(b));

  for (const rel of cssFiles) {
    const raw = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    violations.push(...lintCssFileContent(raw, rel, definedTokens));
  }

  // 2. Lint TSX/TS files under src/shared/ and src/worker/.
  const tsFiles = [
    ...collectFiles(path.join(repoRoot, 'src/shared'), ['.ts', '.tsx']),
    ...collectFiles(path.join(repoRoot, 'src/worker'), ['.ts', '.tsx']),
  ]
    .map((abs) => path.relative(repoRoot, abs))
    .toSorted((a, b) => a.localeCompare(b));

  for (const rel of tsFiles) {
    const raw = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    violations.push(...lintTsxFileContent(raw, rel, themeBgHexes));
  }

  // 3. Lint Typst template & doc/histogram scripts against approved palette hexes.
  const alignedFiles = [
    '_typst/template.typ',
    'scripts/build-docs.mjs',
    'scripts/prepare.mjs',
  ];
  for (const rel of alignedFiles) {
    const abs = path.join(repoRoot, rel);
    if (fs.existsSync(abs)) {
      const raw = fs.readFileSync(abs, 'utf8');
      violations.push(...lintPaletteAlignedHexFile(raw, rel, contract.approvedHexes));
    }
  }

  return {
    violations,
    stats: {
      cssFiles: cssFiles.length + 1,
      tsFiles: tsFiles.length,
      alignedFiles: alignedFiles.length,
      tokens: contract.lightTokens.size,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { violations, stats } = runColorLint();
  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`${v.file}:${v.line}  ${v.reason}`);
    }
    console.error(`\nFound ${violations.length} color palette violation(s).`);
    process.exit(1);
  }
  console.log(
    `Color palette lint passed (${stats.tokens} tokens, ${stats.cssFiles} CSS files, ${stats.tsFiles} TS/TSX files, ${stats.alignedFiles} doc/SVG templates).`
  );
}
