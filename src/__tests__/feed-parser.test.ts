import { describe, expect, it } from 'vitest';
import {
  canonicalizeUrl,
  decodeEntities,
  extractAtomLink,
  extractFeedHeader,
  isAtomFeed,
  parseXmlFeed,
  stripHtml,
} from '../../shared/feed-parser.mjs';

describe('shared feed parser', () => {
  it('parses Atom <link> regardless of attribute order and skips rel="self"', () => {
    const entry = `
      <entry>
        <link rel="self" href="https://example.com/self.xml" />
        <link href="https://example.com/post-1" rel="alternate" type="text/html" />
      </entry>
    `;
    expect(extractAtomLink(entry)).toBe('https://example.com/post-1');
  });

  it('decodes astral Unicode numeric entities without corruption', () => {
    expect(decodeEntities('Launch &#x1F680; &#128293;')).toBe('Launch 🚀 🔥');
  });

  it('strips HTML tags cleanly before truncation', () => {
    const html = `<p>Hello <script>alert(1)</script><strong>world</strong></p>`;
    expect(stripHtml(html)).toBe('Hello world');
  });

  it('canonicalizes URLs by removing tracking params, hashes, and trailing slashes', () => {
    expect(
      canonicalizeUrl('https://example.com/post/?utm_source=hn&keep=1&fbclid=abc#section')
    ).toBe('https://example.com/post?keep=1');
  });

  it('rejects future timestamps and parses valid RSS items', () => {
    const nowMs = Date.parse('2026-12-30T12:00:00Z');
    const xml = `
      <rss version="2.0"><channel>
        <item>
          <title>Valid &#x1F680; Story</title>
          <link>https://example.com/valid?utm_medium=rss</link>
          <pubDate>Wed, 30 Dec 2026 11:00:00 GMT</pubDate>
          <description><![CDATA[<p>Read <a href="https://example.com">more</a> about it.</p>]]></description>
        </item>
        <item>
          <title>Future Story</title>
          <link>https://example.com/future</link>
          <pubDate>Thu, 31 Dec 2026 12:00:00 GMT</pubDate>
        </item>
      </channel></rss>
    `;
    const items = parseXmlFeed(xml, 'Example', { nowMs, cutoffMs: nowMs - 24 * 3600_000 });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Valid 🚀 Story');
    expect(items[0].url).toBe('https://example.com/valid');
    expect(items[0].summary).toBe('Read more about it.');
  });

  it('does not misclassify RSS 2.0 feeds containing <entry> text in description as Atom', () => {
    const nowMs = Date.parse('2026-12-30T12:00:00Z');
    const xml = `
      <rss version="2.0"><channel>
        <item>
          <title>XML Guide</title>
          <link>https://example.com/xml-guide</link>
          <pubDate>Wed, 30 Dec 2026 11:00:00 GMT</pubDate>
          <description><![CDATA[Use an <entry> element inside Atom feeds.]]></description>
        </item>
      </channel></rss>
    `;
    expect(isAtomFeed(xml)).toBe(false);
    const items = parseXmlFeed(xml, 'Example', { nowMs, cutoffMs: nowMs - 24 * 3600_000 });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('XML Guide');
  });

  it('extracts feed header before the first item so missing channel title does not leak item title', () => {
    const xml = `
      <rss version="2.0"><channel>
        <description>No channel title</description>
        <item><title>First Article Title</title></item>
      </channel></rss>
    `;
    expect(extractFeedHeader(xml)).not.toContain('First Article Title');
  });

  it('bounds source name, skips oversized URLs, and handles invalid inputs safely', () => {
    const nowMs = Date.parse('2026-12-30T12:00:00Z');
    const longSource = 'Source '.repeat(40);
    const longPath = 'a'.repeat(2100);
    const xml = `
      <rss version="2.0"><channel>
        <item>
          <title>Oversized URL</title>
          <link>https://example.com/${longPath}</link>
          <pubDate>Wed, 30 Dec 2026 11:00:00 GMT</pubDate>
        </item>
        <item>
          <title>Normal Story</title>
          <link>https://example.com/ok</link>
          <pubDate>Wed, 30 Dec 2026 11:00:00 GMT</pubDate>
        </item>
      </channel></rss>
    `;
    const items = parseXmlFeed(xml, longSource, { nowMs, cutoffMs: nowMs - 24 * 3600_000 });
    expect(items).toHaveLength(1);
    expect(items[0].source.length).toBeLessThanOrEqual(121);
    expect(items[0].url).toBe('https://example.com/ok');
    expect(parseXmlFeed('', 'Empty')).toEqual([]);
  });
});
