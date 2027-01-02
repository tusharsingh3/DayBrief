export interface SourceStat {
  name: string;
  ok: boolean;
  count?: number;
  fetchedCount?: number;
  url?: string;
  error?: string;
  consecutiveFailures?: number;
  consecutiveZeroItems?: number;
}

export interface DeadSourceAlert {
  fieldId: string;
  fieldLabel: string;
  name: string;
  consecutiveFailures: number;
  consecutiveZeroItems: number;
  error?: string;
}

export interface FieldMeta {
  id: string;
  label: string;
  group: string;
  count: number;
  feedUrl?: string;
  sources: SourceStat[];
}

export interface MetaData {
  updatedAt: string;
  windowHours: number;
  defaultFields: string[];
  totalItems: number;
  criticalCount?: number;
  highCount?: number;
  aiEnrichedCount?: number;
  deadSources?: DeadSourceAlert[];
  fields: FieldMeta[];
}

export type PriorityLevel = 'critical' | 'high' | 'normal';

export interface RelatedSource {
  source: string;
  title: string;
  url: string;
}

export interface Article {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  publishedMs?: number;
  summary: string;
  excerpt?: string;
  score: number;
  fields: string[];
  commentsUrl?: string;
  priority?: PriorityLevel;
  priorityScore?: number;
  priorityReasons?: string[];
  relatedSources?: RelatedSource[];
  whyItMatters?: string;
  tldr?: string[];
  aiEnriched?: boolean;
}

export interface FieldBrief {
  signature?: string;
  headline: string;
  overview: string;
  keyPoints: string[];
  sources: { name: string; url: string }[];
  generatedAt: string;
}

export interface FieldFeed {
  fieldId: string;
  updatedAt: string;
  brief?: FieldBrief;
  items: Article[];
}

export interface CustomFeedStatus {
  status: 'loading' | 'ok' | 'error';
  count?: number;
  source?: string;
  error?: string;
}

export type SortMode = 'latest' | 'top' | 'priority';
export type WindowHoursOption = 6 | 12 | 24 | 48;
