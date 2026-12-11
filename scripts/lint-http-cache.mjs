#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STATIC_HEADERS } from './static-headers.mjs';

const repoRootDefault = path.resolve(import.meta.dirname, '..');

const BOOLEAN_DIRECTIVES = new Set([
  'public',
  'private',
  'no-store',
  'must-revalidate',
  'proxy-revalidate',
  'immutable',
  'no-transform',
]);

const NUMERIC_DIRECTIVES = new Set([
  'max-age',
  's-maxage',
  'stale-while-revalidate',
  'stale-if-error',
]);

const OPTIONAL_VALUE_DIRECTIVES = new Set(['no-cache']);

const HASHED_ASSET_RE =
  /^\/assets\/(?:[^/]+-[A-Za-z0-9_-]{8}\.js(?:\.map)?|og\/[a-z0-9-]+\.[a-f0-9]{12}\.(?:png|mp4))$/;

const REPRESENTATIVE_STATIC_PATHS = [
  { path: '/assets/entry-AbCd1234.js', expectImmutable: true },
  { path: '/assets/entry-AbCd1234.js.map', expectImmutable: true },
  { path: '/assets/og/home.0123456789ab.png', expectImmutable: true },
  { path: '/assets/js/viz/dazzle.js', expectImmutable: false },
  { path: '/assets/js/viz/dazzle.js.map', expectImmutable: false },
  { path: '/assets/css/home.css.map', expectImmutable: false },
  { path: '/assets/img/nate.png', expectImmutable: false },
  { path: '/assets/icons/favicon.ico', expectImmutable: false },
  { path: '/assets/posts/img/the-ruby-gvl.png', expectImmutable: false },
  { path: '/assets/generated/sla-reply-histogram.svg', expectImmutable: false },
  { path: '/blog/cybersecurity-and-ai.pdf', expectImmutable: false },
  { path: '/blog/cybersecurity-and-ai/index.pdf', expectImmutable: false },
  { path: '/archives/tune.html', expectImmutable: false },
  { path: '/.well-known/openpgpkey/policy', expectImmutable: false },
  { path: '/_card/card.txt', expectImmutable: false },
  { path: '/robots.txt', expectImmutable: false },
  { path: '/llms.txt', expectImmutable: false },
  { path: '/feed.xml', expectImmutable: false },
  { path: '/sitemap.xml', expectImmutable: false },
  { path: '/holidays.ics', expectImmutable: false },
];

export function parseCacheControl(headerValue) {
  return String(headerValue ?? '')
    .split(',')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) => {
      const eqIdx = raw.indexOf('=');
      if (eqIdx === -1) {
        return { name: raw.toLowerCase(), value: null, raw };
      }
      return {
        name: raw.slice(0, eqIdx).trim().toLowerCase(),
        value: raw.slice(eqIdx + 1).trim(),
        raw,
      };
    });
}

export function validateCacheControl(headerValue, context) {
  const errors = [];
  const trimmed = String(headerValue ?? '').trim();
  if (!trimmed) {
    errors.push(`${context}: empty Cache-Control header`);
    return errors;
  }

  const directives = parseCacheControl(trimmed);
  const seen = new Map();

  for (const dir of directives) {
    if (seen.has(dir.name)) {
      errors.push(`${context}: duplicate Cache-Control directive "${dir.name}"`);
      continue;
    }
    seen.set(dir.name, dir.value);

    if (BOOLEAN_DIRECTIVES.has(dir.name)) {
      if (dir.value !== null) {
        errors.push(`${context}: directive "${dir.name}" must not take a value ("${dir.raw}")`);
      }
    } else if (NUMERIC_DIRECTIVES.has(dir.name)) {
      if (dir.value === null || !/^\d+$/.test(dir.value)) {
        errors.push(
          `${context}: directive "${dir.name}" must be a non-negative integer ("${dir.raw}")`
        );
      }
    } else if (!OPTIONAL_VALUE_DIRECTIVES.has(dir.name)) {
      errors.push(`${context}: unknown or unsupported Cache-Control directive "${dir.raw}"`);
    }
  }

  if (seen.has('public') && seen.has('private')) {
    errors.push(`${context}: contradictory directives "public" and "private"`);
  }

  if (seen.has('no-store')) {
    const conflicting = ['public', 'max-age', 's-maxage', 'immutable', 'stale-while-revalidate'];
    for (const key of conflicting) {
      if (seen.has(key)) {
        errors.push(`${context}: "no-store" must not be combined with "${key}"`);
      }
    }
  }

  const maxAge = seen.has('max-age') ? Number(seen.get('max-age')) : null;
  const sMaxAge = seen.has('s-maxage') ? Number(seen.get('s-maxage')) : null;

  if (seen.has('immutable')) {
    if (seen.has('no-cache') || seen.has('must-revalidate')) {
      errors.push(`${context}: "immutable" conflicts with "no-cache" / "must-revalidate"`);
    }
    if (maxAge === null || maxAge < 86_400) {
      errors.push(`${context}: "immutable" requires max-age >= 86400`);
    }
  }

  if (
    seen.has('stale-while-revalidate') &&
    maxAge === 0 &&
    (sMaxAge === null || sMaxAge === 0)
  ) {
    errors.push(`${context}: "stale-while-revalidate" with max-age=0 and no positive s-maxage`);
  }

  return errors;
}

