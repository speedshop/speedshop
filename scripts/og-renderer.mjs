import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const RENDERER_VERSION = 'hofmann-v3';

const WORDMARK_RATIO = 1150 / 190;
const S_MARK_RATIO = 72.488991 / 60.40749;
const TRACKING_EM = -0.045;
const LINE_HEIGHT = 0.9;

function parseOpenTypeTables(buf) {
  const sig = buf.toString('ascii', 0, 4);
  const tables = {};

  if (sig === 'wOFF') {
    const numTables = buf.readUInt16BE(12);
    for (let i = 0; i < numTables; i += 1) {
      const off = 44 + i * 20;
      const tag = buf.toString('ascii', off, off + 4);
      const offset = buf.readUInt32BE(off + 4);
      const compLen = buf.readUInt32BE(off + 8);
      const origLen = buf.readUInt32BE(off + 12);
      const slice = buf.subarray(offset, offset + compLen);
      tables[tag] = compLen < origLen ? zlib.inflateSync(slice) : slice;
    }
    return tables;
  }

  // Raw SFNT (OTF / TTF: "OTTO", 0x00010000, or "true")
  const numTables = buf.readUInt16BE(4);
  for (let i = 0; i < numTables; i += 1) {
    const off = 12 + i * 16;
    const tag = buf.toString('ascii', off, off + 4);
    const offset = buf.readUInt32BE(off + 8);
    const length = buf.readUInt32BE(off + 12);
    tables[tag] = buf.subarray(offset, offset + length);
  }
  return tables;
}

export function loadFontMetrics(fontBuf) {
  const tables = parseOpenTypeTables(fontBuf);
  if (!tables.head || !tables.hhea || !tables.hmtx || !tables.cmap) {
    throw new Error('OG font is missing required OpenType tables (head, hhea, hmtx, cmap).');
  }

  const unitsPerEm = tables.head.readUInt16BE(18);
  const numHMetrics = tables.hhea.readUInt16BE(34);
  const hmtx = tables.hmtx;
  const advances = new Array(numHMetrics);
  for (let i = 0; i < numHMetrics; i += 1) {
    advances[i] = hmtx.readUInt16BE(i * 4);
  }
  const fallbackAdvance = advances.at(-1) ?? Math.round(unitsPerEm * 0.6);

  const cmap = tables.cmap;
  const numSub = cmap.readUInt16BE(2);
  let subOff = 0;
  let fmt = 0;
  for (let i = 0; i < numSub; i += 1) {
    const pid = cmap.readUInt16BE(4 + i * 8);
    const eid = cmap.readUInt16BE(6 + i * 8);
    const off = cmap.readUInt32BE(8 + i * 8);
    const f = cmap.readUInt16BE(off);
    if ((pid === 3 && eid === 10 && f === 12) || (pid === 0 && f === 12)) {
      subOff = off;
      fmt = 12;
      break;
    }
    if ((pid === 3 && eid === 1 && f === 4) || (pid === 0 && f === 4)) {
      subOff = off;
      fmt = 4;
    }
  }

  const charToGlyph = new Map();
  if (fmt === 12) {
    const nGroups = cmap.readUInt32BE(subOff + 12);
    for (let i = 0; i < nGroups; i += 1) {
      const start = cmap.readUInt32BE(subOff + 16 + i * 12);
      const end = cmap.readUInt32BE(subOff + 20 + i * 12);
      const gid = cmap.readUInt32BE(subOff + 24 + i * 12);
      for (let cp = start; cp <= end; cp += 1) {
        charToGlyph.set(cp, gid + (cp - start));
      }
    }
  } else if (fmt === 4) {
    const segCount = cmap.readUInt16BE(subOff + 6) / 2;
    const endOff = subOff + 14;
    const startOff = endOff + segCount * 2 + 2;
    const deltaOff = startOff + segCount * 2;
    const rangeOff = deltaOff + segCount * 2;
    for (let i = 0; i < segCount; i += 1) {
      const end = cmap.readUInt16BE(endOff + i * 2);
      const start = cmap.readUInt16BE(startOff + i * 2);
      const delta = cmap.readInt16BE(deltaOff + i * 2);
      const ro = cmap.readUInt16BE(rangeOff + i * 2);
      if (start === 0xff_ff) {
        break;
      }
      for (let cp = start; cp <= end; cp += 1) {
        let gid;
        if (ro === 0) {
          gid = (cp + delta) & 0xff_ff;
        } else {
          const idx = rangeOff + i * 2 + ro + (cp - start) * 2;
          gid = cmap.readUInt16BE(idx);
          if (gid !== 0) {
            gid = (gid + delta) & 0xff_ff;
          }
        }
        charToGlyph.set(cp, gid);
      }
    }
  }

  const spaceGid = charToGlyph.get(32) ?? 0;
  const spaceAdv = spaceGid < advances.length ? advances[spaceGid] : Math.round(unitsPerEm * 0.28);

  return {
    unitsPerEm,
    measureText(str, fontSize, trackingEm = TRACKING_EM) {
      let width = 0;
      const chars = Array.from(str);
      for (let i = 0; i < chars.length; i += 1) {
        const gid = charToGlyph.get(chars[i].codePointAt(0) ?? 32) ?? 0;
        const adv = gid < advances.length ? advances[gid] : fallbackAdvance;
        width += (adv / unitsPerEm) * fontSize;
        if (i < chars.length - 1) {
          width += trackingEm * fontSize;
        }
      }
      return width;
    },
    measureSpace(fontSize) {
      return (spaceAdv / unitsPerEm) * fontSize + TRACKING_EM * fontSize;
    },
  };
}

