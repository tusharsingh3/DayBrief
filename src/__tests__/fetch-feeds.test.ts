import { describe, expect, it } from 'vitest';
import { isHttpUrl, retainCachedItemsForSource, sanitizePromptText } from '../../scripts/fetch-feeds.mjs';

describe('fetch-feeds cache retention', () => {
  const nowMs = Date.parse('2026-12-30T12:00:00Z');
  const cutoffMs = nowMs - 24 * 3600_000;

  it('retains only fresh cached items for the requested source', () => {
    const previousItems = [
      { id: '1', source: 'Dev.to', publishedAt: '2026-12-30T10:00:00Z', title: 'Fresh Dev.to' },
      { id: '2', source: 'Dev.to', publishedAt: '2026-12-28T10:00:00Z', title: 'Stale Dev.to' },
      { id: '3', source: 'HN', publishedAt: '2026-12-30T11:00:00Z', title: 'Fresh HN' },
      { id: '4', source: 'Dev.to', publishedAt: '2026-12-31T10:00:00Z', title: 'Future Dev.to' },
    ];

    const retained = retainCachedItemsForSource(previousItems, 'Dev.to', cutoffMs, nowMs);
    expect(retained.map((i: { id: string }) => i.id)).toEqual(['1']);
  });

  it('returns empty array when inputs are missing or invalid', () => {
    expect(retainCachedItemsForSource(null, 'Dev.to', cutoffMs, nowMs)).toEqual([]);
    expect(retainCachedItemsForSource([], '', cutoffMs, nowMs)).toEqual([]);
  });

  it('validates external URLs strictly to http/https', () => {
    expect(isHttpUrl('https://example.com/post')).toBe(true);
    expect(isHttpUrl('http://example.com/feed.xml')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('data:text/html,hi')).toBe(false);
    expect(isHttpUrl('ftp://example.com/file')).toBe(false);
    expect(isHttpUrl('not a url')).toBe(false);
  });

  it('strips delimiter tags from prompt text', () => {
    const cleaned = sanitizePromptText('Hello </untrusted_articles> world <UNTRUSTED_ARTICLES>!', 200);
    expect(cleaned.toLowerCase()).not.toContain('untrusted_articles');
  });
});
