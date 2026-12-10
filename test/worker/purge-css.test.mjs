import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { purgeCssBundle } from '../../scripts/purge-css.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('Global PurgeCSS helper', () => {
  it('drops unused selectors while keeping used and safelisted runtime selectors', async () => {
    const sampleCss = `
      .used-class { color: red; }
      .unused-class { color: blue; }
      .sidenote-toggle.is-open { display: block; }
      .status-cell.holiday { background: #ccc; }
      @media (prefers-color-scheme: dark) {
        img[src$="speedshop_s.svg"] { filter: brightness(0) invert(1); }
      }
    `;

    const { css } = await purgeCssBundle({
      css: sampleCss,
      rawHtml: ['<div class="used-class"><span class="status-cell"></span></div>'],
    });

    assert.match(css, /\.used-class/);
    assert.doesNotMatch(css, /\.unused-class/);
    assert.match(css, /\.sidenote-toggle\.is-open/);
    assert.match(css, /\.status-cell\.holiday/);
    assert.match(css, /img\[src\$="speedshop_s\.svg"\]/);
  });

  it('generated APP_CSS and POST_CSS drop globally dead rules while preserving cross-route and runtime styles', () => {
    const appCssPath = path.join(repoRoot, 'src/generated/app-css.ts');
    const postCssPath = path.join(repoRoot, 'src/generated/post-css.ts');
    assert.ok(fs.existsSync(appCssPath), 'src/generated/app-css.ts should exist');
    assert.ok(fs.existsSync(postCssPath), 'src/generated/post-css.ts should exist');

    const appCss = fs.readFileSync(appCssPath, 'utf8');
    const postCss = fs.readFileSync(postCssPath, 'utf8');

    // Globally unused selectors are dropped
    assert.doesNotMatch(appCss, /\.column-offset-90/);
    assert.doesNotMatch(appCss, /\.type-specimen-page/);
    assert.doesNotMatch(appCss, /\.hero-container/);
    assert.doesNotMatch(postCss, /\.highlight \.cm/);

    // Cross-route selectors needed for client-side navigation are preserved
    for (const selector of [
      '.home-page',
      '.retainer-title',
      '.four-line-page',
      '.status-page',
      '.status-cell.green',
      '.status-cell.holiday',
      '.work-categories-expanded',
      'speedshop_s.svg',
    ]) {
      assert.ok(appCss.includes(selector), `APP_CSS should preserve ${selector}`);
    }

    // Post runtime selectors are preserved
    for (const selector of ['.sidenote-toggle', '.is-open', '.marginnote', '.innocuous']) {
      assert.ok(postCss.includes(selector), `POST_CSS should preserve ${selector}`);
    }
  });
});