export function computeHeadlineLayout(text, boxW, boxH, metrics, options = {}) {
  const minPx = options.minPx ?? 40;
  const maxPx = options.maxPx ?? 248;
  const lineHeight = options.lineHeight ?? LINE_HEIGHT;
  const trackingEm = options.trackingEm ?? TRACKING_EM;
  const safeW = boxW * 0.94;
  const paragraphs = String(text || '')
    .trim()
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return { fontSize: minPx, lines: ['Speedshop'] };
  }

  const layoutAt = (fontSize) => {
    const spaceW = Math.max(metrics.measureSpace(fontSize), fontSize * 0.2);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      let current = '';
      let currentW = 0;

      for (const word of words) {
        const wordW = metrics.measureText(word, fontSize, trackingEm);
        if (wordW > safeW) {
          return null;
        }
        if (!current) {
          current = word;
          currentW = wordW;
        } else if (currentW + spaceW + wordW <= safeW) {
          current = `${current} ${word}`;
          currentW = metrics.measureText(current, fontSize, trackingEm);
        } else {
          lines.push(current);
          current = word;
          currentW = wordW;
        }
      }
      if (current) {
        lines.push(current);
      }
    }

    const totalH = (lines.length - 1) * fontSize * lineHeight + fontSize * 1.08;
    return totalH <= boxH ? lines : null;
  };

  let lo = minPx;
  let hi = maxPx;
  let bestSize = minPx;
  let bestLines = paragraphs;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const fitted = layoutAt(mid);
    if (fitted) {
      bestSize = mid;
      bestLines = fitted;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return { fontSize: bestSize, lines: bestLines };
}

export function computeMaxFontSize(text, boxW, boxH, metrics, options = {}) {
  return computeHeadlineLayout(text, boxW, boxH, metrics, options).fontSize;
}

export function resolveOgFontPath(repoRoot) {
  const envPath = process.env.OG_FONT_PATH;
  if (envPath) {
    const resolved = path.isAbsolute(envPath) ? envPath : path.resolve(repoRoot, envPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`OG_FONT_PATH does not exist: ${resolved}`);
    }
    return resolved;
  }

  for (const candidate of [
    '.fonts/og-display.otf',
    '.fonts/og-display.ttf',
    '.fonts/og-display.woff',
  ]) {
    const full = path.join(repoRoot, candidate);
    if (fs.existsSync(full)) {
      return full;
    }
  }

  const bundled = path.join(repoRoot, 'assets/fonts/texgyreheros-bold.otf');
  if (!fs.existsSync(bundled)) {
    throw new Error(`Missing bundled OG font: ${bundled}`);
  }
  return bundled;
}

