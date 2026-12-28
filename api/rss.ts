import { createHash } from 'node:crypto';

interface ApiRequest {
  method?: string;
  query: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|\[?fe80:|\[?fc|\[?fd)/i;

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
  const s = text.slice(0, max);
  const idx = s.lastIndexOf(' ');
  return `${(idx > 60 ? s.slice(0, idx) : s).trim()}…`;
}

function extractTag(block: string, tagName: string) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  return block.match(re)?.[1]?.trim() ?? '';
}

function extractAtomLink(block: string) {
  const alt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (alt) return alt[1];
  const any = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  return any ? any[1] : extractTag(block, 'link');
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
  if (!rawUrl) {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    return res.status(400).json({ error: 'Only HTTP/HTTPS URLs are allowed' });
  }
  if (PRIVATE_HOST_RE.test(target.hostname) || target.hostname.endsWith('.local')) {
    return res.status(400).json({ error: 'Disallowed host' });
  }

  try {
    const response = await fetch(target.toString(), {
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'DayBriefBot/1.0 (+https://daybrief.tushar-singh.com)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });
    if (!response.ok) {
      return res.status(502).json({ error: `Upstream HTTP ${response.status}` });
    }

    const xml = await response.text();
    const isAtom = /<entry[\s>]/i.test(xml);
    const channelTitle = stripHtml(extractTag(xml, 'title')) || target.hostname.replace(/^www\./, '');
    const blocks = xml.match(isAtom ? /<entry[\s\S]*?<\/entry>/gi : /<item[\s\S]*?<\/item>/gi) ?? [];
    const cutoffMs = Date.now() - 24 * 3600 * 1000;

    const items = [];
    for (const block of blocks.slice(0, 40)) {
      const title = stripHtml(extractTag(block, 'title'));
      const link = decodeEntities(isAtom ? extractAtomLink(block) : extractTag(block, 'link')).trim();
      if (!title || !/^https?:\/\//i.test(link)) continue;

      const dateStr =
        extractTag(block, 'pubDate') ||
        extractTag(block, 'published') ||
        extractTag(block, 'updated') ||
        extractTag(block, 'dc:date');
      const dt = dateStr ? new Date(decodeEntities(dateStr)) : null;
      if (!dt || Number.isNaN(dt.getTime()) || dt.getTime() < cutoffMs) continue;

      const rawDesc = extractTag(block, 'description') || extractTag(block, 'summary') || extractTag(block, 'content');
      const descText = stripHtml(rawDesc.slice(0, 4000));
      const summary = descText && descText !== title ? truncate(descText, 180) : '';
      const id = createHash('sha1').update(link).digest('hex').slice(0, 12);

      items.push({
        id,
        title,
        url: link,
        source: channelTitle,
        publishedAt: dt.toISOString(),
        summary,
        excerpt: descText.slice(0, 1200),
        score: 0,
        fields: ['custom'],
        priority: 'normal',
        priorityScore: 0,
        priorityReasons: [],
      });
    }

    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return res.status(200).json({ source: channelTitle, items });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch feed';
    return res.status(502).json({ error: msg });
  }
}
