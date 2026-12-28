import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'config', 'fields.json');
const OUT_DIR = path.join(ROOT, 'public', 'data');
const FEEDS_DIR = path.join(OUT_DIR, 'feeds');

const FETCH_TIMEOUT_MS = 12_000;
const MAX_ITEMS_PER_FIELD = 60;
const USER_AGENT = 'DayBriefBot/1.0 (+https://daybrief.local)';

function decodeEntities(input = '') {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripHtml(input = '') {
  return decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text = '', max = 180) {
  if (text.length <= max) return text;
  const sliced = text.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function canonicalizeUrl(raw = '') {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^utm_|^fbclid$|^gclid$|^ref$|^mc_/i.test(key)) {
        u.searchParams.delete(key);
      }
    }
    const clean = u.toString().replace(/\/$/, '');
    return clean;
  } catch {
    return raw.trim();
  }
}

function makeId(url) {
  return createHash('sha1').update(url).digest('hex').slice(0, 12);
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? match[1].trim() : '';
}

function extractAtomLink(block) {
  const altMatch = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (altMatch) return altMatch[1];
  const anyHref = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (anyHref) return anyHref[1];
  return extractTag(block, 'link');
}

function parseXmlFeed(xml, sourceName) {
  const items = [];
  const isAtom = /<entry[\s>]/i.test(xml);
  const pattern = isAtom ? /<entry[\s\S]*?<\/entry>/gi : /<item[\s\S]*?<\/item>/gi;
  const blocks = xml.match(pattern) ?? [];

  for (const block of blocks) {
    const title = stripHtml(extractTag(block, 'title'));
    const rawUrl = decodeEntities(isAtom ? extractAtomLink(block) : extractTag(block, 'link'));
    const url = canonicalizeUrl(rawUrl);
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    const dateStr =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');

    const parsedDate = dateStr ? new Date(decodeEntities(dateStr)) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) continue;

    const rawSummary =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content');

    const summary = truncate(stripHtml(rawSummary));

    items.push({
      id: makeId(url),
      title,
      url,
      source: sourceName,
      publishedAt: parsedDate.toISOString(),
      summary: summary && summary !== title ? summary : '',
      score: 0,
    });
  }

  return items;
}

async function fetchWithTimeout(url, asJson = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: asJson ? 'application/json' : 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return asJson ? await res.json() : await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSource(source, cutoffMs) {
  if (source.type === 'hn') {
    const cutoffSec = Math.floor(cutoffMs / 1000);
    const params = new URLSearchParams({
      query: source.query,
      tags: 'story',
      numericFilters: `created_at_i>${cutoffSec}`,
      hitsPerPage: '30',
    });
    const data = await fetchWithTimeout(`https://hn.algolia.com/api/v1/search_by_date?${params}`, true);
    return (data.hits ?? [])
      .filter((h) => h.title && (h.url || h.objectID))
      .map((h) => {
        const url = canonicalizeUrl(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`);
        return {
          id: makeId(url),
          title: String(h.title).trim(),
          url,
          source: source.name,
          publishedAt: new Date(h.created_at_i * 1000).toISOString(),
          summary: '',
          score: Number(h.points ?? 0) + Number(h.num_comments ?? 0),
          commentsUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
        };
      });
  }

  if (source.type === 'devto') {
    const params = new URLSearchParams({
      tag: source.tag,
      per_page: '30',
      top: '1',
    });
    const data = await fetchWithTimeout(`https://dev.to/api/articles?${params}`, true);
    return (Array.isArray(data) ? data : [])
      .filter((a) => a.title && a.url && a.published_timestamp)
      .map((a) => {
        const url = canonicalizeUrl(a.url);
        return {
          id: makeId(url),
          title: String(a.title).trim(),
          url,
          source: source.name,
          publishedAt: new Date(a.published_timestamp).toISOString(),
          summary: truncate(stripHtml(a.description || '')),
          score: Number(a.public_reactions_count ?? 0) + Number(a.comments_count ?? 0) * 2,
        };
      });
  }

  if (source.type === 'rss') {
    const xml = await fetchWithTimeout(source.url, false);
    return parseXmlFeed(xml, source.name);
  }

  throw new Error(`Unknown source type: ${source.type}`);
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const nowMs = Date.now();
  const windowHours = config.windowHours ?? 24;
  const cutoffMs = nowMs - windowHours * 3600 * 1000;

  await mkdir(FEEDS_DIR, { recursive: true });

  const metaFields = [];
  let totalItems = 0;

  for (const field of config.fields) {
    const results = await Promise.allSettled(
      field.sources.map((src) => fetchSource(src, cutoffMs))
    );

    const seen = new Map();
    const sourceStats = [];

    results.forEach((result, i) => {
      const src = field.sources[i];
      if (result.status === 'fulfilled') {
        const recent = result.value.filter((item) => {
          const ts = Date.parse(item.publishedAt);
          return Number.isFinite(ts) && ts >= cutoffMs && ts <= nowMs + 5 * 60_000;
        });
        for (const item of recent) {
          const existing = seen.get(item.url);
          if (!existing) {
            seen.set(item.url, { ...item, fields: [field.id] });
          } else if (item.score > existing.score) {
            seen.set(item.url, { ...existing, score: item.score, commentsUrl: item.commentsUrl || existing.commentsUrl });
          }
        }
        sourceStats.push({ name: src.name, ok: true, count: recent.length });
      } else {
        sourceStats.push({ name: src.name, ok: false, error: result.reason?.message || 'Fetch failed' });
      }
    });

    const items = [...seen.values()]
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .slice(0, MAX_ITEMS_PER_FIELD);

    totalItems += items.length;

    await writeFile(
      path.join(FEEDS_DIR, `${field.id}.json`),
      JSON.stringify({ fieldId: field.id, updatedAt: new Date(nowMs).toISOString(), items }, null, 2)
    );

    metaFields.push({
      id: field.id,
      label: field.label,
      group: field.group,
      count: items.length,
      sources: sourceStats,
    });

    const okCount = sourceStats.filter((s) => s.ok).length;
    console.log(`[${field.id}] ${items.length} items (${okCount}/${sourceStats.length} sources ok)`);
    for (const s of sourceStats) {
      if (!s.ok) console.warn(`  ! ${s.name}: ${s.error}`);
    }
  }

  const meta = {
    updatedAt: new Date(nowMs).toISOString(),
    windowHours,
    defaultFields: config.defaultFields,
    totalItems,
    fields: metaFields,
  };

  await writeFile(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2));
  console.log(`\nDone. ${totalItems} total items across ${config.fields.length} fields.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
