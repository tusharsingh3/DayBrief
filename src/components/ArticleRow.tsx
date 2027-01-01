import { memo } from 'react';
import { Bookmark, Check, EyeOff, Layers, Link2, MessageSquare } from 'lucide-react';
import type { Article } from '../types';
import { formatRelativeTime, toSafeExternalUrl } from '../utils';
import { PriorityBadge } from './PriorityBadge';

interface ArticleRowProps {
  item: Article;
  idx: number;
  isRead: boolean;
  isSaved: boolean;
  isFocused: boolean;
  isCopied: boolean;
  nowMs: number;
  fieldMap: Map<string, string>;
  onRef: (idx: number, el: HTMLLIElement | null) => void;
  onOpen: (item: Article, idx: number) => void;
  onMuteSource: (source: string) => void;
  onToggleSave: (item: Article) => void;
  onCopyLink: (id: string, url: string) => void;
}

export const ArticleRow = memo(function ArticleRow({
  item,
  idx,
  isRead,
  isSaved,
  isFocused,
  isCopied,
  nowMs,
  fieldMap,
  onRef,
  onOpen,
  onMuteSource,
  onToggleSave,
  onCopyLink,
}: ArticleRowProps) {
  const relTime = formatRelativeTime(item.publishedAt, nowMs);
  const safeCommentsUrl = toSafeExternalUrl(item.commentsUrl);

  return (
    <li
      ref={(el) => onRef(idx, el)}
      className={`group -mx-2 rounded-lg px-2 py-4 transition ${
        isFocused ? 'bg-stone-200/45 dark:bg-stone-800/40' : ''
      } ${isRead ? 'opacity-60' : ''}`}
    >
      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-600 dark:text-stone-400">
        <span className="font-medium text-stone-800 dark:text-stone-200">
          {item.source}
        </span>
        {relTime && (
          <>
            <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
            <time dateTime={item.publishedAt} title={new Date(item.publishedAt).toLocaleString()}>
              {relTime}
            </time>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => onOpen(item, idx)}
        className="rounded text-left text-[16px] leading-snug font-semibold tracking-[-0.01em] text-stone-900 decoration-stone-400 underline-offset-4 transition hover:underline focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-100 dark:decoration-stone-500"
      >
        {item.title}
      </button>

      {(item.whyItMatters || item.summary) && (
        <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-300">
          {item.whyItMatters || item.summary}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px]">
        <PriorityBadge priority={item.priority} />

        {item.fields.map((fid) => (
          <span
            key={fid}
            className="rounded-md bg-stone-200/70 px-1.5 py-0.5 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300"
          >
            {fieldMap.get(fid) ?? fid}
          </span>
        ))}

        {item.relatedSources && item.relatedSources.length > 0 && (
          <button
            type="button"
            onClick={() => onOpen(item, idx)}
            className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700 transition hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:bg-indigo-950/60 dark:text-indigo-300"
          >
            <Layers className="h-3 w-3" />
            +{item.relatedSources.length} source{item.relatedSources.length > 1 ? 's' : ''}
          </button>
        )}

        {item.score > 0 && (
          <span className="text-stone-500 tabular-nums dark:text-stone-400">
            {item.score} pts
          </span>
        )}

        {safeCommentsUrl && (
          <a
            href={safeCommentsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded text-stone-600 transition hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:text-stone-200"
          >
            <MessageSquare className="h-3 w-3" />
            Thread
          </a>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMuteSource(item.source)}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-stone-500 opacity-100 transition hover:bg-stone-200/70 hover:text-stone-900 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none sm:min-h-0 sm:min-w-0 sm:p-1 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            aria-label={`Mute ${item.source}`}
            title={`Mute source: ${item.source}`}
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(item)}
            className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg transition focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none sm:min-h-0 sm:min-w-0 sm:p-1 ${
              isSaved
                ? 'text-amber-700 opacity-100 dark:text-amber-400'
                : 'text-stone-500 opacity-100 hover:bg-stone-200/70 hover:text-stone-900 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100'
            }`}
            aria-label={isSaved ? 'Remove bookmark' : 'Save story'}
            aria-pressed={isSaved}
            title="Save (s)"
          >
            <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onCopyLink(item.id, item.url)}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-stone-500 opacity-100 transition hover:bg-stone-200/70 hover:text-stone-900 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none sm:min-h-0 sm:min-w-0 sm:p-1 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            aria-label={isCopied ? 'Link copied' : 'Copy link'}
            title="Copy link"
          >
            {isCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    </li>
  );
});
