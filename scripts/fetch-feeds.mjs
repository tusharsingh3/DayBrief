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
const USER_AGENT = 'DayBriefBot/1.0 (+https://daybrief.tushar-singh.com)';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_BATCH_SIZE = 25;

const CRITICAL_KEYWORDS =
  /\b(cve-\d{4}-\d+|zero[- ]day|0[- ]day|rce|remote code execution|ransomware|data breach|major outage|global outage|critical vulnerability|actively exploited|supply[- ]chain attack)\b/i;

const HIGH_KEYWORDS =
  /\b(breach|exploit|vulnerability|security flaw|outage|downtime|incident|deprecated|deprecation|end[- ]of[- ]life|eol|acquired|acquisition|merger|ipo|bankrupt|antitrust|lawsuit|breaking|released|release|launches|launched|announces|announced|ga\b|general availability|breakthrough|rate cut|rate hike|interest rate|inflation|earnings|layoffs|recall)\b/i;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'after',
  'your', 'you', 'are', 'was', 'were', 'has', 'have', 'had', 'not', 'but',
  'about', 'how', 'why', 'what', 'when', 'where', 'new', 'more', 'most', 'now',
  'out', 'off', 'can', 'will', 'just', 'all', 'its', 'our', 'their', 'using',
]);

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

function extractParagraphs(input = '', maxChars = 1400) {
  const decoded = decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const parts = decoded
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 20);

  const result = [];
  let total = 0;
  for (const part of parts) {
    if (total >= maxChars) break;
    const remaining = maxChars - total;
    if (part.length <= remaining) {
      result.push(part);
      total += part.length;
    } else {
      result.push(truncate(part, remaining));
      break;
    }
  }
  return result.join('\n\n');
}

function truncate(text = '', max = 180) {
  if (text.length <= max) return text;
  const sliced = text.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 60 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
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
    return u.toString().replace(/\/$/, '');
  } catch {
    return raw.trim();
  }
}

function makeId(url) {
  return createHash('sha1').update(url).digest('hex').slice(0, 12);
}

function titleTokens(title = '') {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
  );
}

function computePriority(item, crossSourceCount) {
  let pts = 0;
  const reasons = [];
  const text = `${item.title} ${item.summary}`;

  if (CRITICAL_KEYWORDS.test(text)) {
    pts += 6;
    reasons.push('critical signal');
  } else if (HIGH_KEYWORDS.test(text)) {
    pts += 3;
    reasons.push('high-impact keyword');
  }

  if (crossSourceCount >= 2) {
    pts += Math.min(4, crossSourceCount * 2);
    reasons.push(`${crossSourceCount} sources`);
  }

  if (item.score >= 150) {
    pts += 5;
    reasons.push('trending');
  } else if (item.score >= 50) {
    pts += 3;
    reasons.push('high engagement');
  } else if (item.score >= 15) {
    pts += 1;
  }

  const level = pts >= 7 ? 'critical' : pts >= 4 ? 'high' : 'normal';
  return { priority: level, priorityScore: pts, priorityReasons: reasons };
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

    const rawLong =
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content') ||
      extractTag(block, 'description') ||
      extractTag(block, 'summary');

    const rawShort =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      rawLong;

    const summaryText = stripHtml(rawShort.slice(0, 4000));
    const summary = summaryText && summaryText !== title ? truncate(summaryText, 180) : '';
    const excerpt = extractParagraphs(rawLong.slice(0, 12000), 1600);

    items.push({
      id: makeId(url),
      title,
      url,
      source: sourceName,
      publishedAt: parsedDate.toISOString(),
      summary,
      excerpt: excerpt && excerpt !== title ? excerpt : summary,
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
        Accept: asJson
          ? 'application/json'
          : 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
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
        const storyText = h.story_text ? extractParagraphs(String(h.story_text), 1400) : '';
        return {
          id: makeId(url),
          title: String(h.title).trim(),
          url,
          source: source.name,
          publishedAt: new Date(h.created_at_i * 1000).toISOString(),
          summary: truncate(stripHtml(h.story_text || ''), 180),
          excerpt: storyText,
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
        const desc = stripHtml(a.description || '');
        return {
          id: makeId(url),
          title: String(a.title).trim(),
          url,
          source: source.name,
          publishedAt: new Date(a.published_timestamp).toISOString(),
          summary: truncate(desc, 180),
          excerpt: desc,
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

async function callGeminiJson(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35_000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      });
      if ((res.status === 429 || res.status === 503) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 2500));
        continue;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 400)}`);
      }
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return JSON.parse(text);
    } catch (err) {
      if (attempt < maxAttempts && (err?.name === 'AbortError' || /429|503/.test(String(err?.message)))) {
        await new Promise((r) => setTimeout(r, attempt * 2500));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function generateFieldBrief(fieldLabel, items, existingBrief) {
  const top = [...items]
    .sort((a, b) => {
      const rank = (p) => (p === 'critical' ? 2 : p === 'high' ? 1 : 0);
      return rank(b.priority) - rank(a.priority) || (b.score ?? 0) - (a.score ?? 0) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    })
    .slice(0, 12);

  if (top.length < 2) return null;

  const signature = createHash('sha1').update(top.map((t) => t.id).join(',')).digest('hex').slice(0, 12);
  if (existingBrief?.signature === signature && existingBrief?.overview) {
    return existingBrief;
  }

  const payload = top.map((it) => ({
    title: it.title,
    source: it.source,
    summary: (it.whyItMatters || it.summary || '').slice(0, 220),
    priority: it.priority || 'normal',
  }));

  const prompt = [
    `You are the editor writing "Today's Brief" for DayBrief (a concise 24-hour news reader).`,
    `Field: ${fieldLabel}.`,
    `Synthesize the top developments below into ONE original, cohesive 60-second briefing in your own crisp editorial voice. Do not invent facts outside the input.`,
    `Return a single JSON object with these exact keys:`,
    `- headline (string, sharp editorial headline summarizing today's main theme, under 90 chars)`,
    `- overview (string, 2-3 tight sentences connecting the biggest stories)`,
    `- keyPoints (array of 3 or 4 crisp factual bullets, each under 120 chars)`,
    ``,
    `Stories:`,
    JSON.stringify(payload),
  ].join('\n');

  const parsed = await callGeminiJson(prompt);
  if (!parsed || typeof parsed.overview !== 'string') return existingBrief ?? null;

  const seenSources = new Map();
  for (const it of top) {
    if (!seenSources.has(it.source)) {
      seenSources.set(it.source, { name: it.source, url: it.url });
    }
    if (seenSources.size >= 6) break;
  }

  return {
    signature,
    headline: typeof parsed.headline === 'string' && parsed.headline.trim()
      ? parsed.headline.trim()
      : `${fieldLabel} — last 24 hours`,
    overview: parsed.overview.trim(),
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
      : [],
    sources: [...seenSources.values()],
    generatedAt: new Date().toISOString(),
  };
}

