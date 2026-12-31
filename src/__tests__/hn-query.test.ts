import { describe, expect, it } from 'vitest';
import fieldsConfig from '../../config/fields.json';
import { buildHnQueries, reconcileAiPriority } from '../../scripts/fetch-feeds.mjs';
import { generateFieldRssXml } from '../../scripts/generate-rss.mjs';

describe('HN query config and pipeline helpers', () => {
  it('all Hacker News sources use queries[] without bare OR operators', () => {
    const hnSources = fieldsConfig.fields.flatMap((f) =>
      f.sources.filter((s) => s.type === 'hn').map((s) => ({ field: f.id, source: s }))
    );
    expect(hnSources.length).toBeGreaterThanOrEqual(9);
    for (const { field, source } of hnSources) {
      const queries = buildHnQueries(source);
      expect(queries.length, field).toBeGreaterThan(0);
      for (const q of queries) {
        expect(/\bOR\b/i.test(q), `${field}: ${q}`).toBe(false);
      }
    }
  });

  it('splits legacy OR query strings cleanly', () => {
    expect(buildHnQueries({ query: 'AI OR LLM OR "OpenAI"' })).toEqual(['AI', 'LLM', 'OpenAI']);
  });

  it('reconciles priorityScore with AI priority tier', () => {
    expect(reconcileAiPriority(0, 'critical')).toBeGreaterThanOrEqual(7);
    expect(reconcileAiPriority(1, 'high')).toBeGreaterThanOrEqual(4);
    expect(reconcileAiPriority(2, 'normal')).toBe(2);
    expect(reconcileAiPriority(9, 'high')).toBe(9);
  });

  it('generates valid RSS 2.0 XML for a DayBrief field', () => {
    const xml = generateFieldRssXml({
      fieldId: 'ai-ml',
      label: 'AI & ML',
      updatedAt: '2026-12-30T12:00:00Z',
      items: [
        {
          title: 'Model <Release> & Notes',
          url: 'https://example.com/release?a=1&b=2',
          source: 'Example',
          publishedAt: '2026-12-30T11:00:00Z',
          summary: 'Summary text',
          priority: 'high',
        },
      ],
    });
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('DayBrief — AI &amp; ML');
    expect(xml).toContain('[HIGH] Model &lt;Release&gt; &amp; Notes');
    expect(xml).toContain('https://example.com/release?a=1&amp;b=2');
  });
});
