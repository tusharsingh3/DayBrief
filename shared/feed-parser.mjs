import { createHash } from 'node:crypto';

const MAX_XML_CHARS = 2 * 1024 * 1024;
const MAX_FIELD_INPUT_CHARS = 32 * 1024;
const MAX_ITEM_BLOCK_CHARS = 64 * 1024;
const MAX_PARSED_ITEMS = 200;
const MAX_URL_LENGTH = 2048;
const MAX_SOURCE_NAME_LENGTH = 120;
const MAX_TITLE_LENGTH = 240;
const MAX_SUMMARY_LENGTH = 180;
const MAX_EXCERPT_LENGTH = 1600;

function boundInput(input = '', maxChars = MAX_FIELD_INPUT_CHARS) {
  const str = String(input ?? '');
  return str.length > maxChars ? str.slice(0, maxChars) : str;
}

/**
 * Decode XML/HTML entities including numeric decimal and hex entities (with full astral Unicode support).
 */
export function decodeEntities(input = '') {
  return boundInput(input)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (match, code) => {
      const cp = Number(code);
      if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff) return match;
      try {
        return String.fromCodePoint(cp);
      } catch {
        return match;
      }
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => {
      const cp = parseInt(hex, 16);
      if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff) return match;
      try {
        return String.fromCodePoint(cp);
      } catch {
        return match;
      }
    });
}

/**
 * Strip script/style blocks and HTML tags cleanly before collapsing whitespace.
 */
