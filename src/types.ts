export interface SourceStat {
  name: string;
  ok: boolean;
  count?: number;
  error?: string;
}

export interface FieldMeta {
  id: string;
  label: string;
  group: string;
  count: number;
  sources: SourceStat[];
}

export interface MetaData {
  updatedAt: string;
  windowHours: number;
  defaultFields: string[];
  totalItems: number;
  fields: FieldMeta[];
}

export interface Article {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  summary: string;
  score: number;
  fields: string[];
  commentsUrl?: string;
}

export interface FieldFeed {
  fieldId: string;
  updatedAt: string;
  items: Article[];
}

export type SortMode = 'latest' | 'top';
