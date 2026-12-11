#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

function stripNonRenderedMarkdown(body) {
  return String(body ?? '')
    .replaceAll(/<!--[\s\S]*?-->/g, '')
    .replaceAll(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g, '$1')
    .replaceAll(/(`+)[^`\n]+?\1/g, '');
}

function normalizeRefLabel(label) {
  return label.trim().toLowerCase().replaceAll(/\s+/g, ' ');
}

export function findPrDescriptionImages(body) {
  const cleaned = stripNonRenderedMarkdown(body);
  const images = [];

  // 1. Inline Markdown images: ![alt](https://...) or ![alt](<https://...>)
  const inlineImageRe =
    /!\[[^\]]*\]\(\s*(?:<(https?:\/\/[^>\n]+)>|(https?:\/\/[^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/gi;
  for (const match of cleaned.matchAll(inlineImageRe)) {
    const url = match[1] ?? match[2];
    if (url) {
      images.push(url);
    }
  }

  // 2. Reference-style Markdown images: ![alt][ref], ![alt][], ![ref]
  const refUrls = new Map();
  const refDefRe =
    /^[ \t]{0,3}\[([^\]]+)\]:[ \t]*<?(https?:\/\/[^\s>]+)>?(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gim;
  for (const match of cleaned.matchAll(refDefRe)) {
    refUrls.set(normalizeRefLabel(match[1]), match[2]);
  }
  if (refUrls.size > 0) {
    const fullRefRe = /!\[([^\]]*)\]\[([^\]]*)\]/g;
    for (const match of cleaned.matchAll(fullRefRe)) {
      const label = normalizeRefLabel(match[2] || match[1]);
      const url = refUrls.get(label);
      if (url) {
        images.push(url);
      }
    }
    const shortcutRefRe = /!\[([^\]]+)\](?![([\]])/g;
    for (const match of cleaned.matchAll(shortcutRefRe)) {
      const url = refUrls.get(normalizeRefLabel(match[1]));
      if (url) {
        images.push(url);
      }
    }
  }

  // 3. HTML <img> tags with http(s) src
  const htmlImgRe =
    /<img\b[^>]*?\bsrc\s*=\s*(?:"(https?:\/\/[^"\s]+)"|'(https?:\/\/[^'\s]+)'|(https?:\/\/[^\s>"']+))/gi;
  for (const match of cleaned.matchAll(htmlImgRe)) {
    const url = match[1] ?? match[2] ?? match[3];
    if (url) {
      images.push(url);
    }
  }

  return images;
}

export function hasPrDescriptionImage(body) {
  return findPrDescriptionImages(body).length > 0;
}

export function assertVisualChangeScreenshots(body) {
  const images = findPrDescriptionImages(body);
  if (images.length > 0) {
    return { ok: true, images, message: '' };
  }
  return {
    ok: false,
    images,
    message: [
      'Visual diff opt-out (`visual-change` label) requires at least one screenshot image in the PR description.',
      'Add all relevant before/after screenshots (up to five pairs) using Markdown (`![alt](https://...)`) or HTML (`<img src="https://...">`), then re-run this check.',
    ].join('\n'),
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const result = assertVisualChangeScreenshots(process.env.PR_BODY ?? '');
  if (!result.ok) {
    console.error(result.message);
    process.exitCode = 1;
  } else {
    console.log(
      `Visual-change opt-out verified: found ${result.images.length} image(s) in PR description.`
    );
  }
}
