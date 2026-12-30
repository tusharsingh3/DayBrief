import { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type { FieldBrief } from '../types';
import { formatRelativeTime, loadJsonStorage, saveJsonStorage } from '../utils';

export interface BriefOption {
  id: string;
  label: string;
  brief: FieldBrief;
}

interface BriefCardProps {
  options: BriefOption[];
  isStale?: boolean;
}

const STORAGE_BRIEF_EXPANDED = 'daybrief:briefExpanded';

export function BriefCard({ options, isStale = false }: BriefCardProps) {
  const [expanded, setExpanded] = useState<boolean>(() =>
    loadJsonStorage<boolean>(STORAGE_BRIEF_EXPANDED, true)
  );
  const [selectedId, setSelectedId] = useState<string>('all');
  const contentRef = useRef<HTMLDivElement | null>(null);

  if (options.length === 0) return null;

  const isAllView = options.length > 1 && selectedId === 'all';
  const active = options.find((o) => o.id === selectedId) ?? options[0];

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
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
            <Sparkles className="h-3 w-3" />
            {isStale ? 'Latest Brief' : "Today's Brief"}
          </span>
          <span className="text-stone-300 dark:text-stone-700">·</span>
          <span className="truncate font-medium text-stone-600 dark:text-stone-300">
            {isAllView ? `All (${options.length} fields)` : active.label}
          </span>
          {!isAllView && (
            <span className="hidden shrink-0 text-stone-400 sm:inline dark:text-stone-500">
              · {formatRelativeTime(active.brief.generatedAt)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={toggleExpanded}
          className="shrink-0 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          aria-label={expanded ? 'Collapse brief' : 'Expand brief'}
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {options.length > 1 && (
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-stone-100 px-4 py-2 sm:px-5 dark:border-stone-800/80">
          <button
            type="button"
            onClick={() => selectTab('all')}
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition ${
              isAllView
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                : 'text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200'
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
                onClick={() => selectTab(opt.id)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition ${
                  isActive
                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                    : 'text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200'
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
                  <div className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase dark:text-stone-500">
                    {opt.label}
                  </div>
                  <h3 className="font-display mt-0.5 text-xl leading-tight tracking-tight text-stone-900 dark:text-stone-100">
                    {opt.brief.headline}
                  </h3>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-400">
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
                <ul className="mt-3 list-disc space-y-1 pl-4 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-400">
                  {active.brief.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              )}

              {active.brief.sources.length > 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-stone-100 pt-2.5 text-[11px] text-stone-400 dark:border-stone-800/80 dark:text-stone-500">
                  <span>Sources:</span>
                  {active.brief.sources.map((src) => (
                    <a
                      key={`${src.name}-${src.url}`}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-stone-300 underline-offset-2 transition hover:text-stone-700 dark:decoration-stone-700 dark:hover:text-stone-300"
                    >
                      {src.name}
                    </a>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
