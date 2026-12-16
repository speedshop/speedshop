import { OG_IMAGES } from '../generated/og-images';
import { IMAGE_INFO } from '../generated/site-data';
import { EN_SITE_URL, JP_SITE_URL } from './host';
import type { RoutePayload } from '../shared/routes';

const SITE_URL = EN_SITE_URL;
const SITE_NAME = 'Speedshop';
const AUTHOR_NAME = 'Nate Berkopec';
const AUTHOR_URL = 'https://www.nateberkopec.com/';
const TWITTER_HANDLE = '@nateberkopec';
const DEFAULT_OG_IMAGE = '/assets/img/opengraph.jpg';
const LOGO_IMAGE = '/assets/img/speedshop_s_big.png';
const PERSON_IMAGE = '/assets/img/new_headshot_sm.jpg';

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function truncate(input: string, max: number): string {
  const clean = input.replaceAll(/<[^>]+>/g, '').replaceAll(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

interface ImageObjectNode {
  '@type': 'ImageObject';
  '@id': string;
  url: string;
  caption: string;
  contentUrl?: string;
  width?: number;
  height?: number;
}

interface IdRef {
  '@id': string;
}

interface PersonNode {
  '@type': 'Person';
  '@id': string;
  url: string;
  name: string;
  givenName: string;
  familyName: string;
  alternateName: string;
  jobTitle: string;
  description: string;
  knowsLanguage: string;
  knowsAbout: Array<string>;
  image: ImageObjectNode;
  sameAs: Array<string>;
}

interface OrganizationNode {
  '@type': 'Organization';
  '@id': string;
  name: string;
  url: string;
  logo: ImageObjectNode;
  founder: IdRef;
  email: string;
  address: {
    '@type': 'PostalAddress';
    streetAddress: string;
    addressLocality: string;
    postalCode: string;
    addressCountry: string;
  };
}

interface WebSiteNode {
  '@type': 'WebSite';
  '@id': string;
  url: string;
  name: string;
  alternateName: string;
  publisher: IdRef;
  image: IdRef;
  inLanguage: string;
}

interface WebPageNode {
  '@type': 'CollectionPage' | 'WebPage';
  '@id': string;
  url: string;
  name: string;
  description: string;
  isPartOf: IdRef;
  primaryImageOfPage: IdRef;
  inLanguage: string;
}

interface BlogPostingNode {
  '@type': 'BlogPosting';
  '@id': string;
  headline: string;
  description: string;
  datePublished: string;
  dateModified: string;
  author: IdRef;
  publisher: IdRef;
  mainEntityOfPage: IdRef;
  image: IdRef;
  inLanguage: string;
  wordCount?: number;
}

interface ServiceNode {
  '@type': 'Service';
  '@id': string;
  name: string;
  description: string;
  provider: IdRef;
  offers: {
    '@type': 'Offer';
    price: number;
    priceCurrency: string;
  };
}

type JsonLdNode =
  | ImageObjectNode
  | PersonNode
  | OrganizationNode
  | WebSiteNode
  | WebPageNode
  | BlogPostingNode
  | ServiceNode;

function buildImageObject(
  id: string,
  url: string,
  caption: string,
  meta?: { readonly width: number; readonly height: number },
  includeContentUrl = false
): ImageObjectNode {
  const node: ImageObjectNode = {
    '@type': 'ImageObject',
    '@id': id,
    url,
    caption,
  };
  if (includeContentUrl) {node.contentUrl = url;}
  if (meta) {
    node.width = meta.width;
    node.height = meta.height;
  }
  return node;
}

export function buildSeoHeadTags(pathname: string, data: RoutePayload): string {
  const isJpHome = data.kind === 'jp-home';
  const isHome = data.kind === 'home';
  const pageOrigin = isJpHome ? JP_SITE_URL : SITE_URL;
  const canonicalUrl = isJpHome ? `${JP_SITE_URL}/` : `${SITE_URL}${pathname}`;
  const inLanguage = isJpHome ? 'ja' : 'en';
  const ogLocale = isJpHome ? 'ja_JP' : 'en_US';
  const rawTitle = data.title;
  const titleTag =
    isJpHome || rawTitle.includes('Speedshop') ? rawTitle : `${rawTitle} | Speedshop`;
  const description = truncate(data.description, 160);
  const socialDesc = truncate(data.description, 200);

  const ogKey =
    data.kind === 'post' ? `post:${data.post.slug}` : isJpHome ? 'home' : data.kind;
  const ogEntry = OG_IMAGES[ogKey];
  const rawImagePath = ogEntry?.path ?? DEFAULT_OG_IMAGE;
  const imagePath =
    rawImagePath.startsWith('http') || rawImagePath.startsWith('/')
      ? rawImagePath
      : `/assets/posts/img/${rawImagePath}`;
  const imageUrl = imagePath.startsWith('http') ? imagePath : `${SITE_URL}${imagePath}`;
  const imgMeta = ogEntry
    ? { width: ogEntry.width, height: ogEntry.height, type: ogEntry.type }
    : IMAGE_INFO[imagePath];
  const ogVideoPath = ogEntry?.ogVideo;
  const ogVideoUrl = ogVideoPath
    ? ogVideoPath.startsWith('http')
      ? ogVideoPath
      : `${SITE_URL}${ogVideoPath}`
    : null;
  const logoMeta = IMAGE_INFO[LOGO_IMAGE];
  const personMeta = IMAGE_INFO[PERSON_IMAGE];

  const isPost = data.kind === 'post';
  const isBlog = data.kind === 'blog';
  const isService = data.kind === 'retainer';

  const graph: Array<JsonLdNode> = [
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
      // Public work contact details from card/card.vcf.
      email: 'nate@speedshop.co',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '1-1-30-1 Hamatake',
        addressLocality: 'Chigasaki',
        postalCode: '253-0021',
        addressCountry: 'JP',
      },
      logo: buildImageObject(
        `${SITE_URL}/#logo`,
        `${SITE_URL}${LOGO_IMAGE}`,
        'Speedshop logo',
        logoMeta,
        true
      ),
      founder: { '@id': `${SITE_URL}/#person` },
    },
    {
      '@type': 'WebSite',
      '@id': `${pageOrigin}/#website`,
      url: pageOrigin,
      name: isJpHome ? 'スピードショップ' : SITE_NAME,
      alternateName: isJpHome ? 'speedshop.co.jp' : 'speedshop.co',
      publisher: { '@id': `${SITE_URL}/#organization` },
      image: { '@id': `${SITE_URL}/#logo` },
      inLanguage,
    },
    buildImageObject(`${canonicalUrl}#primaryimage`, imageUrl, rawTitle, imgMeta, true),
    {
      '@type': isBlog ? 'CollectionPage' : 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: rawTitle,
      description,
      isPartOf: { '@id': `${pageOrigin}/#website` },
      primaryImageOfPage: { '@id': `${canonicalUrl}#primaryimage` },
      inLanguage,
    },
  ];

  if (isPost) {
    const posting: BlogPostingNode = {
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
    if (data.post.wordcount) {posting.wordCount = data.post.wordcount;}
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

  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll(
    '</',
    String.raw`<\/`
  );

  const postOgTags = isPost
    ? `<meta property="article:author" content="${AUTHOR_URL}"><meta property="article:published_time" content="${escapeHtml(data.post.date)}"><meta property="article:section" content="Ruby on Rails Performance">`
    : '';

  const videoOgTags = ogVideoUrl
    ? `<meta property="og:video" content="${escapeHtml(ogVideoUrl)}"><meta property="og:video:secure_url" content="${escapeHtml(ogVideoUrl)}"><meta property="og:video:type" content="video/mp4"><meta property="og:video:width" content="${ogEntry?.width ?? 1200}"><meta property="og:video:height" content="${ogEntry?.height ?? 630}">`
    : '';

  const hreflangTags =
    isHome || isJpHome
      ? `<link rel="alternate" hreflang="en" href="${EN_SITE_URL}/"><link rel="alternate" hreflang="ja" href="${JP_SITE_URL}/"><link rel="alternate" hreflang="x-default" href="${EN_SITE_URL}/">`
      : '';

  return `<title>${escapeHtml(titleTag)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="author" content="${AUTHOR_NAME}"><link rel="canonical" href="${canonicalUrl}">${hreflangTags}<link rel="alternate" type="application/rss+xml" title="Speedshop - Ruby on Rails performance consulting" href="${SITE_URL}/feed.xml"><link rel="icon" type="image/svg+xml" href="/assets/icons/speedshop_s.svg" sizes="any"><link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/apple-icon-180x180.png"><link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/android-icon-192x192.png"><meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="${TWITTER_HANDLE}"><meta name="twitter:creator" content="${TWITTER_HANDLE}"><meta name="twitter:title" content="${escapeHtml(rawTitle)}"><meta name="twitter:description" content="${escapeHtml(socialDesc)}"><meta name="twitter:image" content="${imageUrl}"><meta name="twitter:image:alt" content="${escapeHtml(rawTitle)}"><meta property="og:site_name" content="${SITE_NAME}"><meta property="og:locale" content="${ogLocale}"><meta property="og:type" content="${isPost ? 'article' : 'website'}"><meta property="og:url" content="${canonicalUrl}"><meta property="og:title" content="${escapeHtml(rawTitle)}"><meta property="og:description" content="${escapeHtml(socialDesc)}"><meta property="og:image" content="${imageUrl}"><meta property="og:image:secure_url" content="${imageUrl}">${
    imgMeta
      ? `<meta property="og:image:type" content="${imgMeta.type}"><meta property="og:image:width" content="${imgMeta.width}"><meta property="og:image:height" content="${imgMeta.height}">`
      : ''
  }<meta property="og:image:alt" content="${escapeHtml(rawTitle)}">${videoOgTags}${postOgTags}<script type="application/ld+json">${jsonLd}</script>`;
}
