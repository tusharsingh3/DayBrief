import { useEffect, useState } from 'react';
import { VolumeX, X } from 'lucide-react';

interface MuteModalProps {
  open: boolean;
  mutedSources: string[];
  mutedKeywords: string[];
  onUnmuteSource: (source: string) => void;
  onAddKeyword: (keyword: string) => void;
  onRemoveKeyword: (keyword: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export function MuteModal({
  open,
  mutedSources,
  mutedKeywords,
  onUnmuteSource,
  onAddKeyword,
  onRemoveKeyword,
  onClearAll,
  onClose,
}: MuteModalProps) {
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submitKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyword.trim();
    if (!cleaned) return;
    onAddKeyword(cleaned);
    setKeyword('');
  };

  const total = mutedSources.length + mutedKeywords.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mute-modal-title"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <VolumeX className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <h2 id="mute-modal-title" className="text-sm font-semibold">
              Muted sources &amp; keywords
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            aria-label="Close mute filters"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <form onSubmit={submitKeyword} className="flex gap-2">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Mute keyword or topic (e.g. crypto, sponsored)…"
              className="flex-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs outline-none focus:border-stone-400 dark:border-stone-800 dark:bg-stone-950 dark:focus:border-stone-600"
            />
            <button
              type="submit"
              className="rounded-lg bg-stone-900 px-3 py-1.5 font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
            >
              Mute
            </button>
          </form>

          <div>
            <div className="mb-1.5 font-semibold tracking-wider text-stone-400 uppercase dark:text-stone-500">
              Muted keywords ({mutedKeywords.length})
            </div>
            {mutedKeywords.length === 0 ? (
              <p className="text-stone-400 dark:text-stone-500">No muted keywords.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {mutedKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-stone-700 dark:border-stone-800 dark:bg-stone-800 dark:text-stone-200"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() => onRemoveKeyword(kw)}
                      aria-label={`Remove muted keyword ${kw}`}
                      className="text-stone-400 hover:text-stone-900 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 font-semibold tracking-wider text-stone-400 uppercase dark:text-stone-500">
              Muted sources ({mutedSources.length})
            </div>
            {mutedSources.length === 0 ? (
              <p className="text-stone-400 dark:text-stone-500">
                No muted sources. Hover any story to mute its source.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {mutedSources.map((src) => (
                  <span
                    key={src}
                    className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-stone-700 dark:border-stone-800 dark:bg-stone-800 dark:text-stone-200"
                  >
                    {src}
                    <button
                      type="button"
                      onClick={() => onUnmuteSource(src)}
                      aria-label={`Unmute source ${src}`}
                      className="text-stone-400 hover:text-stone-900 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {total > 0 && (
          <div className="flex justify-end border-t border-stone-200 bg-stone-50 px-5 py-3 dark:border-stone-800 dark:bg-stone-950/60">
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
            >
              Clear all mute rules
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
