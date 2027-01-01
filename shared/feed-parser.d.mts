export interface ParsedFeedItem {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  summary: string;
  excerpt: string;
  score: number;
  fields?: string[];
}

export interface ParseXmlFeedOptions {
  maxItems?: number;
  cutoffMs?: number;
  nowMs?: number;
  maxFutureSkewMs?: number;
  defaultFields?: string[];
}

export function decodeEntities(input?: string): string;
export function stripHtml(input?: string): string;
export function truncate(text?: string, max?: number): string;
export function extractParagraphs(input?: string, maxChars?: number): string;
export function canonicalizeUrl(raw?: string): string;
export function makeArticleId(url: string): string;
export function extractTag(block: string, tagName: string): string;
export function extractFeedHeader(xml?: string): string;
export function isAtomFeed(xml?: string): boolean;
export function extractAtomLink(block: string): string;
export function looksLikeXmlFeed(text?: string): boolean;
export function parseXmlFeed(
  xml: string,
  sourceName: string,
  options?: ParseXmlFeedOptions
): ParsedFeedItem[];
