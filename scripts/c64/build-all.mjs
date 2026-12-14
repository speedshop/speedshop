#!/usr/bin/env node
// Assembles the production Commodore 64 .prg demos and generates their assets/js/viz/c64-*.js modules.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildPlasmaPrg } from './demo-plasma.mjs';
import { buildPetsciiPrg } from './demo-petscii.mjs';

const DEMOS = [
  {
    id: 'c64-plasma',
    prgName: 'plasma.prg',
    title: 'Dark monochrome dithered C64 plasma + hardware-sprite Speedshop S-logo',
    staticT: 1.4,
    fillBorder: true,
    build: buildPlasmaPrg,
  },
  {
    id: 'c64-petscii',
    prgName: 'petscii.prg',
    title: 'Kinetic PETSCII wave mosaic + hardware-sprite Speedshop S-logo',
    staticT: 1.4,
    fillBorder: true,
    build: buildPetsciiPrg,
  },
];

const c64Dir = import.meta.dirname;
const vizDir = resolve(c64Dir, '../../assets/js/viz');

for (const d of DEMOS) {
  const prg = d.build();
  const prgPath = resolve(c64Dir, d.prgName);
  writeFileSync(prgPath, prg);
  const b64 = Buffer.from(prg).toString('base64');
  const modSrc = `// Seed: demoscene — Genuine C64 .prg: ${d.title}
// Source: scripts/c64/${d.prgName} (${prg.length} bytes)
import { makeC64 } from './c64.js';

const PRG = '${b64}';
export const make = makeC64(PRG, { staticT: ${d.staticT}, fillBorder: ${d.fillBorder} });
`;
  const modPath = resolve(vizDir, `${d.id}.js`);
  writeFileSync(modPath, modSrc);
  console.log(`${d.id}.js: ${Buffer.byteLength(modSrc)} B raw | ${d.prgName}: ${prg.length} B`);
}