export function parseStaticHeaders(content) {
  const rules = [];
  const errors = [];
  const lines = String(content ?? '').split(/\r?\n/);
  let currentRule = null;

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    if (!/^[ \t]/.test(raw)) {
      if (!trimmed.startsWith('/')) {
        errors.push(`_headers:${lineNum}: path pattern must start with "/": "${trimmed}"`);
        currentRule = null;
        continue;
      }
      currentRule = { pattern: trimmed, line: lineNum, actions: [] };
      rules.push(currentRule);
      continue;
    }

    if (!currentRule) {
      errors.push(`_headers:${lineNum}: indented header rule has no preceding path pattern`);
      continue;
    }

    if (trimmed.startsWith('!')) {
      const name = trimmed.slice(1).trim();
      if (!name) {
        errors.push(`_headers:${lineNum}: invalid header removal "${trimmed}"`);
        continue;
      }
      currentRule.actions.push({ type: 'unset', name: name.toLowerCase(), value: '', line: lineNum });
      continue;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) {
      errors.push(`_headers:${lineNum}: malformed header line "${trimmed}"`);
      continue;
    }
    const name = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const value = trimmed.slice(colonIdx + 1).trim();
    currentRule.actions.push({ type: 'set', name, value, line: lineNum });
  }

  for (const rule of rules) {
    if (rule.actions.length === 0) {
      errors.push(`_headers:${rule.line}: path rule "${rule.pattern}" defines no headers`);
    }
  }

  return { rules, errors };
}

