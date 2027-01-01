import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  MessageSquare,
  X,
} from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { Article } from '../types';
import { formatRelativeTime, getHostname, toSafeExternalUrl } from '../utils';
import { PriorityBadge } from './PriorityBadge';

interface ArticleModalProps {
  article: Article | null;
  fieldMap: Map<string, string>;
  copied: boolean;
  saved: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  nowMs?: number;
  onPrev: () => void;
  onNext: () => void;
  onToggleSave: () => void;
  onCopy: () => void;
  onClose: () => void;
}

export function ArticleModal({
  article,
  fieldMap,
  copied,
  saved,
  hasPrev,
  hasNext,
  nowMs = 0,
  onPrev,
  onNext,
  onToggleSave,
  onCopy,
  onClose,
}: ArticleModalProps) {
  const dialogRef = useModalDialog(Boolean(article), onClose, {
    onExtraKey: (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      else if (e.key === 'ArrowRight' && hasNext) onNext();
      else if (e.key.toLowerCase() === 's') onToggleSave();
    },
  });

  if (!article) return null;

  const host = getHostname(article.url);
  const safeArticleUrl = toSafeExternalUrl(article.url);
  const safeCommentsUrl = toSafeExternalUrl(article.commentsUrl);
  const content = article.excerpt || article.summary;
  const paragraphs = content
    ? content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="article-modal-title"
    >
      <div
        ref={dialogRef}
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:max-h-[82vh] sm:rounded-2xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-stone-300 dark:bg-stone-700" />
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 px-5 py-3 dark:border-stone-800">
          <div className="flex min-w-0 items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
            <span className="font-medium text-stone-800 dark:text-stone-200">DayBrief</span>
            <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
            <time dateTime={article.publishedAt} className="shrink-0">
              {formatRelativeTime(article.publishedAt, nowMs || undefined)}
            </time>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              className="rounded-lg p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Previous story"
              title="Previous (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              className="rounded-lg p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Next story"
              title="Next (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Close reader"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <PriorityBadge priority={article.priority} />
            {article.fields.map((fid) => (
              <span
                key={fid}
                className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300"
              >
                {fieldMap.get(fid) ?? (fid === 'custom' ? 'Custom' : fid)}
              </span>
            ))}
            {article.score > 0 && (
              <span className="text-[11px] text-stone-500 tabular-nums dark:text-stone-400">
                {article.score} pts
              </span>
            )}
          </div>

          <h2
            id="article-modal-title"
            className="text-xl leading-snug font-bold tracking-tight text-stone-900 sm:text-2xl dark:text-stone-100"
          >
            {article.title}
          </h2>

          {article.whyItMatters && (
            <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-[13.5px] leading-snug text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <span className="mr-1.5 text-[10.5px] font-semibold tracking-wider text-amber-800 uppercase dark:text-amber-400">
                Why it matters
              </span>
              {article.whyItMatters}
            </div>
          )}

          {Array.isArray(article.tldr) && article.tldr.length > 0 && (
            <div className="mt-4">
              <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                TL;DR
              </div>
              <ul className="list-disc space-y-1 pl-4 text-[14px] leading-relaxed text-stone-700 dark:text-stone-300">
                {article.tldr.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 space-y-3.5 text-[15px] leading-relaxed text-stone-700 dark:text-stone-300">
            {paragraphs.length > 0 ? (
              paragraphs.map((p, idx) => <p key={idx}>{p}</p>)
            ) : (
              <p className="text-sm text-stone-600 dark:text-stone-400">
                No feed preview provided by {article.source}.
              </p>
            )}
          </div>

          {Array.isArray(article.relatedSources) && article.relatedSources.length > 0 && (
            <div className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-stone-950/60">
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-stone-600 uppercase dark:text-stone-400">
                Also covered by {article.relatedSources.length} source{article.relatedSources.length > 1 ? 's' : ''}
              </div>
              <ul className="space-y-1.5 text-xs">
                {article.relatedSources.map((rel) => {
                  const safeRelUrl = toSafeExternalUrl(rel.url);
                  if (!safeRelUrl) {
                    return (
                      <li key={`${rel.source}-${rel.title}`} className="text-stone-700 dark:text-stone-300">
                        <span className="font-semibold">{rel.source}:</span> {rel.title}
                      </li>
                    );
                  }
                  return (
                    <li key={rel.url}>
                      <a
                        href={safeRelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-baseline gap-1.5 text-stone-700 hover:underline dark:text-stone-300"
                      >
                        <span className="font-semibold">{rel.source}:</span>
                        <span>{rel.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {article.priorityReasons && article.priorityReasons.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-stone-500 dark:text-stone-400">
              <span>Signals:</span>
              {article.priorityReasons.map((r) => (
                <span
                  key={r}
                  className="rounded bg-stone-100 px-1.5 py-0.5 text-stone-600 dark:bg-stone-800/80 dark:text-stone-300"
                >
                  {r}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3 text-xs text-stone-500 dark:border-stone-800/70 dark:text-stone-400">
            <span>
              Credit: <span className="font-medium text-stone-700 dark:text-stone-200">{article.source}</span>
              {host ? ` (${host})` : ''}
            </span>
            <span>{new Date(article.publishedAt).toLocaleString()}</span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-stone-800 dark:bg-stone-950/60">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSave}
              aria-pressed={saved}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                saved
                  ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
              {saved ? 'Saved' : 'Save'}
            </button>

            <button
              type="button"
              onClick={onCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Copy link
                </>
              )}
            </button>

            {safeCommentsUrl && (
              <a
                href={safeCommentsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Discussion
              </a>
            )}
          </div>

          {safeArticleUrl && (
            <a
              href={safeArticleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
            >
              Read original
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
