import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import {
  extractFeedHeader,
  extractTag,
  looksLikeXmlFeed,
  parseXmlFeed,
  stripHtml,
} from '../shared/feed-parser.mjs';

export interface ApiRequest {
  method?: string;
  query: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 8_000;
const ALLOWED_PORTS = new Set(['', '80', '443']);
const ALLOWED_CONTENT_TYPES = [
  'application/rss+xml',
  'application/atom+xml',
  'application/xml',
  'text/xml',
  'text/plain',
  'application/octet-stream',
];

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const MAX_RATE_BUCKETS = 2000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Check if a dotted IPv4 address falls inside any non-public / reserved range.
 */
function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && parts[2] === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 88 && parts[2] === 99) return true; // 192.88.99.0/24 6to4 relay anycast (deprecated)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + broadcast
  return false;
}

/**
 * Expand an IPv6 address (without brackets) to 8 16-bit integer groups.
 */
function expandIpv6(raw: string): number[] | null {
  const zoneIdx = raw.indexOf('%');
  const ip = (zoneIdx >= 0 ? raw.slice(0, zoneIdx) : raw).toLowerCase();

  // Handle embedded dotted IPv4 suffix (e.g. ::ffff:127.0.0.1)
  const lastColon = ip.lastIndexOf(':');
  if (lastColon >= 0 && ip.includes('.')) {
    const v4Part = ip.slice(lastColon + 1);
    const octets = v4Part.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    return expandIpv6(`${ip.slice(0, lastColon + 1)}${hi}:${lo}`);
  }

  const halves = ip.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 1) return null;

  const full = [...left, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...right];
  if (full.length !== 8) return null;

  const nums = full.map((g) => parseInt(g, 16));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

/**
 * Returns true if an IPv4 or IPv6 literal is loopback, private, CGNAT, link-local,
 * unspecified, multicast, reserved, or an IPv4-mapped/compatible IPv6 equivalent.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = isIP(cleaned);
  if (version === 4) {
    return isPrivateIpv4(cleaned);
  }
  if (version === 6) {
    const groups = expandIpv6(cleaned);
    if (!groups) return true;
    const isZeroPrefix = groups.slice(0, 5).every((g) => g === 0);
    // Deprecated IPv4-compatible prefix ::/96 (also covers :: and ::1)
    if (isZeroPrefix && groups[5] === 0) {
      return true;
    }
    // IPv4-mapped (::ffff:a.b.c.d) checked against IPv4 private/reserved rules
    if (isZeroPrefix && groups[5] === 0xffff) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isPrivateIpv4(`${a}.${b}.${c}.${d}`);
    }
    // IPv4-translated (::ffff:0:a.b.c.d, RFC 2765) checked against IPv4 private/reserved rules
    if (
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0xffff &&
      groups[5] === 0
    ) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isPrivateIpv4(`${a}.${b}.${c}.${d}`);
    }
    // NAT64 local-use prefix 64:ff9b:1::/48 (RFC 8215)
    if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 0x0001) return true;
    // NAT64 well-known prefix 64:ff9b::/96 checked against IPv4 rules
    if (
      groups[0] === 0x0064 &&
      groups[1] === 0xff9b &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0
    ) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isPrivateIpv4(`${a}.${b}.${c}.${d}`);
    }
    // Unique local fc00::/7
    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10
    if ((groups[0] & 0xffc0) === 0xfe80) return true;
    // Deprecated site-local fec0::/10
    if ((groups[0] & 0xffc0) === 0xfec0) return true;
    // Multicast ff00::/8
    if ((groups[0] & 0xff00) === 0xff00) return true;
    // Documentation 2001:db8::/32
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;
    // 6to4 2002::/16 (deprecated/tunnel prefix)
    if (groups[0] === 0x2002) return true;
    return false;
  }
  return true;
}

/**
 * Check if a hostname string is explicitly local/internal/disallowed.
 */
