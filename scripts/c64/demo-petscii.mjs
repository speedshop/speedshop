// Demo 5: Kinetic PETSCII Wave Mosaic (Modern X'2023 PETSCII demoscene style)
// Full-screen 40x25 geometric PETSCII interference field + crisp hardware-sprite Speedshop S-logo.
import { Assembler, buildSpeedshopSprites } from './asm.mjs';

function buildPetsciiCharset() {
  // 16 iconic Commodore 64 PETSCII graphic characters (128 bytes)
  const glyphs = [
    [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00], // 0: blank
    [0x00, 0x00, 0x00, 0x18, 0x18, 0x00, 0x00, 0x00], // 1: center dot
    [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80], // 2: PETSCII diag /
    [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01], // 3: PETSCII diag \
    [0x81, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x81], // 4: PETSCII X
    [0x18, 0x18, 0x18, 0xff, 0xff, 0x18, 0x18, 0x18], // 5: PETSCII +
    [0x3c, 0x42, 0x81, 0x81, 0x81, 0x81, 0x42, 0x3c], // 6: PETSCII hollow circle
    [0x3c, 0x7e, 0xff, 0xff, 0xff, 0xff, 0x7e, 0x3c], // 7: PETSCII filled circle
    [0xf0, 0xf0, 0xf0, 0xf0, 0x00, 0x00, 0x00, 0x00], // 8: upper-left quadrant
    [0x00, 0x00, 0x00, 0x00, 0x0f, 0x0f, 0x0f, 0x0f], // 9: lower-right quadrant
    [0xf0, 0xf0, 0xf0, 0xf0, 0x0f, 0x0f, 0x0f, 0x0f], // 10: PETSCII checker-quad
    [0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55], // 11: 50% PETSCII shade
    [0xff, 0x00, 0xff, 0x00, 0xff, 0x00, 0xff, 0x00], // 12: horizontal scan bars
    [0xcc, 0xcc, 0x33, 0x33, 0xcc, 0xcc, 0x33, 0x33], // 13: 2x2 block dither
    [0xdd, 0xff, 0x77, 0xff, 0xdd, 0xff, 0x77, 0xff], // 14: 75% dense shade
    [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], // 15: solid PETSCII block
  ];
  const out = new Uint8Array(256);
  for (let i = 0; i < glyphs.length; i++) {
    out.set(glyphs[i], i * 8);
  }
  return out;
}

function buildFieldTable() {
  // 1024-byte precomputed radial + diagonal PETSCII interference phase (0..127)
  // bit 7 = 1 inside a subtle glowing center halo behind the S-logo sprites
  const field = new Uint8Array(1024);
  for (let r = 0; r < 25; r++) {
    for (let c = 0; c < 40; c++) {
      const dx = (c - 19.5) * 0.85;
      const dy = (r - 12) * 1.1;
      const rad = Math.hypot(dx, dy);
      const inHalo = rad < 8.5 ? 0x80 : 0x00;
      const dist = Math.round(rad * 3.6 + (c + r) * 1.1) & 0x7f;
      field[r * 40 + c] = inHalo | dist;
    }
  }
  return field;
}

