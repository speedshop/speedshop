# Speedshop

Ruby on Rails performance consultancy website. Preact + `@effect/platform` SSR app running purely on Cloudflare Workers (with Workers Static Assets).

## Stack

- **Runtime**: Cloudflare Workers + Workers Static Assets (`wrangler.jsonc`)
- **Server**: `@effect/platform` `HttpRouter` + `Effect` services + `preact-render-to-string` + Cloudflare Cache API (`caches.default`)
- **Client**: Preact 10 + Vite code-split route chunks + viewport/hover prefetching + non-HTML JSON soft navigations (`/_data/*`)
- **Content**: Markdown blog posts (`_posts/*.md`) compiled at build time via `scripts/prepare.mjs`
- **Markdown**: Cloudflare Markdown for Agents, with native URL/header transforms for explicit `.md` URLs
- **Business Cards**: `/card` and `/card/:person` content negotiation served from Workers Static Assets (`/_card/*`)
- **PDF/EPUB**: Standalone Pandoc/XeLaTeX build step (`npm run build:docs`)
- **CI/CD**: GitHub Actions → `wrangler deploy` → Cloudflare cache purge
- **Infrastructure**: Canonical Terraform lives in the sibling `../infra` repository; remote plans/applies run in HCP Terraform

## Testing

Run tests with npm or mise:

```bash
npm run build         # Prepare content, build Vite client, typecheck Worker
npm test              # Full Playwright E2E + browser specs against Miniflare
npm run test:worker   # Worker E2E, parity, SEO, /card, and 28-post crawl specs
npm run build:docs    # Generate Pandoc PDF/EPUB downloads into dist/client/
```

## Local Development

`npm run dev` builds the client bundle and starts Miniflare on `http://localhost:8788`.
For local HTTP/2 + zstd/gzip testing, run `mise run dev:https` (`caddy run --config Caddyfile`) in a second terminal and open `https://localhost:4000`.

## Project Structure

```
src/worker/       # Effect HttpRouter, ContentService, SSR HTML shell, SEO/JSON-LD, /card
src/client/       # Preact hydration, code-split router, prefetching, viz boot
src/shared/       # Shared Preact pages, layouts, components, route types
scripts/          # prepare.mjs (content/CSS/feeds) and build-docs.mjs (Pandoc PDF/EPUB)
_posts/           # Blog posts (Markdown source)
assets/           # CSS, images, icons, WebGL viz shaders
card/             # Business card source assets
archives/         # Archived static HTML pages
test/worker/      # Worker E2E, parity, SEO, /card, and 28-post crawl specs
test/browser/     # Playwright visual & interactive specs
```

## Key Files

- `wrangler.jsonc` — Cloudflare Worker + Workers Static Assets configuration
- `src/worker/index.ts` — Effect `HttpRouter`, edge caching, `/card`, and Markdown rewrite normalization
- `src/worker/ssr.tsx` — Cold-load SSR HTML shell with inlined CSS and dehydrated `__ROUTE_DATA__`
- `src/client/entry.tsx` — Preact hydration, JSON soft-nav router, and prefetching
- `scripts/prepare.mjs` — Build-time CSS bundling, Markdown compilation, image dimensions, feeds, and snapshot ingestion
- `scripts/build-docs.mjs` — Standalone Pandoc/XeLaTeX PDF/EPUB generator
- `../infra/shared/cloudflare/workers.tf` — Cloudflare Worker routes
- `../infra/shared/cloudflare/markdown.tf` — Managed Markdown configuration
