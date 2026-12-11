import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import erb from 'highlight.js/lib/languages/erb';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import plaintext from 'highlight.js/lib/languages/plaintext';
import ruby from 'highlight.js/lib/languages/ruby';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('c', c);
hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('erb', erb);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('ruby', ruby);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);

const LANG_ALIASES = {
  html: 'xml',
  js: 'javascript',
  rb: 'ruby',
  sh: 'bash',
  shell: 'bash',
  text: 'plaintext',
  ts: 'typescript',
  txt: 'plaintext',
  yml: 'yaml',
  zsh: 'bash',
};

function escapeHtml(input) {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function normalizeCodeLanguage(rawLang) {
  if (!rawLang) {return '';}
  const token = rawLang.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return LANG_ALIASES[token] ?? token;
}

export function highlightCodeBlock(code, rawLang) {
  const rawToken = rawLang ? rawLang.trim().split(/\s+/)[0]?.toLowerCase() ?? '' : '';
  const lang = normalizeCodeLanguage(rawLang);
  if (lang && lang !== 'plaintext' && hljs.getLanguage(lang)) {
    const highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    const safeLang = rawToken.replaceAll(/[^a-z0-9_-]/g, '');
    return `<div class="highlight"><pre tabindex="0"><code class="hljs language-${safeLang}">${highlighted}</code></pre></div>\n`;
  }
  const classAttr = rawToken ? ` class="language-${rawToken.replaceAll(/[^a-z0-9_-]/g, '')}"` : '';
  return `<pre tabindex="0"><code${classAttr}>${escapeHtml(code)}</code></pre>\n`;
}
