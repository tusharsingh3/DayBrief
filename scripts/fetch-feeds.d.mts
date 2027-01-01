export function buildHnQueries(source: { queries?: string[]; query?: string }): string[];
export function reconcileAiPriority(currentScore: number, aiPriority: string): number;
export function retainCachedItemsForSource<T extends { source?: string; publishedAt?: string }>(
  previousItems: T[] | null | undefined,
  sourceName: string,
  cutoffMs: number,
  nowMs: number
): T[];
