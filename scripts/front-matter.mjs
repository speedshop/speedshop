// Lightweight YAML frontmatter parser for blog posts in _posts/ and _drafts/.
// Supports single-line scalars, multiline quoted scalars (including colons on
// continuation lines), indented plain continuations, and folded/literal blocks.

function isClosedDoubleQuote(value) {
  if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) {
    return false;
  }
  let backslashes = 0;
  for (let idx = value.length - 2; idx >= 0 && value[idx] === '\\'; idx -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 0;
}

function unescapeDoubleQuoted(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === '"' || next === '\\') {
        out += next;
      } else if (next === 'n') {
        out += '\n';
      } else if (next === 't') {
        out += '\t';
      } else {
        out += `\\${next}`;
      }
      i += 1;
    } else {
      out += raw[i];
    }
  }
  return out;
}

function isClosedSingleQuote(value) {
  if (value.length < 2 || !value.startsWith("'") || !value.endsWith("'")) {
    return false;
  }
  let quotes = 0;
  for (let idx = value.length - 1; idx >= 1 && value[idx] === "'"; idx -= 1) {
    quotes += 1;
  }
  return quotes % 2 === 1;
}

function foldBlockLines(lines) {
  const parts = [];
  let paragraph = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (paragraph.length > 0) {
        parts.push(paragraph.join(' '));
        paragraph = [];
      }
      parts.push('');
    } else {
      paragraph.push(line.trim());
    }
  }
  if (paragraph.length > 0) {
    parts.push(paragraph.join(' '));
  }
  return parts.join('\n').trim();
}

export function parseFrontMatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/);
  if (!match) {
    return { meta: {}, body: raw };
  }

  const lines = match[1].split(/\r?\n/);
  const meta = {};

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) {
      continue;
    }

    const keyMatch = line.match(/^([A-Za-z0-9_-]+)\s*:(.*)$/);
    if (!keyMatch) {
      continue;
    }

    const key = keyMatch[1].trim();
    let val = keyMatch[2].trim();

    if (/^[>|][+-]?$/.test(val)) {
      const style = val[0];
      const blockLines = [];
      while (i + 1 < lines.length && (lines[i + 1].trim() === '' || /^[ \t]+/.test(lines[i + 1]))) {
        i += 1;
        blockLines.push(lines[i]);
      }
      let minIndent = Infinity;
      for (const blockLine of blockLines) {
        if (blockLine.trim() !== '') {
          const indent = blockLine.match(/^[ \t]*/)[0].length;
          if (indent < minIndent) {
            minIndent = indent;
          }
        }
      }
      if (!Number.isFinite(minIndent)) {
        minIndent = 0;
      }
      const dedented = blockLines.map((l) => (l.trim() === '' ? '' : l.slice(minIndent)));
      meta[key] =
        style === '|'
          ? dedented.join('\n').replace(/\n+$/, '')
          : foldBlockLines(dedented);
      continue;
    }

    if (val.startsWith('"')) {
      while (!isClosedDoubleQuote(val) && i + 1 < lines.length) {
        i += 1;
        const cont = lines[i].trim();
        val = cont === '' ? `${val}\n` : `${val} ${cont}`;
      }
      if (isClosedDoubleQuote(val)) {
        val = unescapeDoubleQuoted(val.slice(1, -1));
      }
      meta[key] = val;
      continue;
    }

    if (val.startsWith("'")) {
      while (!isClosedSingleQuote(val) && i + 1 < lines.length) {
        i += 1;
        const cont = lines[i].trim();
        val = cont === '' ? `${val}\n` : `${val} ${cont}`;
      }
      if (isClosedSingleQuote(val)) {
        val = val.slice(1, -1).replaceAll("''", "'");
      }
      meta[key] = val;
      continue;
    }

    while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1])) {
      i += 1;
      const cont = lines[i].trim();
      val = val ? `${val} ${cont}` : cont;
    }
    meta[key] = val;
  }

  return { meta, body: match[2] ?? '' };
}
