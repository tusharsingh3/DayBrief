# DayBrief

Zero-noise rolling 24-hour news reader with a generic multi-field selector. No accounts, no DB, globally CDN-cached.

## Run locally

```bash
npm install
npm run fetch   # fetches last 24h into public/data/
npm run dev
```

## Add or edit fields

Edit `config/fields.json`. Supported source types:
- `rss` (RSS 2.0 or Atom URL)
- `hn` (Hacker News Algolia query)
- `devto` (Dev.to tag)

Re-run `npm run fetch`.

## Deploy

1. Push repo to GitHub.
2. Connect repo to Vercel (Vite preset, zero env vars needed).
3. `.github/workflows/update-feeds.yml` refreshes `public/data/` every 2 hours and pushes; Vercel redeploys automatically.
4. Optionally attach `daybrief.tushar-singh.com` or a custom domain.
