import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatIssueDate,
  highlightHtml,
  searchFourLines,
  tokenizeQuery,
} from '../../src/shared/four-line-search.ts';

const SAMPLE_LINES = [
  {
    id: '2026-01-17-a',
    issue_date: '2026-01-17',
    line_html: 'Tuning <a href="https://example.com/puma">Puma</a> memory usage under load.',
    line_text: 'Tuning Puma memory usage under load.',
  },
  {
    id: '2026-01-10-b',
    issue_date: '2026-01-10',
    line_html: 'Memory profiling in Ruby &amp; Puma threads.',
    line_text: 'Memory profiling in Ruby & Puma threads.',
  },
  {
    id: '2025-12-19-c',
    issue_date: '2025-12-19',
    line_html: 'Sidekiq queue latency &mdash; debugging tips.',
    line_text: 'Sidekiq queue latency — debugging tips.',
  },
  {
    id: '2025-11-01-d',
    issue_date: '2025-11-01',
    line_html: 'A substring match for superpuma in a memoization note.',
    line_text: 'A substring match for superpuma in a memoization note.',
  },
];

describe('Four Line Fridays search must rank and highlight matches accurately', () => {
  it('tokenizes, lowercases, and deduplicates whitespace-separated terms', () => {
    assert.deepEqual(tokenizeQuery('  Puma   MEMORY puma '), ['puma', 'memory']);
    assert.deepEqual(tokenizeQuery('   '), []);
  });

  it('matches multi-term queries regardless of word order and matches issue dates', () => {
    const outOfOrder = searchFourLines(SAMPLE_LINES, 'memory puma');
    assert.deepEqual(
      outOfOrder.map((l) => l.id),
      ['2026-01-17-a', '2026-01-10-b']
    );

    const byDateAndWord = searchFourLines(SAMPLE_LINES, '2025 sidekiq');
    assert.deepEqual(
      byDateAndWord.map((l) => l.id),
      ['2025-12-19-c']
    );
  });

  it('ranks exact phrase and whole-word matches above partial substrings', () => {
    // Exact phrase "puma memory" should outrank separated "memory ... puma"
    const phraseRanked = searchFourLines(SAMPLE_LINES, 'puma memory');
    assert.equal(phraseRanked[0].id, '2026-01-17-a');

    // Whole-word "puma" matches should outrank substring "superpuma"
    const wordRanked = searchFourLines(SAMPLE_LINES, 'puma');
    assert.equal(wordRanked.at(-1)?.id, '2025-11-01-d');
  });

  it('highlights matches in text nodes without corrupting HTML tags, attributes, or entities', () => {
    // Querying "href", "https", "amp", and "puma" must not touch the <a> tag or &amp; entity
    const linkResult = highlightHtml(SAMPLE_LINES[0].line_html, ['puma', 'https', 'href']);
    assert.equal(
      linkResult,
      'Tuning <a href="https://example.com/puma"><mark class="four-line-highlight">Puma</mark></a> memory usage under load.'
    );

    const entityResult = highlightHtml(SAMPLE_LINES[1].line_html, ['amp', 'ruby']);
    assert.equal(
      entityResult,
      'Memory profiling in <mark class="four-line-highlight">Ruby</mark> &amp; Puma threads.'
    );

    // Overlapping terms prefer longest match
    const overlapResult = highlightHtml('Sidekiq queues', ['side', 'sidekiq']);
    assert.equal(overlapResult, '<mark class="four-line-highlight">Sidekiq</mark> queues');
  });

  it('formats ISO issue dates into readable display dates', () => {
    assert.equal(formatIssueDate('2026-01-17'), 'Jan 17, 2026');
    assert.equal(formatIssueDate('2025-12-01'), 'Dec 1, 2025');
  });
});
