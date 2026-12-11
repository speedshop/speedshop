export function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function escapeCdata(str) {
  return String(str).replaceAll(']]>', ']]]]><![CDATA[>');
}

export function prepareFeedHtml(html, siteUrl) {
  const base = siteUrl.replace(/\/$/, '');
  return String(html)
    // Remove desktop margin sidenote duplicates; keep inline parenthetical notes for RSS readers
    .replaceAll(/<sup class="sidenote-number">\d+<\/sup>(?=<span class="sidenote-parens">)/g, '')
    .replaceAll(/<span class="sidenote">[\s\S]*?<\/span>/g, '')
    // Absolutize root-relative href/src/poster attributes (skip protocol-relative //)
    .replaceAll(/\b(href|src|poster)="\/(?!\/)([^"]*)"/gi, (_, attr, relPath) => `${attr}="${base}/${relPath}"`);
}

export function renderRssFeed(posts, siteUrl) {
  const base = siteUrl.replace(/\/$/, '');
  const items = posts
    .map((p) => {
      const contentHtml = escapeCdata(prepareFeedHtml(p.html || p.summary || '', base));
      return `    <item>
      <title>${escapeXml(p.title)}</title>
      <description>${escapeXml(p.summary)}</description>
      <content:encoded><![CDATA[${contentHtml}]]></content:encoded>
      <pubDate>${new Date(p.date).toUTCString()}</pubDate>
      <link>${base}${p.url}</link>
      <guid isPermaLink="true">${base}${p.url}</guid>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Speedshop - Ruby on Rails performance consulting</title>
    <description>Ruby on Rails performance articles from Speedshop about profiling, optimization, scaling, memory, and web performance.</description>
    <link>${base}/</link>
    <atom:link href="${base}/feed.xml" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
}
