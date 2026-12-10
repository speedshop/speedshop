import type { FourLineEntry } from '../generated/site-data';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatIssueDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1] ?? 'Jan'} ${d}, ${y}`;
}

export function tokenizeQuery(query: string): ReadonlyArray<string> {
  const raw = query.toLowerCase().trim();
  if (!raw) {return [];}
  const seen = new Set<string>();
  const terms: Array<string> = [];
  for (const part of raw.split(/\s+/)) {
    if (part && !seen.has(part)) {
      seen.add(part);
      terms.push(part);
    }
  }
  return terms;
}

function escapeRegExp(input: string): string {
  return input.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function scoreEntry(
  textLower: string,
  dateLower: string,
  normalizedQuery: string,
  terms: ReadonlyArray<string>,
  wordRegexes: ReadonlyArray<RegExp>
): number {
  let score = 0;

  if (terms.length > 1 && textLower.includes(normalizedQuery)) {
    score += 100;
  }

  for (let i = 0; i < terms.length; i += 1) {
    const term = terms[i];
    const textIdx = textLower.indexOf(term);
    if (textIdx !== -1) {
      if (wordRegexes[i].test(textLower)) {
        score += 25;
      } else {
        score += 10;
      }
      // Small proximity preference for matches earlier in the line
      score += Math.max(0, 5 - Math.floor(textIdx / 40));
    } else if (dateLower.includes(term)) {
      score += 5;
    }
  }

  return score;
}

export function searchFourLines(
  lines: ReadonlyArray<FourLineEntry>,
  query: string
): ReadonlyArray<FourLineEntry> {
  const terms = tokenizeQuery(query);
  if (terms.length === 0) {return lines;}

  const normalizedQuery = terms.join(' ');
  const wordRegexes = terms.map(
    (term) => new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}(?:$|[^a-z0-9])`, 'i')
  );

  const scored: Array<{ entry: FourLineEntry; score: number; index: number }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const entry = lines[i];
    const textLower = entry.line_text.toLowerCase();
    const dateLower = entry.issue_date.toLowerCase();
    const haystack = `${textLower} ${dateLower}`;

    let allMatch = true;
    for (const term of terms) {
      if (!haystack.includes(term)) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) {continue;}

    scored.push({
      entry,
      score: scoreEntry(textLower, dateLower, normalizedQuery, terms, wordRegexes),
      index: i,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((item) => item.entry);
}

const HTML_TAG_SPLIT_RE = /(<[^>]+>)/g;
const HTML_ENTITY_SPLIT_RE = /(&(?:#\d+|#x[\da-fA-F]+|[a-zA-Z][\w]+);)/g;

export function highlightHtml(html: string, terms: ReadonlyArray<string>): string {
  if (terms.length === 0 || !html) {return html;}

  const sortedTerms = [...terms].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${sortedTerms.map(escapeRegExp).join('|')})`, 'gi');

  return html
    .split(HTML_TAG_SPLIT_RE)
    .map((segment, idx) => {
      // Odd indices are HTML tags captured by HTML_TAG_SPLIT_RE; never alter tags/attributes
      if (idx % 2 === 1) {return segment;}
      return segment
        .split(HTML_ENTITY_SPLIT_RE)
        .map((part, partIdx) => {
          // Odd indices are HTML entities (e.g. &amp;, &#39;); never split entities
          if (partIdx % 2 === 1) {return part;}
          return part.replaceAll(pattern, '<mark class="four-line-highlight">$1</mark>');
        })
        .join('');
    })
    .join('');
}
