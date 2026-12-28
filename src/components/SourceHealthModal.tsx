import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { MetaData } from '../types';
import { formatRelativeTime } from '../utils';

interface SourceHealthModalProps {
  open: boolean;
  meta: MetaData | null;
  onClose: () => void;
}

export function SourceHealthModal({ open, meta, onClose }: SourceHealthModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !meta) return null;

  const allSources = meta.fields.flatMap((f) => f.sources);
  const okTotal = allSources.filter((s) => s.ok).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Source health"
    >
      <div
        className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Source health</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {okTotal}/{allSources.length} live · updated {formatRelativeTime(meta.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {meta.fields.map((field) => (
            <div key={field.id}>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {field.label}
                </span>
                <span className="text-stone-400 tabular-nums dark:text-stone-500">
                  {field.count} items
                </span>
              </div>
              <div className="space-y-1">
                {field.sources.map((src) => (
                  <div
                    key={`${field.id}-${src.name}`}
                    className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-1.5 text-xs dark:bg-stone-950/60"
                  >
                    <span className="flex items-center gap-2 text-stone-700 dark:text-stone-300">
                      {src.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-500" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                      )}
                      {src.name}
                    </span>
                    <span className={src.ok ? 'text-stone-400 tabular-nums' : 'text-rose-500'}>
                      {src.ok ? `${src.count ?? 0}` : src.error ?? 'error'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
