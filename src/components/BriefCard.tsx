import { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type { FieldBrief } from '../types';
import { formatRelativeTime } from '../utils';

export interface BriefOption {
  id: string;
  label: string;
  brief: FieldBrief;
}

interface BriefCardProps {
  options: BriefOption[];
}

export function BriefCard({ options }: BriefCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(options[0]?.id ?? '');

  if (options.length === 0) return null;

  const active = options.find((o) => o.id === selectedId) ?? options[0];
  const { brief, label: fieldLabel } = active;

  return (
    <section
      aria-label={`Today's Brief for ${fieldLabel}`}
      className="mb-5 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex items-center justify-between gap-2 border-b border-stone-100 px-4 py-2.5 sm:px-5 dark:border-stone-800/80">
        <div className="flex min-w-0 items-center gap-2 text-[11px]">
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
            <Sparkles className="h-3 w-3" />
            Today&apos;s Brief
          </span>
          <span className="text-stone-300 dark:text-stone-700">·</span>
          <span className="truncate font-medium text-stone-600 dark:text-stone-300">
            {fieldLabel}
          </span>
          <span className="hidden shrink-0 text-stone-400 sm:inline dark:text-stone-500">
            · {formatRelativeTime(brief.generatedAt)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="shrink-0 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          aria-label={expanded ? 'Collapse brief' : 'Expand brief'}
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {options.length > 1 && (
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-stone-100 px-4 py-2 sm:px-5 dark:border-stone-800/80">
          {options.map((opt) => {
            const isActive = opt.id === active.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSelectedId(opt.id);
                  setExpanded(true);
                }}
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

      <div className="px-4 py-3.5 sm:px-5 sm:py-4">
        <h2 className="font-display text-2xl leading-tight tracking-tight text-stone-900 sm:text-[26px] dark:text-stone-100">
          {brief.headline}
        </h2>

        {expanded && (
          <>
            <p className="mt-2 text-[14px] leading-relaxed text-stone-700 dark:text-stone-300">
              {brief.overview}
            </p>

            {brief.keyPoints.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-4 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-400">
                {brief.keyPoints.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            )}

            {brief.sources.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-stone-100 pt-2.5 text-[11px] text-stone-400 dark:border-stone-800/80 dark:text-stone-500">
                <span>Sources:</span>
                {brief.sources.map((src) => (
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
    </section>
  );
}
