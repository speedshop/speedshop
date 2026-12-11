// Canonical Cloudflare Workers Static Assets _headers file,
// emitted to public/_headers by scripts/prepare.mjs and audited by scripts/lint-http-cache.mjs.

export const STATIC_HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  X-Frame-Options: SAMEORIGIN

/assets/*.js
  Cache-Control: public, max-age=31536000, immutable

/assets/*.js.map
  Cache-Control: public, max-age=31536000, immutable

/assets/css/*.css.map
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/og/*
  Cache-Control: public, max-age=31536000, immutable

/assets/img/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/icons/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/posts/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/assets/generated/*
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400

/assets/js/viz/*
  ! Cache-Control
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/blog/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/archives/*
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400

/.well-known/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/_card/*
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400

/robots.txt
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400

/llms.txt
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400

/feed.xml
  Cache-Control: public, max-age=1800, s-maxage=86400, stale-while-revalidate=86400

/sitemap.xml
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400

/holidays.ics
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400
`;
