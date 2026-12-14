// Seed: demoscene — Genuine 270-byte MS-DOS Mode 13h .COM intro ("Memories" tribute)
// running on an inline 16-bit x86 real-mode CPU + VGA DAC/framebuffer emulator.
// Source: scripts/dos/build-memories.mjs -> scripts/dos/memories.com (270 bytes)

const COM_B64 =
  'sBPNEGgAoAe6yAMxwO5CMduI2CQ/9sNAdAI0P4jEwOgD7ojg0OjuiODQ6ADg0Oju/sN13THtutoD7KgIdPtFMf++zv+5sP+J6MHoByQDdCs8AXRjPAJ0SYnIAfAB6InLKfMp6zHYicOJyPfpicKJ8PfuAdDB6AYB2OtyifOF23kC99uDwwiJyMHgBpn3+1C4AAQx0vfzAegB6Fox0CQ/60yJyAHoifMp6zHYicsp8wHrIdgkP+s2icj36YnDifD37gHDwesGg8MGuAAEMdL38wHoAehQifOF23kC99uDwwiJyMHgBZn3+1ox0CQ/iMQmiYVAAatBg/lQfQPpSf+Bx0ABRoP+Mn0D6Tn/6Sj/';

function createDosVm(comBytes) {
  const mem = new Uint8Array(65536);
  const vga = new Uint8Array(64000);
  const rgb = new Uint8Array(64000 * 3);
  const pal = new Uint8Array(768);
  // 8 16-bit regs: 0=AX,1=CX,2=DX,3=BX,4=SP,5=BP,6=SI,7=DI
  const r = new Uint16Array(8);
  let ip = 0x0100, es = 0, zf = 0, sf = 0, of = 0, cf = 0;
  let dacIdx = 0, dacComp = 0, inVblank = 0;

  const r8 = (i) => (i < 4 ? r[i] & 255 : (r[i - 4] >> 8) & 255);
  const w8 = (i, v) => { v &= 255; if (i < 4) r[i] = (r[i] & 0xff00) | v; else r[i - 4] = (r[i - 4] & 255) | (v << 8); };
  const s16 = (v) => (v << 16) >> 16;
  const s8 = (v) => (v << 24) >> 24;
  const u16 = () => { const v = mem[ip] | (mem[ip + 1] << 8); ip = (ip + 2) & 0xffff; return v; };
  const push = (v) => { r[4] = (r[4] - 2) & 0xffff; mem[r[4]] = v & 255; mem[(r[4] + 1) & 0xffff] = (v >> 8) & 255; };
  const pop = () => { const v = mem[r[4]] | (mem[(r[4] + 1) & 0xffff] << 8); r[4] = (r[4] + 2) & 0xffff; return v; };

  const fl8 = (v) => { v &= 255; zf = v ? 0 : 1; sf = v >> 7; of = cf = 0; return v; };
  const fl16 = (v) => { v &= 0xffff; zf = v ? 0 : 1; sf = v >> 15; of = cf = 0; return v; };
  const sub16 = (a, b) => {
    const res = (a - b) & 0xffff;
    cf = a < b ? 1 : 0;
    zf = res ? 0 : 1;
    sf = res >> 15;
    of = ((a ^ b) & (a ^ res) & 0x8000) ? 1 : 0;
    return res;
  };
  const add16 = (a, b) => {
    const t = a + b;
    cf = t > 0xffff ? 1 : 0;
    const res = t & 0xffff;
    zf = res ? 0 : 1;
    sf = res >> 15;
    of = (~(a ^ b) & (a ^ res) & 0x8000) ? 1 : 0;
    return res;
  };

  const reset = () => {
    mem.fill(0); vga.fill(0); pal.fill(0);
    mem.set(comBytes, 0x0100);
    r.fill(0); r[4] = 0xfffe;
    ip = 0x0100; es = 0; zf = sf = of = cf = 0;
    dacIdx = dacComp = inVblank = 0;
  };

  // Run until VGA vsync (IN AL, 0x03DA) completes a full frame
  const stepFrame = () => {
    inVblank = 1; // let the frame-start vsync pass immediately
    let guard = 600000;
    let drew = false;
    while (guard-- > 0) {
      let segEs = false;
      let op = mem[ip++];
      if (op === 0x26) { segEs = true; op = mem[ip++]; }

      if (op >= 0xb0 && op <= 0xb7) { w8(op - 0xb0, mem[ip++]); continue; }
      if (op >= 0xb8 && op <= 0xbf) { r[op - 0xb8] = u16(); continue; }
      if (op >= 0x40 && op <= 0x47) { const i = op - 0x40; r[i] = add16(r[i], 1); continue; }
      if (op >= 0x48 && op <= 0x4f) { const i = op - 0x48; r[i] = sub16(r[i], 1); continue; }
      if (op >= 0x50 && op <= 0x57) { push(r[op - 0x50]); continue; }
      if (op >= 0x58 && op <= 0x5f) { r[op - 0x58] = pop(); continue; }

      switch (op) {
        case 0x68: push(u16()); break;
        case 0x07: es = pop(); break;
        case 0xcd: ip++; break; // INT 10h (Mode 13h)
        case 0x99: r[2] = (r[0] & 0x8000) ? 0xffff : 0; break; // CWD
        case 0xab: { // STOSW -> ES:[DI]
          const di = r[7];
          if (es === 0xa000 && di < 63999) { vga[di] = r[0] & 255; vga[di + 1] = r[0] >> 8; drew = true; }
          r[7] = (di + 2) & 0xffff;
          break;
        }
        case 0xee: { // OUT DX, AL
          const dx = r[2], al = r[0] & 255;
          if (dx === 0x03c8) { dacIdx = al; dacComp = 0; }
          else if (dx === 0x03c9) {
            pal[dacIdx * 3 + dacComp] = (al & 63) * 4;
            if (++dacComp === 3) { dacComp = 0; dacIdx = (dacIdx + 1) & 255; }
          }
          break;
        }
        case 0xec: { // IN AL, DX
          if (r[2] === 0x03da) {
            if (drew) { ip--; return; } // End of rendered frame!
            w8(0, inVblank ? 8 : 0);
            inVblank = 0;
          } else w8(0, 0);
          break;
        }
        case 0xeb: ip = (ip + 1 + s8(mem[ip])) & 0xffff; break;
        case 0xe9: { const d = s16(u16()); ip = (ip + d) & 0xffff; break; }
        case 0x74: { const d = s8(mem[ip++]); if (zf) ip = (ip + d) & 0xffff; break; }
        case 0x75: { const d = s8(mem[ip++]); if (!zf) ip = (ip + d) & 0xffff; break; }
        case 0x79: { const d = s8(mem[ip++]); if (!sf) ip = (ip + d) & 0xffff; break; }
        case 0x7c: { const d = s8(mem[ip++]); if (sf !== of) ip = (ip + d) & 0xffff; break; }
        case 0x7d: { const d = s8(mem[ip++]); if (sf === of) ip = (ip + d) & 0xffff; break; }
        case 0x24: w8(0, fl8(r8(0) & mem[ip++])); break;
        case 0x34: w8(0, fl8(r8(0) ^ mem[ip++])); break;
        case 0x3c: { const a = r8(0), b = mem[ip++]; const res = (a - b) & 255; zf = res ? 0 : 1; sf = res >> 7; cf = a < b ? 1 : 0; of = ((a ^ b) & (a ^ res) & 128) ? 1 : 0; break; }
        case 0xa8: fl8(r8(0) & mem[ip++]); break;
        case 0x00: { const m = mem[ip++]; const rm = m & 7, reg = (m >> 3) & 7; w8(rm, fl8(r8(rm) + r8(reg))); break; }
        case 0x01: { const m = mem[ip++]; const rm = m & 7, reg = (m >> 3) & 7; r[rm] = add16(r[rm], r[reg]); break; }
        case 0x21: { const m = mem[ip++]; const rm = m & 7, reg = (m >> 3) & 7; r[rm] = fl16(r[rm] & r[reg]); break; }
        case 0x29: { const m = mem[ip++]; const rm = m & 7, reg = (m >> 3) & 7; r[rm] = sub16(r[rm], r[reg]); break; }
        case 0x31: { const m = mem[ip++]; const rm = m & 7, reg = (m >> 3) & 7; r[rm] = fl16(r[rm] ^ r[reg]); break; }
        case 0x85: { const m = mem[ip++]; const rm = m & 7, reg = (m >> 3) & 7; fl16(r[rm] & r[reg]); break; }
        case 0x88: { const m = mem[ip++]; w8(m & 7, r8((m >> 3) & 7)); break; }
        case 0x89: {
          const m = mem[ip++], mod = m >> 6, reg = (m >> 3) & 7, rm = m & 7;
          if (mod === 3) r[rm] = r[reg];
          else if (mod === 2 && rm === 5) { // [DI + disp16]
            const addr = (r[7] + s16(u16())) & 0xffff;
            if (segEs && es === 0xa000 && addr < 63999) { vga[addr] = r[reg] & 255; vga[addr + 1] = r[reg] >> 8; }
          }
          break;
        }
        case 0x81: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7, imm = u16();
          if (ext === 0) r[rm] = add16(r[rm], imm);
          else if (ext === 5) r[rm] = sub16(r[rm], imm);
          else if (ext === 7) sub16(r[rm], imm);
          break;
        }
        case 0x83: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7, imm = s8(mem[ip++]) & 0xffff;
          if (ext === 0) r[rm] = add16(r[rm], imm);
          else if (ext === 5) r[rm] = sub16(r[rm], imm);
          else if (ext === 7) sub16(r[rm], imm);
          break;
        }
        case 0xc0: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7, cnt = mem[ip++] & 31;
          if (ext === 4) w8(rm, fl8(r8(rm) << cnt));
          else if (ext === 5) w8(rm, fl8(r8(rm) >>> cnt));
          break;
        }
        case 0xc1: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7, cnt = mem[ip++] & 31;
          if (ext === 4) r[rm] = fl16(r[rm] << cnt);
          else if (ext === 5) r[rm] = fl16(r[rm] >>> cnt);
          break;
        }
        case 0xd0: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7;
          if (ext === 4) w8(rm, fl8(r8(rm) << 1));
          else if (ext === 5) w8(rm, fl8(r8(rm) >>> 1));
          break;
        }
        case 0xf6: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7;
          if (ext === 0) fl8(r8(rm) & mem[ip++]);
          break;
        }
        case 0xf7: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7;
          if (ext === 3) r[rm] = sub16(0, r[rm]);
          else if (ext === 5) { const p = s16(r[0]) * s16(r[rm]); r[0] = p & 0xffff; r[2] = (p >>> 16) & 0xffff; }
          else if (ext === 6) { const dv = r[rm] || 1, num = ((r[2] << 16) | r[0]) >>> 0; r[0] = (num / dv) & 0xffff; r[2] = (num % dv) & 0xffff; }
          else if (ext === 7) { const dv = s16(r[rm]) || 1, num = (s16(r[2]) << 16) | r[0]; r[0] = Math.trunc(num / dv) & 0xffff; r[2] = (num % dv) & 0xffff; }
          break;
        }
        case 0xfe: {
          const m = mem[ip++], rm = m & 7, ext = (m >> 3) & 7;
          if (ext === 0) w8(rm, fl8(r8(rm) + 1));
          else if (ext === 1) w8(rm, fl8(r8(rm) - 1));
          break;
        }
      }
    }
  };

  const toRgb = () => {
    for (let i = 0; i < 64000; i++) {
      const c = vga[i] * 3, o = i * 3;
      rgb[o] = pal[c]; rgb[o + 1] = pal[c + 1]; rgb[o + 2] = pal[c + 2];
    }
    return rgb;
  };

  reset();
  return { reset, stepFrame, toRgb };
}