async function loadExistingEnrichment(fieldId, cutoffMs) {
  const cache = new Map();
  let existingBrief = null;
  try {
    const raw = await readFile(path.join(FEEDS_DIR, `${fieldId}.json`), 'utf8');
    const parsed = JSON.parse(raw);
    const briefTs = parsed.brief?.generatedAt ? Date.parse(parsed.brief.generatedAt) : NaN;
    if (parsed.brief && parsed.brief.overview && Number.isFinite(briefTs) && briefTs >= cutoffMs) {
      existingBrief = parsed.brief;
    }
    for (const item of parsed.items ?? []) {
      if (item.aiEnriched && item.id) {
        cache.set(item.id, {
          priority: item.priority,
          whyItMatters: item.whyItMatters || '',
          tldr: Array.isArray(item.tldr) ? item.tldr : [],
          aiEnriched: true,
        });
      }
    }
  } catch {
    // first run or unreadable cache
  }
  return { cache, existingBrief };
}

async function enrichBatchWithGemini(batch, fieldLabel) {
  const payload = batch.map((it) => ({
    id: it.id,
    title: it.title,
    source: it.source,
    summary: (it.summary || it.excerpt || '').slice(0, 320),
    score: it.score || 0,
    sourcesCount: 1 + (it.relatedSources?.length ?? 0),
  }));

  const prompt = [
    `You are an editor for DayBrief (a concise 24-hour news reader).`,
    `Field: ${fieldLabel}.`,
    `Classify each item strictly based on the provided title and summary. Return a JSON array with one object per item using these exact keys:`,
    `- id (string, exact match from input)`,
    `- priority ("critical" | "high" | "normal"): critical = active major outage/security flaw/global breaking shock; high = major release/acquisition/policy/market/breakthrough; normal = routine update/tutorial/opinion`,
    `- whyItMatters (string, single crisp sentence under 160 chars, no fluff)`,
    `- tldr (array of 2 or 3 short factual bullets, each under 110 chars; do not invent facts not in title/summary)`,
    ``,
    `Items:`,
    JSON.stringify(payload),
  ].join('\n');

  const parsed = await callGeminiJson(prompt);
  const map = new Map();
  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (!entry?.id) continue;
      const prio =
        entry.priority === 'critical' || entry.priority === 'high' || entry.priority === 'normal'
          ? entry.priority
          : 'normal';
      const tldr = Array.isArray(entry.tldr)
        ? entry.tldr.map((b) => String(b).trim()).filter(Boolean).slice(0, 3)
        : [];
      const whyItMatters = typeof entry.whyItMatters === 'string' ? entry.whyItMatters.trim() : '';
      map.set(String(entry.id), { priority: prio, whyItMatters, tldr, aiEnriched: true });
    }
  }
  return map;
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const nowMs = Date.now();
  const windowHours = config.windowHours ?? 24;
  const cutoffMs = nowMs - windowHours * 3600 * 1000;

  await mkdir(FEEDS_DIR, { recursive: true });

  const metaFields = [];
  const fieldItemsMap = new Map();
  const allForClustering = [];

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
          } else {
            seen.set(item.url, {
              ...existing,
              score: Math.max(existing.score, item.score),
              excerpt: item.excerpt.length > existing.excerpt.length ? item.excerpt : existing.excerpt,
              commentsUrl: item.commentsUrl || existing.commentsUrl,
            });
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

    console.log(`  fetched [${field.id}] (${items.length} items)`);
    fieldItemsMap.set(field.id, items);
    for (const item of items) {
      allForClustering.push({
        source: item.source,
        title: item.title,
        url: item.url,
        tokens: titleTokens(item.title),
      });
    }

    metaFields.push({
      id: field.id,
      label: field.label,
      group: field.group,
      count: items.length,
      sources: sourceStats,
    });
  }

  let totalItems = 0;
  let criticalCount = 0;
  let highCount = 0;
  let aiEnrichedTotal = 0;

  if (!GEMINI_API_KEY) {
    console.log('GEMINI_API_KEY not set — using heuristic priority scoring.');
  }

  for (const field of config.fields) {
    const rawItems = fieldItemsMap.get(field.id) ?? [];
    const { cache: existingCache, existingBrief } = await loadExistingEnrichment(field.id, cutoffMs);

    const items = rawItems.map((item) => {
      const tok = titleTokens(item.title);
      const relatedMap = new Map();
      if (tok.size >= 3) {
        for (const other of allForClustering) {
          if (other.source === item.source || other.tokens.size < 3) continue;
          if (other.url === item.url) continue;
          let overlap = 0;
          for (const w of tok) {
            if (other.tokens.has(w)) overlap++;
          }
          if (overlap >= 3 && overlap / Math.min(tok.size, other.tokens.size) >= 0.5) {
            if (!relatedMap.has(other.source)) {
              relatedMap.set(other.source, {
                source: other.source,
                title: other.title,
                url: other.url,
              });
            }
          }
        }
      }
      const relatedSources = [...relatedMap.values()].slice(0, 5);
      const p = computePriority(item, 1 + relatedSources.length);
      const cached = existingCache.get(item.id);
      return {
        ...item,
        ...p,
        ...(cached
          ? {
              priority: cached.priority,
              whyItMatters: cached.whyItMatters,
              tldr: cached.tldr,
              aiEnriched: true,
              priorityReasons: [...new Set([...p.priorityReasons, 'ai'])],
            }
          : {}),
        ...(relatedSources.length > 0 ? { relatedSources } : {}),
      };
    });

    if (GEMINI_API_KEY) {
      const pending = items.filter((it) => !it.aiEnriched);
      for (let i = 0; i < pending.length; i += GEMINI_BATCH_SIZE) {
        const batch = pending.slice(i, i + GEMINI_BATCH_SIZE);
        try {
          const enriched = await enrichBatchWithGemini(batch, field.label);
          for (const it of batch) {
            const e = enriched.get(it.id);
            if (!e) continue;
            it.priority = e.priority;
            it.whyItMatters = e.whyItMatters;
            it.tldr = e.tldr;
            it.aiEnriched = true;
            it.priorityReasons = [...new Set([...(it.priorityReasons ?? []), 'ai'])];
          }
        } catch (err) {
          console.warn(`  ! Gemini [${field.id}] batch ${i / GEMINI_BATCH_SIZE + 1}: ${err.message}`);
          break;
        }
      }
    }

    for (const item of items) {
      if (item.priority === 'critical') criticalCount++;
      else if (item.priority === 'high') highCount++;
      if (item.aiEnriched) aiEnrichedTotal++;
    }

    let brief = items.length >= 2 ? existingBrief : null;
    if (GEMINI_API_KEY && items.length >= 2) {
      try {
        brief = await generateFieldBrief(field.label, items, existingBrief);
      } catch (err) {
        console.warn(`  ! Brief [${field.id}]: ${err.message}`);
      }
    }

    totalItems += items.length;
    await writeFile(
      path.join(FEEDS_DIR, `${field.id}.json`),
      JSON.stringify(
        {
          fieldId: field.id,
          updatedAt: new Date(nowMs).toISOString(),
          ...(brief ? { brief } : {}),
          items,
        },
        null,
        2
      )
    );

    const metaField = metaFields.find((m) => m.id === field.id);
    if (metaField) {
      const okCount = metaField.sources.filter((s) => s.ok).length;
      const hi = items.filter((i) => i.priority !== 'normal').length;
      const aiCount = items.filter((i) => i.aiEnriched).length;
      console.log(
        `[${field.id}] ${items.length} items (${okCount}/${metaField.sources.length} ok, ${hi} high+, ${aiCount} ai, brief:${brief ? 'yes' : 'no'})`
      );
      for (const s of metaField.sources) {
        if (!s.ok) console.warn(`  ! ${s.name}: ${s.error}`);
      }
    }
  }

  const meta = {
    updatedAt: new Date(nowMs).toISOString(),
    windowHours,
    defaultFields: config.defaultFields,
    totalItems,
    criticalCount,
    highCount,
    aiEnrichedCount: aiEnrichedTotal,
    fields: metaFields,
  };

  await writeFile(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2));
  console.log(
    `\nDone. ${totalItems} items (${criticalCount} critical, ${highCount} high, ${aiEnrichedTotal} ai-enriched) across ${config.fields.length} fields.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