function svgToDataUri(svgContent, color) {
  const colored = svgContent
    .replaceAll(/<style>[\s\S]*?<\/style>/g, '')
    .replaceAll('fill="currentColor"', `fill="${color}"`)
    .replace(/<svg\b([^>]*)>/, (tag, attrs) =>
      /\bfill=/.test(attrs) ? tag : `<svg${attrs} fill="${color}">`
    );
  return `data:image/svg+xml;base64,${Buffer.from(colored, 'utf8').toString('base64')}`;
}

function imageFileToDataUri(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const mimeByExt = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
  };
  const mime = mimeByExt[ext];
  if (!mime) {
    throw new Error(`Unsupported OG image format (${ext}) for ${absPath}`);
  }
  const buf = fs.readFileSync(absPath);
  return {
    dataUri: `data:${mime};base64,${buf.toString('base64')}`,
    hash: createHash('sha256').update(buf).digest('hex').slice(0, 16),
  };
}

export function createOgRenderer(repoRoot) {
  const fontPath = resolveOgFontPath(repoRoot);
  const fontData = fs.readFileSync(fontPath);
  const fontHash = createHash('sha256').update(fontData).digest('hex').slice(0, 16);
  const metrics = loadFontMetrics(fontData);

  const wordmarkRaw = fs
    .readFileSync(path.join(repoRoot, 'assets/icons/speedshop_wordmark.svg'), 'utf8')
    .trim();
  const sMarkRaw = fs
    .readFileSync(path.join(repoRoot, 'assets/icons/speedshop_s.svg'), 'utf8')
    .trim();

  const wordmarkWhiteUri = svgToDataUri(wordmarkRaw, '#FFFFFF');
  const sMarkWhiteUri = svgToDataUri(sMarkRaw, '#FFFFFF');
  const brandHash = createHash('sha256')
    .update(wordmarkWhiteUri)
    .update('\0')
    .update(sMarkWhiteUri)
    .digest('hex')
    .slice(0, 12);

  const cacheDir = path.join(repoRoot, '.og-cache');
  const imageCache = new Map();

  function loadImageAsset(relOrUrlPath) {
    if (!relOrUrlPath) {
      return null;
    }
    const cleanRel = relOrUrlPath.startsWith('/') ? relOrUrlPath.slice(1) : relOrUrlPath;
    const absPath = path.join(repoRoot, cleanRel);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      throw new Error(`OG image asset not found: ${relOrUrlPath}`);
    }
    const stat = fs.statSync(absPath);
    const cacheKey = `${absPath}:${stat.mtimeMs}:${stat.size}`;
    const cached = imageCache.get(cacheKey);
    if (cached) {
      return cached;
    }
    const loaded = imageFileToDataUri(absPath);
    imageCache.set(cacheKey, loaded);
    return loaded;
  }

  function buildElement({ title, imageAsset, imageFit, forceSplitWidth = false }) {
    const hasImg = Boolean(imageAsset);
    const rightW = hasImg || forceSplitWidth ? 470 : 370;
    const leftW = OG_WIDTH - rightW;
    const padX = 42;
    const safeZoneH = 520;
    const padTop = 24;
    const padBottom = 14;
    const boxW = leftW - padX * 2;
    const boxH = safeZoneH - padTop - padBottom;
    const { fontSize, lines } = computeHeadlineLayout(title, boxW, boxH, metrics);

    const rightPanel = hasImg
      ? {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              width: rightW,
              height: OG_HEIGHT,
              position: 'relative',
              backgroundColor: imageFit === 'contain' ? '#FFFFFF' : '#000000',
              borderLeft: '1px solid #E5E5E5',
              overflow: 'hidden',
              padding: imageFit === 'contain' ? 22 : 0,
              alignItems: 'center',
              justifyContent: 'center',
            },
            children: [
              {
                type: 'img',
                props: {
                  src: imageAsset.dataUri,
                  style: {
                    width: imageFit === 'contain' ? rightW - 44 : rightW,
                    height: imageFit === 'contain' ? OG_HEIGHT - 44 : OG_HEIGHT,
                    objectFit: imageFit,
                  },
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    position: 'absolute',
                    top: 20,
                    right: 20,
                    backgroundColor: '#000000',
                    padding: '9px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  children: {
                    type: 'img',
                    props: {
                      src: wordmarkWhiteUri,
                      width: Math.round(26 * WORDMARK_RATIO),
                      height: 26,
                    },
                  },
                },
              },
            ],
          },
        }
      : {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              width: rightW,
              height: OG_HEIGHT,
              backgroundColor: '#000000',
              position: 'relative',
              overflow: 'hidden',
            },
            children: [
              {
                type: 'img',
                props: {
                  src: wordmarkWhiteUri,
                  width: Math.round(30 * WORDMARK_RATIO),
                  height: 30,
                  style: {
                    position: 'absolute',
                    top: 32,
                    right: 32,
                  },
                },
              },
              {
                type: 'img',
                props: {
                  src: sMarkWhiteUri,
                  width: Math.round(395 * S_MARK_RATIO),
                  height: 395,
                  style: {
                    position: 'absolute',
                    right: -55,
                    bottom: -40,
                  },
                },
              },
            ],
          },
        };

    const element = {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          flexDirection: 'row',
          width: OG_WIDTH,
          height: OG_HEIGHT,
          backgroundColor: '#FFFFFF',
          color: '#000000',
          overflow: 'hidden',
        },
        children: [
          {
            type: 'div',
            props: {
              style: {
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start',
                width: leftW,
                height: OG_HEIGHT,
              },
              children: {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    width: leftW,
                    height: safeZoneH,
                    paddingTop: padTop,
                    paddingRight: padX,
                    paddingBottom: padBottom,
                    paddingLeft: padX,
                  },
                  children: {
                    type: 'div',
                    props: {
                      style: {
                        display: 'flex',
                        flexDirection: 'column',
                        width: boxW,
                        fontFamily: 'OGDisplay',
                        fontSize,
                        fontWeight: 700,
                        lineHeight: LINE_HEIGHT,
                        letterSpacing: `${TRACKING_EM}em`,
                        color: '#000000',
                      },
                      children: lines.map((line) => ({
                        type: 'div',
                        props: {
                          style: {
                            display: 'flex',
                            whiteSpace: 'nowrap',
                          },
                          children: line,
                        },
                      })),
                    },
                  },
                },
              },
            },
          },
          rightPanel,
        ],
      },
    };

    return { element, fontSize };
  }

  async function render({
    title,
    image = null,
    imageFit = 'cover',
    forceSplitWidth = false,
    useCache = true,
    includePixels = false,
  }) {
    const cleanTitle = String(title || 'Speedshop').trim() || 'Speedshop';
    const normalizedFit = imageFit === 'contain' ? 'contain' : 'cover';
    const imageAsset = image ? loadImageAsset(image) : null;

    const hash = createHash('sha256')
      .update(RENDERER_VERSION)
      .update('\0')
      .update(fontHash)
      .update('\0')
      .update(brandHash)
      .update('\0')
      .update(cleanTitle)
      .update('\0')
      .update(imageAsset ? imageAsset.hash : '')
      .update('\0')
      .update(normalizedFit)
      .update('\0')
      .update(forceSplitWidth ? 'split470' : 'auto')
      .digest('hex')
      .slice(0, 12);

    const { element, fontSize } = buildElement({
      title: cleanTitle,
      imageAsset,
      imageFit: normalizedFit,
      forceSplitWidth,
    });

    if (useCache) {
      fs.mkdirSync(cacheDir, { recursive: true });
      const cachedPath = path.join(cacheDir, `${hash}.png`);
      if (fs.existsSync(cachedPath)) {
        return {
          png: fs.readFileSync(cachedPath),
          hash,
          fontSize,
          cached: true,
        };
      }
    }

    const svg = await satori(element, {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts: [
        {
          name: 'OGDisplay',
          data: fontData,
          weight: 700,
          style: 'normal',
        },
      ],
    });

    const rendered = new Resvg(svg, {
      fitTo: { mode: 'width', value: OG_WIDTH },
    }).render();
    const png = rendered.asPng();

    if (useCache) {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(path.join(cacheDir, `${hash}.png`), png);
    }

    const result = { png, hash, fontSize, cached: false };
    if (includePixels) {
      result.pixels = rendered.pixels;
    }
    return result;
  }

  return {
    fontPath,
    fontHash,
    wordmarkWhiteUri,
    metrics,
    render,
  };
}
