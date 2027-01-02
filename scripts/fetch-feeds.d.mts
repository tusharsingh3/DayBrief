export function buildHnQueries(source: { queries?: string[]; query?: string }): string[];
export function reconcileAiPriority(currentScore: number, aiPriority: string): number;
export function isHttpUrl(rawUrl: string): boolean;
export function sanitizePromptText(value: string, maxChars: number): string;
export function retainCachedItemsForSource<T extends { source?: string; publishedAt?: string }>(
  previousItems: T[] | null | undefined,
  sourceName: string,
  cutoffMs: number,
  nowMs: number
): T[];
export function extractEntities(title?: string): Set<string>;
export function computeIdfMap(docs?: Array<{ title?: string; tokens?: Set<string> }>): Map<string, number>;
export function weightedStorySimilarity(
  a: { title?: string; tokens?: Set<string>; entities?: Set<string> },
  b: { title?: string; tokens?: Set<string>; entities?: Set<string> },
  idfMap: Map<string, number>
): { score: number; shared: number };
interface HealthSourceStat {
  name: string;
  ok: boolean;
  count?: number;
  fetchedCount?: number;
  error?: string;
  consecutiveFailures?: number;
  consecutiveZeroItems?: number;
}
interface HealthFieldEntry {
  id: string;
  label: string;
  sources?: HealthSourceStat[];
}
export function computeSourceHealthWithHistory(
  prevFields?: HealthFieldEntry[],
  nextFields?: HealthFieldEntry[],
  threshold?: number
): {
  fields: Array<HealthFieldEntry & { sources: Array<HealthSourceStat & { consecutiveFailures: number; consecutiveZeroItems: number }> }>;
  deadSources: Array<{
    fieldId: string;
    fieldLabel: string;
    name: string;
    consecutiveFailures: number;
    consecutiveZeroItems: number;
    error?: string;
  }>;
};
