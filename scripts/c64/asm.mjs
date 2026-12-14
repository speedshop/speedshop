// Shared NMOS 6502 two-pass assembler and Speedshop S-logo geometry helpers.

const OPS = {
  ADC: { imm: 0x69, zp: 0x65, zpx: 0x75, abs: 0x6d, abx: 0x7d, aby: 0x79, izx: 0x61, izy: 0x71 },
  AND: { imm: 0x29, zp: 0x25, zpx: 0x35, abs: 0x2d, abx: 0x3d, aby: 0x39, izx: 0x21, izy: 0x31 },
  ASL: { acc: 0x0a, zp: 0x06, zpx: 0x16, abs: 0x0e, abx: 0x1e },
  BCC: { rel: 0x90 },
  BCS: { rel: 0xb0 },
  BEQ: { rel: 0xf0 },
  BIT: { zp: 0x24, abs: 0x2c },
  BMI: { rel: 0x30 },
  BNE: { rel: 0xd0 },
  BPL: { rel: 0x10 },
  BRK: { imp: 0x00 },
  BVC: { rel: 0x50 },
  BVS: { rel: 0x70 },
  CLC: { imp: 0x18 },
  CLD: { imp: 0xd8 },
  CLI: { imp: 0x58 },
  CLV: { imp: 0xb8 },
  CMP: { imm: 0xc9, zp: 0xc5, zpx: 0xd5, abs: 0xcd, abx: 0xdd, aby: 0xd9, izx: 0xc1, izy: 0xd1 },
  CPX: { imm: 0xe0, zp: 0xe4, abs: 0xec },
  CPY: { imm: 0xc0, zp: 0xc4, abs: 0xcc },
  DEC: { zp: 0xc6, zpx: 0xd6, abs: 0xce, abx: 0xde },
  DEX: { imp: 0xca },
  DEY: { imp: 0x88 },
  EOR: { imm: 0x49, zp: 0x45, zpx: 0x55, abs: 0x4d, abx: 0x5d, aby: 0x59, izx: 0x41, izy: 0x51 },
  INC: { zp: 0xe6, zpx: 0xf6, abs: 0xee, abx: 0xfe },
  INX: { imp: 0xe8 },
  INY: { imp: 0xc8 },
  JMP: { abs: 0x4c, ind: 0x6c },
  JSR: { abs: 0x20 },
  LDA: { imm: 0xa9, zp: 0xa5, zpx: 0xb5, abs: 0xad, abx: 0xbd, aby: 0xb9, izx: 0xa1, izy: 0xb1 },
  LDX: { imm: 0xa2, zp: 0xa6, zpy: 0xb6, abs: 0xae, aby: 0xbe },
  LDY: { imm: 0xa0, zp: 0xa4, zpx: 0xb4, abs: 0xac, abx: 0xbc },
  LSR: { acc: 0x4a, zp: 0x46, zpx: 0x56, abs: 0x4e, abx: 0x5e },
  NOP: { imp: 0xea },
  ORA: { imm: 0x09, zp: 0x05, zpx: 0x15, abs: 0x0d, abx: 0x1d, aby: 0x19, izx: 0x01, izy: 0x11 },
  PHA: { imp: 0x48 },
  PHP: { imp: 0x08 },
  PLA: { imp: 0x68 },
  PLP: { imp: 0x28 },
  ROL: { acc: 0x2a, zp: 0x26, zpx: 0x36, abs: 0x2e, abx: 0x3e },
  ROR: { acc: 0x6a, zp: 0x66, zpx: 0x76, abs: 0x6e, abx: 0x7e },
  RTI: { imp: 0x40 },
  RTS: { imp: 0x60 },
  SBC: { imm: 0xe9, zp: 0xe5, zpx: 0xf5, abs: 0xed, abx: 0xfd, aby: 0xf9, izx: 0xe1, izy: 0xf1 },
  SEC: { imp: 0x38 },
  SED: { imp: 0xf8 },
  SEI: { imp: 0x78 },
  STA: { zp: 0x85, zpx: 0x95, abs: 0x8d, abx: 0x9d, aby: 0x99, izx: 0x81, izy: 0x91 },
  STX: { zp: 0x86, zpy: 0x96, abs: 0x8e },
  STY: { zp: 0x84, zpx: 0x94, abs: 0x8c },
  TAX: { imp: 0xaa },
  TAY: { imp: 0xa8 },
  TSX: { imp: 0xba },
  TXA: { imp: 0x8a },
  TXS: { imp: 0x9a },
  TYA: { imp: 0x98 },
};

