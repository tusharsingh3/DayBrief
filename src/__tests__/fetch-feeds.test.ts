import { describe, expect, it } from 'vitest';
import {
  computeIdfMap,
  computeSourceHealthWithHistory,
  extractEntities,
  isHttpUrl,
  retainCachedItemsForSource,
  sanitizePromptText,
  weightedStorySimilarity,
} from '../../scripts/fetch-feeds.mjs';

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

describe('Phase 4 semantic clustering and dead-source tracking', () => {
  it('extracts named entities and matches paraphrased stories via TF-IDF similarity', () => {
    const entities = extractEntities('OpenAI ships GPT-5 reasoning update after CVE-2026-1234 report');
    expect(entities.has('openai')).toBe(true);
    expect(entities.has('gpt-5')).toBe(true);
    expect(entities.has('cve-2026-1234')).toBe(true);

    const docs = [
      { title: 'OpenAI releases GPT-5 reasoning model for developers' },
      { title: 'Developers gain GPT-5 reasoning model as OpenAI launches update' },
      { title: 'Quarterly earnings rise for cloud storage vendor' },
      { title: 'New guide to CSS grid layout patterns' },
    ];
    const idf = computeIdfMap(docs);
    const sameStory = weightedStorySimilarity(docs[0], docs[1], idf);
    const diffStory = weightedStorySimilarity(docs[0], docs[3], idf);
    expect(sameStory.shared).toBeGreaterThanOrEqual(3);
    expect(sameStory.score).toBeGreaterThan(0.5);
    expect(diffStory.score).toBeLessThan(0.2);
  });

  it('tracks consecutive failures and zero-item runs and flags dead sources at threshold', () => {
    const prev = [
      {
        id: 'ai-ml',
        label: 'AI & ML',
        sources: [
          { name: 'Broken Feed', ok: false, count: 0, consecutiveFailures: 2, consecutiveZeroItems: 2, error: '503' },
          { name: 'Healthy Feed', ok: true, count: 5, consecutiveFailures: 0, consecutiveZeroItems: 0 },
          { name: 'Silent Feed', ok: true, count: 0, fetchedCount: 0, consecutiveFailures: 0, consecutiveZeroItems: 2 },
        ],
      },
    ];
    const next = [
      {
        id: 'ai-ml',
        label: 'AI & ML',
        sources: [
          { name: 'Broken Feed', ok: false, count: 0, fetchedCount: 0, error: '503' },
          { name: 'Healthy Feed', ok: true, count: 7, fetchedCount: 7 },
          { name: 'Silent Feed', ok: true, count: 0, fetchedCount: 0 },
        ],
      },
    ];
    const { fields, deadSources } = computeSourceHealthWithHistory(prev, next, 3);
    expect(fields[0].sources?.[0].consecutiveFailures).toBe(3);
    expect(fields[0].sources?.[1].consecutiveFailures).toBe(0);
    expect(fields[0].sources?.[2].consecutiveZeroItems).toBe(3);
    expect(deadSources.map((d) => d.name)).toEqual(['Broken Feed', 'Silent Feed']);
  });
});
