import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');

const EDITORIAL_CSS_FILES = [
  'assets/css/partials/contact_cta.css',
  'assets/css/partials/home_specific.css',
  'assets/css/partials/overrides.css',
  'assets/css/partials/post_specific.css',
];

const VERTICAL_PROPS = new Set([
  'margin-top',
  'margin-bottom',
  'margin-block',
  'margin-block-start',
  'margin-block-end',
  'padding-top',
  'padding-bottom',
  'padding-block',
  'padding-block-start',
  'padding-block-end',
  'row-gap',
]);

const SHORTHAND_PROPS = new Set(['margin', 'padding']);

const ALLOWED_KEYWORDS = new Set(['auto', 'inherit', 'initial', 'unset', 'normal', 'revert']);

function splitCssValues(raw) {
  const cleaned = raw.replace(/\s*!important\s*$/i, '').trim();
  const tokens = [];
  let current = '';
  let depth = 0;
  for (const ch of cleaned) {
    if (ch === '(') {
      depth += 1;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (/\s/.test(ch) && depth === 0) {
      if (current) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) {
    tokens.push(current);
  }
  return tokens;
}

function isAllowedVerticalToken(token) {
  const trimmed = token.trim();
  if (!trimmed || ALLOWED_KEYWORDS.has(trimmed)) {
    return true;
  }
  if (/^0(?:[a-z%]+)?$/i.test(trimmed)) {
    return true;
  }
  if (/var\(--(?:rhythm|ui)-[a-z0-9-]+\)/i.test(trimmed)) {
    return true;
  }
  return false;
}

function isAllowedLineHeight(value) {
  const cleaned = value.replace(/\s*!important\s*$/i, '').trim();
  if (!cleaned || ALLOWED_KEYWORDS.has(cleaned)) {
    return true;
  }
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    return true;
  }
  if (/var\(--(?:rhythm|ui)-[a-z0-9-]+\)/i.test(cleaned)) {
    return true;
  }
  return false;
}

function stripCommentsPreserveLines(css) {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, (match) => match.replaceAll(/[^\n]/g, ' '));
}

function lintFile(relPath) {
  const absPath = path.join(repoRoot, relPath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const lines = stripCommentsPreserveLines(raw).split('\n');
  const violations = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const declRe = /([a-z-]+)\s*:\s*([^;{}]+);/gi;
    let match;
    while ((match = declRe.exec(line)) !== null) {
      const prop = match[1].trim().toLowerCase();
      const val = match[2].trim();

      if (prop === 'line-height') {
        if (!isAllowedLineHeight(val)) {
          violations.push({
            file: relPath,
            line: i + 1,
            prop,
            val,
            reason: 'line-height lengths must use --rhythm-* or --ui-* tokens (or unitless ratio)',
          });
        }
        continue;
      }

      if (VERTICAL_PROPS.has(prop)) {
        const tokens = splitCssValues(val);
        for (const token of tokens) {
          if (!isAllowedVerticalToken(token)) {
            violations.push({
              file: relPath,
              line: i + 1,
              prop,
              val,
              reason: `vertical spacing "${token}" must use --rhythm-* or --ui-* tokens (or 0)`,
            });
          }
        }
        continue;
      }

      if (SHORTHAND_PROPS.has(prop)) {
        const tokens = splitCssValues(val);
        const verticalTokens =
          tokens.length <= 2 ? tokens.slice(0, 1) : [tokens[0], tokens[2]].filter(Boolean);
        for (const token of verticalTokens) {
          if (!isAllowedVerticalToken(token)) {
            violations.push({
              file: relPath,
              line: i + 1,
              prop,
              val,
              reason: `vertical component "${token}" in ${prop} must use --rhythm-* or --ui-* tokens (or 0)`,
            });
          }
        }
      }
    }
  }

  return violations;
}

const allViolations = EDITORIAL_CSS_FILES.flatMap((file) => lintFile(file));

if (allViolations.length > 0) {
  for (const v of allViolations) {
    console.error(`${v.file}:${v.line}  ${v.prop}: ${v.val} — ${v.reason}`);
  }
  console.error(`\nFound ${allViolations.length} CSS vertical rhythm violation(s).`);
  process.exit(1);
}

console.log(`CSS rhythm lint passed (${EDITORIAL_CSS_FILES.length} editorial stylesheets).`);