export class Assembler {
  constructor(origin = 0x08_01) {
    this.origin = origin;
    this.items = [];
  }

  label(name) {
    this.items.push({ kind: 'label', name });
  }

  org(addr) {
    this.items.push({ kind: 'org', addr });
  }

  bytes(...vals) {
    this.items.push({ kind: 'bytes', vals: vals.flat() });
  }

  // Standard Commodore BASIC v2 stub (`10 SYS 2064`) + .org $0810 + CIA/ROM init
  c64Header() {
    this.bytes(0x0b, 0x08, 0x0a, 0x00, 0x9e, 0x32, 0x30, 0x36, 0x34, 0x00, 0x00, 0x00);
    this.org(0x08_10);
    this.label('start');
    this.op('SEI', 'imp');
    this.op('CLD', 'imp');
    this.op('LDA', 'imm', 0x35);
    this.op('STA', 'zp', 0x01);
    this.op('LDA', 'imm', 0x7f);
    this.op('STA', 'abs', 0xdc_0d);
    this.op('STA', 'abs', 0xdd_0d);
    this.op('LDA', 'abs', 0xdc_0d);
    this.op('LDA', 'abs', 0xdd_0d);
    this.op('LDA', 'imm', 0x00);
    this.op('STA', 'abs', 0xd0_1a);
  }

  op(mnem, mode, arg = null) {
    const tbl = OPS[mnem];
    if (!tbl || tbl[mode] === undefined) {
      throw new Error(`Invalid instruction: ${mnem} ${mode}`);
    }
    this.items.push({ kind: 'op', mnem, mode, opcode: tbl[mode], arg });
  }

  evalArg(arg, labels) {
    if (typeof arg === 'number') {
      return arg;
    }
    if (typeof arg === 'function') {
      return arg(labels);
    }
    if (typeof arg === 'string') {
      if (labels.has(arg)) {
        return labels.get(arg);
      }
      throw new Error(`Unknown label: ${arg}`);
    }
    throw new Error(`Unsupported arg: ${arg}`);
  }

  instrSize(mode) {
    if (mode === 'imp' || mode === 'acc') {
      return 1;
    }
    if (
      mode === 'imm' ||
      mode === 'zp' ||
      mode === 'zpx' ||
      mode === 'zpy' ||
      mode === 'izx' ||
      mode === 'izy' ||
      mode === 'rel'
    ) {
      return 2;
    }
    return 3;
  }

  toPrg() {
    let pc = this.origin;
    let maxPc = this.origin;
    const labels = new Map();
    for (const it of this.items) {
      if (it.kind === 'label') {
        labels.set(it.name, pc);
      } else if (it.kind === 'org') {
        if (it.addr < pc) {
          throw new Error(`.org $${it.addr.toString(16)} < $${pc.toString(16)}`);
        }
        pc = it.addr;
      } else if (it.kind === 'bytes') {
        pc += it.vals.length;
      } else if (it.kind === 'op') {
        pc += this.instrSize(it.mode);
      }
      if (pc > maxPc) {
        maxPc = pc;
      }
    }
    const out = new Uint8Array(maxPc - this.origin);
    pc = this.origin;
    for (const it of this.items) {
      if (it.kind === 'label') {
        continue;
      }
      if (it.kind === 'org') {
        pc = it.addr;
      } else if (it.kind === 'bytes') {
        for (const v of it.vals) {
          out[pc - this.origin] = v & 0xff;
          pc++;
        }
      } else if (it.kind === 'op') {
        const size = this.instrSize(it.mode);
        out[pc - this.origin] = it.opcode;
        if (size === 2) {
          const val = this.evalArg(it.arg, labels);
          if (it.mode === 'rel') {
            const delta = val - (pc + 2);
            if (delta < -128 || delta > 127) {
              throw new Error(`Branch out of range (${delta}) at $${pc.toString(16)} to ${it.arg}`);
            }
            out[pc + 1 - this.origin] = delta & 0xff;
          } else {
            out[pc + 1 - this.origin] = val & 0xff;
          }
        } else if (size === 3) {
          const val = this.evalArg(it.arg, labels);
          out[pc + 1 - this.origin] = val & 0xff;
          out[pc + 2 - this.origin] = (val >> 8) & 0xff;
        }
        pc += size;
      }
    }
    const prg = new Uint8Array(2 + out.length);
    prg[0] = this.origin & 0xff;
    prg[1] = (this.origin >> 8) & 0xff;
    prg.set(out, 2);
    return prg;
  }
}

