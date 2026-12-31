# DayBrief

Zero-noise rolling 24-hour news reader with a generic multi-field selector. No accounts, no DB, globally CDN-cached.

## What You Can Do (Reader Features & Options)

- **Catch Up on the Last 24 Hours Only:** Read a clean, distraction-free brief of stories published in the last 24 hours—refreshed automatically every 2 hours.
- **Pick Your Topics (Multi-Field Selector):** Switch between or combine topics like **AI & ML, Web & Frontend, Backend & APIs, Databases & SQL, .NET & C#, DevOps & Cloud, Startups & Tech, and Science** without signing up or creating an account.
- **Curate Multiple Sources in One Place:** Combines top stories from **Hacker News**, **Dev.to**, and **RSS/Atom** feeds (such as TechCrunch AI, MIT Tech Review, Smashing Magazine, Lobsters).
- **Customize Your Own Feed List:** Add or remove any topic or feed source by editing `config/fields.json`.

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