export function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized) return true;
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) return true;
  if (normalized.endsWith('.local') || normalized.endsWith('.internal')) return true;
  if (normalized === 'metadata.google.internal' || normalized === 'metadata') return true;
  const unbracketed = normalized.replace(/^\[|\]$/g, '');
  if (isIP(unbracketed) !== 0) {
    return isPrivateOrReservedIp(unbracketed);
  }
  return false;
}

/**
 * Validate URL syntax, protocol, port, hostname, and resolved DNS addresses.
 */
export async function validateTargetUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL' };
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    return { ok: false, reason: 'Only HTTP/HTTPS URLs are allowed' };
  }
  if (target.username || target.password) {
    return { ok: false, reason: 'URL credentials are not allowed' };
  }
  if (!ALLOWED_PORTS.has(target.port)) {
    return { ok: false, reason: 'Disallowed port' };
  }
  if (isBlockedHostname(target.hostname)) {
    return { ok: false, reason: 'Disallowed host' };
  }

  const unbracketed = target.hostname.replace(/^\[|\]$/g, '');
  if (isIP(unbracketed) === 0) {
    try {
      const records = await lookup(unbracketed, { all: true, verbatim: true });
      if (records.length === 0) {
        return { ok: false, reason: 'Host could not be resolved' };
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          return { ok: false, reason: 'Disallowed host' };
        }
      }
    } catch {
      return { ok: false, reason: 'Host could not be resolved' };
    }
  }

  return { ok: true, url: target };
}

export function getClientIp(req: ApiRequest): string {
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  const vercelFwd = req.headers?.['x-vercel-forwarded-for'];
  if (typeof vercelFwd === 'string' && vercelFwd.trim()) {
    return vercelFwd.split(',')[0].trim();
  }
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    const parts = fwd.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  if (Array.isArray(fwd) && fwd.length > 0) {
    const last = fwd[fwd.length - 1];
    const parts = last.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function resetRateLimitBuckets(): void {
  rateBuckets.clear();
}

export function consumeRateLimit(
  clientKey: string,
  nowMs = Date.now(),
): { allowed: boolean; limit: number; remaining: number; resetAt: number; retryAfterSec: number } {
  if (rateBuckets.size >= MAX_RATE_BUCKETS) {
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetAt <= nowMs) rateBuckets.delete(key);
    }
  }
  const current = rateBuckets.get(clientKey);
  if (!current || current.resetAt <= nowMs) {
    if (!current && rateBuckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey !== undefined) rateBuckets.delete(oldestKey);
    }
    const resetAt = nowMs + RATE_LIMIT_WINDOW_MS;
    rateBuckets.set(clientKey, { count: 1, resetAt });
    return {
      allowed: true,
      limit: RATE_LIMIT_MAX_REQUESTS,
      remaining: RATE_LIMIT_MAX_REQUESTS - 1,
      resetAt,
      retryAfterSec: 0,
    };
  }
  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      limit: RATE_LIMIT_MAX_REQUESTS,
      remaining: 0,
      resetAt: current.resetAt,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - nowMs) / 1000)),
    };
  }
  current.count += 1;
  return {
    allowed: true,
    limit: RATE_LIMIT_MAX_REQUESTS,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - current.count),
    resetAt: current.resetAt,
    retryAfterSec: 0,
  };
}

export function checkRateLimit(clientKey: string, nowMs = Date.now()): boolean {
  return consumeRateLimit(clientKey, nowMs).allowed;
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // ignore cancel errors
  }
}

async function readBodyWithLimit(
  response: Response,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<{ ok: true; text: string } | { ok: false }> {
  const contentLength = Number(response.headers.get('content-length') || '');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await cancelResponseBody(response);
    return { ok: false };
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) return { ok: false };
    return { ok: true, text };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error('FETCH_TIMEOUT');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          return { ok: false };
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder('utf-8').decode(merged) };
}