export function stripHtml(input = '') {
  return decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Truncate text cleanly at a word boundary with an ellipsis.
 */
export function truncate(text = '', max = 180) {
  const clean = String(text).trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.min(60, Math.floor(max * 0.4)) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trim().replace(/[.,;:!?—-]+$/, '')}…`;
}

/**
 * Extract readable paragraphs from HTML/text without dropping short meaningful paragraphs.
 */
export function extractParagraphs(input = '', maxChars = 1400) {
  const decoded = decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');

  const parts = decoded
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);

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

/**
 * Canonicalize an article URL by stripping hashes, tracking params, and trailing slashes.
 */
export function canonicalizeUrl(raw = '') {
  try {
    const u = new URL(String(raw).trim());
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^utm_|^fbclid$|^gclid$|^ref$|^mc_/i.test(key)) {
        u.searchParams.delete(key);
      }
    }
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.replace(/\/+$/, '');
    }
    return u.toString().replace(/\/$/, '');
  } catch {
    return String(raw).trim();
  }
}

export function makeArticleId(url) {
  return createHash('sha1').update(url).digest('hex').slice(0, 12);
}

export function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? match[1].trim() : '';
}

/**
 * Extract feed-level header section before the first item/entry element.
 */
export function extractFeedHeader(xml = '') {
  const firstEntry = xml.search(/<(?:item|entry)(?:\s|>)/i);
  return firstEntry >= 0 ? xml.slice(0, firstEntry) : xml;
}

/**
 * Detect whether an XML feed document is Atom rather than RSS / RDF.
 */
export function isAtomFeed(xml = '') {
  const stripped = String(xml).replace(/<!--[\s\S]*?-->/g, '').trimStart();
  if (/<(?:rss|rdf:rdf)\b/i.test(stripped.slice(0, 1024))) return false;
  if (/<feed(?:\s|>)/i.test(stripped.slice(0, 1024))) return true;
  if (/<item(?:\s|>)/i.test(stripped)) return false;
  return /<entry(?:\s|>)/i.test(stripped);
}

function getXmlAttr(tag, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = tag.match(re);
  return match ? (match[1] ?? match[2] ?? '') : '';
}

/**
 * Extract Atom <link> href regardless of attribute ordering (prefers rel="alternate", then untyped).
 */
export function extractAtomLink(block) {
  const linkTags = block.match(/<link\b[^>]*>/gi) ?? [];
  let fallbackHref = '';
  for (const tag of linkTags) {
    const href = getXmlAttr(tag, 'href').trim();
    if (!href) continue;
    const rel = getXmlAttr(tag, 'rel').trim().toLowerCase();
    if (rel === 'alternate') return href;
    if (!rel && !fallbackHref) fallbackHref = href;
  }
  if (fallbackHref) return fallbackHref;
  for (const tag of linkTags) {
    const href = getXmlAttr(tag, 'href').trim();
    const rel = getXmlAttr(tag, 'rel').trim().toLowerCase();
    if (href && rel !== 'self' && rel !== 'replies' && rel !== 'enclosure') {
      return href;
    }
  }
  return extractTag(block, 'link');
}

/**
 * Check if a string looks like XML / RSS / Atom content.
 */
export function looksLikeXmlFeed(text = '') {
  const head = String(text).trimStart().slice(0, 512).toLowerCase();
  return (
    head.startsWith('<?xml') ||
    head.includes('<rss') ||
    head.includes('<feed') ||
    head.includes('<rdf:rdf') ||
    head.includes('<channel')
  );
}

function extractBlocksLinear(xml, tagName, maxBlocks) {
  const lower = xml.toLowerCase();
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  const blocks = [];
  let cursor = 0;

  while (cursor < xml.length && blocks.length < maxBlocks) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) break;
    const afterName = start + openToken.length;
    const nextChar = lower[afterName];
    if (nextChar !== '>' && nextChar !== ' ' && nextChar !== '\t' && nextChar !== '\n' && nextChar !== '\r') {
      cursor = afterName;
      continue;
    }
    const openEnd = lower.indexOf('>', afterName);
    if (openEnd === -1) break;
    const closeStart = lower.indexOf(closeToken, openEnd + 1);
    if (closeStart === -1) break;
    const end = closeStart + closeToken.length;
    blocks.push(xml.slice(start, Math.min(end, start + MAX_ITEM_BLOCK_CHARS)));
    cursor = end;
  }

  return blocks;
}

/**
 * Parse RSS 2.0 or Atom XML into normalized DayBrief article items.
 */
export function parseXmlFeed(xml, sourceName, options = {}) {
  if (typeof xml !== 'string' || xml.length === 0) return [];
  const {
    maxItems = 100,
    cutoffMs = 0,
    nowMs = Date.now(),
    maxFutureSkewMs = 5 * 60_000,
    defaultFields,
  } = options;

  const safeMaxItems = Math.min(Math.max(0, Number(maxItems) || 0), MAX_PARSED_ITEMS);
  if (safeMaxItems === 0) return [];

  const boundedXml = boundInput(xml, MAX_XML_CHARS);
  const safeSourceName = truncate(String(sourceName ?? ''), MAX_SOURCE_NAME_LENGTH);
  const isAtom = isAtomFeed(boundedXml);
  const blocks = extractBlocksLinear(boundedXml, isAtom ? 'entry' : 'item', safeMaxItems * 3);
  const items = [];

  for (const block of blocks) {
    if (items.length >= safeMaxItems) break;

    const title = stripHtml(extractTag(block, 'title'));
    const rawUrl = decodeEntities(isAtom ? extractAtomLink(block) : extractTag(block, 'link'));
    const url = canonicalizeUrl(rawUrl);
    if (!title || !url || url.length > MAX_URL_LENGTH || !/^https?:\/\//i.test(url)) continue;

    const dateStr =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');

    const parsedDate = dateStr ? new Date(decodeEntities(dateStr)) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) continue;
    const ts = parsedDate.getTime();
    if (cutoffMs > 0 && ts < cutoffMs) continue;
    if (ts > nowMs + maxFutureSkewMs) continue;

    const rawLong =
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content') ||
      extractTag(block, 'description') ||
      extractTag(block, 'summary');

    const rawShort =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      rawLong;

    // Strip HTML cleanly BEFORE truncating so mid-tag cuts never happen
    const summaryText = stripHtml(rawShort);
    const summary = summaryText && summaryText !== title ? truncate(summaryText, MAX_SUMMARY_LENGTH) : '';
    const excerptRaw = extractParagraphs(rawLong, MAX_EXCERPT_LENGTH);
    const excerpt = excerptRaw && excerptRaw !== title ? excerptRaw : summary;

    const item = {
      id: makeArticleId(url),
      title: truncate(title, MAX_TITLE_LENGTH),
      url,
      source: safeSourceName,
      publishedAt: parsedDate.toISOString(),
      summary,
      excerpt,
      score: 0,
      ...(defaultFields ? { fields: defaultFields } : {}),
    };
    items.push(item);
  }

  return items;
}
