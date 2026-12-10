import { IMAGE_INFO } from '../generated/site-data';
import type { RoutePayload } from '../shared/routes';

const SITE_URL = 'https://www.speedshop.co';
const SITE_NAME = 'Speedshop';
const AUTHOR_NAME = 'Nate Berkopec';
const AUTHOR_URL = 'https://www.nateberkopec.com/';
const TWITTER_HANDLE = '@nateberkopec';
const DEFAULT_IMAGE = '/assets/img/speedshop_s_big.png';
const PERSON_IMAGE = '/assets/img/new_headshot_sm.jpg';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(input: string, max: number): string {
  const clean = input.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

function buildImageObject(
  id: string,
  url: string,
  caption: string,
  meta?: { readonly width: number; readonly height: number },
  includeContentUrl = false
): Record<string, unknown> {
  const node: Record<string, unknown> = {
    '@type': 'ImageObject',
    '@id': id,
    url,
    caption,
  };
  if (includeContentUrl) node.contentUrl = url;
  if (meta) {
    node.width = meta.width;
    node.height = meta.height;
  }
  return node;
}

export function buildSeoHeadTags(pathname: string, data: RoutePayload): string {
  const canonicalUrl = `${SITE_URL}${pathname}`;
  const rawTitle = data.title;
  const titleTag = rawTitle.includes('Speedshop') ? rawTitle : `${rawTitle} | Speedshop`;
  const description = truncate(data.description, 160);
  const socialDesc = truncate(data.description, 200);

  const imagePath =
    data.kind === 'post' && data.post.image ? data.post.image : DEFAULT_IMAGE;
  const imageUrl = imagePath.startsWith('http') ? imagePath : `${SITE_URL}${imagePath}`;
  const imgMeta = IMAGE_INFO[imagePath];
  const logoMeta = IMAGE_INFO[DEFAULT_IMAGE];
  const personMeta = IMAGE_INFO[PERSON_IMAGE];

  const isPost = data.kind === 'post';
  const isBlog = data.kind === 'blog';
  const isService = data.kind === 'retainer';

  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      url: AUTHOR_URL,
      name: AUTHOR_NAME,
      givenName: 'Nate',
      familyName: 'Berkopec',
      alternateName: 'nateberkopec',
      jobTitle: 'Ruby on Rails performance consultant',
      description:
        'Nate Berkopec is a Ruby on Rails performance consultant, author, and Puma maintainer.',
      knowsLanguage: 'en',
      knowsAbout: [
        'Ruby on Rails',
        'Ruby performance',
        'Rails performance',
        'Web performance',
        'Application performance',
        'Scalability',
        'Puma',
      ],
      image: buildImageObject(
        `${SITE_URL}/#person-image`,
        `${SITE_URL}${PERSON_IMAGE}`,
        AUTHOR_NAME,
        personMeta
      ),
      sameAs: ['https://twitter.com/nateberkopec', 'https://github.com/nateberkopec'],
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: buildImageObject(
        `${SITE_URL}/#logo`,
        `${SITE_URL}${DEFAULT_IMAGE}`,
        'Speedshop logo',
        logoMeta,
        true
      ),
      founder: { '@id': `${SITE_URL}/#person` },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      alternateName: 'speedshop.co',
      publisher: { '@id': `${SITE_URL}/#organization` },
      image: { '@id': `${SITE_URL}/#logo` },
      inLanguage: 'en',
    },
    buildImageObject(`${canonicalUrl}#primaryimage`, imageUrl, rawTitle, imgMeta, true),
    {
      '@type': isBlog ? 'CollectionPage' : 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: rawTitle,
      description,
      isPartOf: { '@id': `${SITE_URL}/#website` },
      primaryImageOfPage: { '@id': `${canonicalUrl}#primaryimage` },
      inLanguage: 'en',
    },
  ];

  if (isPost) {
    const posting: Record<string, unknown> = {
      '@type': 'BlogPosting',
      '@id': `${canonicalUrl}#article`,
      headline: data.post.title,
      description: socialDesc,
      datePublished: data.post.date,
      dateModified: data.post.date,
      author: { '@id': `${SITE_URL}/#person` },
      publisher: { '@id': `${SITE_URL}/#organization` },
      mainEntityOfPage: { '@id': `${canonicalUrl}#webpage` },
      image: { '@id': `${canonicalUrl}#primaryimage` },
      inLanguage: 'en',
    };
    if (data.post.wordcount) posting.wordCount = data.post.wordcount;
    graph.push(posting);
  }

  if (isService) {
    graph.push({
      '@type': 'Service',
      '@id': `${canonicalUrl}#service`,
      name: 'Ruby on Rails Performance Retainer',
      description: socialDesc,
      provider: { '@id': `${SITE_URL}/#organization` },
      offers: {
        '@type': 'Offer',
        price: 3000,
        priceCurrency: 'USD',
      },
    });
  }

  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(
    /<\//g,
    '<\\/'
  );

  const postOgTags = isPost
    ? `
  <meta property="article:author" content="${AUTHOR_URL}">
  <meta property="article:published_time" content="${escapeHtml(data.post.date)}">
  <meta property="article:section" content="Ruby on Rails Performance">`
    : '';

  return `<title>${escapeHtml(titleTag)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="author" content="${AUTHOR_NAME}">
  <link rel="canonical" href="${canonicalUrl}">
  <link rel="alternate" type="application/rss+xml" title="Speedshop - Ruby on Rails performance consulting" href="${SITE_URL}/feed.xml">
  <link rel="icon" type="image/svg+xml" href="/assets/icons/speedshop_s.svg" sizes="any">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/apple-icon-180x180.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/android-icon-192x192.png">
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="${TWITTER_HANDLE}">
  <meta name="twitter:creator" content="${TWITTER_HANDLE}">
  <meta name="twitter:title" content="${escapeHtml(rawTitle)}">
  <meta name="twitter:description" content="${escapeHtml(socialDesc)}">
  <meta name="twitter:image" content="${imageUrl}">
  <meta name="twitter:image:alt" content="${escapeHtml(rawTitle)}">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:locale" content="en_US">
  <meta property="og:type" content="${isPost ? 'article' : 'website'}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:title" content="${escapeHtml(rawTitle)}">
  <meta property="og:description" content="${escapeHtml(socialDesc)}">
  <meta property="og:image" content="${imageUrl}">
  <meta property="og:image:secure_url" content="${imageUrl}">${
    imgMeta
      ? `
  <meta property="og:image:type" content="${imgMeta.type}">
  <meta property="og:image:width" content="${imgMeta.width}">
  <meta property="og:image:height" content="${imgMeta.height}">`
      : ''
  }
  <meta property="og:image:alt" content="${escapeHtml(rawTitle)}">${postOgTags}
  <script type="application/ld+json">${jsonLd}</script>`;
}
