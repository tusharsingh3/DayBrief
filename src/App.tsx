import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Link2,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { ArticleModal } from './components/ArticleModal';
import { FieldPickerModal } from './components/FieldPickerModal';
import type { Article, FieldFeed, MetaData, SortMode } from './types';
import {
  formatRelativeTime,
  getHostname,
  loadJsonStorage,
  saveJsonStorage,
} from './utils';

const STORAGE_FIELDS = 'daybrief:fields';
const STORAGE_READ = 'daybrief:read';
const STORAGE_THEME = 'daybrief:theme';

function getInitialFields(meta: MetaData): string[] {
  const valid = new Set(meta.fields.map((f) => f.id));
  const urlParam = new URLSearchParams(window.location.search).get('fields');
  if (urlParam) {
    const fromUrl = urlParam.split(',').map((s) => s.trim()).filter((id) => valid.has(id));
    if (fromUrl.length > 0) return fromUrl;
  }
  const stored = loadJsonStorage<string[]>(STORAGE_FIELDS, []).filter((id) => valid.has(id));
  if (stored.length > 0) return stored;
  return meta.defaultFields.filter((id) => valid.has(id));
}

export function App() {
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [feeds, setFeeds] = useState<Record<string, Article[]>>({});
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [activeFilterField, setActiveFilterField] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('latest');
  const [highOnly, setHighOnly] = useState(false);
  const [openArticle, setOpenArticle] = useState<Article | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readIds, setReadIds] = useState<string[]>(() => loadJsonStorage<string[]>(STORAGE_READ, []));
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    const stored = loadJsonStorage<string | null>(STORAGE_THEME, null);
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    saveJsonStorage(STORAGE_THEME, dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    fetch('/data/meta.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load feed index (${res.status})`);
        return res.json() as Promise<MetaData>;
      })
      .then((data) => {
        setMeta(data);
        setSelectedFields(getInitialFields(data));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load feeds');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!meta || selectedFields.length === 0) return;

    saveJsonStorage(STORAGE_FIELDS, selectedFields);
    const params = new URLSearchParams(window.location.search);
    params.set('fields', selectedFields.join(','));
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', nextUrl);

    if (activeFilterField !== 'all' && !selectedFields.includes(activeFilterField)) {
      setActiveFilterField('all');
    }

    const missing = selectedFields.filter((id) => !(id in feeds));
    if (missing.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    Promise.all(
      missing.map(async (id) => {
        const res = await fetch(`/data/feeds/${id}.json`);
        if (!res.ok) return { id, items: [] as Article[] };
        const json = (await res.json()) as FieldFeed;
        return { id, items: json.items };
      })
    )
      .then((results) => {
        setFeeds((prev) => {
          const next = { ...prev };
          for (const r of results) next[r.id] = r.items;
          return next;
        });
      })
      .catch(() => {
        setError('Some feeds could not be loaded.');
      })
      .finally(() => setLoading(false));
  }, [meta, selectedFields, activeFilterField, feeds]);

  const fieldMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of meta?.fields ?? []) map.set(f.id, f.label);
    return map;
  }, [meta]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);

  const articles = useMemo(() => {
    const cutoff = Date.now() - (meta?.windowHours ?? 24) * 3600 * 1000;
    const deduped = new Map<string, Article>();
    const targets =
      activeFilterField === 'all' ? selectedFields : [activeFilterField];

    for (const fieldId of targets) {
      for (const item of feeds[fieldId] ?? []) {
        if (Date.parse(item.publishedAt) < cutoff) continue;
        const existing = deduped.get(item.url);
        if (!existing) {
          deduped.set(item.url, { ...item, fields: [fieldId] });
        } else {
          const mergedFields = existing.fields.includes(fieldId)
            ? existing.fields
            : [...existing.fields, fieldId];
          deduped.set(item.url, {
            ...existing,
            fields: mergedFields,
            score: Math.max(existing.score, item.score),
            commentsUrl: existing.commentsUrl || item.commentsUrl,
          });
        }
      }
    }

    let list = [...deduped.values()];
    if (highOnly) {
      list = list.filter((a) => a.priority === 'critical' || a.priority === 'high');
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.source.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q)
      );
    }

    if (sort === 'priority') {
      const rank = (p?: string) => (p === 'critical' ? 2 : p === 'high' ? 1 : 0);
      list.sort(
        (a, b) =>
          rank(b.priority) - rank(a.priority) ||
          (b.priorityScore ?? 0) - (a.priorityScore ?? 0) ||
          Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
      );
    } else if (sort === 'top') {
      list.sort((a, b) => b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    } else {
      list.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    }

    return list;
  }, [feeds, selectedFields, activeFilterField, search, sort, highOnly, meta?.windowHours]);

  const markRead = (id: string) => {
    if (readSet.has(id)) return;
    const next = [...readIds.slice(-499), id];
    setReadIds(next);
    saveJsonStorage(STORAGE_READ, next);
  };

  const copyLink = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const copyShareView = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const removeSelectedField = (id: string) => {
    if (selectedFields.length <= 1) return;
    setSelectedFields((prev) => prev.filter((f) => f !== id));
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-md dark:border-stone-800/80 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-baseline gap-2.5">
            <a href="/" className="font-display text-3xl leading-none tracking-tight">
              DayBrief
            </a>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              {meta?.windowHours ?? 24}H
            </span>
            {meta?.updatedAt && (
              <span className="hidden text-xs text-stone-400 sm:inline dark:text-stone-500">
                Updated {formatRelativeTime(meta.updatedAt)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden sm:block">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter…"
                className="w-40 rounded-lg border border-stone-200 bg-white py-1.5 pr-2.5 pl-8 text-xs transition outline-none focus:w-52 focus:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:focus:border-stone-600"
              />
            </div>

            <button
              type="button"
              onClick={copyShareView}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              title="Copy shareable link for your selected fields"
            >
              {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copiedShare ? 'Copied' : 'Share'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 border-t border-stone-200/60 px-4 py-2 sm:px-6 dark:border-stone-800/60">
          <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveFilterField('all')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                activeFilterField === 'all'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                  : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800'
              }`}
            >
              All
            </button>

            {selectedFields.map((id) => {
              const active = activeFilterField === id;
              return (
                <div
                  key={id}
                  className={`group flex shrink-0 items-center rounded-full text-xs font-medium transition ${
                    active
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                      : 'bg-stone-200/60 text-stone-700 hover:bg-stone-200 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveFilterField(active ? 'all' : id)}
                    className="py-1 pr-2 pl-3"
                  >
                    {fieldMap.get(id) ?? id}
                  </button>
                  {selectedFields.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSelectedField(id)}
                      className={`pr-2 opacity-50 transition hover:opacity-100 ${
                        active ? 'text-white dark:text-stone-900' : ''
                      }`}
                      aria-label={`Remove ${fieldMap.get(id) ?? id}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-500 hover:text-stone-900 dark:border-stone-700 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-100"
            >
              <Plus className="h-3 w-3" />
              Fields
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHighOnly((v) => !v)}
              className={`rounded-lg border px-2 py-1 text-xs font-medium transition ${
                highOnly
                  ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
              }`}
              title="Show only Critical and High priority stories"
            >
              High+
            </button>

            <div className="flex items-center rounded-lg border border-stone-200 bg-white p-0.5 text-xs dark:border-stone-800 dark:bg-stone-900">
              <button
                type="button"
                onClick={() => setSort('latest')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  sort === 'latest'
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                Latest
              </button>
              <button
                type="button"
                onClick={() => setSort('top')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  sort === 'top'
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                Top
              </button>
              <button
                type="button"
                onClick={() => setSort('priority')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  sort === 'priority'
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                Priority
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-4 sm:px-6">
        <div className="relative mb-3 sm:hidden">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter stories…"
            className="w-full rounded-lg border border-stone-200 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:focus:border-stone-600"
          />
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="divide-y divide-stone-200/70 dark:divide-stone-800/70">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse py-4">
                <div className="mb-2 h-3 w-40 rounded bg-stone-200 dark:bg-stone-800" />
                <div className="mb-2 h-5 w-4/5 rounded bg-stone-200 dark:bg-stone-800" />
                <div className="h-3.5 w-3/5 rounded bg-stone-200/70 dark:bg-stone-800/70" />
              </div>
            ))}
          </div>
        ) : articles.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              No stories found in the last {meta?.windowHours ?? 24} hours.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPickerOpen(true);
              }}
              className="mt-3 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white dark:bg-stone-100 dark:text-stone-900"
            >
              Adjust fields
            </button>
          </div>
        ) : (
          <ol className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
            {articles.map((item) => {
              const isRead = readSet.has(item.id);
              const host = getHostname(item.url);
              return (
                <li
                  key={item.id}
                  className={`group py-4 transition-opacity ${isRead ? 'opacity-55' : ''}`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      {item.source}
                    </span>
                    {host && (
                      <span className="text-stone-400 dark:text-stone-600">{host}</span>
                    )}
                    <span className="text-stone-300 dark:text-stone-700">·</span>
                    <time dateTime={item.publishedAt} title={new Date(item.publishedAt).toLocaleString()}>
                      {formatRelativeTime(item.publishedAt)}
                    </time>
                  </div>

                  <div className="flex items-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        markRead(item.id);
                        setOpenArticle(item);
                      }}
                      className="text-left text-[16px] leading-snug font-semibold tracking-[-0.01em] text-stone-900 decoration-stone-300 underline-offset-4 transition hover:underline dark:text-stone-100 dark:decoration-stone-600"
                    >
                      {item.title}
                    </button>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markRead(item.id)}
                      className="mt-1 shrink-0 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:text-stone-700 dark:hover:text-stone-200"
                      title="Open original"
                      aria-label="Open original article"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  {item.summary && (
                    <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-400">
                      {item.summary}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px]">
                    {item.priority === 'critical' ? (
                      <span className="rounded-md bg-rose-100 px-1.5 py-0.5 font-semibold tracking-wide text-rose-700 uppercase dark:bg-rose-950 dark:text-rose-300">
                        Critical
                      </span>
                    ) : item.priority === 'high' ? (
                      <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-semibold tracking-wide text-amber-800 uppercase dark:bg-amber-950 dark:text-amber-300">
                        High
                      </span>
                    ) : (
                      <span className="rounded-md bg-stone-100 px-1.5 py-0.5 font-medium tracking-wide text-stone-500 uppercase dark:bg-stone-800/70 dark:text-stone-400">
                        Normal
                      </span>
                    )}
                    {item.fields.map((fid) => (
                      <span
                        key={fid}
                        className="rounded-md bg-stone-200/70 px-1.5 py-0.5 font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-400"
                      >
                        {fieldMap.get(fid) ?? fid}
                      </span>
                    ))}

                    {item.score > 0 && (
                      <span className="text-stone-400 tabular-nums dark:text-stone-500">
                        {item.score} pts
                      </span>
                    )}

                    {item.commentsUrl && (
                      <a
                        href={item.commentsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-stone-400 transition hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300"
                      >
                        <MessageSquare className="h-3 w-3" />
                        Thread
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => copyLink(item.id, item.url)}
                      className="ml-auto inline-flex items-center gap-1 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300"
                      aria-label="Copy link"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <Link2 className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        <footer className="mt-8 border-t border-stone-200/70 py-6 text-xs text-stone-400 dark:border-stone-800/70 dark:text-stone-600">
          {articles.length} stories · {selectedFields.length} fields · Rolling {meta?.windowHours ?? 24}h window
        </footer>
      </main>

      <FieldPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        fields={meta?.fields ?? []}
        selected={selectedFields}
        onChange={setSelectedFields}
      />

      <ArticleModal
        article={openArticle}
        fieldMap={fieldMap}
        copied={openArticle !== null && copiedId === openArticle.id}
        onCopy={() => openArticle && copyLink(openArticle.id, openArticle.url)}
        onClose={() => setOpenArticle(null)}
      />
    </div>
  );
}
export default App;