export function buildPetsciiPrg() {
  const charset = buildPetsciiCharset();
  const sprites = buildSpeedshopSprites();
  const field = buildFieldTable();

  // 128-entry outer PETSCII wave lookup (geometric glyphs in cool blues/purples/grays)
  const bgGlyphSeq = [0, 1, 2, 4, 3, 5, 6, 10, 11, 8, 9, 2, 1, 0, 0, 1];
  const bgColSeq = [0x0b, 0x06, 0x06, 0x0e, 0x03, 0x0e, 0x06, 0x0b, 0x0b, 0x04, 0x06, 0x0e, 0x0b, 0x0b, 0x06, 0x0b];
  const bgChr = Array.from({ length: 128 }, (_, i) => bgGlyphSeq[(i >> 2) & 15]);
  const bgCol = Array.from({ length: 128 }, (_, i) => bgColSeq[(i >> 2) & 15]);

  // 128-entry center-halo PETSCII lookup (brighter cyan/light-blue/purple aura behind the S-logo)
  const haloGlyphSeq = [1, 2, 4, 6, 10, 11, 13, 6, 5, 4, 3, 2, 1, 6, 11, 4];
  const haloColSeq = [0x06, 0x0e, 0x03, 0x0e, 0x06, 0x04, 0x0e, 0x03, 0x06, 0x0e, 0x04, 0x06, 0x0e, 0x03, 0x0e, 0x06];
  const fgChr = Array.from({ length: 128 }, (_, i) => haloGlyphSeq[(i >> 2) & 15]);
  const fgCol = Array.from({ length: 128 }, (_, i) => haloColSeq[(i >> 2) & 15]);

  const ZP_T = 0x02;
  const ZP_PG = 0x03;

  const asm = new Assembler(0x08_01);
  asm.c64Header();

  // Copy 128-byte PETSCII charset -> $2000 and 256-byte Speedshop S-logo sprites -> $2400
  asm.op('LDX', 'imm', 0x00);
  asm.label('cpy_gfx');
  asm.op('LDA', 'abx', 'sprites_src');
  asm.op('STA', 'abx', 0x24_00);
  asm.op('INX', 'imp');
  asm.op('BNE', 'rel', 'cpy_gfx');
  asm.op('LDX', 'imm', 127);
  asm.label('cpy_chr');
  asm.op('LDA', 'abx', 'charset_src');
  asm.op('STA', 'abx', 0x20_00);
  asm.op('DEX', 'imp');
  asm.op('BPL', 'rel', 'cpy_chr');

  // VIC-II setup
  asm.op('LDA', 'imm', 0x18);
  asm.op('STA', 'abs', 0xd0_18);
  asm.op('LDA', 'imm', 0x1b);
  asm.op('STA', 'abs', 0xd0_11);
  asm.op('LDA', 'imm', 0x08);
  asm.op('STA', 'abs', 0xd0_16);
  asm.op('LDA', 'imm', 0x00);
  asm.op('STA', 'abs', 0xd0_10);
  asm.op('STA', 'abs', 0xd0_1b);
  asm.op('STA', 'abs', 0xd0_20);
  asm.op('STA', 'abs', 0xd0_21);
  asm.op('STA', 'zp', ZP_T);

  // Enable 8 expanded hardware sprites: 2x2 white Speedshop S-logo + 2x2 crisp black shadow
  asm.op('LDA', 'imm', 0xff);
  asm.op('STA', 'abs', 0xd0_15);
  asm.op('STA', 'abs', 0xd0_17);
  asm.op('STA', 'abs', 0xd0_1d);
  asm.op('LDA', 'imm', 0x01);
  asm.op('STA', 'abs', 0xd0_27);
  asm.op('STA', 'abs', 0xd0_28);
  asm.op('STA', 'abs', 0xd0_29);
  asm.op('STA', 'abs', 0xd0_2a);
  asm.op('LDA', 'imm', 0x00);
  asm.op('STA', 'abs', 0xd0_2b);
  asm.op('STA', 'abs', 0xd0_2c);
  asm.op('STA', 'abs', 0xd0_2d);
  asm.op('STA', 'abs', 0xd0_2e);

  // Center the 96x84 S-logo sprites at (136, 108) + shadow at (141, 113)
  asm.op('LDA', 'imm', 136);
  asm.op('STA', 'abs', 0xd0_00);
  asm.op('STA', 'abs', 0xd0_04);
  asm.op('LDA', 'imm', 184);
  asm.op('STA', 'abs', 0xd0_02);
  asm.op('STA', 'abs', 0xd0_06);
  asm.op('LDA', 'imm', 108);
  asm.op('STA', 'abs', 0xd0_01);
  asm.op('STA', 'abs', 0xd0_03);
  asm.op('LDA', 'imm', 150);
  asm.op('STA', 'abs', 0xd0_05);
  asm.op('STA', 'abs', 0xd0_07);

  asm.op('LDA', 'imm', 141);
  asm.op('STA', 'abs', 0xd0_08);
  asm.op('STA', 'abs', 0xd0_0c);
  asm.op('LDA', 'imm', 189);
  asm.op('STA', 'abs', 0xd0_0a);
  asm.op('STA', 'abs', 0xd0_0e);
  asm.op('LDA', 'imm', 113);
  asm.op('STA', 'abs', 0xd0_09);
  asm.op('STA', 'abs', 0xd0_0b);
  asm.op('LDA', 'imm', 155);
  asm.op('STA', 'abs', 0xd0_0d);
  asm.op('STA', 'abs', 0xd0_0f);

  // Main vblank-synced frame loop
  asm.label('frame_loop');
  asm.label('wait_top');
  asm.op('BIT', 'abs', 0xd0_11);
  asm.op('BMI', 'rel', 'wait_top');
  asm.op('LDA', 'abs', 0xd0_12);
  asm.op('BNE', 'rel', 'wait_top');

  asm.op('INC', 'zp', ZP_T);

  // Periodic subtle hardware $D016 glitch tremor when (T & 63) < 4
  asm.op('LDA', 'zp', ZP_T);
  asm.op('AND', 'imm', 63);
  asm.op('CMP', 'imm', 4);
  asm.op('BCS', 'rel', 'no_glitch');
  asm.op('ORA', 'imm', 0x08);
  asm.op('STA', 'abs', 0xd0_16);
  asm.op('JMP', 'abs', 'do_grid');
  asm.label('no_glitch');
  asm.op('LDA', 'imm', 0x08);
  asm.op('STA', 'abs', 0xd0_16);

  // Process all 4 pages (1000 cells) using fast self-modifying page loop
  asm.label('do_grid');
  asm.op('LDA', 'imm', (L) => L.get('field_tbl') & 0xff);
  asm.op('STA', 'abs', (L) => L.get('smc_fld') + 1);
  asm.op('LDA', 'imm', (L) => (L.get('field_tbl') >> 8) & 0xff);
  asm.op('STA', 'abs', (L) => L.get('smc_fld') + 2);

  asm.op('LDA', 'imm', 0x00);
  asm.op('STA', 'abs', (L) => L.get('smc_scr') + 1);
  asm.op('STA', 'abs', (L) => L.get('smc_col') + 1);
  asm.op('LDA', 'imm', 0x04);
  asm.op('STA', 'abs', (L) => L.get('smc_scr') + 2);
  asm.op('LDA', 'imm', 0xd8);
  asm.op('STA', 'abs', (L) => L.get('smc_col') + 2);

  asm.op('LDA', 'imm', 4);
  asm.op('STA', 'zp', ZP_PG);

  asm.label('page_lp');
  asm.op('LDX', 'imm', 0x00);
  asm.label('cell_lp');
  asm.label('smc_fld');
  asm.op('LDA', 'abx', 0x10_00);
  asm.op('BMI', 'rel', 'is_halo');

  // Outer PETSCII wave: (phase - T) & 127
  asm.op('SEC', 'imp');
  asm.op('SBC', 'zp', ZP_T);
  asm.op('AND', 'imm', 0x7f);
  asm.op('TAY', 'imp');
  asm.op('LDA', 'aby', 'bg_chr');
  asm.op('JMP', 'abs', 'store_bg');

  // Center halo PETSCII wave: (phase + T) & 127
  asm.label('is_halo');
  asm.op('CLC', 'imp');
  asm.op('ADC', 'zp', ZP_T);
  asm.op('AND', 'imm', 0x7f);
  asm.op('TAY', 'imp');
  asm.op('LDA', 'aby', 'fg_chr');
  asm.op('JMP', 'abs', 'store_fg');

  asm.label('store_bg');
  asm.label('smc_scr');
  asm.op('STA', 'abx', 0x04_00);
  asm.op('LDA', 'aby', 'bg_col');
  asm.label('smc_col');
  asm.op('STA', 'abx', 0xd8_00);
  asm.op('JMP', 'abs', 'next_cell');

  asm.label('store_fg');
  asm.op('STA', 'abx', 0x04_00);
  asm.op('LDA', 'aby', 'fg_col');
  asm.op('STA', 'abx', 0xd8_00);

  asm.label('next_cell');
  asm.op('INX', 'imp');
  asm.op('BNE', 'rel', 'cell_lp');

  asm.op('INC', 'abs', (L) => L.get('smc_fld') + 2);
  asm.op('INC', 'abs', (L) => L.get('smc_scr') + 2);
  asm.op('INC', 'abs', (L) => L.get('smc_col') + 2);
  asm.op('INC', 'abs', (L) => L.get('store_fg') + 2);
  asm.op('INC', 'abs', (L) => L.get('store_fg') + 8);
  asm.op('DEC', 'zp', ZP_PG);
  asm.op('BNE', 'rel', 'page_lp');

  // Reset store_fg high bytes back to $04 / $D8 and restore sprite pointers ($07F8..$07FF -> $90..$93)
  asm.op('LDA', 'imm', 0x04);
  asm.op('STA', 'abs', (L) => L.get('store_fg') + 2);
  asm.op('LDA', 'imm', 0xd8);
  asm.op('STA', 'abs', (L) => L.get('store_fg') + 8);

  asm.op('LDX', 'imm', 0x00);
  asm.label('fix_spr_ptrs');
  asm.op('TXA', 'imp');
  asm.op('AND', 'imm', 0x03);
  asm.op('CLC', 'imp');
  asm.op('ADC', 'imm', 0x90);
  asm.op('STA', 'abx', 0x07_f8);
  asm.op('INX', 'imp');
  asm.op('CPX', 'imm', 0x08);
  asm.op('BNE', 'rel', 'fix_spr_ptrs');

  asm.op('JMP', 'abs', 'frame_loop');

  asm.label('bg_chr');
  asm.bytes(bgChr);
  asm.label('bg_col');
  asm.bytes(bgCol);
  asm.label('fg_chr');
  asm.bytes(fgChr);
  asm.label('fg_col');
  asm.bytes(fgCol);
  asm.label('charset_src');
  asm.bytes([...charset]);
  asm.label('sprites_src');
  asm.bytes([...sprites]);
  asm.label('field_tbl');
  asm.bytes([...field]);

  return asm.toPrg();
}
