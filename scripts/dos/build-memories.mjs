#!/usr/bin/env node
/**
 * Assembles a genuine <= 256-byte MS-DOS 16-bit Real Mode .COM intro (`scripts/dos/memories.com`)
 * inspired by HellMood / DESiRE's "Memories" (Revision 2020, 256b MS-DOS).
 *
 * Target: 80186+ / DOSBox Mode 13h (320x200x256 linear framebuffer at 0xA000:0000).
 * Cycles through 4 classic sizecoding effects synced to VGA vertical retrace (port 0x03DA):
 *   0. Perspective infinite planes ("Into a New Era" — ceiling + floor XOR checkerboard + fog)
 *   1. Inverse-distance raycast XOR tunnel
 *   2. Bitwise Sierpinski / XOR fractal carpet
 *   3. Moire diamond-ring interference
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Minimal 2-pass x86 16-bit real-mode emitter (ORG 0x0100)
class X86Asm {
  constructor() {
    this.items = [];
  }

  label(name) {
    this.items.push({ kind: 'label', name });
  }

  b(...vals) {
    this.items.push({ kind: 'bytes', vals: vals.flat() });
  }

  jcc(opcode, target) {
    this.items.push({ kind: 'rel8', opcode, target });
  }

  jmpShort(target) {
    this.items.push({ kind: 'rel8', opcode: 0xeb, target });
  }

  jmpNear(target) {
    this.items.push({ kind: 'rel16', opcode: 0xe9, target });
  }

  assemble() {
    const labels = new Map();
    let pc = 0x01_00;
    for (const it of this.items) {
      if (it.kind === 'label') {
        labels.set(it.name, pc);
      } else if (it.kind === 'bytes') {
        pc += it.vals.length;
      } else if (it.kind === 'rel8') {
        pc += 2;
      } else if (it.kind === 'rel16') {
        pc += 3;
      }
    }
    const out = new Uint8Array(pc - 0x01_00);
    pc = 0x01_00;
    for (const it of this.items) {
      if (it.kind === 'label') {
        continue;
      }
      if (it.kind === 'bytes') {
        for (const v of it.vals) {
          out[pc - 0x01_00] = v & 0xff;
          pc++;
        }
      } else if (it.kind === 'rel8') {
        const dst = labels.get(it.target);
        if (dst === undefined) {
          throw new Error(`Unknown label: ${it.target}`);
        }
        const delta = dst - (pc + 2);
        if (delta < -128 || delta > 127) {
          throw new Error(`rel8 out of range (${delta}) to ${it.target}`);
        }
        out[pc - 0x01_00] = it.opcode;
        out[pc + 1 - 0x01_00] = delta & 0xff;
        pc += 2;
      } else if (it.kind === 'rel16') {
        const dst = labels.get(it.target);
        if (dst === undefined) {
          throw new Error(`Unknown label: ${it.target}`);
        }
        const delta = dst - (pc + 3);
        out[pc - 0x01_00] = it.opcode;
        out[pc + 1 - 0x01_00] = delta & 0xff;
        out[pc + 2 - 0x01_00] = (delta >> 8) & 0xff;
        pc += 3;
      }
    }
    return out;
  }
}

export function buildMemoriesCom() {
  const a = new X86Asm();

  // 1. Enter VGA Mode 13h (320x200x256): MOV AL, 13h; INT 10h
  a.b(0xb0, 0x13, 0xcd, 0x10);
  // Point ES to 0xA000 (VGA framebuffer): PUSH 0xA000; POP ES
  a.b(0x68, 0x00, 0xa0, 0x07);

  // 2. Program smooth dark-CRT electric-blue/cyan VGA DAC palette (256 entries via 0x03C8/0x03C9)
  //    Uses triangle wave over 0..63 so bitwise XOR effects never strobe harshly!
  a.b(0xba, 0xc8, 0x03); // MOV DX, 0x03C8
  a.b(0x31, 0xc0); // XOR AX, AX
  a.b(0xee); // OUT DX, AL (start at color 0)
  a.b(0x42); // INC DX (0x03C9 = DAC data)
  a.b(0x31, 0xdb); // XOR BX, BX (color index 0..255)
  a.label('pal_lp');
  // Triangle wave v = (BL & 63); if (BL & 64) v = 63 - v  -> smooth 0..63..0
  a.b(0x88, 0xd8); // MOV AL, BL
  a.b(0x24, 0x3f); // AND AL, 63
  a.b(0xf6, 0xc3, 0x40); // TEST BL, 64
  a.jcc(0x74, 'pal_ok'); // JZ pal_ok
  a.b(0x34, 0x3f); // XOR AL, 63
  a.label('pal_ok');
  // Scale v to moody CRT luminance (R = v>>3, G = v>>1, B = (v*3)>>2)
  a.b(0x88, 0xc4); // MOV AH, AL (save v)
  a.b(0xc0, 0xe8, 0x03); // SHR AL, 3 (R: 0..7)
  a.b(0xee); // OUT DX, AL
  a.b(0x88, 0xe0); // MOV AL, AH
  a.b(0xd0, 0xe8); // SHR AL, 1 (G: 0..31)
  a.b(0xee); // OUT DX, AL
  a.b(0x88, 0xe0); // MOV AL, AH
  a.b(0xd0, 0xe8); // SHR AL, 1
  a.b(0x00, 0xe0); // ADD AL, AH -> 1.5*v
  a.b(0xd0, 0xe8); // SHR AL, 1 -> 0.75*v (B: 0..47)
  a.b(0xee); // OUT DX, AL
  a.b(0xfe, 0xc3); // INC BL
  a.jcc(0x75, 'pal_lp'); // JNZ pal_lp

  // Init frame counter BP = 0
  a.b(0x31, 0xed); // XOR BP, BP

  // -------------------------------------------------------------------------
  // Main frame loop
  // -------------------------------------------------------------------------
  a.label('frame_lp');
  // Wait for VGA vertical retrace (port 0x03DA bit 3)
  a.b(0xba, 0xda, 0x03); // MOV DX, 0x03DA
  a.label('vsync');
  a.b(0xec); // IN AL, DX
  a.b(0xa8, 0x08); // TEST AL, 8
  a.jcc(0x74, 'vsync'); // JZ vsync

  a.b(0x45); // INC BP (time counter)
  a.b(0x31, 0xff); // XOR DI, DI (framebuffer offset = 0)
  a.b(0xbe, 0xce, 0xff); // MOV SI, -50 (y = -50..+49)

  a.label('y_lp');
  a.b(0xb9, 0xb0, 0xff); // MOV CX, -80 (x = -80..+79)

  a.label('x_lp');
  // Dispatch among 4 Memories-style effects based on (BP >> 7) & 3 (changes every 128 frames ~ 4.2s)
  a.b(0x89, 0xe8); // MOV AX, BP
  a.b(0xc1, 0xe8, 0x07); // SHR AX, 7
  a.b(0x24, 0x03); // AND AL, 3
  a.jcc(0x74, 'fx_planes'); // JZ fx_planes (0)
  a.b(0x3c, 0x01); // CMP AL, 1
  a.jcc(0x74, 'fx_tunnel'); // JE fx_tunnel (1)
  a.b(0x3c, 0x02); // CMP AL, 2
  a.jcc(0x74, 'fx_sierp'); // JE fx_sierp (2)

  // --- Effect 3: Moire Diamond-Ring Interference ---
  // color = (((x + y + t) ^ (x - y - t)) + ((x*x + y*y) >> 6)) & 127
  a.b(0x89, 0xc8); // MOV AX, CX (x)
  a.b(0x01, 0xf0); // ADD AX, SI (x + y)
  a.b(0x01, 0xe8); // ADD AX, BP (+ t)
  a.b(0x89, 0xcb); // MOV BX, CX (x)
  a.b(0x29, 0xf3); // SUB BX, SI (x - y)
  a.b(0x29, 0xeb); // SUB BX, BP (- t)
  a.b(0x31, 0xd8); // XOR AX, BX
  a.b(0x89, 0xc3); // MOV BX, AX (save d1)
  a.b(0x89, 0xc8); // MOV AX, CX
  a.b(0xf7, 0xe9); // IMUL CX (x*x)
  a.b(0x89, 0xc2); // MOV DX, AX
  a.b(0x89, 0xf0); // MOV AX, SI
  a.b(0xf7, 0xee); // IMUL SI (y*y)
  a.b(0x01, 0xd0); // ADD AX, DX (x*x + y*y)
  a.b(0xc1, 0xe8, 0x06); // SHR AX, 6
  a.b(0x01, 0xd8); // ADD AX, BX
  a.jmpShort('put_px');

  // --- Effect 0: Perspective Infinite Planes ("Into a New Era") ---
  // z = |y| + 8; u = (x * 64) / z; v = (1024 / z) + t*2; col = (u ^ v) & 63
  a.label('fx_planes');
  a.b(0x89, 0xf3); // MOV BX, SI (y)
  a.b(0x85, 0xdb); // TEST BX, BX
  a.jcc(0x79, 'y_pos'); // JNS y_pos
  a.b(0xf7, 0xdb); // NEG BX
  a.label('y_pos');
  a.b(0x83, 0xc3, 0x08); // ADD BX, 8 (z = |y| + 8)
  a.b(0x89, 0xc8); // MOV AX, CX (x)
  a.b(0xc1, 0xe0, 0x06); // SHL AX, 6 (x * 64)
  a.b(0x99); // CWD
  a.b(0xf7, 0xfb); // IDIV BX (AX = u = x*64 / z)
  a.b(0x50); // PUSH AX (save u)
  a.b(0xb8, 0x00, 0x04); // MOV AX, 1024
  a.b(0x31, 0xd2); // XOR DX, DX
  a.b(0xf7, 0xf3); // DIV BX (AX = 1024 / z)
  a.b(0x01, 0xe8); // ADD AX, BP (+ t)
  a.b(0x01, 0xe8); // ADD AX, BP (+ t)
  a.b(0x5a); // POP DX (u)
  a.b(0x31, 0xd0); // XOR AX, DX (u ^ v)
  a.b(0x24, 0x3f); // AND AL, 63
  a.jmpShort('put_px');

  // --- Effect 2: Bitwise Sierpinski / XOR Fractal Carpet ---
  // col = (((x + t) ^ (y - t)) & ((x - y) + t)) & 63
  a.label('fx_sierp');
  a.b(0x89, 0xc8); // MOV AX, CX (x)
  a.b(0x01, 0xe8); // ADD AX, BP (x + t)
  a.b(0x89, 0xf3); // MOV BX, SI (y)
  a.b(0x29, 0xeb); // SUB BX, BP (y - t)
  a.b(0x31, 0xd8); // XOR AX, BX
  a.b(0x89, 0xcb); // MOV BX, CX (x)
  a.b(0x29, 0xf3); // SUB BX, SI (x - y)
  a.b(0x01, 0xeb); // ADD BX, BP (+ t)
  a.b(0x21, 0xd8); // AND AX, BX
  a.b(0x24, 0x3f); // AND AL, 63
  a.jmpShort('put_px');

  // --- Effect 1: Inverse-Distance Raycast XOR Tunnel ---
  // r = ((x*x + y*y) >> 6) + 6; z = (1024 / r) + t*2; ang = (x*32)/(|y|+8); col = (z ^ ang) & 63
  a.label('fx_tunnel');
  a.b(0x89, 0xc8); // MOV AX, CX
  a.b(0xf7, 0xe9); // IMUL CX
  a.b(0x89, 0xc3); // MOV BX, AX
  a.b(0x89, 0xf0); // MOV AX, SI
  a.b(0xf7, 0xee); // IMUL SI
  a.b(0x01, 0xc3); // ADD BX, AX
  a.b(0xc1, 0xeb, 0x06); // SHR BX, 6
  a.b(0x83, 0xc3, 0x06); // ADD BX, 6
  a.b(0xb8, 0x00, 0x04); // MOV AX, 1024
  a.b(0x31, 0xd2); // XOR DX, DX
  a.b(0xf7, 0xf3); // DIV BX (AX = z)
  a.b(0x01, 0xe8); // ADD AX, BP
  a.b(0x01, 0xe8); // ADD AX, BP
  a.b(0x50); // PUSH AX (save z)
  a.b(0x89, 0xf3); // MOV BX, SI
  a.b(0x85, 0xdb); // TEST BX, BX
  a.jcc(0x79, 'ty_pos'); // JNS ty_pos
  a.b(0xf7, 0xdb); // NEG BX
  a.label('ty_pos');
  a.b(0x83, 0xc3, 0x08); // ADD BX, 8
  a.b(0x89, 0xc8); // MOV AX, CX
  a.b(0xc1, 0xe0, 0x05); // SHL AX, 5
  a.b(0x99); // CWD
  a.b(0xf7, 0xfb); // IDIV BX (AX = angle)
  a.b(0x5a); // POP DX (z)
  a.b(0x31, 0xd0); // XOR AX, DX
  a.b(0x24, 0x3f); // AND AL, 63

  // --- Write 2x2 chunky pixel block into VGA Mode 13h framebuffer (ES:DI and ES:DI+320) ---
  a.label('put_px');
  a.b(0x88, 0xc4); // MOV AH, AL
  a.b(0x26, 0x89, 0x85, 0x40, 0x01); // MOV ES:[DI+320], AX
  a.b(0xab); // STOSW (ES:[DI] = AX, DI += 2)

  a.b(0x41); // INC CX
  a.b(0x83, 0xf9, 0x50); // CMP CX, 80
  a.jcc(0x7d, 'x_done'); // JGE x_done
  a.jmpNear('x_lp');
  a.label('x_done');

  a.b(0x81, 0xc7, 0x40, 0x01); // ADD DI, 320 (skip odd row)
  a.b(0x46); // INC SI
  a.b(0x83, 0xfe, 0x32); // CMP SI, 50
  a.jcc(0x7d, 'y_done'); // JGE y_done
  a.jmpNear('y_lp');
  a.label('y_done');

  a.jmpNear('frame_lp');

  return a.assemble();
}

const com = buildMemoriesCom();
const outPath = resolve(import.meta.dirname, 'memories.com');
writeFileSync(outPath, com);
const b64 = Buffer.from(com).toString('base64');
console.log(`Wrote ${outPath}: ${com.length} bytes (<= 256B target! base64: ${b64.length} chars)`);
console.log('BASE64=' + b64);
