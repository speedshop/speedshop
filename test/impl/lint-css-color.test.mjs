import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  PALETTE_CSS_REL,
  SYNTAX_CSS_REL,
  lintCssFileContent,
  lintPaletteAlignedHexFile,
  lintPaletteContract,
  lintTsxFileContent,
  runColorLint,
} from '../../scripts/lint-css-color.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const realPaletteCss = fs.readFileSync(path.join(repoRoot, PALETTE_CSS_REL), 'utf8');

test('runColorLint passes across the repository', () => {
  const { violations, stats } = runColorLint(repoRoot);
  assert.deepEqual(violations, []);
  assert.ok(stats.tokens >= 30);
  assert.ok(stats.cssFiles >= 20);
});

test('lintPaletteContract rejects unapproved new tokens', () => {
  const mutated = realPaletteCss
    .replace('--color-ink: #000000;', '--color-ink: #000000;\n  --color-promo-orange: #ff6600;')
    .replace('--color-ink: #ffffff;', '--color-ink: #ffffff;\n    --color-promo-orange: #ff8800;');
  const { violations } = lintPaletteContract(mutated);
  assert.ok(
    violations.some((v) => v.reason.includes('unapproved palette token "--color-promo-orange"')),
    `expected unapproved token error, got: ${JSON.stringify(violations)}`
  );
});

test('lintPaletteContract rejects missing dark-mode parity', () => {
  const mutated = realPaletteCss.replace('    --color-visited: #cc55ff;\n', '');
  const { violations } = lintPaletteContract(mutated);
  assert.ok(
    violations.some((v) => v.reason.includes('--color-visited') && v.reason.includes('missing in dark')),
    `expected missing dark token error, got: ${JSON.stringify(violations)}`
  );
});

test('lintPaletteContract rejects WCAG AA contrast regressions', () => {
  const mutated = realPaletteCss.replace('--color-accent-hover: #3333ff;', '--color-accent-hover: #6464ff;');
  const { violations } = lintPaletteContract(mutated);
  assert.ok(
    violations.some((v) => v.reason.includes('WCAG contrast fail') && v.reason.includes('accent-hover')),
    `expected WCAG contrast error, got: ${JSON.stringify(violations)}`
  );
});

test('lintCssFileContent accepts palette tokens, keywords, and ID selectors', () => {
  const css = `
    #big-black-bar {
      background: var(--color-canvas-black);
      color: var(--color-ink);
      border: 1px solid var(--color-border);
      outline-color: transparent;
      fill: currentColor;
      box-shadow: var(--shadow-popup);
    }
    /* comment with #123456 and red should be ignored */
    a { color: inherit; background: none; }
  `;
  assert.deepEqual(lintCssFileContent(css, 'assets/css/partials/page_specific.css'), []);
});

test('lintCssFileContent rejects raw hex, rgb/hsl/oklch/color-mix, encoded SVG hex, and named colors', () => {
  const cases = [
    ['.a { color: #666; }', 'raw hex color'],
    ['.a { color: rgb(100, 100, 255); }', 'raw color function'],
    ['.a { background: rgba(0, 0, 0, 0.5); }', 'raw color function'],
    ['.a { color: oklch(0.6 0.2 250); }', 'raw color function'],
    ['.a { color: color-mix(in srgb, var(--color-ink) 50%, transparent); }', 'raw color function'],
    ['select { background: url("data:image/svg+xml,<path fill=\'%230000ee\'/>"); }', 'URL-encoded hex'],
    ['.a { background: black; }', 'named CSS color "black"'],
    ['.a { border: 1px solid rebeccapurple; }', 'named CSS color "rebeccapurple"'],
    ['.a { --color-sneaky: var(--color-ink); }', 'must be defined in'],
    ['.a { color: var(--color-nonexistent); }', 'unknown palette token'],
    ['.a { color: var(--hljs-keyword); }', `may only be used in ${SYNTAX_CSS_REL}`],
  ];

  for (const [css, expected] of cases) {
    const violations = lintCssFileContent(css, 'assets/css/partials/page_specific.css');
    assert.ok(
      violations.some((v) => v.reason.includes(expected)),
      `expected "${expected}" for "${css}", got: ${JSON.stringify(violations)}`
    );
  }
});

test('lintCssFileContent allows --hljs-* tokens inside syntax_highlighting.css', () => {
  const css = '.highlight .hljs-keyword { color: var(--hljs-keyword); }';
  assert.deepEqual(lintCssFileContent(css, SYNTAX_CSS_REL), []);
});

test('lintTsxFileContent allows layout styles and currentColor, rejects raw inline colors', () => {
  const good = `
    export function Good() {
      return (
        <div style={{ marginTop: '2rem', outline: 'none' }}>
          <svg fill="currentColor" stroke="none"><path /></svg>
          <meta name="theme-color" content="#ffffff" />
        </div>
      );
    }
  `;
  assert.deepEqual(lintTsxFileContent(good, 'src/shared/Good.tsx'), []);

  const badCases = [
    [`<div style={{ color: '#666' }} />`, 'inline style color'],
    [`<div style={{ backgroundColor: 'rebeccapurple' }} />`, 'inline style color'],
    [`<div style="border-color: rgb(0, 0, 0)" />`, 'inline HTML style'],
    [`<svg fill="#123456" />`, 'raw SVG attribute'],
    [`<meta name="theme-color" content="#123456" />`, 'meta theme-color'],
  ];
  for (const [src, expected] of badCases) {
    const violations = lintTsxFileContent(src, 'src/shared/Bad.tsx');
    assert.ok(
      violations.some((v) => v.reason.includes(expected)),
      `expected "${expected}" for ${src}, got: ${JSON.stringify(violations)}`
    );
  }
});

test('lintPaletteAlignedHexFile validates Typst and SVG hex colors against palette.css', () => {
  const { approvedHexes } = lintPaletteContract(realPaletteCss);
  assert.deepEqual(
    lintPaletteAlignedHexFile('let muted = rgb("#595959")\n<rect fill="#ffffff"/>', '_typst/template.typ', approvedHexes),
    []
  );
  const bad = lintPaletteAlignedHexFile('let stray = rgb("#374151")\n<text fill="#666"/>', '_typst/template.typ', approvedHexes);
  assert.equal(bad.length, 2);
});
