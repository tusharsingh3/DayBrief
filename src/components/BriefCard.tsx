import { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type { FieldBrief } from '../types';
import { formatRelativeTime, loadBoolean, saveJsonStorage, toSafeExternalUrl } from '../utils';

export interface BriefOption {
  id: string;
  label: string;
  brief: FieldBrief;
}

interface BriefCardProps {
  options: BriefOption[];
  isStale?: boolean;
  nowMs?: number;
}

const STORAGE_BRIEF_EXPANDED = 'daybrief:briefExpanded';

export function BriefCard({ options, isStale = false, nowMs = 0 }: BriefCardProps) {
  const [expanded, setExpanded] = useState<boolean>(() =>
    loadBoolean(STORAGE_BRIEF_EXPANDED, true)
  );
  const [selectedId, setSelectedId] = useState<string>('all');
  const contentRef = useRef<HTMLDivElement | null>(null);

  if (options.length === 0) return null;

  const effectiveSelectedId =
    options.length <= 1
      ? options[0].id
      : selectedId === 'all' || options.some((o) => o.id === selectedId)
        ? selectedId
        : 'all';

  const isAllView = options.length > 1 && effectiveSelectedId === 'all';
  const active = options.find((o) => o.id === effectiveSelectedId) ?? options[0];

  const selectTab = (id: string) => {
    setSelectedId(id);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  };

  const toggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      saveJsonStorage(STORAGE_BRIEF_EXPANDED, next);
      return next;
    });
  };

  return (
    <section
      aria-label={isStale ? 'Latest Brief' : "Today's Brief"}
      className="mb-5 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex items-center justify-between gap-2 border-b border-stone-100 px-4 py-2.5 sm:px-5 dark:border-stone-800/80">
        <div className="flex min-w-0 items-center gap-2 text-[11px]">
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold tracking-wider text-amber-800 uppercase dark:text-amber-400">
            <Sparkles className="h-3 w-3" />
            {isStale ? 'Latest Brief' : "Today's Brief"}
          </span>
          <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
          <span className="truncate font-medium text-stone-700 dark:text-stone-300">
            {isAllView ? `All (${options.length} fields)` : active.label}
          </span>
          {!isAllView && (
            <span className="hidden shrink-0 text-stone-500 sm:inline dark:text-stone-400">
              · {formatRelativeTime(active.brief.generatedAt, nowMs || undefined)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={toggleExpanded}
          aria-expanded={expanded}
          className="shrink-0 rounded-md p-1 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          aria-label={expanded ? 'Collapse brief' : 'Expand brief'}
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {options.length > 1 && (
        <div
          role="tablist"
          aria-label="Brief fields"
          className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-stone-100 px-4 py-2 sm:px-5 dark:border-stone-800/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isAllView}
            onClick={() => selectTab('all')}
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
              isAllView
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200'
            }`}
          >
            All
          </button>
          {options.map((opt) => {
            const isActive = !isAllView && opt.id === active.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(opt.id)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
                  isActive
                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {expanded && (
        <div
          ref={contentRef}
          className="max-h-72 overflow-y-auto overscroll-contain px-4 py-3.5 sm:max-h-80 sm:px-5 sm:py-4"
        >
          {isAllView ? (
            <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
              {options.map((opt) => (
                <div key={opt.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                    {opt.label}
                  </div>
                  <h3 className="font-display mt-0.5 text-xl leading-tight tracking-tight text-stone-900 dark:text-stone-100">
                    {opt.brief.headline}
                  </h3>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-300">
                    {opt.brief.overview}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <>
              <h2 className="font-display text-2xl leading-tight tracking-tight text-stone-900 sm:text-[26px] dark:text-stone-100">
                {active.brief.headline}
              </h2>

              <p className="mt-2 text-[14px] leading-relaxed text-stone-700 dark:text-stone-300">
                {active.brief.overview}
              </p>

              {active.brief.keyPoints.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-4 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-300">
                  {active.brief.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              )}

              {active.brief.sources.length > 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 dark:border-stone-800/80 dark:text-stone-400">
                  <span>Sources:</span>
                  {active.brief.sources.map((src) => {
                    const safeUrl = toSafeExternalUrl(src.url);
                    if (!safeUrl) {
                      return <span key={src.name}>{src.name}</span>;
                    }
                    return (
                      <a
                        key={`${src.name}-${src.url}`}
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-stone-400 underline-offset-2 transition hover:text-stone-900 dark:decoration-stone-600 dark:hover:text-stone-200"
                      >
                        {src.name}
                      </a>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
