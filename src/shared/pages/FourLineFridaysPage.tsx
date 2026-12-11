import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FourLineEntry } from '../../generated/site-data';
import type { FourLineRouteData } from '../routes';
import { Link } from '../LinkContext';
import { MailchimpForm } from '../components';
import {
  formatIssueDate,
  highlightHtml,
  searchFourLines,
  tokenizeQuery,
} from '../four-line-search';

function isFourLineData(value: unknown): value is FourLineRouteData {
  return (
    value !== null &&
    typeof value === 'object' &&
    'kind' in value &&
    value.kind === 'four-line' &&
    'archive' in value &&
    value.archive !== null &&
    typeof value.archive === 'object' &&
    'lines' in value.archive &&
    Array.isArray(value.archive.lines)
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {return false;}
  if ('isContentEditable' in target && target.isContentEditable === true) {return true;}
  if ('tagName' in target && typeof target.tagName === 'string') {
    return (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT'
    );
  }
  return false;
}

export default function FourLineFridaysPage({ data }: { readonly data: FourLineRouteData }) {
  const [query, setQuery] = useState(data.initialQuery);
  const [allLines, setAllLines] = useState<ReadonlyArray<FourLineEntry>>(data.archive.lines);
  const [hasFullArchive, setHasFullArchive] = useState(!data.partial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuery(data.initialQuery);
    setAllLines(data.archive.lines);
    setHasFullArchive(!data.partial);
  }, [data]);

  // If SSR rendered a filtered ?q= subset, fetch the full archive in the background
  // so editing or clearing the search box immediately searches every entry.
  useEffect(() => {
    if (hasFullArchive || typeof fetch !== 'function') {return;}
    let cancelled = false;

    fetch('/_data/four-line-fridays', {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok) {return;}
        const parsed: unknown = await res.json();
        if (!cancelled && isFourLineData(parsed)) {
          setAllLines(parsed.archive.lines);
          setHasFullArchive(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hasFullArchive]);

  // Keep the URL query (?q=...) synced so filtered views are shareable and reloadable
  useEffect(() => {
    if (typeof window === 'undefined') {return;}
    const url = new URL(window.location.href);
    const trimmed = query.trim();
    const currentQ = (url.searchParams.get('q') ?? '').trim();
    if (currentQ === trimmed) {return;}
    if (trimmed) {
      url.searchParams.set('q', trimmed);
    } else {
      url.searchParams.delete('q');
    }
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  }, [query]);

  // Press '/' outside form fields to focus search
  useEffect(() => {
    if (typeof window === 'undefined') {return;}
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) {return;}
      if (isEditableTarget(e.target)) {return;}
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const terms = useMemo(() => tokenizeQuery(query), [query]);
  const results = useMemo(
    () => (terms.length > 0 ? searchFourLines(allLines, query) : allLines),
    [allLines, query, terms]
  );

  const isFiltered = terms.length > 0;
  const totalCount = hasFullArchive ? allLines.length : data.archive.line_count;

  return (
    <div className="container four-line-page">
      <div className="row" style={{ marginTop: '3.5rem' }}>
        <div className="column">
          <p className="page-back-home">
            <Link href="/">&larr; Speedshop</Link>
          </p>
          <h1>Four Line Fridays Archive</h1>
          <p>
            Four Line Fridays is our weekly email with four short links and notes on Ruby
            performance, tooling, and software engineering.
          </p>
          <p>Here, you can view and search every line from every Four Line Fridays issue.</p>
          <MailchimpForm />

          <form
            id="four-line-search-controls"
            className="four-line-search-form"
            method="get"
            action="/four-line-fridays.html"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <label htmlFor="four-line-search">Search</label>
            <div className="four-line-search-row">
              <input
                ref={inputRef}
                id="four-line-search"
                name="q"
                type="search"
                placeholder="Try: queue, Sidekiq, LLM, Puma"
                autoComplete="off"
                value={query}
                onInput={(e) => setQuery(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    e.preventDefault();
                    setQuery('');
                  }
                }}
              />
              <button type="submit" className="button four-line-search-submit">
                Search
              </button>
            </div>
          </form>

          <p className="four-line-result-count" id="four-line-result-count">
            {results.length} result{results.length === 1 ? '' : 's'}
            {isFiltered ? ` of ${totalCount}` : ''}
            {isFiltered && (
              <>
                {' '}
                <a
                  href="/four-line-fridays.html"
                  className="four-line-clear"
                  onClick={(e) => {
                    e.preventDefault();
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                >
                  Clear search
                </a>
              </>
            )}
          </p>
          <p className="four-line-no-results" id="four-line-no-results" hidden={results.length > 0}>
            No matching lines.
          </p>

          <ul className="four-line-results" id="four-line-results">
            {results.map((line) => {
              const issueDate = formatIssueDate(line.issue_date);
              const renderedHtml = isFiltered ? highlightHtml(line.line_html, terms) : line.line_html;
              return (
                <li
                  key={line.id}
                  className="four-line-result"
                  id={line.id}
                  data-issue-date={line.issue_date}
                >
                  <p className="four-line-meta">{issueDate}</p>
                  <p className="four-line-text">
                    <span
                      className="four-line-body"
                      dangerouslySetInnerHTML={{ __html: renderedHtml }}
                    />{' '}
                    <a
                      className="four-line-permalink"
                      href={`#${line.id}`}
                      aria-label={`Permalink to line from ${issueDate}`}
                    >
                      #
                    </a>
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
