#!/usr/bin/env node
// Scaffolds a new Speedshop blog post in _drafts/ (or _posts/ with --publish).
// Usage: npm run new:post -- "My Post Title" [--publish]

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const publish = args.includes('--publish');
const title = args.filter((a) => a !== '--publish').join(' ').trim();

if (!title) {
  console.error('Usage: npm run new:post -- "My Post Title" [--publish]');
  process.exit(1);
}

const slug = title
  .toLowerCase()
  .replaceAll(/[^a-z0-9\s-]/g, '')
  .trim()
  .replaceAll(/\s+/g, '-');

const today = new Date().toISOString().slice(0, 10);
const repoRoot = path.resolve(import.meta.dirname, '..');
const targetDir = path.join(repoRoot, publish ? '_posts' : '_drafts');
fs.mkdirSync(targetDir, { recursive: true });

const filePath = path.join(targetDir, `${today}-${slug}.md`);
if (fs.existsSync(filePath)) {
  console.error(`File already exists: ${filePath}`);
  process.exit(1);
}

const content = `---
layout: post
title: "${title.replaceAll('"', String.raw`\"`)}"
date: ${today} 0:00:00
summary: ""
readtime: ""
---

Write your post here.
`;

fs.writeFileSync(filePath, content);
console.log(`Created ${path.relative(repoRoot, filePath)}`);
