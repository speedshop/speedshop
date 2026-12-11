import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';

export const OG_VIZ_NAMES = ['dazzle', 'xerox', 'copper', 'ansi', 'rave', 'tunnel'];
export const VIDEO_RENDERER_VERSION = 'hofmann-vid-v1';

const WORDMARK_RATIO = 1150 / 190;
const BADGE_HEIGHT = 44;
const BADGE_WORDMARK_H = 26;
const BADGE_WIDTH = Math.round(BADGE_WORDMARK_H * WORDMARK_RATIO) + 32;
const BADGE_X = 1200 - 20 - BADGE_WIDTH;
const BADGE_Y = 20;

export function pickDefaultViz(key) {
  const digest = createHash('sha256').update(String(key)).digest();
  return OG_VIZ_NAMES[digest[0] % OG_VIZ_NAMES.length];
}

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function createOgVideoRenderer(repoRoot, ogRenderer) {
  if (process.env.SKIP_OG_VIDEOS === '1') {
    return null;
  }
  if (!hasFfmpeg()) {
    throw new Error('ffmpeg is required to build OG videos (install ffmpeg or set SKIP_OG_VIDEOS=1)');
  }

  const cacheDir = path.join(repoRoot, '.og-cache');
  fs.mkdirSync(cacheDir, { recursive: true });

  const fileHashCache = new Map();
  function hashFile(absPath) {
    const stat = fs.statSync(absPath);
    const key = `${absPath}:${stat.mtimeMs}:${stat.size}`;
    const hit = fileHashCache.get(key);
    if (hit) {
      return hit;
    }
    const h = createHash('sha256').update(fs.readFileSync(absPath)).digest('hex').slice(0, 16);
    fileHashCache.set(key, h);
    return h;
  }

  let badgePathPromise = null;
  function ensureBadgePng() {
    if (badgePathPromise) {
      return badgePathPromise;
    }
    badgePathPromise = (async () => {
      const badgeHash = createHash('sha256')
        .update(VIDEO_RENDERER_VERSION)
        .update('\0')
        .update(ogRenderer.wordmarkWhiteUri)
        .digest('hex')
        .slice(0, 12);
      const badgeFile = path.join(cacheDir, `badge-${badgeHash}.png`);
      if (fs.existsSync(badgeFile)) {
        return { badgeFile, badgeHash };
      }

      const svg = await satori(
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              width: BADGE_WIDTH,
              height: BADGE_HEIGHT,
              backgroundColor: '#000000',
              alignItems: 'center',
              justifyContent: 'center',
            },
            children: {
              type: 'img',
              props: {
                src: ogRenderer.wordmarkWhiteUri,
                width: Math.round(BADGE_WORDMARK_H * WORDMARK_RATIO),
                height: BADGE_WORDMARK_H,
              },
            },
          },
        },
        { width: BADGE_WIDTH, height: BADGE_HEIGHT, fonts: [] }
      );

      const png = new Resvg(svg, { fitTo: { mode: 'width', value: BADGE_WIDTH } })
        .render()
        .asPng();
      fs.writeFileSync(badgeFile, png);
      return { badgeFile, badgeHash };
    })();
    return badgePathPromise;
  }

  async function renderVideo({ title, source, imageFit = 'cover', useCache = true }) {
    const normalizedFit = imageFit === 'contain' ? 'contain' : 'cover';

    let srcAbsPath;
    let sourceLabel;
    if (source.kind === 'clip') {
      const cleanRel = source.path.startsWith('/') ? source.path.slice(1) : source.path;
      srcAbsPath = path.join(repoRoot, cleanRel);
      if (!fs.existsSync(srcAbsPath) || !fs.statSync(srcAbsPath).isFile()) {
        throw new Error(`OG video clip not found: ${source.path}`);
      }
      sourceLabel = `clip:${path.basename(srcAbsPath)}`;
    } else {
      const vizName = OG_VIZ_NAMES.includes(source.name) ? source.name : OG_VIZ_NAMES[0];
      srcAbsPath = path.join(repoRoot, 'assets/og-viz', `${vizName}.mp4`);
      if (!fs.existsSync(srcAbsPath)) {
        throw new Error(`Missing captured shader loop: assets/og-viz/${vizName}.mp4 (run npm run og:capture-viz)`);
      }
      sourceLabel = `viz:${vizName}`;
    }

    // Render left 730px Hofmann card (forceSplitWidth ensures 730px text box even if static PNG was 830px)
    const base = await ogRenderer.render({
      title,
      image: null,
      forceSplitWidth: true,
      useCache: true,
    });

    const { badgeFile, badgeHash } = await ensureBadgePng();
    const srcHash = hashFile(srcAbsPath);

    const hash = createHash('sha256')
      .update(VIDEO_RENDERER_VERSION)
      .update('\0')
      .update(base.hash)
      .update('\0')
      .update(badgeHash)
      .update('\0')
      .update(srcHash)
      .update('\0')
      .update(source.kind)
      .update('\0')
      .update(normalizedFit)
      .digest('hex')
      .slice(0, 12);

    const cachedMp4 = path.join(cacheDir, `vid-${hash}.mp4`);
    if (useCache && fs.existsSync(cachedMp4)) {
      const mp4 = fs.readFileSync(cachedMp4);
      return { mp4, hash, sizeBytes: mp4.length, sourceLabel, cached: true };
    }

    const basePngFile = path.join(cacheDir, `${base.hash}.png`);
    if (!fs.existsSync(basePngFile)) {
      fs.writeFileSync(basePngFile, base.png);
    }

    const clipFilter =
      source.kind === 'viz'
        ? '[1:v]fps=20[clip]'
        : normalizedFit === 'contain'
          ? '[1:v]scale=426:586:force_original_aspect_ratio=decrease,pad=470:630:(ow-iw)/2:(oh-ih)/2:white,fps=20[clip]'
          : '[1:v]scale=470:630:force_original_aspect_ratio=increase,crop=470:630,fps=20[clip]';

    const filterComplex = `${clipFilter};[0:v][clip]overlay=730:0:shortest=1[tmp];[tmp][2:v]overlay=${BADGE_X}:${BADGE_Y}:shortest=1[out]`;

    const tmpOut = path.join(cacheDir, `vid-${hash}.tmp.mp4`);
    const ffmpegArgs = [
      '-y',
      '-loop',
      '1',
      '-i',
      basePngFile,
      ...(source.kind === 'clip' ? ['-stream_loop', '-1'] : []),
      '-i',
      srcAbsPath,
      '-loop',
      '1',
      '-i',
      badgeFile,
      '-filter_complex',
      filterComplex,
      '-map',
      '[out]',
      '-t',
      '4',
      '-c:v',
      'libx264',
      '-profile:v',
      'main',
      '-level',
      '4.0',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-crf',
      '26',
      '-maxrate',
      '850k',
      '-bufsize',
      '1700k',
      '-an',
      tmpOut,
    ];

    execFileSync('ffmpeg', ffmpegArgs, { stdio: 'pipe' });
    fs.renameSync(tmpOut, cachedMp4);

    const mp4 = fs.readFileSync(cachedMp4);
    return { mp4, hash, sizeBytes: mp4.length, sourceLabel, cached: false };
  }

  return { renderVideo };
}
