#!/usr/bin/env node
/**
 * Print a plain-English documentation outline of all assertions/tests across
 * both `node:test` (`*.test.mjs`) and Playwright (`*.spec.cjs`) suites without
 * executing any test bodies or starting servers.
 *
 * Parameterized loops (same test call repeated across routes/viewports/modules,
 * or sibling describe blocks repeating identical assertions) are collapsed by
 * default so each assertion is stated once with the variants it covers.
 *
 * Usage:
 *   node scripts/test-docs.mjs [filters...]
 *   node scripts/test-docs.mjs --md [filters...]
 *   node scripts/test-docs.mjs --html [filters...]
 *   node scripts/test-docs.mjs --json [filters...]
 *   node scripts/test-docs.mjs --expand [filters...]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repoRoot = path.resolve(import.meta.dirname, '..');
const testRoot = path.join(repoRoot, 'test');
const COLLECTOR_KEY = Symbol.for('speedshop.testDocsCollector');

const GROUP_ORDER = ['contract', 'no-js', 'unit', 'impl', 'system'];

function noop() {}

function plural(count, singular, pluralWord = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function compareStrings(a, b) {
  return a.localeCompare(b);
}

function escapeHtml(value) {
  return String(value).replaceAll(/[&<>"]/g, (ch) => {
    if (ch === '&') {
      return '&amp;';
    }
    if (ch === '<') {
      return '&lt;';
    }
    if (ch === '>') {
      return '&gt;';
    }
    return '&quot;';
  });
}

function parseArgs(argv) {
  const filters = [];
  let format = 'text';
  let expand = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--md' || arg === '--markdown') {
      format = 'markdown';
    } else if (arg === '--html') {
      format = 'html';
    } else if (arg === '--json') {
      format = 'json';
    } else if (arg === '--expand' || arg === '--raw') {
      expand = true;
    } else if (arg === '--filter' || arg === '-f') {
      const next = argv[i + 1];
      if (next) {
        filters.push(next);
        i += 1;
      }
    } else if (arg.startsWith('--filter=')) {
      const value = arg.slice('--filter='.length);
      if (value) {
        filters.push(value);
      }
    } else if (!arg.startsWith('-')) {
      filters.push(arg);
    }
  }

  const tokens = filters
    .flatMap((value) => value.trim().toLowerCase().split(/\s+/))
    .filter(Boolean);

  return { expand, format, help, tokens };
}

function printHelp() {
  console.log(`Usage: npm run test:docs -- [options] [filters...]

List all unit, Worker E2E, browser, no-JS, and system tests in plain English
without executing test bodies or hitting the network.

Options:
  --md, --markdown     Output as Markdown
  --html               Output as a self-contained searchable HTML page
  --json               Output as JSON
  --expand, --raw      Do not collapse parameterized loops or repeated suites
  -f, --filter <text>  Filter by suite, file, describe, or test title
  -h, --help           Show this help message

Examples:
  npm run test:docs
  npm run test:docs -- retainer
  npm run test:docs -- unit cache
  npm run test:docs -- --html > /tmp/test-docs.html && open /tmp/test-docs.html`);
}

function findNodeTestFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findNodeTestFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.test.mjs')) {
      results.push(fullPath);
    }
  }

  return results.sort(compareStrings);
}

function groupNameForNodeTest(relPath) {
  const normalized = relPath.split(path.sep).join('/');
  if (normalized.startsWith('test/impl/') || normalized.startsWith('test/worker/')) {
    return 'unit';
  }
  if (normalized.startsWith('test/system/')) {
    return 'system';
  }
  const parts = normalized.split('/');
  return parts[1] || 'unit';
}

function parseTestCallArgs(args) {
  const title = typeof args[0] === 'string' ? args[0] : String(args[0] ?? '<unnamed>');
  let options = {};
  let fn = null;

  if (typeof args[1] === 'function') {
    fn = args[1];
  } else if (args[1] && typeof args[1] === 'object') {
    options = args[1];
    if (typeof args[2] === 'function') {
      fn = args[2];
    }
  }

  return { title, options, fn };
}

function createRecordHandle(recorder) {
  const handle = (...args) => recorder({}, ...args);
  handle.skip = (...args) => recorder({ skipped: true }, ...args);
  handle.todo = (...args) => recorder({ todo: true }, ...args);
  handle.only = (...args) => recorder({}, ...args);
  return handle;
}

function createNodeTestCollector() {
  let root = null;
  let stack = [];

  const currentContainer = () => stack.at(-1) ?? root;

  const recordSuite = (extraFlags, ...args) => {
    const { title, options, fn } = parseTestCallArgs(args);
    const node = {
      title,
      skipped: Boolean(extraFlags.skipped || options.skip),
      todo: Boolean(extraFlags.todo || options.todo),
      suites: [],
      tests: [],
    };

    const parent = currentContainer();
    if (parent) {
      parent.suites.push(node);
    }

    if (typeof fn === 'function') {
      stack.push(node);
      try {
        fn();
      } finally {
        stack.pop();
      }
    }
  };

  const recordTest = (extraFlags, ...args) => {
    const { title, options } = parseTestCallArgs(args);
    const node = {
      title,
      count: 1,
      skipped: Boolean(extraFlags.skipped || options.skip),
      todo: Boolean(extraFlags.todo || options.todo),
    };
    const parent = currentContainer();
    if (parent) {
      parent.tests.push(node);
    }
  };

  const describe = createRecordHandle(recordSuite);
  const suite = createRecordHandle(recordSuite);
  const it = createRecordHandle(recordTest);
  const test = createRecordHandle(recordTest);

  return {
    describe,
    suite,
    it,
    test,
    before: noop,
    after: noop,
    beforeEach: noop,
    afterEach: noop,
    mock: { fn: () => noop, method: () => noop, reset: noop },
    reset(fileNode) {
      root = fileNode;
      stack = [fileNode];
    },
  };
}

async function collectNodeTests() {
  const files = findNodeTestFiles(testRoot);
  if (files.length === 0) {
    return new Map();
  }

  const collector = createNodeTestCollector();
  globalThis[COLLECTOR_KEY] = collector;

  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'node:test') {
        return { url: 'test-docs-stub:node-test', shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'test-docs-stub:node-test') {
        return {
          format: 'module',
          shortCircuit: true,
          source: [
            `const c = globalThis[Symbol.for('speedshop.testDocsCollector')];`,
            `export const { describe, suite, it, test, before, after, beforeEach, afterEach, mock } = c;`,
            `export default c.test;`,
          ].join('\n'),
        };
      }
      return nextLoad(url, context);
    },
  });

  const groups = new Map();

  try {
    for (const fullPath of files) {
      const relPath = path.relative(repoRoot, fullPath).split(path.sep).join('/');
      const groupName = groupNameForNodeTest(relPath);
      const fileNode = { file: relPath, suites: [], tests: [] };
      collector.reset(fileNode);
      await import(pathToFileURL(fullPath).href);

      if (!groups.has(groupName)) {
        groups.set(groupName, []);
      }
      groups.get(groupName).push(fileNode);
    }
  } finally {
    hook.deregister();
    delete globalThis[COLLECTOR_KEY];
  }

  return groups;
}

function collectPlaywrightProjectFile(pwSuite, projectName) {
  const tests = [];
  for (const spec of pwSuite.specs ?? []) {
    const matching = (spec.tests ?? []).filter((t) => t.projectName === projectName);
    const loc =
      spec.file && typeof spec.line === 'number' && typeof spec.column === 'number'
        ? `${spec.file}:${spec.line}:${spec.column}`
        : null;

    for (const testEntry of matching) {
      const annotations = testEntry.annotations ?? [];
      const isFixme = annotations.some((a) => a.type === 'fixme');
      const isSkipped =
        testEntry.expectedStatus === 'skipped' || annotations.some((a) => a.type === 'skip');
      tests.push({
        title: spec.title,
        count: 1,
        loc,
        skipped: isSkipped && !isFixme,
        todo: isFixme,
      });
    }
  }

  const suites = [];
  for (const child of pwSuite.suites ?? []) {
    const childResult = collectPlaywrightProjectFile(child, projectName);
    if (childResult.suites.length > 0 || childResult.tests.length > 0) {
      suites.push({
        title: child.title,
        skipped: false,
        todo: false,
        suites: childResult.suites,
        tests: childResult.tests,
      });
    }
  }

  return { suites, tests };
}

function collectProjectNames(pwSuite, names = new Set()) {
  for (const spec of pwSuite.specs ?? []) {
    for (const testEntry of spec.tests ?? []) {
      if (testEntry.projectName) {
        names.add(testEntry.projectName);
      }
    }
  }
  for (const child of pwSuite.suites ?? []) {
    collectProjectNames(child, names);
  }
  return names;
}

function collectPlaywrightTests() {
  const playwrightBin = path.join(repoRoot, 'node_modules', '.bin', 'playwright');
  const raw = execFileSync(
    playwrightBin,
    ['test', '--config', 'playwright.config.cjs', '--list', '--reporter=json'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    }
  );

  const report = JSON.parse(raw);
  const groups = new Map();

  for (const fileSuite of report.suites ?? []) {
    const relPath = (fileSuite.file || fileSuite.title).split(path.sep).join('/');
    const projects = collectProjectNames(fileSuite);

    for (const projectName of projects) {
      const { suites, tests } = collectPlaywrightProjectFile(fileSuite, projectName);
      if (suites.length === 0 && tests.length === 0) {
        continue;
      }
      if (!groups.has(projectName)) {
        groups.set(projectName, []);
      }
      groups.get(projectName).push({ file: relPath, suites, tests });
    }
  }

  return groups;
}

function tokenizeTitle(title) {
  // Keep viewport dimensions like "1280 x 900" as a single token.
  const matches = title.match(/\d+\s+x\s+\d+|\S+/g);
  return matches ?? [];
}

function inferDimensionLabel(values, contextText) {
  if (values.every((v) => v.startsWith('/'))) {
    return 'route';
  }
  if (values.every((v) => /^\d+\s+x\s+\d+$/.test(v))) {
    return 'viewport';
  }
  if (values.length === 2 && values.includes('light') && values.includes('dark')) {
    return 'color';
  }
  if (values.every((v) => /\.(?:[cm]?js|tsx?)$/.test(v))) {
    if (/\bviz\b|visualization/i.test(contextText)) {
      return 'viz';
    }
    return 'module';
  }
  if (/\bviz\b|visualization/i.test(contextText)) {
    return 'viz';
  }
  return 'case';
}

function collapseSameLocTests(tests, contextText) {
  if (tests.length < 2) {
    return tests;
  }

  const tokenized = tests.map((t) => tokenizeTitle(t.title));
  const tokenLen = tokenized[0].length;
  if (tokenLen === 0 || tokenized.some((tokens) => tokens.length !== tokenLen)) {
    return tests;
  }

  const allSameFlags = tests.every(
    (t) => t.skipped === tests[0].skipped && t.todo === tests[0].todo
  );
  if (!allSameFlags) {
    return tests;
  }

  const dimensions = [];
  const templateParts = [];

  for (let i = 0; i < tokenLen; i += 1) {
    const uniqueValues = [];
    const seen = new Set();
    for (const tokens of tokenized) {
      const value = tokens[i];
      if (!seen.has(value)) {
        seen.add(value);
        uniqueValues.push(value);
      }
    }

    if (uniqueValues.length === 1) {
      templateParts.push(uniqueValues[0]);
    } else {
      const label = inferDimensionLabel(uniqueValues, contextText);
      dimensions.push({ label, values: uniqueValues });
      templateParts.push(`each ${label}`);
    }
  }

  if (dimensions.length === 0) {
    return tests;
  }

  return [
    {
      title: templateParts.join(' '),
      count: tests.length,
      skipped: tests[0].skipped,
      todo: tests[0].todo,
      dimensions,
    },
  ];
}

function collapseTestsInContainer(tests, contextText) {
  // 1. Group tests emitted from the same Playwright source location (loop body).
  const byLoc = new Map();
  const ordered = [];

  for (const test of tests) {
    if (test.loc) {
      let bucket = byLoc.get(test.loc);
      if (!bucket) {
        bucket = [];
        byLoc.set(test.loc, bucket);
        ordered.push({ kind: 'bucket', bucket });
      }
      bucket.push(test);
    } else {
      ordered.push({ kind: 'single', test });
    }
  }

  const collapsed = [];
  for (const entry of ordered) {
    if (entry.kind === 'single') {
      collapsed.push(entry.test);
    } else {
      collapsed.push(...collapseSameLocTests(entry.bucket, contextText));
    }
  }

  // 2. If multiple collapsed tests share the exact same primary dimension
  //    (e.g., accessibility running multiple assertions across the same 10 routes),
  //    hoist them into a shared "For each <label>" suite so the list isn't repeated.
  const sharedByKey = new Map();
  for (const test of collapsed) {
    if (test.dimensions && test.dimensions.length > 0) {
      const dim = test.dimensions[0];
      const key = `${dim.label}\0${dim.values.join('\0')}`;
      if (!sharedByKey.has(key)) {
        sharedByKey.set(key, { dim, tests: [] });
      }
      sharedByKey.get(key).tests.push(test);
    }
  }

  const remainingTests = [];
  const hoistedSuites = [];
  const emittedKeys = new Set();

  for (const test of collapsed) {
    if (test.dimensions && test.dimensions.length > 0) {
      const dim = test.dimensions[0];
      const key = `${dim.label}\0${dim.values.join('\0')}`;
      const shared = sharedByKey.get(key);
      if (shared && shared.tests.length >= 2) {
        if (!emittedKeys.has(key)) {
          emittedKeys.add(key);
          const leadingPrefix = `each ${dim.label} `;
          const stripPrefix = shared.tests.every((t) => t.title.startsWith(leadingPrefix));
          hoistedSuites.push({
            title: `For each ${dim.label}`,
            forEach: dim,
            skipped: false,
            todo: false,
            suites: [],
            tests: shared.tests.map((t) => {
              const restDims = t.dimensions.slice(1);
              const entry = {
                title: stripPrefix ? t.title.slice(leadingPrefix.length) : t.title,
                count: t.count,
                skipped: t.skipped,
                todo: t.todo,
              };
              if (restDims.length > 0) {
                entry.dimensions = restDims;
              }
              return entry;
            }),
          });
        }
        continue;
      }
    }
    remainingTests.push(test);
  }

  return { tests: remainingTests, hoistedSuites };
}

function testListSignature(tests) {
  return JSON.stringify(
    tests.map((t) => ({
      title: t.title,
      skipped: Boolean(t.skipped),
      todo: Boolean(t.todo),
    }))
  );
}

function collapseNode(node, contextText) {
  const nextContext = `${contextText} ${node.title ?? node.file ?? ''}`;

  // Recurse into child suites first.
  const processedChildren = node.suites.map((child) => collapseNode(child, nextContext));

  // Flip sibling leaf suites that repeat the exact same test assertions
  // (e.g., `for (const file of vizFiles) describe(file, () => { it(...); })`).
  const leafGroups = new Map();
  for (const child of processedChildren) {
    if (child.suites.length === 0 && child.tests.length > 0 && !child.forEach) {
      const sig = testListSignature(child.tests);
      if (!leafGroups.has(sig)) {
        leafGroups.set(sig, []);
      }
      leafGroups.get(sig).push(child);
    }
  }

  const collapsedChildren = [];
  const emittedSigs = new Set();

  for (const child of processedChildren) {
    if (child.suites.length === 0 && child.tests.length > 0 && !child.forEach) {
      const sig = testListSignature(child.tests);
      const siblings = leafGroups.get(sig);
      if (siblings && siblings.length >= 2) {
        if (!emittedSigs.has(sig)) {
          emittedSigs.add(sig);
          const values = siblings.map((s) => s.title);
          const label = inferDimensionLabel(values, nextContext);
          collapsedChildren.push({
            title: `For each ${label}`,
            forEach: { label, values },
            skipped: false,
            todo: false,
            suites: [],
            tests: siblings[0].tests.map((t) => ({
              title: t.title,
              count: (t.count ?? 1) * values.length,
              skipped: t.skipped,
              todo: t.todo,
            })),
          });
        }
        continue;
      }
    }
    collapsedChildren.push(child);
  }

  const { tests, hoistedSuites } = collapseTestsInContainer(node.tests, nextContext);

  return {
    ...node,
    tests,
    suites: [...hoistedSuites, ...collapsedChildren],
  };
}

function collapseGroups(groups) {
  return groups.map((group) => ({
    ...group,
    files: group.files.map((fileNode) => collapseNode(fileNode, `${group.name} ${fileNode.file}`)),
  }));
}

function stripInternalFields(node) {
  return {
    ...node,
    tests: node.tests.map((t) => {
      const clean = { title: t.title, count: t.count ?? 1, skipped: t.skipped, todo: t.todo };
      if (t.dimensions) {
        clean.dimensions = t.dimensions;
      }
      return clean;
    }),
    suites: node.suites.map((s) => stripInternalFields(s)),
  };
}

function filterNode(node, ancestors, tokens) {
  if (tokens.length === 0) {
    return node;
  }

  const filteredTests = node.tests.filter((t) => {
    const haystack = [...ancestors, t.title].join(' ').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });

  const filteredSuites = [];
  for (const suite of node.suites) {
    const nextSuite = filterNode(suite, [...ancestors, suite.title], tokens);
    if (nextSuite.suites.length > 0 || nextSuite.tests.length > 0) {
      filteredSuites.push(nextSuite);
    }
  }

  return { ...node, suites: filteredSuites, tests: filteredTests };
}

function filterGroups(groups, tokens) {
  if (tokens.length === 0) {
    return groups;
  }

  const filtered = [];
  for (const group of groups) {
    const files = [];
    for (const fileNode of group.files) {
      const nextFile = filterNode(fileNode, [group.name, fileNode.file], tokens);
      if (nextFile.suites.length > 0 || nextFile.tests.length > 0) {
        files.push(nextFile);
      }
    }
    if (files.length > 0) {
      filtered.push({ ...group, files });
    }
  }
  return filtered;
}

function countStats(node) {
  let assertions = node.tests.length;
  let cases = node.tests.reduce((sum, t) => sum + (t.count ?? 1), 0);
  for (const suite of node.suites) {
    const child = countStats(suite);
    assertions += child.assertions;
    cases += child.cases;
  }
  return { assertions, cases };
}

function sumGroupStats(group) {
  let assertions = 0;
  let cases = 0;
  for (const fileNode of group.files) {
    const s = countStats(fileNode);
    assertions += s.assertions;
    cases += s.cases;
  }
  return { assertions, cases, files: group.files.length };
}

function formatCountSummary(assertions, cases) {
  if (assertions === cases) {
    return plural(cases, 'test');
  }
  return `${plural(assertions, 'assertion')}, ${plural(cases, 'test case')}`;
}

function formatStatusTag(test) {
  if (test.todo) {
    return ' [todo]';
  }
  if (test.skipped) {
    return ' [skipped]';
  }
  return '';
}

function renderText(groups) {
  const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
  const bold = (s) => (useColor ? `\u001b[1m${s}\u001b[0m` : s);
  const dim = (s) => (useColor ? `\u001b[2m${s}\u001b[0m` : s);

  const lines = [];
  let totalAssertions = 0;
  let totalCases = 0;
  let totalFiles = 0;

  const renderTestLine = (test, indent) => {
    const countTag = test.dimensions ? `  ${dim(`(${plural(test.count, 'case')})`)}` : '';
    lines.push(`${indent}- ${test.title}${dim(formatStatusTag(test))}${countTag}`);
    if (test.dimensions) {
      for (const dimEntry of test.dimensions) {
        lines.push(
          `${indent}    ${dim(`${dimEntry.label} (${dimEntry.values.length}): ${dimEntry.values.join(', ')}`)}`
        );
      }
    }
  };

  const renderSuite = (suite, depth, fileLabel) => {
    const indent = '  '.repeat(depth);
    const suffix = fileLabel ? `  ${dim(`(${fileLabel})`)}` : '';
    if (suite.forEach) {
      const { label, values } = suite.forEach;
      lines.push(
        `${indent}${bold(`For each ${label}`)} ${dim(`(${values.length}): ${values.join(', ')}`)}${suffix}`
      );
    } else {
      lines.push(`${indent}${suite.title}${suffix}`);
    }

    for (const test of suite.tests) {
      renderTestLine(test, `${indent}  `);
    }
    for (const child of suite.suites) {
      renderSuite(child, depth + 1, null);
    }
  };

  for (const group of groups) {
    const stats = sumGroupStats(group);
    totalAssertions += stats.assertions;
    totalCases += stats.cases;
    totalFiles += stats.files;

    lines.push(
      `${bold(group.name)} ${dim(`(${formatCountSummary(stats.assertions, stats.cases)}, ${plural(stats.files, 'file')})`)}`
    );

    for (const fileNode of group.files) {
      if (fileNode.tests.length > 0 && fileNode.suites.length === 0) {
        lines.push(`  ${dim(fileNode.file)}`);
        for (const test of fileNode.tests) {
          renderTestLine(test, '    ');
        }
      } else {
        for (const test of fileNode.tests) {
          renderTestLine(test, '  ');
        }
        for (const suite of fileNode.suites) {
          renderSuite(suite, 1, fileNode.file);
        }
      }
    }

    lines.push('');
  }

  lines.push(
    bold(
      `Total: ${formatCountSummary(totalAssertions, totalCases)} across ${plural(totalFiles, 'file')} (${plural(groups.length, 'suite')})`
    )
  );

  return lines.join('\n');
}

function renderMarkdown(groups) {
  const lines = ['# Test Documentation', ''];
  let totalAssertions = 0;
  let totalCases = 0;
  let totalFiles = 0;

  const renderMdTest = (test, indent) => {
    const countTag = test.dimensions ? ` _(${plural(test.count, 'case')})_` : '';
    lines.push(`${indent}- ${test.title}${formatStatusTag(test)}${countTag}`);
    if (test.dimensions) {
      for (const dimEntry of test.dimensions) {
        const list = dimEntry.values.map((v) => `\`${v}\``).join(', ');
        lines.push(`${indent}  - _${dimEntry.label} (${dimEntry.values.length}):_ ${list}`);
      }
    }
  };

  const renderNestedSuite = (suite, depth) => {
    const indent = '  '.repeat(depth);
    if (suite.forEach) {
      const { label, values } = suite.forEach;
      const list = values.map((v) => `\`${v}\``).join(', ');
      lines.push(`${indent}- **For each ${label} (${values.length}):** ${list}`);
    } else {
      lines.push(`${indent}- **${suite.title}**`);
    }
    for (const test of suite.tests) {
      renderMdTest(test, `${indent}  `);
    }
    for (const child of suite.suites) {
      renderNestedSuite(child, depth + 1);
    }
  };

  for (const group of groups) {
    const stats = sumGroupStats(group);
    totalAssertions += stats.assertions;
    totalCases += stats.cases;
    totalFiles += stats.files;

    lines.push(
      `## ${group.name} (${formatCountSummary(stats.assertions, stats.cases)}, ${plural(stats.files, 'file')})`,
      ''
    );

    for (const fileNode of group.files) {
      if (fileNode.tests.length > 0) {
        lines.push(`### \`${fileNode.file}\``, '');
        for (const test of fileNode.tests) {
          renderMdTest(test, '');
        }
        lines.push('');
      }

      for (const suite of fileNode.suites) {
        lines.push(`### ${suite.title}`, '', `_${fileNode.file}_`, '');
        for (const test of suite.tests) {
          renderMdTest(test, '');
        }
        for (const child of suite.suites) {
          renderNestedSuite(child, 0);
        }
        lines.push('');
      }
    }
  }

  lines.push(
    `---`,
    '',
    `**Total:** ${formatCountSummary(totalAssertions, totalCases)} across ${plural(totalFiles, 'file')} (${plural(groups.length, 'suite')})`
  );

  return lines.join('\n');
}

function renderHtml(groups) {
  let totalAssertions = 0;
  let totalCases = 0;
  let totalFiles = 0;

  const renderPills = (values) =>
    values.map((v) => `<span class="pill">${escapeHtml(v)}</span>`).join('');

  const renderTestsHtml = (tests) =>
    tests
      .map((t) => {
        const statusTag = t.todo
          ? ' <span class="tag">todo</span>'
          : t.skipped
            ? ' <span class="tag">skipped</span>'
            : '';
        const countTag = t.dimensions
          ? ` <span class="count-badge">${escapeHtml(plural(t.count, 'case'))}</span>`
          : '';
        const dimsHtml = t.dimensions
          ? `<div class="dims">${t.dimensions
              .map(
                (d) =>
                  `<div class="dim-row"><span class="dim-label">${escapeHtml(d.label)} (${d.values.length})</span><span class="pills">${renderPills(d.values)}</span></div>`
              )
              .join('')}</div>`
          : '';
        return `<li class="test-item" data-cases="${t.count ?? 1}"><div class="test-line">${escapeHtml(t.title)}${statusTag}${countTag}</div>${dimsHtml}</li>`;
      })
      .join('');

  const renderSuiteHtml = (suite, fileLabel) => {
    const fileHtml = fileLabel ? `<span class="file">${escapeHtml(fileLabel)}</span>` : '';
    const headerHtml = suite.forEach
      ? `<div class="suite-header for-each-header"><span class="for-each-label">For each ${escapeHtml(suite.forEach.label)} (${suite.forEach.values.length})</span><span class="pills">${renderPills(suite.forEach.values)}</span>${fileHtml}</div>`
      : `<div class="suite-header"><strong>${escapeHtml(suite.title)}</strong>${fileHtml}</div>`;
    const testsHtml = suite.tests.length > 0 ? `<ul>${renderTestsHtml(suite.tests)}</ul>` : '';
    const childrenHtml = suite.suites.map((child) => renderSuiteHtml(child, null)).join('');
    const suiteClass = suite.forEach ? 'suite for-each-suite' : 'suite';
    return `<div class="${suiteClass}">${headerHtml}${testsHtml}${childrenHtml}</div>`;
  };

  const sectionsHtml = groups
    .map((group) => {
      const stats = sumGroupStats(group);
      totalAssertions += stats.assertions;
      totalCases += stats.cases;
      totalFiles += stats.files;

      const filesHtml = group.files
        .map((f) => {
          const topTests =
            f.tests.length > 0
              ? `<div class="suite"><div class="suite-header"><span class="file">${escapeHtml(f.file)}</span></div><ul>${renderTestsHtml(f.tests)}</ul></div>`
              : '';
          const suites = f.suites.map((s) => renderSuiteHtml(s, f.file)).join('');
          return topTests + suites;
        })
        .join('');

      return `<section class="group" data-group="${escapeHtml(group.name)}">
        <details open>
          <summary><span class="group-name">${escapeHtml(group.name)}</span><span class="meta">${escapeHtml(formatCountSummary(stats.assertions, stats.cases))} · ${escapeHtml(plural(stats.files, 'file'))}</span></summary>
          <div class="group-body">${filesHtml}</div>
        </details>
      </section>`;
    })
    .join('\n');

  const summaryText = `${formatCountSummary(totalAssertions, totalCases)} across ${plural(totalFiles, 'file')} (${plural(groups.length, 'suite')})`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Speedshop Test Documentation (${totalAssertions} assertions · ${totalCases} cases)</title>
<style>
  :root { color-scheme: light dark; --bg: #fff; --fg: #18181b; --muted: #6b7280; --border: #e4e4e7; --card: #fafafa; --pill-bg: #f4f4f5; --pill-fg: #3f3f46; --foreach-bg: #f8fafc; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #0f1115; --fg: #eceef2; --muted: #9ca3af; --border: #262a34; --card: #161922; --pill-bg: #1f2430; --pill-fg: #d1d5db; --foreach-bg: #141821; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; background: var(--bg); color: var(--fg); }
  main { max-width: 960px; margin: 0 auto; padding: 32px 24px 64px; }
  header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
  .summary { color: var(--muted); font-size: 14px; }
  .toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 24px; position: sticky; top: 0; background: var(--bg); padding: 10px 0; border-bottom: 1px solid var(--border); z-index: 10; }
  input[type="search"] { flex: 1; padding: 8px 12px; font: inherit; border: 1px solid var(--border); border-radius: 6px; background: var(--card); color: var(--fg); }
  .match-count { font-size: 13px; color: var(--muted); white-space: nowrap; }
  section.group { margin-bottom: 20px; border: 1px solid var(--border); border-radius: 8px; background: var(--card); overflow: hidden; }
  summary { cursor: pointer; padding: 12px 16px; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; user-select: none; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: "▾"; margin-right: 8px; color: var(--muted); display: inline-block; transition: transform 0.12s; }
  details:not([open]) > summary::before { transform: rotate(-90deg); }
  .group-name { font-weight: 700; font-size: 16px; }
  .meta { color: var(--muted); font-size: 13px; margin-left: auto; }
  .group-body { padding: 4px 16px 14px; border-top: 1px solid var(--border); background: var(--bg); }
  .suite { margin: 16px 0 10px; }
  .suite .suite { margin: 10px 0 10px 14px; padding: 10px 12px; border-left: 3px solid var(--border); background: var(--foreach-bg); border-radius: 0 6px 6px 0; }
  .suite-header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin-bottom: 6px; }
  .for-each-header { align-items: center; gap: 6px; }
  .for-each-label { font-weight: 600; font-size: 13px; color: var(--muted); white-space: nowrap; }
  .file { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); }
  ul { margin: 4px 0 8px; padding-left: 20px; }
  li { margin: 4px 0; }
  .dims { margin: 4px 0 6px; display: flex; flex-direction: column; gap: 4px; }
  .dim-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; }
  .dim-label { color: var(--muted); font-weight: 600; }
  .pills { display: inline-flex; flex-wrap: wrap; gap: 4px; }
  .pill { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; padding: 1px 6px; border-radius: 4px; background: var(--pill-bg); color: var(--pill-fg); border: 1px solid var(--border); }
  .count-badge, .tag { font-size: 11px; padding: 1px 6px; border-radius: 99px; border: 1px solid var(--border); color: var(--muted); margin-left: 6px; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<main>
  <header>
    <h1>Speedshop Test Documentation</h1>
    <div class="summary">${escapeHtml(summaryText)}</div>
  </header>
  <div class="toolbar">
    <input id="q" type="search" placeholder="Filter assertions, suites, routes, viz names, or file paths..." autofocus />
    <span id="count" class="match-count">${totalAssertions} assertions (${totalCases} cases)</span>
  </div>
  ${sectionsHtml}
</main>
<script>
  const input = document.getElementById("q");
  const countEl = document.getElementById("count");
  const groups = [...document.querySelectorAll("section.group")];
  function applyFilter() {
    const tokens = input.value.trim().toLowerCase().split(/\\s+/).filter(Boolean);
    let shownAssertions = 0;
    let shownCases = 0;
    for (const group of groups) {
      const groupText = group.dataset.group.toLowerCase();
      let groupVisible = false;
      const suites = [...group.querySelectorAll(":scope > details > .group-body > .suite")];
      function filterSuite(el, prefix) {
        const header = el.querySelector(":scope > .suite-header");
        const suiteText = prefix + " " + (header ? header.textContent.toLowerCase() : "");
        let anyVisible = false;
        for (const li of el.querySelectorAll(":scope > ul > li")) {
          const hay = suiteText + " " + li.textContent.toLowerCase();
          const match = tokens.every((t) => hay.includes(t));
          li.classList.toggle("hidden", !match);
          if (match) {
            anyVisible = true;
            shownAssertions += 1;
            shownCases += Number(li.dataset.cases || 1);
          }
        }
        for (const child of el.querySelectorAll(":scope > .suite")) {
          if (filterSuite(child, suiteText)) anyVisible = true;
        }
        el.classList.toggle("hidden", !anyVisible);
        return anyVisible;
      }
      for (const s of suites) {
        if (filterSuite(s, groupText)) groupVisible = true;
      }
      group.classList.toggle("hidden", !groupVisible);
    }
    countEl.textContent = shownAssertions + " assertions (" + shownCases + " cases)";
  }
  input.addEventListener("input", applyFilter);
</script>
</body>
</html>`;
}

async function main() {
  const { expand, format, help, tokens } = parseArgs(process.argv.slice(2));
  if (help) {
    printHelp();
    return;
  }

  const [nodeGroups, pwGroups] = await Promise.all([
    collectNodeTests(),
    Promise.resolve().then(() => collectPlaywrightTests()),
  ]);

  const merged = new Map();
  for (const source of [nodeGroups, pwGroups]) {
    for (const [name, files] of source.entries()) {
      if (!merged.has(name)) {
        merged.set(name, []);
      }
      merged.get(name).push(...files);
    }
  }

  const orderedNames = [
    ...GROUP_ORDER.filter((name) => merged.has(name)),
    ...[...merged.keys()].filter((name) => !GROUP_ORDER.includes(name)).sort(compareStrings),
  ];

  const groups = orderedNames.map((name) => ({
    name,
    files: merged.get(name).sort((a, b) => compareStrings(a.file, b.file)),
  }));

  const filtered = filterGroups(groups, tokens);
  const finalGroups = (expand ? filtered : collapseGroups(filtered)).map((group) => ({
    ...group,
    files: group.files.map((fileNode) => stripInternalFields(fileNode)),
  }));

  if (format === 'json') {
    let totalAssertions = 0;
    let totalCases = 0;
    let totalFiles = 0;
    for (const group of finalGroups) {
      const s = sumGroupStats(group);
      totalAssertions += s.assertions;
      totalCases += s.cases;
      totalFiles += s.files;
    }
    console.log(
      JSON.stringify(
        {
          totalAssertions,
          totalTests: totalCases,
          totalFiles,
          totalSuites: finalGroups.length,
          suites: finalGroups,
        },
        null,
        2
      )
    );
    return;
  }

  if (format === 'markdown') {
    console.log(renderMarkdown(finalGroups));
    return;
  }

  if (format === 'html') {
    console.log(renderHtml(finalGroups));
    return;
  }

  console.log(renderText(finalGroups));
}

await main();
