#!/usr/bin/env node
// Captures the 6 reusable Speedshop WebGL shader loops (excluding signal)
// at 470x630 into assets/og-viz/<name>.mp4 so build-time OG video compositing
// requires only ffmpeg (no Chromium/WebGL needed in CI).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const repoRoot = path.resolve(import.meta.dirname, '..');
const outDir = path.join(repoRoot, 'assets/og-viz');

export const OG_VIZ_NAMES = ['dazzle', 'xerox', 'copper', 'ansi', 'rave', 'tunnel'];

// Exact per-shader start timestamps where the 3D S-logo faces perpendicular to the camera (angle = 0 mod 2π)
const START_TIME_BY_VIZ = {
  dazzle: (2 * Math.PI) / 0.3,
  xerox: 0,
  ansi: 0.4 / 0.35,
  copper: (12 * Math.PI - 0.35) / 0.42,
  rave: 2,
  tunnel: 2,
};

const WIDTH = 470;
const HEIGHT = 630;
const FPS = 20;
const DURATION_SECONDS = 4;
const TOTAL_FRAMES = FPS * DURATION_SECONDS;

async function captureShader(browser, coreSrc, vizName) {
  const vizSrc = fs.readFileSync(path.join(repoRoot, `assets/js/viz/${vizName}.js`), 'utf8');
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.emulateMedia({ colorScheme: 'dark' });

  const strippedCore = coreSrc.replace(/export\s+const\s+boot[\s\S]*$/, '');
  const strippedViz = vizSrc.replace(/export\s+const\s+make\s*=/, 'const makeViz =');

  await page.setContent(
    `<!doctype html><html><body style="margin:0;overflow:hidden;background:#000;"><canvas id="c" width="${WIDTH}" height="${HEIGHT}" style="width:${WIDTH}px;height:${HEIGHT}px;display:block;"></canvas></body></html>`
  );

  await page.evaluate(
    ({ coreCode, vizCode, w, h }) => {
      const bootScript = document.createElement('script');
      bootScript.textContent = `
        (() => {
          ${coreCode}
          ${vizCode}
          const canvas = document.getElementById('c');
          const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
          const compile = (type, src) => {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            return sh;
          };
          const vs = compile(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}');
          gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
          const mkProg = (fs) => {
            const pr = gl.createProgram();
            gl.attachShader(pr, vs);
            gl.attachShader(pr, compile(gl.FRAGMENT_SHADER, fs));
            gl.linkProgram(pr);
            const at = gl.getAttribLocation(pr, 'p');
            gl.enableVertexAttribArray(at);
            gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
            pr.u = {};
            for (let i = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i -= 1) {
              const nm = gl.getActiveUniform(pr, i).name;
              pr.u[nm] = gl.getUniformLocation(pr, nm);
            }
            return pr;
          };
          const mkTex = (unit, filt, wrap) => {
            const tex = gl.createTexture();
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
            return tex;
          };
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          const mkSDF = (unit, spread) => {
            mkTex(unit, gl.LINEAR, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, buildSDF(spread));
          };
          mkSDF(0, 40);
          const viz = makeViz({ canvas, gl, mkProg, mkTex, mkSDF, PRE, MARCH, SH });
          gl.viewport(0, 0, ${w}, ${h});
          viz.resize(${w}, ${h});
          window.__drawAt = (t) => {
            viz.draw(t, false);
            gl.finish();
            const px = new Uint8Array(${w} * ${h} * 4);
            gl.readPixels(0, 0, ${w}, ${h}, gl.RGBA, gl.UNSIGNED_BYTE, px);
            let bin = '';
            const chunk = 0x80_00;
            for (let i = 0; i < px.length; i += chunk) {
              bin += String.fromCharCode(...px.subarray(i, i + chunk));
            }
            return btoa(bin);
          };
        })();
      `;
      document.body.appendChild(bootScript);
    },
    { coreCode: strippedCore, vizCode: strippedViz, w: WIDTH, h: HEIGHT }
  );

  const outMp4 = path.join(outDir, `${vizName}.mp4`);
  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${WIDTH}x${HEIGHT}`,
      '-r',
      String(FPS),
      '-i',
      'pipe:0',
      '-vf',
      'vflip',
      '-c:v',
      'libx264',
      '-profile:v',
      'main',
      '-level',
      '4.0',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '23',
      '-maxrate',
      '900k',
      '-bufsize',
      '1800k',
      '-movflags',
      '+faststart',
      '-an',
      outMp4,
    ],
    { stdio: ['pipe', 'ignore', 'ignore'] }
  );

  const startTime = START_TIME_BY_VIZ[vizName] ?? 0;
  for (let i = 0; i < TOTAL_FRAMES; i += 1) {
    const b64 = await page.evaluate((t) => window.__drawAt(t), startTime + i / FPS);
    ff.stdin.write(Buffer.from(b64, 'base64'));
  }
  ff.stdin.end();
  await new Promise((resolve, reject) => {
    ff.on('exit', (code) => {
      if (code === 0) {
        resolve(undefined);
      } else {
        reject(new Error(`ffmpeg exited with code ${code} while capturing ${vizName}`));
      }
    });
  });

  await page.close();
  return outMp4;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync(outDir, { recursive: true });
  const requested = process.argv.slice(2).filter((name) => OG_VIZ_NAMES.includes(name));
  const targets = requested.length > 0 ? requested : OG_VIZ_NAMES;
  const coreSrc = fs.readFileSync(path.join(repoRoot, 'assets/js/viz/core.js'), 'utf8');
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    for (const vizName of targets) {
      const t0 = performance.now();
      const outMp4 = await captureShader(browser, coreSrc, vizName);
      const kb = (fs.statSync(outMp4).size / 1024).toFixed(0);
      console.log(`Captured ${vizName}.mp4 -> ${kb} KB (${(performance.now() - t0).toFixed(0)}ms)`);
    }
  } finally {
    await browser.close();
  }
}
