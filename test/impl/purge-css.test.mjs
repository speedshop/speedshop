import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { purgeCssBundle } from '../../scripts/purge-css.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('Per-route CSS pruning must remove dead styles without breaking pages', () => {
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
      safelist: {
        standard: ['sidenote-toggle', 'is-open', 'holiday'],
        greedy: [/^img$/],
      },
    });

    assert.match(css, /\.used-class/);
    assert.doesNotMatch(css, /\.unused-class/);
    assert.match(css, /\.sidenote-toggle\.is-open/);
    assert.match(css, /\.status-cell\.holiday/);
    assert.match(css, /img\[src\$="speedshop_s\.svg"\]/);
  });

  it('strips dead and cross-route rules from generated bundles while preserving runtime styles', () => {
    const routeCssPath = path.join(repoRoot, 'src/generated/route-css.ts');
    assert.ok(fs.existsSync(routeCssPath), 'src/generated/route-css.ts should exist');

    const source = fs.readFileSync(routeCssPath, 'utf8');
    const match = source.match(/ROUTE_CSS:[^=]*=\s*(\{[\s\S]*?\});\nexport const DEV_CSS/);
    assert.ok(match, 'ROUTE_CSS map should be present');
    const routeCss = JSON.parse(match[1]);

    for (const [kind, css] of Object.entries(routeCss)) {
      assert.doesNotMatch(css, /\.column-offset-90/, `${kind} should drop .column-offset-90`);
      assert.doesNotMatch(css, /\.type-specimen-page/, `${kind} should drop .type-specimen-page`);
      assert.doesNotMatch(css, /\.hero-container/, `${kind} should drop .hero-container`);
    }

    assert.ok(routeCss.home.includes('.home-page'));
    assert.ok(!routeCss.home.includes('.status-page'));
    assert.ok(!routeCss.home.includes('.four-line-page'));

    assert.ok(routeCss.retainer.includes('.retainer-title'));
    assert.ok(routeCss.retainer.includes('.work-categories-expanded'));
    assert.ok(routeCss.retainer.includes('speedshop_s.svg'));

    assert.ok(routeCss.status.includes('.status-page'));
    assert.ok(routeCss.status.includes('.status-cell.green'));
    assert.ok(routeCss.status.includes('.status-cell.holiday'));

    assert.ok(routeCss['four-line'].includes('.four-line-page'));

    for (const selector of ['.sidenote-toggle', '.is-open', '.marginnote', '.innocuous']) {
      assert.ok(routeCss.post.includes(selector), `post CSS should preserve ${selector}`);
    }
    assert.doesNotMatch(routeCss.post, /\.highlight \.cm/);
  });
});
