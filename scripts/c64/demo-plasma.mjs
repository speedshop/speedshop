// Demo 1: Full-Screen Dithered C64 Plasma + Tech-Tech Ripple + Speedshop S-Logo Sprites
import { Assembler, buildSpeedshopSprites } from './asm.mjs';

function buildBayerCharset() {
  // 16-level ordered 4x4 Bayer dither tiled into 8x8 C64 glyphs (128 bytes)
  const bayer = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];
  const out = new Uint8Array(256);
  for (let lvl = 0; lvl < 16; lvl++) {
    for (let r = 0; r < 8; r++) {
      let byte = 0;
      for (let c = 0; c < 8; c++) {
        if (bayer[r & 3][c & 3] < lvl) {
          byte |= 1 << (7 - c);
        }
      }
      out[lvl * 8 + r] = byte;
    }
  }
  return out;
}

export function buildPlasmaPrg() {
  const charset = buildBayerCharset();
  const sprites = buildSpeedshopSprites();
  const sin256 = Array.from(
    { length: 256 },
    (_, i) => Math.round(127.5 + 127.5 * Math.sin((i * 2 * Math.PI) / 256)) & 0xff
  );

  // Dark monochrome C64 plasma ramp (black -> dark grey #555 -> subtle med grey #808 crests)
  // Low-density Bayer dither keeps the background moody charcoal so the white S-logo pops.
  const ramp = [
    0, 0, 0, 11, 11, 11, 11, 12,
    12, 11, 11, 11, 0, 0, 0, 0,
    11, 11, 11, 12, 12, 11, 11, 11,
    0, 0, 0, 11, 11, 11, 0, 0,
  ];
  const lutChr = Array.from({ length: 256 }, (_, i) => {
    const wave = Math.sin((i * 2 * Math.PI) / 256) * 0.5 + 0.5;
    return Math.min(9, Math.max(1, Math.round(wave * 8) + 1));
  });
  const lutCol = Array.from({ length: 256 }, (_, i) => ramp[(i >> 3) & 31]);

  const ZP_T = 0x02;
  const ZP_ROW = 0x03;
  const ZP_PY = 0x04;
  const ZP_SX = 0x05;
  const ZP_SY = 0x06;
  const ZP_A1 = 0x07;
  const ZP_A2 = 0x08;
  const ZP_PX = 0x40; // 40 bytes: $40..$67

  const asm = new Assembler(0x08_01);
  asm.c64Header();

  // Copy 256-byte charset -> $2000 and 256-byte sprites -> $2400
  asm.op('LDX', 'imm', 0x00);
  asm.label('copy_gfx');
  asm.op('LDA', 'abx', 'charset_src');
  asm.op('STA', 'abx', 0x20_00);
  asm.op('LDA', 'abx', 'sprites_src');
  asm.op('STA', 'abx', 0x24_00);
  asm.op('INX', 'imp');
  asm.op('BNE', 'rel', 'copy_gfx');

  // Configure VIC-II: screen $0400, charset $2000 ($D018 = $18)
  asm.op('LDA', 'imm', 0x18);
  asm.op('STA', 'abs', 0xd0_18);
  asm.op('LDA', 'imm', 0x1b);
  asm.op('STA', 'abs', 0xd0_11);
  asm.op('LDA', 'imm', 0x08);
  asm.op('STA', 'abs', 0xd0_16);
  asm.op('LDA', 'imm', 0x00);
  asm.op('STA', 'abs', 0xd0_20);
  asm.op('STA', 'abs', 0xd0_21);
  asm.op('STA', 'zp', ZP_T);

  // Sprite pointers $90..$93 -> $2400..$24FF (0..3 white logo, 4..7 black/blue shadow)
  asm.op('LDX', 'imm', 0x00);
  asm.label('spr_ptrs');
  asm.op('TXA', 'imp');
  asm.op('AND', 'imm', 0x03);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 0x90);
  asm.op('STA', 'abx', 0x07_f8);
  asm.op('INX', 'imp');
  asm.op('CPX', 'imm', 0x08);
  asm.op('BNE', 'rel', 'spr_ptrs');

  asm.op('LDA', 'imm', 0xff);
  asm.op('STA', 'abs', 0xd0_15);
  asm.op('STA', 'abs', 0xd0_17);
  asm.op('STA', 'abs', 0xd0_1d);
  asm.op('LDA', 'imm', 0x00);
  asm.op('STA', 'abs', 0xd0_10);
  asm.op('STA', 'abs', 0xd0_1b);
  asm.op('LDA', 'imm', 0x01); // bright white S-logo
  asm.op('STA', 'abs', 0xd0_27);
  asm.op('STA', 'abs', 0xd0_28);
  asm.op('STA', 'abs', 0xd0_29);
  asm.op('STA', 'abs', 0xd0_2a);
  asm.op('LDA', 'imm', 0x00); // crisp black shadow over bright plasma
  asm.op('STA', 'abs', 0xd0_2b);
  asm.op('STA', 'abs', 0xd0_2c);
  asm.op('STA', 'abs', 0xd0_2d);
  asm.op('STA', 'abs', 0xd0_2e);

  // Main loop (vblank-synced, calm liquid flow)
  asm.label('frame_loop');
  asm.label('wait_top');
  asm.op('BIT', 'abs', 0xd0_11);
  asm.op('BMI', 'rel', 'wait_top');
  asm.op('LDA', 'abs', 0xd0_12);
  asm.op('BNE', 'rel', 'wait_top');
  asm.op('INC', 'zp', ZP_T);

  // Update S-logo sprite positions (gentle float around center)
  asm.op('LDA', 'zp', ZP_T);
  asm.op('ASL', 'acc');
  asm.op('TAX', 'imp');
  asm.op('LDA', 'abx', 'sin_tbl');
  asm.op('LSR', 'acc');
  asm.op('LSR', 'acc');
  asm.op('LSR', 'acc');
  asm.op('LSR', 'acc'); // 0..15
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 128);
  asm.op('STA', 'zp', ZP_SX);

  asm.op('LDA', 'zp', ZP_T);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'zp', ZP_T);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'zp', ZP_T);
  asm.op('TAX', 'imp');
  asm.op('LDA', 'abx', 'sin_tbl');
  asm.op('LSR', 'acc');
  asm.op('LSR', 'acc');
  asm.op('LSR', 'acc');
  asm.op('LSR', 'acc');
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 100);
  asm.op('STA', 'zp', ZP_SY);

  asm.op('LDA', 'zp', ZP_SX);
  asm.op('STA', 'abs', 0xd0_00);
  asm.op('STA', 'abs', 0xd0_04);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 48);
  asm.op('STA', 'abs', 0xd0_02);
  asm.op('STA', 'abs', 0xd0_06);
  asm.op('LDA', 'zp', ZP_SY);
  asm.op('STA', 'abs', 0xd0_01);
  asm.op('STA', 'abs', 0xd0_03);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 42);
  asm.op('STA', 'abs', 0xd0_05);
  asm.op('STA', 'abs', 0xd0_07);

  asm.op('LDA', 'zp', ZP_SX);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 5);
  asm.op('STA', 'abs', 0xd0_08);
  asm.op('STA', 'abs', 0xd0_0c);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 48);
  asm.op('STA', 'abs', 0xd0_0a);
  asm.op('STA', 'abs', 0xd0_0e);
  asm.op('LDA', 'zp', ZP_SY);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 5);
  asm.op('STA', 'abs', 0xd0_09);
  asm.op('STA', 'abs', 0xd0_0b);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 42);
  asm.op('STA', 'abs', 0xd0_0d);
  asm.op('STA', 'abs', 0xd0_0f);

  // Precompute 40-byte horizontal plasma wave into ZP_PX[0..39]
  asm.op('LDA', 'zp', ZP_T);
  asm.op('ASL', 'acc');
  asm.op('STA', 'zp', ZP_A1);
  asm.op('LDA', 'zp', ZP_T);
  asm.op('EOR', 'imm', 0xff);
  asm.op('STA', 'zp', ZP_A2);
  asm.op('LDX', 'imm', 39);
  asm.label('px_loop');
  asm.op('LDY', 'zp', ZP_A1);
  asm.op('LDA', 'aby', 'sin_tbl');
  asm.op('LSR', 'acc');
  asm.op('LDY', 'zp', ZP_A2);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'aby', 'sin_tbl');
  asm.op('STA', 'zpx', ZP_PX);
  asm.op('LDA', 'zp', ZP_A1);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 7);
  asm.op('STA', 'zp', ZP_A1);
  asm.op('LDA', 'zp', ZP_A2);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 11);
  asm.op('STA', 'zp', ZP_A2);
  asm.op('DEX', 'imp');
  asm.op('BPL', 'rel', 'px_loop');

  // Reset self-modifying screen ($0400) & color RAM ($D800) destinations
  asm.op('LDA', 'imm', 0x00);
  asm.op('STA', 'abs', (L) => L.get('smc_scr') + 1);
  asm.op('STA', 'abs', (L) => L.get('smc_col') + 1);
  asm.op('LDA', 'imm', 0x04);
  asm.op('STA', 'abs', (L) => L.get('smc_scr') + 2);
  asm.op('LDA', 'imm', 0xd8);
  asm.op('STA', 'abs', (L) => L.get('smc_col') + 2);

  // Fill 25 rows x 40 columns of plasma + update $D020 border & $D016 Tech-Tech ripple!
  asm.op('LDA', 'zp', ZP_T);
  asm.op('STA', 'zp', ZP_A1);
  asm.op('LDA', 'zp', ZP_T);
  asm.op('ASL', 'acc');
  asm.op('EOR', 'imm', 0xff);
  asm.op('STA', 'zp', ZP_A2);
  asm.op('LDA', 'imm', 25);
  asm.op('STA', 'zp', ZP_ROW);

  asm.label('row_loop');
  asm.op('LDY', 'zp', ZP_A1);
  asm.op('LDA', 'aby', 'sin_tbl');
  asm.op('LSR', 'acc');
  asm.op('LDY', 'zp', ZP_A2);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'aby', 'sin_tbl');
  asm.op('STA', 'zp', ZP_PY);

  // Keep border ($D020) calm black and $D016 rock-steady (no strobe/jitter)

  asm.op('LDX', 'imm', 39);
  asm.label('col_loop');
  asm.op('LDA', 'zpx', ZP_PX);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'zp', ZP_PY);
  asm.op('TAY', 'imp');
  asm.op('LDA', 'aby', 'lut_chr');
  asm.label('smc_scr');
  asm.op('STA', 'abx', 0x04_00);
  asm.op('LDA', 'aby', 'lut_col');
  asm.label('smc_col');
  asm.op('STA', 'abx', 0xd8_00);
  asm.op('DEX', 'imp');
  asm.op('BPL', 'rel', 'col_loop');

  // Advance row pointers by 40
  asm.op('LDA', 'abs', (L) => L.get('smc_scr') + 1);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 40);
  asm.op('STA', 'abs', (L) => L.get('smc_scr') + 1);
  asm.op('STA', 'abs', (L) => L.get('smc_col') + 1);
  asm.op('BCC', 'rel', 'no_carry');
  asm.op('INC', 'abs', (L) => L.get('smc_scr') + 2);
  asm.op('INC', 'abs', (L) => L.get('smc_col') + 2);
  asm.label('no_carry');

  asm.op('LDA', 'zp', ZP_A1);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 13);
  asm.op('STA', 'zp', ZP_A1);
  asm.op('LDA', 'zp', ZP_A2);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 9);
  asm.op('STA', 'zp', ZP_A2);

  asm.op('DEC', 'zp', ZP_ROW);
  asm.op('BNE', 'rel', 'row_loop');

  asm.op('JMP', 'abs', 'frame_loop');

  asm.label('sin_tbl');
  asm.bytes(sin256);
  asm.label('lut_chr');
  asm.bytes(lutChr);
  asm.label('lut_col');
  asm.bytes(lutCol);
  asm.label('charset_src');
  asm.bytes([...charset]);
  asm.label('sprites_src');
  asm.bytes([...sprites]);

  return asm.toPrg();
}
