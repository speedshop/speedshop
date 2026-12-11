import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  OG_HEIGHT,
  OG_WIDTH,
  computeHeadlineLayout,
  createOgRenderer,
} from '../../scripts/og-renderer.mjs';
import { OG_VIZ_NAMES, pickDefaultViz } from '../../scripts/og-video-renderer.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

function readPngDims(buf) {
  assert.equal(buf[0], 0x89);
  assert.equal(buf[1], 0x50);
  assert.equal(buf[2], 0x4e);
  assert.equal(buf[3], 0x47);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('OG image renderer & generated assets', () => {
  const renderer = createOgRenderer(repoRoot);

  it('auto-sizes short hooks larger than long titles and wraps cleanly without overflow', () => {
    const shortLayout = computeHeadlineLayout('Rails Made Fast.', 746, 482, renderer.metrics);
    const longLayout = computeHeadlineLayout(
      'Cybersecurity for Web Apps In 2027',
      746,
      482,
      renderer.metrics
    );
    assert.ok(shortLayout.fontSize > longLayout.fontSize);
    assert.ok(shortLayout.fontSize >= 140);
    assert.ok(longLayout.lines.length >= 2);

    const dotLayout = computeHeadlineLayout('STOP USING .count', 646, 482, renderer.metrics);
    assert.ok(dotLayout.lines.some((line) => line.includes('.count')));

    const manualBreak = computeHeadlineLayout('STOP\nUSING\n.count', 646, 482, renderer.metrics);
    assert.deepEqual(manualBreak.lines, ['STOP', 'USING', '.count']);
  });

  it('renders crisp 1200x630 PNGs for text-only and custom-image Hofmann cards', async () => {
    const textCard = await renderer.render({
      title: 'Rails Made Fast.',
      useCache: false,
      includePixels: true,
    });
    assert.deepEqual(readPngDims(textCard.png), { width: OG_WIDTH, height: OG_HEIGHT });
    assert.match(textCard.hash, /^[0-9a-f]{12}$/);

    const imgCard = await renderer.render({
      title: 'STOP USING .count',
      image: '/assets/posts/img/dirtythree.jpg',
      imageFit: 'contain',
      useCache: false,
      includePixels: true,
    });
    assert.deepEqual(readPngDims(imgCard.png), { width: OG_WIDTH, height: OG_HEIGHT });
    assert.notEqual(textCard.hash, imgCard.hash);

    // Ensure headline ink stays cleanly above X.com's bottom-left overlay pill (y <= 525)
    for (const card of [textCard, imgCard]) {
      let maxInkY = 0;
      for (let y = 0; y < OG_HEIGHT; y += 1) {
        for (let x = 0; x < 680; x += 2) {
          const idx = (y * OG_WIDTH + x) * 4;
          if (card.pixels[idx] < 128 && y > maxInkY) {
            maxInkY = y;
          }
        }
      }
      assert.ok(
        maxInkY <= 525,
        `expected headline ink maxY <= 525 (above X overlay pill), got ${maxInkY}`
      );
    }
  });

  it('generates a hashed 1200x630 PNG for every static route and blog post', async () => {
    const { OG_IMAGES } = await import('../../src/generated/og-images.ts');
    const entries = Object.values(OG_IMAGES);
    assert.ok(entries.length >= 36, `expected >= 36 OG entries, got ${entries.length}`);
    assert.ok(OG_IMAGES.home, 'missing home OG entry');
    assert.equal(OG_IMAGES.home.ogTitle, 'Rails Made Fast.');

    for (const entry of entries) {
      assert.equal(entry.width, OG_WIDTH);
      assert.equal(entry.height, OG_HEIGHT);
      assert.equal(entry.type, 'image/png');
      assert.match(entry.path, /^\/assets\/og\/[a-z0-9-]+\.[0-9a-f]{12}\.png$/);
      const diskPath = path.join(repoRoot, 'dist/client', entry.path.slice(1));
      assert.ok(fs.existsSync(diskPath), `missing built OG PNG: ${diskPath}`);
    }
  });

  it('excludes signal shader and builds valid <1MB og:video MP4s for Option A + Option B routes', async () => {
    assert.ok(!OG_VIZ_NAMES.includes('signal'), 'signal shader must be excluded from OG videos');
    assert.deepEqual(OG_VIZ_NAMES, ['dazzle', 'xerox', 'copper', 'ansi', 'rave', 'tunnel']);
    for (let i = 0; i < 30; i += 1) {
      assert.notEqual(pickDefaultViz(`route-${i}`), 'signal');
    }

    const { OG_IMAGES } = await import('../../src/generated/og-images.ts');
    const entries = Object.values(OG_IMAGES);
    let clipCount = 0;
    let vizCount = 0;

    for (const entry of entries) {
      assert.ok(entry.ogVideo, `missing ogVideo for ${entry.key}`);
      assert.match(entry.ogVideo, /^\/assets\/og\/[a-z0-9-]+\.[0-9a-f]{12}\.mp4$/);
      assert.ok(entry.ogVideoSource, `missing ogVideoSource for ${entry.key}`);
      assert.notEqual(entry.ogVideoSource, 'viz:signal', `signal must never be used (${entry.key})`);

      if (entry.ogVideoSource.startsWith('clip:')) {
        clipCount += 1;
      } else {
        assert.match(entry.ogVideoSource, /^viz:(dazzle|xerox|copper|ansi|rave|tunnel)$/);
        vizCount += 1;
      }

      const diskPath = path.join(repoRoot, 'dist/client', entry.ogVideo.slice(1));
      assert.ok(fs.existsSync(diskPath), `missing built OG MP4: ${diskPath}`);
      const mp4 = fs.readFileSync(diskPath);
      assert.equal(mp4.subarray(4, 8).toString('ascii'), 'ftyp', `invalid MP4 header: ${diskPath}`);
      assert.ok(
        mp4.length < 1_048_576,
        `expected ${entry.ogVideo} to be < 1 MB for iMessage/Discord/Telegram, got ${mp4.length} bytes`
      );
      assert.equal(entry.ogVideoBytes, mp4.length);
    }

    assert.ok(clipCount >= 10, `expected Option B post MP4 clips, got ${clipCount}`);
    assert.ok(vizCount >= 10, `expected Option A shader MP4s for non-clip routes, got ${vizCount}`);
  });
});
