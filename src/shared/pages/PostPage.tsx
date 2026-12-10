import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { PostRouteData } from '../routes';
import { Link } from '../LinkContext';
import { Cgrp, MailchimpForm, Mailing, WordmarkSvg } from '../components';
import { POST_CSS } from '../../generated/post-css';

export default function PostPage({ data }: { readonly data: PostRouteData }) {
  const { post, morePosts } = data;
  const [popupVisible, setPopupVisible] = useState(false);

  // Inject post-only CSS on soft nav from non-post pages if not already inlined in <head>
  useLayoutEffect(() => {
    if (typeof document === 'undefined' || document.getElementById('post-css')) {return;}
    const style = document.createElement('style');
    style.id = 'post-css';
    style.textContent = POST_CSS;
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    setPopupVisible(false);
    const cookieRegex = /(?:(?:^|.*;\s*)nateberkopecShowSignup\s*=\s*([^;]*).*$)|^.*$/;
    const id = window.setTimeout(() => {
      const match = document.cookie.match(cookieRegex);
      if (!match || match[1] !== 'true') {
        setPopupVisible(true);
      }
    }, 60_000);
    return () => window.clearTimeout(id);
  }, [post.slug]);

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

              {post.headings.length > 0 && (
                <div className="marginnote">
                  <ul>
                    {post.headings.map((h) => (
                      <li key={h.id} style={{ marginLeft: h.depth === 3 ? '1rem' : 0 }}>
                        <a href={`#${h.id}`}>{h.text}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {post.summary && (
                <div className="summary">
                  <b>Summary:</b> {post.summary} <i>({post.readtime})</i>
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
                  <h4>
                    <Link href={p.url} prefetchMode="intent">{p.title}</Link>
                  </h4>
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
        style={popupVisible ? { display: 'block' } : undefined}
      >
        <a
          id="innocuous-close"
          className="innocuous-close"
          onClick={() => {
            setPopupVisible(false);
            document.cookie =
              'nateberkopecShowSignup=true; expires=Fri, 31 Dec 9999 23:59:59 GMT;SameSite=Strict';
          }}
        >
          Close
        </a>
        <h4>Get notified on new posts.</h4>
        <p>Straight from the author. No spam, no bullshit. Frequent email-only content.</p>
        <MailchimpForm />
      </div>
    </div>
  );
}
