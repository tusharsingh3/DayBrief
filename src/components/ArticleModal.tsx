import { useEffect } from 'react';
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
import type { Article } from '../types';
import { formatRelativeTime, getHostname } from '../utils';
import { PriorityBadge } from './PriorityBadge';

interface ArticleModalProps {
  article: Article | null;
  fieldMap: Map<string, string>;
  copied: boolean;
  saved: boolean;
  hasPrev: boolean;
  hasNext: boolean;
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
  onPrev,
  onNext,
  onToggleSave,
  onCopy,
  onClose,
}: ArticleModalProps) {
  useEffect(() => {
    if (!article) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      else if (e.key === 'ArrowRight' && hasNext) onNext();
      else if (e.key.toLowerCase() === 's') onToggleSave();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [article, hasPrev, hasNext, onPrev, onNext, onToggleSave, onClose]);

  if (!article) return null;

  const host = getHostname(article.url);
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
        className="flex max-h-[55dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:max-h-[75vh] sm:rounded-2xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <div className="flex min-w-0 items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <span className="truncate font-semibold text-stone-800 dark:text-stone-200">
              {article.source}
            </span>
            {host && (
              <>
                <span className="text-stone-300 dark:text-stone-700">·</span>
                <span className="truncate text-stone-400 dark:text-stone-500">{host}</span>
              </>
            )}
            <span className="text-stone-300 dark:text-stone-700">·</span>
            <time dateTime={article.publishedAt} className="shrink-0">
              {formatRelativeTime(article.publishedAt)}
            </time>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Previous story"
              title="Previous (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Next story"
              title="Next (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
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
                className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300"
              >
                {fieldMap.get(fid) ?? (fid === 'custom' ? 'Custom' : fid)}
              </span>
            ))}
            {article.score > 0 && (
              <span className="text-[11px] text-stone-400 tabular-nums dark:text-stone-500">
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
              <span className="mr-1.5 text-[10.5px] font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
                Why it matters
              </span>
              {article.whyItMatters}
            </div>
          )}

          {article.tldr && article.tldr.length > 0 && (
            <div className="mt-4">
              <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-stone-400 uppercase dark:text-stone-500">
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
              <p className="text-sm text-stone-500 dark:text-stone-400">
                No feed preview provided by {article.source}.
              </p>
            )}
          </div>

          {article.relatedSources && article.relatedSources.length > 0 && (
            <div className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-stone-950/60">
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                Also covered by {article.relatedSources.length} source{article.relatedSources.length > 1 ? 's' : ''}
              </div>
              <ul className="space-y-1.5 text-xs">
                {article.relatedSources.map((rel) => (
                  <li key={rel.url}>
                    <a
                      href={rel.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-baseline gap-1.5 text-stone-700 hover:underline dark:text-stone-300"
                    >
                      <span className="font-semibold">{rel.source}:</span>
                      <span>{rel.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {article.priorityReasons && article.priorityReasons.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-stone-400 dark:text-stone-500">
              <span>Signals:</span>
              {article.priorityReasons.map((r) => (
                <span
                  key={r}
                  className="rounded bg-stone-100 px-1.5 py-0.5 text-stone-500 dark:bg-stone-800/80 dark:text-stone-400"
                >
                  {r}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 border-t border-stone-200/70 pt-3 text-xs text-stone-400 dark:border-stone-800/70 dark:text-stone-500">
            Published {new Date(article.publishedAt).toLocaleString()}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3 dark:border-stone-800 dark:bg-stone-950/60">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSave}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Copy link
                </>
              )}
            </button>

            {article.commentsUrl && (
              <a
                href={article.commentsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Discussion
              </a>
            )}
          </div>

          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
          >
            Read original
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