// Exact Speedshop S-logo membership test (matching assets/js/viz/core.js)
function createLogoTester() {
  const pts = [];
  const addCubic = (x0, y0, x1, y1, x2, y2, x3, y3, steps = 20) => {
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      pts.push([
        mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
        mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
      ]);
    }
  };
  let cx = 432.82;
  let cy = 936.54;
  pts.push([cx, cy]);
  const cRel = (dx1, dy1, dx2, dy2, dx, dy) => {
    addCubic(cx, cy, cx + dx1, cy + dy1, cx + dx2, cy + dy2, cx + dx, cy + dy);
    cx += dx;
    cy += dy;
  };
  const cAbs = (x1, y1, x2, y2, x, y) => {
    addCubic(cx, cy, x1, y1, x2, y2, x, y);
    cx = x;
    cy = y;
  };
  const lRel = (dx, dy) => {
    cx += dx;
    cy += dy;
    pts.push([cx, cy]);
  };
  cRel(8.66, -6.23, 26.27, -20.04, 37.37, -32.5);
  cRel(32.73, -37.1, 32.5, -76.64, -200.85, -394.57);
  cRel(-77.72, -106.03, -106.97, -168.72, -106.97, -231);
  cRel(17.2, -155.47, 144.9, -146, 218.96, -146);
  cRel(65, -0.8, 149.36, 0, 215.3, 0);
  lRel(-20.04, 14.2);
  cRel(-38.32, 26.4, -65, 54.18, -50.9, 97.78);
  cAbs(536, 275.2, 611, 388.67, 707.12, 518.67);
  cRel(107.4, 144.9, 139.5, 205.55, 143.56, 272.7);
  cRel(2.15, 120.8, -114.16, 156.14, -181.2, 156.28);
  pts.push([417.66, cy]);

  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    if (inside) {
      return true;
    }
    if (Math.hypot(x - 185.56, y - 777.98) <= 171.02) {
      return true;
    }
    return Math.hypot(x - 825.23, y - 302.02) <= 171.02;
  };
}

export const insideSpeedshopLogo = createLogoTester();

// Rasterize the Speedshop S-logo into 4 C64 24x21 hardware sprites (256 bytes)
export function buildSpeedshopSprites() {
  const W = 48;
  const H = 42;
  const bmp = new Uint8Array(W * H);
  const scale = 39 / 982;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      let hits = 0;
      for (let sy = 0; sy < 3; sy++) {
        for (let sx = 0; sx < 3; sx++) {
          const lx = (px + (sx + 0.5) / 3 - W / 2) / scale + 505.4;
          const ly = (py + (sy + 0.5) / 3 - H / 2) / scale + 540.5;
          if (insideSpeedshopLogo(lx, ly)) {
            hits++;
          }
        }
      }
      bmp[py * W + px] = hits >= 5 ? 1 : 0;
    }
  }
  const sprites = new Uint8Array(256);
  for (let sy = 0; sy < 2; sy++) {
    for (let sx = 0; sx < 2; sx++) {
      const base = (sy * 2 + sx) * 64;
      for (let row = 0; row < 21; row++) {
        for (let colByte = 0; colByte < 3; colByte++) {
          let b = 0;
          for (let bit = 0; bit < 8; bit++) {
            if (bmp[(sy * 21 + row) * W + (sx * 24 + colByte * 8 + bit)]) {
              b |= 1 << (7 - bit);
            }
          }
          sprites[base + row * 3 + colByte] = b;
        }
      }
    }
  }
  return sprites;
}

// Rasterize the Speedshop S-logo onto a 40x25 character grid (1000 bytes: 1=inside, 0=outside)
export function buildLogoCharMask(scaleFactor = 0.82) {
  const mask = new Uint8Array(1000);
  const scale = (25 * scaleFactor) / 982;
  for (let r = 0; r < 25; r++) {
    for (let c = 0; c < 40; c++) {
      const lx = (c + 0.5 - 20) / scale + 505.4;
      const ly = (r + 0.5 - 12.5) / scale + 540.5;
      mask[r * 40 + c] = insideSpeedshopLogo(lx, ly) ? 1 : 0;
    }
  }
  return mask;
}