async function fetchWithSafeRedirects(initialUrl: URL, signal: AbortSignal): Promise<Response> {
  let current = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (signal.aborted) {
      throw new Error('FETCH_TIMEOUT');
    }
    const response = await fetch(current.toString(), {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'DayBriefBot/1.0 (+https://daybrief.tushar-singh.com)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await cancelResponseBody(response);
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('REDIRECT_LIMIT');
      }
      const nextRaw = new URL(location, current).toString();
      const checked = await validateTargetUrl(nextRaw);
      if (!checked.ok) {
        throw new Error('DISALLOWED_REDIRECT');
      }
      current = checked.url;
      continue;
    }

    return response;
  }
  throw new Error('REDIRECT_LIMIT');
}

function setRateLimitHeaders(
  res: ApiResponse,
  rl: { limit: number; remaining: number; resetAt: number },
): void {
  res.setHeader('X-RateLimit-Limit', String(rl.limit));
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(rl.resetAt / 1000)));
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const clientIp = getClientIp(req);
  const rl = consumeRateLimit(`rss:${clientIp}`);
  if (!rl.allowed) {
    setRateLimitHeaders(res, rl);
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(429).json({ error: 'Too many requests' });
  }

  const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
  if (!rawUrl || rawUrl.length > 2048) {
    setRateLimitHeaders(res, rl);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: 'Missing or invalid url parameter' });
  }

  const validation = await validateTargetUrl(rawUrl);
  if (!validation.ok) {
    setRateLimitHeaders(res, rl);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: validation.reason });
  }

  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetchWithSafeRedirects(validation.url, controller.signal);
    if (!response.ok) {
      await cancelResponseBody(response);
      setRateLimitHeaders(res, rl);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: 'Unable to fetch upstream feed' });
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    const typeAllowed = !contentType || ALLOWED_CONTENT_TYPES.includes(contentType);
    if (!typeAllowed) {
      await cancelResponseBody(response);
      setRateLimitHeaders(res, rl);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(415).json({ error: 'Unsupported feed content type' });
    }

    const bodyResult = await readBodyWithLimit(response, MAX_RESPONSE_BYTES, controller.signal);
    if (!bodyResult.ok) {
      setRateLimitHeaders(res, rl);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(413).json({ error: 'Feed response exceeds size limit' });
    }

    const xml = bodyResult.text;
    if (!looksLikeXmlFeed(xml)) {
      setRateLimitHeaders(res, rl);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(422).json({ error: 'URL did not return a valid RSS or Atom feed' });
    }

    const headerXml = extractFeedHeader(xml);
    const channelTitle =
      stripHtml(extractTag(headerXml, 'title')) || validation.url.hostname.replace(/^www\./, '');
    const nowMs = Date.now();
    const cutoffMs = nowMs - 48 * 3600 * 1000;
    const rawItems = parseXmlFeed(xml, channelTitle, {
      maxItems: 40,
      cutoffMs,
      nowMs,
      defaultFields: ['custom'],
    });

    const items = rawItems.map((it) => ({
      ...it,
      priority: 'normal' as const,
      priorityScore: 0,
      priorityReasons: [] as string[],
    }));

    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).json({ source: channelTitle, items });
  } catch (err) {
    setRateLimitHeaders(res, rl);
    res.setHeader('Cache-Control', 'no-store');
    if (err instanceof Error && (err.message === 'DISALLOWED_REDIRECT' || err.message === 'REDIRECT_LIMIT')) {
      return res.status(400).json({ error: 'Invalid feed redirect' });
    }
    if (err instanceof Error && (err.message === 'FETCH_TIMEOUT' || err.name === 'AbortError')) {
      return res.status(504).json({ error: 'Feed request timed out' });
    }
    return res.status(502).json({ error: 'Failed to fetch feed' });
  } finally {
    clearTimeout(timeoutTimer);
  }
}
