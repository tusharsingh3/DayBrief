export interface RssFeedItem {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  summary?: string;
  whyItMatters?: string;
  priority?: string;
}

export function escapeXml(value?: string): string;
export function generateFieldRssXml(params: {
  fieldId: string;
  label: string;
  items: RssFeedItem[];
  updatedAt: string;
  siteUrl?: string;
}): string;
