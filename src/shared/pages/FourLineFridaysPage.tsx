import { useEffect, useState } from 'preact/hooks';
import type { FourLineRouteData } from '../routes';
import { MailchimpForm } from '../components';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatIssueDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} ${d}, ${y}`;
}

export default function FourLineFridaysPage({ data }: { readonly data: FourLineRouteData }) {
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [matchedCount, setMatchedCount] = useState(data.archive.lines.length);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const q = query.toLowerCase().trim();
    const items = document.querySelectorAll<HTMLLIElement>('.four-line-result');
    let matched = 0;
    items.forEach((item) => {
      const search = item.dataset.search || '';
      const hide = q.length > 0 && !search.includes(q);
      item.hidden = hide;
      if (!hide) {matched += 1;}
    });
    setMatchedCount(matched);
  }, [query, data.archive.lines.length]);

  const lines = data.archive.lines;

  return (
    <div className="container four-line-page">
      <div className="row" style={{ marginTop: '3.5rem' }}>
        <div className="column">
          <h1>Four Line Fridays Archive</h1>
          <p>
            Four Line Fridays is our weekly email with four short links and notes on Ruby
            performance, tooling, and software engineering.
          </p>
          <p>Here, you can view and search every line from every Four Line Fridays issue.</p>
          <MailchimpForm />

          <div id="four-line-search-controls" hidden={!mounted}>
            <label htmlFor="four-line-search">Search</label>
            <input
              id="four-line-search"
              type="search"
              placeholder="Try: queue, Sidekiq, LLM, Puma"
              autoComplete="off"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
          </div>

          <p className="four-line-result-count" id="four-line-result-count">
            {matchedCount} result{matchedCount === 1 ? '' : 's'}
          </p>
          <p className="four-line-no-results" id="four-line-no-results" hidden={matchedCount > 0}>
            No matching lines.
          </p>

          <ul className="four-line-results" id="four-line-results">
            {lines.map((line) => {
              const issueDate = formatIssueDate(line.issue_date);
              const searchKey = `${line.line_text} ${line.issue_date}`.toLowerCase();
              return (
                <li
                  key={line.id}
                  className="four-line-result"
                  id={line.id}
                  data-search={searchKey}
                >
                  <p className="four-line-meta">{issueDate}</p>
                  <p className="four-line-text">
                    <span dangerouslySetInnerHTML={{ __html: line.line_html }} />{' '}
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