export function matchesCloudflarePattern(pattern, pathname) {
  const escaped = pattern
    .replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`)
    .replaceAll('*', '.*')
    .replaceAll(/:[A-Za-z0-9_]+/g, '[^/]+');
  return new RegExp(`^${escaped}$`).test(pathname);
}

export function evaluateStaticHeaders(rules, pathname) {
  const headers = new Map();
  for (const rule of rules) {
    if (!matchesCloudflarePattern(rule.pattern, pathname)) {
      continue;
    }
    for (const action of rule.actions) {
      if (action.type === 'unset') {
        headers.delete(action.name);
      } else {
        const list = headers.get(action.name) ?? [];
        list.push(action.value);
        headers.set(action.name, list);
      }
    }
  }
  return headers;
}

export function isHashedAssetPath(pathname) {
  return HASHED_ASSET_RE.test(pathname);
}

function collectFilesRecursive(dir, baseDir = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(baseDir, abs).replaceAll(path.sep, '/');
    if (entry.isDirectory()) {
      if (rel === '.vite') {
        continue;
      }
      collectFilesRecursive(abs, baseDir, out);
    } else if (entry.isFile()) {
      if (entry.name === '.DS_Store' || rel === '_headers') {
        continue;
      }
      out.push(`/${rel}`);
    }
  }
  return out;
}

function checkResolvedPath(rules, pathname, expectImmutable, sourceLabel) {
  const violations = [];
  const headers = evaluateStaticHeaders(rules, pathname);
  const ccValues = headers.get('cache-control') ?? [];

  if (ccValues.length === 0) {
    violations.push(
      `${sourceLabel} (${pathname}): missing Cache-Control rule (falls back to Cloudflare max-age=0, must-revalidate)`
    );
    return violations;
  }

  if (ccValues.length > 1) {
    violations.push(
      `${sourceLabel} (${pathname}): matched ${ccValues.length} Cache-Control headers (${ccValues.join(' | ')}); use "! Cache-Control" before overriding`
    );
    return violations;
  }

  const cc = ccValues[0];
  violations.push(...validateCacheControl(cc, `${sourceLabel} (${pathname})`));

  const directives = new Map(parseCacheControl(cc).map((d) => [d.name, d.value]));
  const hasImmutable = directives.has('immutable');

  if (expectImmutable && !hasImmutable) {
    violations.push(
      `${sourceLabel} (${pathname}): content-hashed asset should include "immutable" (got "${cc}")`
    );
  }
  if (!expectImmutable && hasImmutable) {
    violations.push(
      `${sourceLabel} (${pathname}): unhashed asset must NEVER be marked "immutable" (got "${cc}")`
    );
  }
  if (!expectImmutable) {
    const maxAge = directives.has('max-age') ? Number(directives.get('max-age')) : 0;
    const sMaxAge = directives.has('s-maxage') ? Number(directives.get('s-maxage')) : 0;
    if (maxAge === 0 && sMaxAge === 0 && !directives.has('no-store')) {
      violations.push(
        `${sourceLabel} (${pathname}): unhashed static asset has zero freshness lifetime ("${cc}")`
      );
    }
  }

  return violations;
}

function extractCallBlocks(source, pattern) {
  const blocks = [];
  for (const match of source.matchAll(pattern)) {
    const startIdx = match.index;
    const openParenIdx = source.indexOf('(', startIdx);
    if (openParenIdx === -1) {
      continue;
    }
    let depth = 0;
    let inQuote = null;
    let escaped = false;
    let endIdx = -1;

    for (let i = openParenIdx; i < source.length; i += 1) {
      const ch = source[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (inQuote) {
        if (ch === '\\') {
          escaped = true;
        } else if (ch === inQuote) {
          inQuote = null;
        }
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        inQuote = ch;
        continue;
      }
      if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          endIdx = i + 1;
          break;
        }
      }
    }

    if (endIdx !== -1) {
      const line = source.slice(0, startIdx).split('\n').length;
      blocks.push({ line, text: source.slice(startIdx, endIdx) });
    }
  }
  return blocks;
}

export function lintWorkerSources(repoRoot) {
  const violations = [];

  // 1. Validate cache-policy.ts constants
  const policyRel = 'src/worker/cache-policy.ts';
  const policySrc = fs.readFileSync(path.join(repoRoot, policyRel), 'utf8');
  const constantRe = /export\s+const\s+(CACHE_CONTROL_[A-Z0-9_]+)\s*=\s*['"]([^'"]+)['"]/g;
  const foundConstants = new Map();
  for (const match of policySrc.matchAll(constantRe)) {
    const [, name, value] = match;
    foundConstants.set(name, value);
    violations.push(...validateCacheControl(value, `${policyRel} (${name})`));
  }
  if (foundConstants.size === 0) {
    violations.push(`${policyRel}: no CACHE_CONTROL_* constants found`);
  }
  if (foundConstants.get('CACHE_CONTROL_NO_STORE') !== 'no-store') {
    violations.push(`${policyRel}: CACHE_CONTROL_NO_STORE must be "no-store"`);
  }

  // 2. Audit Worker response sites in index.ts and card.ts
  for (const relPath of ['src/worker/index.ts', 'src/worker/card.ts']) {
    const src = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');

    if (/vary['"]?\s*:\s*['"]\s*\*\s*['"]/i.test(src)) {
      violations.push(`${relPath}: raw "Vary: *" breaks Cloudflare Cache API caching`);
    }

    if (relPath === 'src/worker/index.ts') {
      if (src.includes('edgeCache.put(') && !src.includes('isResponseCacheableAtEdge(')) {
        violations.push(`${relPath}: edgeCache.put() must be guarded by isResponseCacheableAtEdge()`);
      }
    }

    const calls = extractCallBlocks(
      src,
      /\b(?:new\s+Response|HttpServerResponse\.(?:text|unsafeJson))\s*\(/g
    );
    for (const call of calls) {
      const preservesHeaders = /\bheaders\s*:\s*response\.headers\b|\{\s*headers\s*\}/.test(
        call.text
      );
      const setsCacheControl =
        /cache-control|CARD_OK_HEADERS|CARD_NO_STORE_HEADERS/i.test(call.text) || preservesHeaders;

      if (!setsCacheControl) {
        violations.push(
          `${relPath}:${call.line}: response constructor does not explicitly set Cache-Control`
        );
      }

      const errorStatusMatch = call.text.match(/\bstatus\s*:\s*([45]\d\d)\b/);
      if (errorStatusMatch) {
        const hasNoStore = /CACHE_CONTROL_NO_STORE|CARD_NO_STORE_HEADERS|['"]no-store['"]/.test(
          call.text
        );
        if (!hasNoStore) {
          violations.push(
            `${relPath}:${call.line}: HTTP ${errorStatusMatch[1]} error response must set Cache-Control: no-store`
          );
        }
      }
    }
  }

  return violations;
}

export function lintHttpCache({
  repoRoot = repoRootDefault,
  staticHeaders = STATIC_HEADERS,
  distClientDir = path.join(repoRoot, 'dist/client'),
} = {}) {
  const violations = [];

  // 1. Parse and validate _headers syntax and directive semantics
  const { rules, errors: parseErrors } = parseStaticHeaders(staticHeaders);
  violations.push(...parseErrors);

  for (const rule of rules) {
    for (const action of rule.actions) {
      if (action.type === 'set' && action.name === 'cache-control') {
        violations.push(
          ...validateCacheControl(action.value, `_headers:${action.line} (${rule.pattern})`)
        );
      }
    }
  }

  // 2. Check all canonical static asset categories against Cloudflare splat rules
  for (const sample of REPRESENTATIVE_STATIC_PATHS) {
    violations.push(
      ...checkResolvedPath(rules, sample.path, sample.expectImmutable, 'static-headers')
    );
  }

  // 3. When dist/client exists, verify _headers parity and 100% emitted file coverage
  let checkedDistFiles = 0;
  if (distClientDir && fs.existsSync(distClientDir)) {
    const builtHeadersPath = path.join(distClientDir, '_headers');
    if (!fs.existsSync(builtHeadersPath)) {
      violations.push('dist/client/_headers: missing built _headers file');
    } else {
      const builtHeaders = fs.readFileSync(builtHeadersPath, 'utf8');
      if (builtHeaders !== staticHeaders) {
        violations.push(
          'dist/client/_headers: out of sync with scripts/static-headers.mjs (run `npm run build`)'
        );
      }
    }

    const distFiles = collectFilesRecursive(distClientDir);
    checkedDistFiles = distFiles.length;
    for (const pathname of distFiles) {
      violations.push(
        ...checkResolvedPath(rules, pathname, isHashedAssetPath(pathname), 'dist/client')
      );
    }
  }

  // 4. Audit Worker cache policy and response constructors
  violations.push(...lintWorkerSources(repoRoot));

  return {
    violations,
    ruleCount: rules.length,
    checkedRepresentativePaths: REPRESENTATIVE_STATIC_PATHS.length,
    checkedDistFiles,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const result = lintHttpCache();
  if (result.violations.length > 0) {
    for (const v of result.violations) {
      console.error(v);
    }
    console.error(`\nFound ${result.violations.length} HTTP cache violation(s).`);
    process.exitCode = 1;
  } else {
    const distSuffix =
      result.checkedDistFiles > 0 ? `, ${result.checkedDistFiles} built dist/client files` : '';
    console.log(
      `HTTP cache lint passed (${result.ruleCount} _headers rules, ${result.checkedRepresentativePaths} route classes${distSuffix}, Worker sources).`
    );
  }
}
