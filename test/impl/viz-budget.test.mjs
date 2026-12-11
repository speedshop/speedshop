import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const vizDir = path.resolve(import.meta.dirname, '../../assets/js/viz');
const vizFiles = fs
  .readdirSync(vizDir)
  .filter((f) => f.endsWith('.js') && f !== 'core.js')
  .sort();

const MAX_MODULE_BYTES = 12 * 1024;
const MAX_GLSL_LOOP_ITERATIONS = 100;

describe('Visualization static performance budgets (assets/js/viz/*.js)', () => {
  it('discovers visualization modules', () => {
    assert.ok(vizFiles.length >= 6, `expected >= 6 viz modules, found ${vizFiles.length}`);
  });

  for (const file of vizFiles) {
    const fullPath = path.join(vizDir, file);
    const source = fs.readFileSync(fullPath, 'utf8');
    const bytes = Buffer.byteLength(source, 'utf8');

    describe(file, () => {
      it(`stays within ${MAX_MODULE_BYTES / 1024} KB raw size budget`, () => {
        assert.ok(
          bytes <= MAX_MODULE_BYTES,
          `${file} is ${(bytes / 1024).toFixed(1)} KB (limit: ${MAX_MODULE_BYTES / 1024} KB)`
        );
      });

      it('makes no external network requests or imports', () => {
        assert.doesNotMatch(source, /\bfetch\s*\(/, `${file} should not call fetch()`);
        assert.doesNotMatch(source, /XMLHttpRequest/, `${file} should not use XMLHttpRequest`);
        assert.doesNotMatch(source, /https?:\/\//, `${file} should not reference external URLs`);
      });

      it('defines staticT for prefers-reduced-motion support', () => {
        assert.match(source, /\bstaticT\s*:/, `${file} must define staticT for reduced motion`);
      });

      it('keeps raymarching shaders at pixel >= 2 (no pixel: 1 on 3D raymarchers)', () => {
        const usesRaymarch = /\bMARCH\b/.test(source) || /\bmh\s*\(/.test(source);
        if (usesRaymarch) {
          assert.doesNotMatch(
            source,
            /\bpixel\s*:\s*1\b/,
            `${file} uses raymarching (MARCH/mh) and must not set pixel: 1`
          );
        }
      });

      it(`keeps GLSL loop bounds <= ${MAX_GLSL_LOOP_ITERATIONS} and avoids nested raymarching`, () => {
        // Extract GLSL shader template strings (arguments to mkProg)
        const glslLoopRe = /for\s*\(\s*int\s+\w+\s*=\s*\d+\s*;\s*\w+\s*<=?\s*(\d+)/g;
        let match;
        while ((match = glslLoopRe.exec(source)) !== null) {
          const bound = Number(match[1]);
          assert.ok(
            bound <= MAX_GLSL_LOOP_ITERATIONS,
            `${file} has GLSL loop bound ${bound} > ${MAX_GLSL_LOOP_ITERATIONS}`
          );
        }

        // Flag nested raymarch calls inside a GLSL for-loop body
        const nestedRaymarchRe = /for\s*\(\s*int\b[^)]*\)\s*\{[^}]*\bmh\s*\(/;
        assert.doesNotMatch(
          source,
          nestedRaymarchRe,
          `${file} must not call mh() inside a GLSL loop`
        );
      });

      it('normalizes UV coordinates by min(R.x, R.y) so portrait viewports do not clip', () => {
        const isWebGL = /\bmkProg\s*\(/.test(source);
        if (isWebGL) {
          assert.match(
            source,
            /\bmin\s*\(\s*R\.x\s*,\s*R\.y\s*\)/,
            `${file} must normalize shader UVs using min(R.x, R.y) to stay framed on narrow/tall viewports`
          );
          assert.doesNotMatch(
            source,
            /\bvec2\s+uv\s*=\s*\([^)]*-\s*R\s*\)\s*\/\s*R\.y\b/,
            `${file} must not normalize uv solely by R.y (clips horizontally when canvas width < height)`
          );
        }
      });
    });
  }
});
