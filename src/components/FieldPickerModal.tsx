import { useRef, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Download, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { CustomFeedStatus, FieldMeta } from '../types';
import { parseOpmlUrls, toSafeExternalUrl } from '../utils';

interface FieldPickerModalProps {
  open: boolean;
  onClose: () => void;
  fields: FieldMeta[];
  selected: string[];
  customFeeds: string[];
  customFeedStatuses: Record<string, CustomFeedStatus>;
  onChange: (next: string[]) => void;
  onAddCustomFeed: (url: string) => void;
  onRemoveCustomFeed: (url: string) => void;
  onImportCustomFeeds: (urls: string[]) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<{ ok: boolean; message: string }>;
}

export function FieldPickerModal({
  open,
  onClose,
  fields,
  selected,
  customFeeds,
  customFeedStatuses,
  onChange,
  onAddCustomFeed,
  onRemoveCustomFeed,
  onImportCustomFeeds,
  onExportBackup,
  onImportBackup,
}: FieldPickerModalProps) {
  const [feedInput, setFeedInput] = useState('');
  const [feedError, setFeedError] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const opmlInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useModalDialog(open, onClose);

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
    const safe = toSafeExternalUrl(raw);
    if (!safe) {
      setFeedError('Enter a valid https:// or http:// RSS/Atom feed URL.');
      return;
    }
    if (customFeeds.includes(safe)) {
      setFeedError('Feed already added.');
      return;
    }
    setFeedError(null);
    onAddCustomFeed(safe);
    setFeedInput('');
  };

  const handleOpmlImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFeedError('OPML file is too large (max 2 MB).');
      return;
    }
    try {
      const text = await file.text();
      const urls = parseOpmlUrls(text).slice(0, 30);
      if (urls.length === 0) {
        setFeedError('No RSS/Atom xmlUrl entries found in that OPML file.');
        return;
      }
      setFeedError(null);
      onImportCustomFeeds(urls);
      setBackupMsg({ ok: true, text: `Imported ${urls.length} feed URL${urls.length === 1 ? '' : 's'} from OPML.` });
    } catch {
      setFeedError('Could not read OPML file.');
    }
  };

  const handleBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setBackupMsg({ ok: false, text: 'Backup file is too large (max 2 MB).' });
      return;
    }
    const result = await onImportBackup(file);
    setBackupMsg({ ok: result.ok, text: result.message });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="field-picker-title"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <h2 id="field-picker-title" className="text-base font-semibold tracking-tight">
            Fields
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChange(fields.map((f) => f.id))}
              className="rounded text-xs font-medium text-stone-600 transition hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:text-stone-100"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Close fields dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto px-5 py-5">
          {Object.entries(grouped).map(([group, groupFields]) => (
            <div key={group}>
              <div className="mb-2.5 text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                {group}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {groupFields.map((field) => {
                  const active = selected.includes(field.id);
                  return (
                    <button
                      key={field.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggle(field.id)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${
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
                          active ? 'text-stone-300 dark:text-stone-600' : 'text-stone-500 dark:text-stone-400'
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
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                Custom RSS feeds
              </div>
              <button
                type="button"
                onClick={() => opmlInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              >
                <Upload className="h-3 w-3" />
                Import OPML
              </button>
              <input
                ref={opmlInputRef}
                type="file"
                accept=".opml,.xml,text/xml,application/xml"
                onChange={handleOpmlImport}
                className="hidden"
              />
            </div>

            <form onSubmit={handleAdd} className="flex gap-2">
              <input
                type="url"
                value={feedInput}
                onChange={(e) => setFeedInput(e.target.value)}
                placeholder="https://example.com/feed.xml"
                aria-label="Custom RSS or Atom feed URL"
                className="flex-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs focus-visible:border-stone-400 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-950 dark:focus-visible:border-stone-600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
            {feedError && (
              <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {feedError}
              </p>
            )}
            {customFeeds.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {customFeeds.map((url) => {
                  const st = customFeedStatuses[url];
                  return (
                    <li
                      key={url}
                      className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-1.5 text-xs text-stone-700 dark:bg-stone-950/60 dark:text-stone-300"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {st?.status === 'loading' ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-stone-500" aria-label="Loading feed" />
                        ) : st?.status === 'error' ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-label="Feed error" />
                        ) : st?.status === 'ok' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Feed loaded" />
                        ) : null}
                        <div className="min-w-0">
                          <div className="truncate">{st?.source ? `${st.source} — ${url}` : url}</div>
                          {st?.status === 'error' && (
                            <div className="text-[11px] text-rose-600 dark:text-rose-400">
                              {st.error || 'Unable to load feed'}
                            </div>
                          )}
                          {st?.status === 'ok' && (
                            <div className="text-[11px] text-stone-500 dark:text-stone-400">
                              {st.count ?? 0} stories loaded
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveCustomFeed(url)}
                        className="shrink-0 rounded p-1 text-stone-500 transition hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:text-rose-400"
                        aria-label={`Remove ${url}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-stone-200 pt-4 dark:border-stone-800">
            <div className="mb-2 text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
              Backup &amp; restore
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON backup
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Restore JSON backup
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupImport}
                className="hidden"
              />
            </div>
            {backupMsg && (
              <p
                role="status"
                className={`mt-1.5 text-xs ${
                  backupMsg.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {backupMsg.text}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-5 py-3 dark:border-stone-800 dark:bg-stone-950/40">
          <span className="text-xs text-stone-600 dark:text-stone-400">
            {selected.length} selected{customFeeds.length > 0 ? ` · ${customFeeds.length} custom RSS` : ''}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