export const make = ({ gl, mkProg, mkTex, PRE }) => {
  const bin = atob(COM_B64), com = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) com[i] = bin.charCodeAt(i);
  const dos = createDosVm(com);
  let simFrame = 0, stillDone = false;

  const vgaTex = mkTex(1, gl.NEAREST, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 320, 200, 0, gl.RGB, gl.UNSIGNED_BYTE, dos.toRgb());

  const prog = mkProg(PRE + `
uniform sampler2D V;
void main(){
  float m=min(R.x,R.y);
  // Full-bleed cover of the 320x200 VGA Mode 13h framebuffer
  float s=max(R.x/320.,R.y/200.);
  vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);
  vec2 vuv=((p-R*.5)/s+vec2(160.,100.))/vec2(320.,200.);
  vec3 bg=texture2D(V,clamp(vuv,0.,1.)).rgb;
  // Subtle VGA CRT scanlines
  bg*=.88+.12*sin(gl_FragCoord.y*3.14159);
  // Crisp retina Speedshop S-logo from core.js SDF (D)
  vec2 uv=(2.*gl_FragCoord.xy-R)/m;
  float d=sd2(uv*1.55);
  float sh=sd2((uv+vec2(-.035,.035))*1.55);
  vec3 col=mix(bg,vec3(0.),smoothstep(.04,-.02,sh)*.75);
  col=mix(col,vec3(1.),smoothstep(.015,-.015,d));
  gl_FragColor=vec4(col,1.);
}`);

  gl.useProgram(prog);
  const upload = () => {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, vgaTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 320, 200, gl.RGB, gl.UNSIGNED_BYTE, dos.toRgb());
  };

  return {
    pixel: 1,
    staticT: 0.8,
    resize(W, H) {
      gl.uniform2f(prog.u.R, W, H);
      gl.uniform1i(prog.u.D, 0);
      gl.uniform1i(prog.u.V, 1);
    },
    draw(t, still) {
      if (still) {
        if (!stillDone) {
          dos.reset();
          for (let i = 0, n = Math.max(1, Math.round(t * 30)); i < n; i++) dos.stepFrame();
          upload();
          stillDone = true;
        }
      } else {
        const target = Math.floor(t * 30) + 1;
        const steps = Math.min(2, Math.max(0, target - simFrame));
        if (steps > 0) {
          for (let i = 0; i < steps; i++) dos.stepFrame();
          simFrame = target;
          upload();
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
};
