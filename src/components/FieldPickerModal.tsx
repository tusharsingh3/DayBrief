import { useEffect, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { FieldMeta } from '../types';

interface FieldPickerModalProps {
  open: boolean;
  onClose: () => void;
  fields: FieldMeta[];
  selected: string[];
  customFeeds: string[];
  onChange: (next: string[]) => void;
  onAddCustomFeed: (url: string) => void;
  onRemoveCustomFeed: (url: string) => void;
}

export function FieldPickerModal({
  open,
  onClose,
  fields,
  selected,
  customFeeds,
  onChange,
  onAddCustomFeed,
  onRemoveCustomFeed,
}: FieldPickerModalProps) {
  const [feedInput, setFeedInput] = useState('');
  const [feedError, setFeedError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const grouped = fields.reduce<Record<string, FieldMeta[]>>((acc, f) => {
    (acc[f.group] ??= []).push(f);
    return acc;
  }, {});

  const toggle = (id: string) => {
    if (selected.includes(id)) {
      if (selected.length === 1 && customFeeds.length === 0) return;
      onChange(selected.filter((s) => s !== id));
    } else {
      onChange([...selected, id]);
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = feedInput.trim();
    if (!raw) return;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Use an https:// or http:// feed URL.');
      }
      if (customFeeds.includes(parsed.toString())) {
        setFeedError('Feed already added.');
        return;
      }
      setFeedError(null);
      onAddCustomFeed(parsed.toString());
      setFeedInput('');
    } catch {
      setFeedError('Enter a valid RSS or Atom feed URL.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Choose fields"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <h2 className="text-base font-semibold tracking-tight">Fields</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChange(fields.map((f) => f.id))}
              className="text-xs font-medium text-stone-500 transition hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto px-5 py-5">
          {Object.entries(grouped).map(([group, groupFields]) => (
            <div key={group}>
              <div className="mb-2.5 text-[11px] font-semibold tracking-wider text-stone-400 uppercase dark:text-stone-500">
                {group}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {groupFields.map((field) => {
                  const active = selected.includes(field.id);
                  return (
                    <button
                      key={field.id}
                      type="button"
                      onClick={() => toggle(field.id)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                        active
                          ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                          : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-300 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-950/60 dark:text-stone-200 dark:hover:border-stone-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                        {field.label}
                      </span>
                      <span
                        className={`text-xs tabular-nums ${
                          active ? 'text-stone-300 dark:text-stone-600' : 'text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        {field.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="border-t border-stone-200 pt-4 dark:border-stone-800">
            <div className="mb-2 text-[11px] font-semibold tracking-wider text-stone-400 uppercase dark:text-stone-500">
              Custom RSS feeds
            </div>
            <form onSubmit={handleAdd} className="flex gap-2">
              <input
                type="url"
                value={feedInput}
                onChange={(e) => setFeedInput(e.target.value)}
                placeholder="https://example.com/feed.xml"
                className="flex-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs outline-none focus:border-stone-400 dark:border-stone-800 dark:bg-stone-950 dark:focus:border-stone-600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
            {feedError && (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{feedError}</p>
            )}
            {customFeeds.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {customFeeds.map((url) => (
                  <li
                    key={url}
                    className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-1.5 text-xs text-stone-600 dark:bg-stone-950/60 dark:text-stone-300"
                  >
                    <span className="truncate">{url}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveCustomFeed(url)}
                      className="shrink-0 text-stone-400 transition hover:text-rose-500"
                      aria-label={`Remove ${url}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-5 py-3 dark:border-stone-800 dark:bg-stone-950/40">
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {selected.length} selected{customFeeds.length > 0 ? ` · ${customFeeds.length} custom RSS` : ''}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
