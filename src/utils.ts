import type { Article } from './types';

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Validate external URLs before placing in <a href>. Only allows http: and https: protocols.
 */
export function toSafeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadStringArray(key: string): string[] {
  const parsed = loadJsonStorage<unknown>(key, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
}

export function loadBoolean(key: string, fallback: boolean): boolean {
  const parsed = loadJsonStorage<unknown>(key, fallback);
  return typeof parsed === 'boolean' ? parsed : fallback;
}

export function loadTheme(key: string): 'dark' | 'light' | null {
  const parsed = loadJsonStorage<unknown>(key, null);
  return parsed === 'dark' || parsed === 'light' ? parsed : null;
}

const VALID_PRIORITIES = new Set(['critical', 'high', 'normal']);

export function normalizeArticle(value: unknown): Article | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || !v.id.trim()) return null;
  if (typeof v.title !== 'string' || !v.title.trim()) return null;
  if (typeof v.url !== 'string' || !toSafeExternalUrl(v.url)) return null;

  const source = typeof v.source === 'string' && v.source.trim() ? v.source : getHostname(v.url) || 'Unknown';
  const publishedAt =
    typeof v.publishedAt === 'string' && Number.isFinite(Date.parse(v.publishedAt))
      ? v.publishedAt
      : new Date(0).toISOString();
  const summary = typeof v.summary === 'string' ? v.summary : '';
  const score = typeof v.score === 'number' && Number.isFinite(v.score) ? v.score : 0;
  const fields = Array.isArray(v.fields)
    ? v.fields.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : [];
  const priority =
    typeof v.priority === 'string' && VALID_PRIORITIES.has(v.priority)
      ? (v.priority as Article['priority'])
      : 'normal';
  const tldr = Array.isArray(v.tldr)
    ? v.tldr.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
    : undefined;
  const relatedSources = Array.isArray(v.relatedSources)
    ? v.relatedSources.filter(
        (r): r is { source: string; title: string; url: string } =>
          Boolean(r) &&
          typeof r === 'object' &&
          typeof (r as Record<string, unknown>).source === 'string' &&
          typeof (r as Record<string, unknown>).title === 'string' &&
          typeof (r as Record<string, unknown>).url === 'string' &&
          toSafeExternalUrl((r as Record<string, unknown>).url as string) !== null
      )
    : undefined;
  const priorityReasons = Array.isArray(v.priorityReasons)
    ? v.priorityReasons.filter((r): r is string => typeof r === 'string')
    : undefined;

  return {
    id: v.id,
    title: v.title,
    url: v.url,
    source,
    publishedAt,
    summary,
    ...(typeof v.excerpt === 'string' ? { excerpt: v.excerpt } : {}),
    score,
    ...(typeof v.commentsUrl === 'string' && toSafeExternalUrl(v.commentsUrl)
      ? { commentsUrl: v.commentsUrl }
      : {}),
    fields,
    priority,
    ...(typeof v.priorityScore === 'number' && Number.isFinite(v.priorityScore)
      ? { priorityScore: v.priorityScore }
      : {}),
    ...(priorityReasons ? { priorityReasons } : {}),
    ...(relatedSources ? { relatedSources } : {}),
    ...(typeof v.whyItMatters === 'string' ? { whyItMatters: v.whyItMatters } : {}),
    ...(tldr ? { tldr } : {}),
    ...(typeof v.aiEnriched === 'boolean' ? { aiEnriched: v.aiEnriched } : {}),
  };
}

export function loadSavedArticles(key: string): Article[] {
  const parsed = loadJsonStorage<unknown>(key, []);
  if (!Array.isArray(parsed)) return [];
  const result: Article[] = [];
  for (const item of parsed) {
    const normalized = normalizeArticle(item);
    if (normalized) result.push(normalized);
  }
  return result;
}

export function compactSavedArticle(article: Article): Article {
  const { excerpt, ...rest } = article;
  return {
    ...rest,
    ...(excerpt ? { excerpt: excerpt.slice(0, 600) } : {}),
  };
}

/**
 * Persist JSON to localStorage. Returns false if storage quota is exceeded or unavailable.
 */
export function saveJsonStorage<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function escapeMarkdownText(text: string): string {
  return String(text).replace(/[\\[\]]/g, '\\$&').replace(/\r?\n/g, ' ').trim();
}

export function escapeMarkdownUrl(url: string): string {
  return String(url).trim().replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
}

export function deferRevokeObjectUrl(url: string, delayMs = 1000): void {
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, delayMs);
}

/**
 * Extract valid http/https xmlUrl entries from an OPML XML string for custom feed import.
 */
export function parseOpmlUrls(xml: string): string[] {
  const urls = new Set<string>();
  const matches = String(xml).matchAll(/\bxmlUrl\s*=\s*(?:"([^"]+)"|'([^']+)')/gi);
  for (const m of matches) {
    const raw = (m[1] ?? m[2] ?? '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
    const safe = toSafeExternalUrl(raw);
    if (safe) urls.add(safe);
  }
  return [...urls];
}
