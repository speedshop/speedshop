import type { BlogIndexRouteData } from '../routes';
import { Link } from '../LinkContext';
import { Cgrp, Mailing } from '../components';
import { WORDMARK_BLOG_SVG } from '../../generated/wordmark-blog';

export default function BlogIndexPage({ data }: { readonly data: BlogIndexRouteData }) {
  const rows: Array<typeof data.posts> = [];
  for (let i = 0; i < data.posts.length; i += 2) {
    rows.push(data.posts.slice(i, i + 2));
  }

  return (
    <div className="container">
      <div className="row" style={{ marginTop: '3rem' }}>
        <div className="column">
          <h1 className="blog-wordmark">
            <span dangerouslySetInnerHTML={{ __html: WORDMARK_BLOG_SVG }} />
            <span className="sr-only">The Speedshop Ruby on Rails Performance Blog</span>
          </h1>
          <Link style={{ fontWeight: 300 }} href="/">
            (what&apos;s Speedshop?)
          </Link>
          <h2 style={{ display: 'inline-block' }}>The #1 Rails performance blog on the web.</h2>
        </div>
      </div>

      {rows.map((pair, idx) => (
        <div className="row" key={idx}>
          {pair.map((post) => (
            <div className="column column-50 column-collapsible" key={post.slug}>
              <h3>
                <Link href={post.url} prefetchMode="intent">{post.title}</Link>
              </h3>
              <p>{post.shortSummary}</p>
              <p>
                <Link href={post.url} prefetchMode="intent">Read more</Link>
              </p>
            </div>
          ))}
        </div>
      ))}

      <hr />
      <Cgrp />
      <hr />
      <Mailing />
    </div>
  );
}
