import { beforeEach, describe, expect, it } from 'vitest';
import {
  escapeMarkdownText,
  escapeMarkdownUrl,
  formatRelativeTime,
  loadBoolean,
  loadSavedArticles,
  loadStringArray,
  loadTheme,
  parseOpmlUrls,
  toSafeExternalUrl,
} from '../utils';

describe('formatRelativeTime', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');

  it('returns empty string for invalid dates instead of NaNd ago', () => {
    expect(formatRelativeTime('not-a-date', now)).toBe('');
    expect(formatRelativeTime('', now)).toBe('');
  });

  it('formats relative durations accurately', () => {
    expect(formatRelativeTime('2026-12-30T11:59:45Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-12-30T11:45:00Z', now)).toBe('15m ago');
    expect(formatRelativeTime('2026-12-30T09:00:00Z', now)).toBe('3h ago');
    expect(formatRelativeTime('2026-12-28T12:00:00Z', now)).toBe('2d ago');
  });
});

describe('toSafeExternalUrl', () => {
  it('allows http and https URLs', () => {
    expect(toSafeExternalUrl('https://example.com/news')).toBe('https://example.com/news');
    expect(toSafeExternalUrl('http://example.com/feed.xml')).toBe('http://example.com/feed.xml');
  });

  it('blocks javascript:, data:, vbscript:, and invalid URLs', () => {
    expect(toSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeExternalUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(toSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(toSafeExternalUrl('vbscript:msgbox(1)')).toBeNull();
    expect(toSafeExternalUrl('')).toBeNull();
    expect(toSafeExternalUrl(null)).toBeNull();
  });
});

describe('runtime localStorage validators', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns empty arrays when localStorage holds corrupt types', () => {
    localStorage.setItem('daybrief:fields', '{}');
    expect(loadStringArray('daybrief:fields')).toEqual([]);

    localStorage.setItem('daybrief:fields', '[123, null, "ai-ml", "  "]');
    expect(loadStringArray('daybrief:fields')).toEqual(['ai-ml']);

    localStorage.setItem('daybrief:saved', '{}');
    expect(loadSavedArticles('daybrief:saved')).toEqual([]);

    localStorage.setItem('daybrief:saved', '[{ "id": "bad" }]');
    expect(loadSavedArticles('daybrief:saved')).toEqual([]);
  });

  it('validates booleans and theme values safely', () => {
    localStorage.setItem('daybrief:flag', '"yes"');
    expect(loadBoolean('daybrief:flag', true)).toBe(true);
    localStorage.setItem('daybrief:flag', 'false');
    expect(loadBoolean('daybrief:flag', true)).toBe(false);

    localStorage.setItem('daybrief:theme', '"sepia"');
    expect(loadTheme('daybrief:theme')).toBeNull();
    localStorage.setItem('daybrief:theme', '"dark"');
    expect(loadTheme('daybrief:theme')).toBe('dark');
  });
});

describe('Markdown escaping and OPML parsing', () => {
  it('escapes brackets in titles and parentheses in URLs', () => {
    expect(escapeMarkdownText('Release [v2.0]\nNotes')).toBe('Release \\[v2.0\\] Notes');
    expect(escapeMarkdownUrl('https://en.wikipedia.org/wiki/Rust_(programming_language)')).toBe(
      'https://en.wikipedia.org/wiki/Rust_%28programming_language%29'
    );
  });

  it('extracts only valid http/https xmlUrl entries from OPML', () => {
    const opml = `
      <opml version="2.0">
        <body>
          <outline text="Valid" xmlUrl="https://example.com/rss.xml?a=1&amp;b=2" />
          <outline text="Bad" xmlUrl="javascript:alert(1)" />
          <outline text="Dup" xmlUrl="https://example.com/rss.xml?a=1&amp;b=2" />
        </body>
      </opml>
    `;
    expect(parseOpmlUrls(opml)).toEqual(['https://example.com/rss.xml?a=1&b=2']);
  });
});
