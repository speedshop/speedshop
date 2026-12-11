import { useEffect, useState } from 'preact/hooks';
import type { PostRouteData } from '../routes';
import type { PostHeading } from '../../generated/posts';
import { Link } from '../LinkContext';
import { Cgrp, MailchimpForm, Mailing, WordmarkSvg } from '../components';

interface TocSection {
  readonly heading: PostHeading;
  readonly children: Array<PostHeading>;
}

function buildTocSections(headings: ReadonlyArray<PostHeading>): Array<TocSection> {
  const sections: Array<TocSection> = [];
  for (const h of headings) {
    const prev = sections.at(-1);
    if (h.depth === 3 && prev) {
      prev.children.push(h);
    } else {
      sections.push({ heading: h, children: [] });
    }
  }
  return sections;
}

export default function PostPage({ data }: { readonly data: PostRouteData }) {
  const { post, morePosts } = data;
  const [popupVisible, setPopupVisible] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);

  useEffect(() => {
    setPopupVisible(false);
    setTocOpen(false);
    const cookieRegex = /(?:(?:^|.*;\s*)nateberkopecShowSignup\s*=\s*([^;]*).*$)|^.*$/;
    const id = window.setTimeout(() => {
      const match = document.cookie.match(cookieRegex);
      if (!match || match[1] !== 'true') {
        setPopupVisible(true);
      }
    }, 60_000);
    return () => window.clearTimeout(id);
  }, [post.slug]);

  const tocSections = buildTocSections(post.headings);

  const dismissPopup = () => {
    setPopupVisible(false);
    document.cookie =
      'nateberkopecShowSignup=true; expires=Fri, 31 Dec 9999 23:59:59 GMT; path=/; SameSite=Strict';
  };

  useEffect(() => {
    if (!popupVisible) {return;}
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissPopup();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupVisible]);

  const moreRows: Array<typeof morePosts> = [];
  for (let i = 0; i < morePosts.length; i += 2) {
    moreRows.push(morePosts.slice(i, i + 2));
  }

  return (
    <div className="container">
      <div className="post">
        <div className="row">
          <div className="column column-67 column-collapsible">
            <article>
              <h1>{post.title}</h1>
              <div className="post-byline">
                by <b>Nate Berkopec</b> (
                <a target="_blank" rel="noreferrer" href="https://twitter.com/nateberkopec">
                  @nateberkopec
                </a>
                ) of{' '}
                <Link
                  href="/"
                  aria-label="Speedshop"
                  style={{ display: 'inline-block', width: '9rem', position: 'relative', top: '0.3rem' }}
                >
                  <WordmarkSvg />
                </Link>{' '}
                <Link href="/">(who?)</Link>, a Rails performance consultancy.
              </div>

              {post.summary && (
                <div className="summary">
                  <b>Summary:</b> {post.summary} <i>({post.readtime})</i>
                </div>
              )}

              {tocSections.length > 0 && (
                <div className="marginnote marginnote-toc">
                  <nav
                    className={`toc${tocOpen ? ' is-open' : ''}`}
                    aria-label="Table of contents"
                  >
                    <button
                      type="button"
                      className="toc-toggle"
                      aria-expanded={tocOpen}
                      aria-controls="post-toc-list"
                      onClick={() => setTocOpen((open) => !open)}
                    >
                      <span>Contents</span>
                      <span className="toc-toggle-icon" aria-hidden="true">
                        {tocOpen ? '\u2212' : '+'}
                      </span>
                    </button>
                    <p className="toc-heading">Contents</p>
                    <ol id="post-toc-list" className="toc-list">
                      {tocSections.map((section) => (
                        <li key={section.heading.id}>
                          <a href={`#${section.heading.id}`} onClick={() => setTocOpen(false)}>
                            {section.heading.text}
                          </a>
                          {section.children.length > 0 && (
                            <ol>
                              {section.children.map((child) => (
                                <li key={child.id}>
                                  <a href={`#${child.id}`} onClick={() => setTocOpen(false)}>
                                    {child.text}
                                  </a>
                                </li>
                              ))}
                            </ol>
                          )}
                        </li>
                      ))}
                    </ol>
                  </nav>
                </div>
              )}

              <div data-post-body="1" dangerouslySetInnerHTML={{ __html: post.html }} />
            </article>
          </div>
        </div>

        <Mailing />
        <Cgrp />

        <div className="more-posts">
          <h2>More Posts</h2>
          {moreRows.map((pair, idx) => (
            <div className="row" key={idx}>
              {pair.map((p) => (
                <div className="column column-50 column-collapsible" key={p.slug}>
                  <h3>
                    <Link href={p.url} prefetchMode="intent">{p.title}</Link>
                  </h3>
                  <p>{p.shortSummary}</p>
                  <p>
                    <Link href={p.url} prefetchMode="intent">Read more</Link>
                  </p>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div
        id="innocuous"
        className="fader-fast innocuous"
        role="dialog"
        aria-labelledby="innocuous-heading"
        aria-hidden={!popupVisible}
        style={popupVisible ? { display: 'block' } : undefined}
      >
        <button
          type="button"
          id="innocuous-close"
          className="innocuous-close"
          onClick={dismissPopup}
        >
          Close
        </button>
        <h2 id="innocuous-heading">Get notified on new posts.</h2>
        <p>Straight from the author. No spam, no bullshit. Frequent email-only content.</p>
        <MailchimpForm onSubmit={dismissPopup} />
      </div>
    </div>
  );
}
