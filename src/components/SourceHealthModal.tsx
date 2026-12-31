import { AlertCircle, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { MetaData } from '../types';
import { formatRelativeTime } from '../utils';

interface SourceHealthModalProps {
  open: boolean;
  meta: MetaData | null;
  onClose: () => void;
}

export function SourceHealthModal({ open, meta, onClose }: SourceHealthModalProps) {
  const dialogRef = useModalDialog(open && Boolean(meta), onClose);

  if (!open || !meta) return null;

  const allSources = meta.fields.flatMap((f) => f.sources);
  const okTotal = allSources.filter((s) => s.ok && (s.count ?? 0) > 0).length;
  const emptyTotal = allSources.filter((s) => s.ok && (s.count ?? 0) === 0).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-health-title"
    >
      <div
        ref={dialogRef}
        className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div>
            <h2 id="source-health-title" className="text-base font-semibold tracking-tight">
              Source health
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              {okTotal}/{allSources.length} active
              {emptyTotal > 0 ? ` · ${emptyTotal} empty` : ''} · updated{' '}
              {formatRelativeTime(meta.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            aria-label="Close source health"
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
                <span className="text-stone-500 tabular-nums dark:text-stone-400">
                  {field.count} items
                </span>
              </div>
              <div className="space-y-1">
                {field.sources.map((src) => {
                  const isEmpty = src.ok && (src.count ?? 0) === 0;
                  return (
                    <div
                      key={`${field.id}-${src.name}`}
                      className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-1.5 text-xs dark:bg-stone-950/60"
                    >
                      <span className="flex items-center gap-2 text-stone-700 dark:text-stone-300">
                        {!src.ok ? (
                          <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                        ) : isEmpty ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-500" />
                        )}
                        {src.name}
                      </span>
                      <span
                        className={
                          !src.ok
                            ? 'text-rose-600 dark:text-rose-400'
                            : isEmpty
                              ? 'text-amber-700 tabular-nums dark:text-amber-400'
                              : 'text-stone-500 tabular-nums dark:text-stone-400'
                        }
                      >
                        {!src.ok
                          ? src.error ?? 'error'
                          : isEmpty
                            ? '0 (empty)'
                            : `${src.count ?? 0}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
