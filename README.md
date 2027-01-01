# DayBrief

Zero-noise rolling 24/48-hour news reader with a generic multi-field selector. No accounts, no DB, globally CDN-cached.

## What You Can Do (Reader Features & Options)

- **Catch Up on the Last 6–48 Hours:** Read a clean, distraction-free brief of stories refreshed automatically every 2 hours (the ingestion script maintains a rolling 48h window in `public/data/`).
- **17 Curated Topics (Multi-Field Selector):** Combine topics across **AI & ML, Web & Frontend, Backend & APIs, Databases & SQL, .NET & C#, DevOps & Cloud, Security, Mobile, Design & Product, Startups & Tech, Finance & Markets, World, Science, Healthcare, Climate, Space, and Sports** without signing up.
- **Multiple Sources in One Place:** Combines stories from **Hacker News**, **Dev.to**, and **RSS/Atom** feeds configured in `config/fields.json`.
- **AI Briefs & Priority Scoring:** Optional Gemini enrichment generates daily briefs, priority tiers (`critical`, `high`, `normal`), "Why it matters" lines, and TL;DR bullets—with graceful heuristic fallback when `GEMINI_API_KEY` is not set.
- **Custom Feeds, OPML & Backup:** Subscribe to custom RSS/Atom feeds via the `/api/rss` serverless proxy, import/export OPML and JSON backups, mute sources/keywords, bookmark stories, and export Markdown digests.
- **PWA & Keyboard Navigation:** Installable service worker with offline fallback, dark/light theme, and keyboard shortcuts (`j`/`k`, `Enter`, `s`, `?`).

## Run locally

```bash
npm install
npm run fetch   # fetches rolling 48h snapshot into public/data/
npm run dev     # starts Vite dev server with local /api/rss proxy
```

## Optional environment variables

The static reader works with zero env vars. For AI enrichment during `npm run fetch` (or in `.github/workflows/update-feeds.yml`):
- `GEMINI_API_KEY` — optional Gemini API key for daily briefs, priority classification, and TL;DR bullets.
- `GEMINI_MODEL` — optional model override (defaults to `gemini-3.5-flash-lite`).

## Add or edit fields

Edit `config/fields.json`. Supported source types:
- `rss` (RSS 2.0 or Atom URL)
- `hn` (Hacker News Algolia queries)
- `devto` (Dev.to tag)

Re-run `npm run fetch`.

## Deploy

1. Push repo to GitHub.
2. Connect repo to Vercel (Vite preset; `api/rss.ts` deploys as a serverless function).
3. `.github/workflows/update-feeds.yml` refreshes `public/data/` every 2 hours and pushes; Vercel redeploys automatically.
4. Optionally add `GEMINI_API_KEY` as a GitHub Actions secret and attach a custom domain.
